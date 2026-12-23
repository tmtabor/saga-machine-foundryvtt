/**
 * Decks, hands and discard piles, for the mechanics that use cards
 *
 * A pool is one of each, as Foundry card stacks. Every player's character has its own, and the GM has one for everyone
 * else. Each stack has a flag saying whose pool it belongs to, so a copy of a character doesn't share its cards.
 *
 * Cards in a hand or discard pile are copies of those in the deck, with the same IDs. The deck's cards that are in neither
 * are the ones left to draw. This never relies on Foundry's own record of which have been drawn, so a deck repairs itself
 * if something is interrupted.
 */
import { flag_scope, run_in_order } from "../system/utils.js";
import { active_mechanic } from "./mechanics/index.js";
import { card_list, card_name, JOKER, RANKS } from "./mechanics/rules/deck.js";

/** The owner of the GM's pool. Every other owner is the ID of an actor. */
export const GM_POOL = 'gm';

/** The stacks in a pool, and the end of each one's name */
const STACKS = { deck: 'Deck', hand: 'Hand', pile: 'Discard Pile' };

const queue = new Map();        // Changes to each pool, since each must see the results of the last
const setup_queue = new Map();  // Creating pools, which includes changes to them

/**
 * Whether this world's mechanic uses cards
 *
 * @return {boolean}
 */
export function uses_cards() {
    return active_mechanic().uses_cards;
}

/**
 * How many players to deal cards for, until the GM says how many are present: those who are connected, or all of them if
 * the GM is preparing alone
 *
 * @return {number}
 */
export function expected_players() {
    const players = game.users.filter(user => !user.isGM);
    return players.filter(user => user.active).length || players.length;
}

/**
 * Whether a character has cards of its own, instead of using the GM's
 *
 * @param {SagaMachineActor} actor - From the world, not a token
 * @return {boolean}
 */
const has_own_pool = actor => actor?.type === 'character' && actor.hasPlayerOwner;

/**
 * Whose cards an actor uses
 *
 * @param {SagaMachineActor} actor
 * @return {string} - GM_POOL or the ID of an actor
 */
export function pool_owner(actor) {
    // A token that isn't linked shares the cards of the character it was made from
    const world_actor = actor.isToken ? game.actors.get(actor.token.actorId) : actor;
    if (has_own_pool(world_actor)) return world_actor.id;
    // Players can't use the GM's cards, such as when testing a vehicle's score
    return !game.user.isGM && has_own_pool(game.user.character) ? game.user.character.id : GM_POOL;
}

/**
 * Read a card in a stack
 *
 * @param {Card} card
 * @return {{rank: string, suit: string|null}}
 */
export function read_card({ suit, value }) {
    return suit === JOKER ? { rank: JOKER, suit: null } : { rank: RANKS[value - 1], suit };
}

const is_joker = card => card.suit === JOKER;

/**
 * Get the cards that an actor uses, creating them if needed
 *
 * @param {SagaMachineActor} actor
 * @return {Promise<CardPool>}
 */
export async function require_pool(actor) {
    const owner = pool_owner(actor);
    const pool = CardPool.find(owner) ?? (game.user.isGM ? await prepare_pool(owner) : null);
    if (!pool) throw new Error(`There are no cards for ${actor.name} yet. They are made once a GM is connected.`);
    if (!pool.hand.isOwner) throw new Error(`Only a GM can flip cards for ${actor.name}.`);
    return pool;
}

/**
 * Make sure that a pool exists, and that its stacks have the right name and owners. Only works for GMs.
 *
 * @param {string} owner
 * @return {Promise<CardPool>}
 */
export function prepare_pool(owner) {
    return run_in_order(setup_queue, 'setup', async () => {
        const actor = game.actors.get(owner);
        const stacks = CardPool.stacks(owner);
        const missing = Object.keys(STACKS).filter(type => !stacks[type]);
        const data = type => ({ name: `${actor?.name ?? 'GM'}: ${STACKS[type]}`, ownership: ownership(actor) });

        if (missing.length) {
            const folder = await cards_folder();
            await Cards.create(missing.map(type => ({ ...data(type), type, folder: folder.id, displayCount: true,
                img: type === 'hand' ? 'icons/svg/card-hand.svg' : 'cards/backs/light-soft.webp',
                flags: { [flag_scope()]: { pool: owner } }, cards: type === 'deck' ? card_list().map(card_data) : [] })));
        }
        for (const [type, stack] of Object.entries(stacks)) {
            const { name, ownership } = data(type);
            const changed = Object.keys(ownership).some(id => stack.ownership[id] !== ownership[id]);
            if (stack.name !== name || changed) await stack.update({ name, ownership });
        }

        const pool = CardPool.find(owner);
        if (missing.includes('deck') || missing.includes('hand')) await pool.start_session();
        else await pool.sync_luck();
        return pool;
    });
}

/**
 * Make sure that every player's character has cards, and the GM too. Only works for GMs.
 *
 * @return {Promise<void>}
 */
export async function prepare_all_pools() {
    for (const owner of [GM_POOL, ...game.actors.filter(has_own_pool).map(actor => actor.id)]) await prepare_pool(owner);
}

/**
 * Start a session: everyone shuffles all of their cards, and draws a new hand
 *
 * @param {number} players - How many players are present, which is the size of the GM's hand
 * @return {Promise<void>}
 */
export async function start_session(players) {
    await prepare_all_pools();
    await CardPool.find(GM_POOL).hand.setFlag(flag_scope(), 'players', players);
    for (const owner of [GM_POOL, ...game.actors.filter(has_own_pool).map(actor => actor.id)])
        await CardPool.find(owner).start_session();
}

/**
 * Create or change a character's cards after it has been changed. Only works for GMs.
 *
 * @param {SagaMachineActor} actor
 * @return {Promise<void>}
 */
export async function update_pool(actor) {
    // One that no longer belongs to a player keeps its cards, in case it does again, but nobody else may use them
    if (has_own_pool(actor) || CardPool.find(actor.id)) await prepare_pool(actor.id);
}

/**
 * Delete a character's cards along with the character. Only works for GMs.
 *
 * @param {string} actor_id
 * @return {Promise<void>}
 */
export async function delete_pool(actor_id) {
    // One at a time, with the deck last, because Foundry returns cards to their deck when their stack is deleted
    const { hand, pile, deck } = CardPool.stacks(actor_id);
    for (const stack of [hand, pile, deck]) await stack?.delete({ chatNotification: false });
}

/**
 * The users who may use a character's cards
 *
 * Every player is listed, so that one who no longer owns the character is changed too.
 *
 * @param {SagaMachineActor|undefined} actor - None for the GM's
 * @return {Object.<string, number>}
 */
function ownership(actor) {
    const { NONE, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const players = game.users.filter(user => !user.isGM);
    return Object.fromEntries([['default', actor?.ownership.default === OWNER ? OWNER : NONE],
        ...players.map(user => [user.id, actor?.testUserPermission(user, 'OWNER') ? OWNER : NONE])]);
}

/**
 * The folder for every pool, creating it if needed
 *
 * @return {Promise<Folder>}
 */
async function cards_folder() {
    return game.folders.find(f => f.type === 'Cards' && f.getFlag(flag_scope(), 'pools'))
        ?? await Folder.create({ name: 'Action Cards', type: 'Cards', flags: { [flag_scope()]: { pools: true } } });
}

/**
 * The data to create one of the deck's cards, with Foundry's own artwork
 *
 * @param {{rank: string, suit: string|null, order: number}} card
 * @param {number} i
 * @return {object}
 */
function card_data({ rank, suit, order }, i) {
    const name = card_name(rank, suit);
    const names = { A: 'ace', J: 'jack', Q: 'queen', K: 'king' };
    const file = rank === JOKER ? `${i % 2 ? 'red' : 'black'}-joker` : `${suit}-${names[rank] ?? rank.padStart(2, '0')}`;
    return { name, suit: suit ?? JOKER, value: order, sort: i, face: 0, width: 2, height: 3,
        faces: [{ name, img: `cards/light-soft/${file}.webp` }] };
}

/**
 * The deck, hand and discard pile used by a character, or by the GM
 */
export class CardPool {
    /**
     * @param {string} owner
     * @param {{deck: Cards, hand: Cards, pile: Cards}} stacks
     */
    constructor(owner, { deck, hand, pile }) {
        Object.assign(this, { owner, deck, hand, pile });
    }

    /**
     * Find a pool. Null if any of its stacks are missing.
     *
     * @param {string} owner
     * @return {CardPool|null}
     */
    static find(owner) {
        const stacks = CardPool.stacks(owner);
        return Object.keys(STACKS).every(type => stacks[type]) ? new CardPool(owner, stacks) : null;
    }

    /**
     * Find whichever of a pool's stacks exist
     *
     * @param {string} owner
     * @return {{deck: Cards|undefined, hand: Cards|undefined, pile: Cards|undefined}}
     */
    static stacks(owner) {
        return Object.fromEntries(game.cards.filter(stack => CardPool.owner_of(stack) === owner)
            .map(stack => [stack.type, stack]));
    }

    /**
     * Whose pool a stack belongs to
     *
     * @param {Cards} stack
     * @return {string|undefined} - Undefined for other stacks, such as ones that the GM made
     */
    static owner_of(stack) { return stack?.getFlag(flag_scope(), 'pool'); }

    /** @return {SagaMachineActor|undefined} - None for the GM's */
    get actor() { return game.actors.get(this.owner); }

    /**
     * How many cards are in a new hand: the character's Luck score, or the number of players for the GM
     *
     * @return {number}
     */
    get hand_size() {
        if (this.owner !== GM_POOL) return this.actor?.system.scores.luck.max ?? 0;
        return this.hand.getFlag(flag_scope(), 'players') ?? expected_players();
    }

    /**
     * The test that used a joker, if the hand hasn't been refreshed since then. Pushing your luck may still replace it.
     *
     * @return {string|null} - The test's ID
     */
    get pending_joker() { return this.hand.getFlag(flag_scope(), 'pending_joker') ?? null; }

    /**
     * Run a change after any others to this pool
     *
     * @param {function(): Promise<*>} task
     * @return {Promise<*>}
     */
    #in_order(task) { return run_in_order(queue, this.owner, task); }

    /**
     * Flip cards from the top of the deck, onto the discard pile
     *
     * @param {number} n
     * @return {Promise<{rank: string, suit: string|null}[]>}
     */
    flip(n) {
        return this.#in_order(async () => {
            const cards = await this.#take(n);
            if (cards.some(is_joker)) await this.#reshuffle();
            return cards.map(read_card);
        });
    }

    /**
     * Draw cards into the hand. Jokers are replaced, and go back into the deck.
     *
     * @param {number} n
     * @return {Promise<void>}
     */
    draw_to_hand(n) { return this.#in_order(() => this.#draw(n)); }

    /**
     * Discard cards from the hand
     *
     * @param {string[]} ids
     * @return {Promise<boolean>} - False if they are no longer in the hand
     */
    discard(ids) {
        return this.#in_order(async () => {
            if (!ids.every(id => this.hand.cards.has(id))) return false;
            await this.hand.pass(this.pile, ids, { action: 'discard', chatNotification: false });
            return true;
        });
    }

    /**
     * Shuffle the discard pile back into the deck. Hands are left alone.
     *
     * @return {Promise<void>}
     */
    reshuffle() { return this.#in_order(() => this.#reshuffle()); }

    /**
     * Shuffle every card, including the hand, and draw a new hand
     *
     * @return {Promise<void>}
     */
    start_session() {
        return this.#in_order(async () => {
            await this.#set_pending(null);
            await this.hand.deleteEmbeddedDocuments('Card', this.hand.cards.map(card => card.id));
            await this.#reshuffle();
            await this.#draw(this.hand_size);
            await this.sync_luck();
        });
    }

    /**
     * Note that a test used a joker
     *
     * @param {string} test_id
     * @return {Promise<void>}
     */
    set_pending_joker(test_id) { return this.#in_order(() => this.#set_pending(test_id)); }

    /**
     * Forget that a test used a joker, because it was replaced
     *
     * @param {string} test_id
     * @return {Promise<void>}
     */
    clear_pending_joker(test_id) {
        return this.#in_order(async () => { if (this.pending_joker === test_id) await this.#set_pending(null); });
    }

    /**
     * Draw up to a full hand after using a joker, or one card if it is already full. Does nothing if it was already done.
     *
     * @return {Promise<void>}
     */
    refresh_hand() {
        return this.#in_order(async () => {
            if (!this.pending_joker) return;
            await this.#set_pending(null);
            await this.#draw(Math.max(this.hand_size - this.hand.cards.size, 1));
        });
    }

    /**
     * Make the character's Luck match the size of the hand, for token bars and anything else that reads it
     *
     * @return {Promise<void>}
     */
    async sync_luck() {
        const luck = this.hand.cards.size;
        if (this.actor && this.actor.system.scores.luck.value !== luck)
            await this.actor.update({ 'system.scores.luck.value': luck });
    }

    /*
     * These don't wait for other changes, so only use them inside of a change
     */

    async #set_pending(test_id) {
        if (this.pending_joker !== test_id) await this.hand.setFlag(flag_scope(), 'pending_joker', test_id);
    }

    /**
     * The cards left in the deck, from the top
     */
    #available() {
        return this.deck.cards.filter(({ id }) => !this.hand.cards.has(id) && !this.pile.cards.has(id))
            .sort((a, b) => a.sort - b.sort);
    }

    /**
     * Move cards from the deck to the discard pile, shuffling the pile back in if the deck runs out
     *
     * Every card goes through the discard pile, even those being drawn. Foundry refuses to put the same card in a stack
     * twice, so if the GM and a player use one deck at the same moment, they can't both get the same card.
     *
     * @param {number} n
     * @return {Promise<Card[]>}
     */
    async #take(n) {
        const taken = [];
        for (let failures = 0; taken.length < n;) {
            let cards = this.#available().slice(0, n - taken.length);
            if (!cards.length) {
                await this.#reshuffle(taken);
                cards = this.#available().slice(0, n - taken.length);
                if (!cards.length) throw new Error(`There are no cards left in ${this.deck.name}.`);
            }
            try {
                await this.pile.createEmbeddedDocuments('Card', cards.map(card =>
                    ({ ...card.toObject(), origin: this.deck.id, drawn: true })), { keepId: true });
            }
            catch (e) {
                if (failures++) throw e;
                continue;       // Someone else took one of them first, so try the next ones
            }
            await this.deck.updateEmbeddedDocuments('Card', cards.map(card => ({ _id: card.id, drawn: true })));
            taken.push(...cards);
        }
        return taken;
    }

    async #draw(n) {
        let jokers = false;
        while (n > 0) {
            // With this many cards in hand, there may be nothing left but jokers
            if (this.hand.cards.size >= this.deck.cards.filter(card => !is_joker(card)).length) break;
            const cards = await this.#take(n);
            const keep = cards.filter(card => !is_joker(card));
            if (keep.length) await this.pile.pass(this.hand, keep.map(card => card.id), { action: 'draw', chatNotification: false });
            jokers ||= keep.length < cards.length;
            n -= keep.length;
        }
        if (jokers) await this.#reshuffle();
    }

    /**
     * @param {Card[]} [keep] - Cards to leave in the discard pile, because they are still being used
     */
    async #reshuffle(keep = []) {
        const kept = new Set(keep.map(card => card.id));
        await this.pile.deleteEmbeddedDocuments('Card', this.pile.cards.map(card => card.id).filter(id => !kept.has(id)));
        const order = this.deck.cards.map(({ id }) => ({ id, position: foundry.dice.MersenneTwister.random() }))
            .sort((a, b) => a.position - b.position);
        await this.deck.updateEmbeddedDocuments('Card', order.map(({ id }, sort) =>
            ({ _id: id, sort, drawn: this.hand.cards.has(id) || kept.has(id) })));
    }
}
