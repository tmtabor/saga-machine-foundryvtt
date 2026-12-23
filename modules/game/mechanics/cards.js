import { UnifiedMechanic } from "./unified.js";
import { panics } from "./rules/unified.js";
import { card_draw, card_label, card_name } from "./rules/deck.js";
import { CardPool, GM_POOL, pool_owner, read_card, require_pool } from "../card-pool.js";
import { CharacterHelper } from "../../actor/actor.js";
import { open_dialog } from "../../system/dialog.js";
import { system_setting } from "../../system/utils.js";

/**
 * A card, as text in a small box
 *
 * @param {{rank: string, suit: string|null}} card
 * @param {string[]} [classes]
 * @return {string}
 */
export function card_html({ rank, suit }, classes = []) {
    const color = suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black';
    return `<span class="${['playing-card', color, ...classes].join(' ')}" title="${card_name(rank, suit)}">` +
        `${card_label(rank, suit)}</span>`;
}

/**
 * Cards, as in "Playing With Cards" in Shadows Over Sol 2e, pp. 104-106
 */
export class CardMechanic extends UnifiedMechanic {
    /** @override */
    static id = 'cards';

    /** @override */
    static label = 'Cards (Unified / SoS 2e)';

    /** @override */
    uses_cards = true;

    /**
     * What a card is worth to the character making the test
     *
     * @param {Test} test
     * @param {{rank: string, suit: string|null}} card
     * @return {Draw}
     */
    to_draw(test, { rank, suit }) { return card_draw(rank, suit); }

    /** @override */
    async draw(test) {
        test.id ??= foundry.utils.randomID();
        test.stress_check = null;
        const pool = await require_pool(test.actor);
        await this.refresh_hand(pool);      // If the last test used a joker, and nobody has done this yet
        const cards = await pool.flip(Math.abs(test.net_boons()) + 1);
        return this.mark_stress(test, cards.map(card => this.to_draw(test, card)));
    }

    /** @override */
    async after_test(test) {
        if (test.joker) await (await require_pool(test.actor)).set_pending_joker(test.id);
    }

    /**
     * Draw cards after a joker was used, unless that was already done
     *
     * @param {CardPool} pool
     * @return {Promise<void>}
     */
    async refresh_hand(pool) { await pool.refresh_hand(); }

    /** @override */
    luck_left(test) { return CardPool.find(pool_owner(test.actor))?.hand.cards.size ?? 0; }

    /** @override */
    no_luck_message(test) {
        return pool_owner(test.actor) === GM_POOL ?
            `The GM's hand is empty, and ${test.actor.name} plays cards from it. Start Session, in the Cards tab, deals a new one.` :
            `${test.actor.name} has no cards in hand.`;
    }

    /** @override */
    luck_options() {
        return [{ id: 'push', name: 'Push Your Luck', icon: 'fas fa-cards', run: (test, card) => this.push_dialog(test, card) }];
    }

    /**
     * Ask which of the test's cards to replace, and with which card from the hand
     *
     * @param {Test} test
     * @param {HTMLElement} chat_card
     * @return {Promise<void>}
     */
    async push_dialog(test, chat_card) {
        const pool = await require_pool(test.actor);
        const hand = pool.hand.cards.contents.sort((a, b) => a.sort - b.sort);

        // Once the hand has been refreshed because of a joker, it is too late to replace it
        const is_final = draw => test.joker && draw.rank === 'joker' && !draw.discarded && pool.pending_joker !== test.id;
        const choice = (name, value, card, { checked, disabled, faded } = {}) =>
            `<label class="card-choice"><input type="radio" name="${name}" value="${value}" required
                ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} />${card_html(card, faded ? ['discarded'] : [])}</label>`;

        const chosen = form => ['replace', 'play'].map(name => form.querySelector(`[name=${name}]:checked`)?.value);

        // Suggest replacing the card that was used
        const suggested = test.draws.findIndex(draw => !draw.discarded && !is_final(draw));
        await open_dialog({
            title: 'Push Your Luck',
            label: 'Play Card',
            icon: 'fas fa-cards',
            content: `
                <fieldset class="card-choices"><legend>Replace</legend>
                    ${test.draws.map((draw, i) => choice('replace', i, draw,
                        { checked: i === suggested, disabled: is_final(draw), faded: draw.discarded })).join('')}
                </fieldset>
                <fieldset class="card-choices"><legend>With</legend>
                    ${hand.map(card => choice('play', card.id, read_card(card))).join('')}
                </fieldset>
                <p class="push-result">Choose a card from your hand.</p>`,
            render: form => {
                const button = form.querySelector('button[data-action=submit]');
                button.disabled = true;     // Until both cards have been chosen
                form.addEventListener('change', () => {
                    const [replace, play] = chosen(form);
                    const card = pool.hand.cards.get(play);
                    if (!replace || !card) return;
                    button.disabled = false;
                    const preview = this.replace_card(test, Number(replace), read_card(card));
                    form.querySelector('.push-result').innerHTML =
                        `New total: <strong>${preview.total}</strong> (now ${test.total}) ${preview.result_html()}`;
                });
            },
            submit: form => {
                const [replace, play] = chosen(form);
                return this.push(test, chat_card, Number(replace), play)
                    .catch(e => ui.notifications.error(e.message ?? e, { console: true }));
            }
        });
    }

    /**
     * Work out a test again with one of its cards replaced. Nothing else is flipped, and the boons and banes stay the same.
     *
     * @param {Test} test
     * @param {number} i - Which card to replace
     * @param {{rank: string, suit: string|null}} card
     * @return {Test} - A copy
     */
    replace_card(test, i, card) {
        const copy = test.constructor.from_json(test.constructor.to_json(test));
        copy.draws = copy.draws.with(i, this.to_draw(test, card));
        copy.resolve();
        return copy;
    }

    /**
     * Replace one of the test's cards with one from the hand, and send the new result to chat
     *
     * @param {Test} test
     * @param {HTMLElement} chat_card
     * @param {number} i - Which card to replace
     * @param {string} card_id - The card in the hand
     * @return {Promise<void>}
     */
    async push(test, chat_card, i, card_id) {
        const pool = await require_pool(test.actor);
        const card = pool.hand.cards.get(card_id);
        const too_late = test.joker && pool.pending_joker !== test.id && test.draws[i].rank === 'joker' && !test.draws[i].discarded;
        if (!card || too_late || !await pool.discard([card_id]))
            return ui.notifications.warn(too_late ? 'The hand was already refreshed because of that joker.'
                : 'That card is no longer in the hand.');

        const pushed = this.replace_card(test, i, read_card(card));
        pushed.use_luck = true;
        if (test.joker && !pushed.joker) await pool.clear_pending_joker(test.id);
        await this.check_push_stress(pushed, pool);

        await pushed.apply_effects();
        await pushed.to_chat({ whisper: chat_card.classList.contains('whisper') });
    }

    /**
     * If using Stress, flip another card after pushing your luck. It only checks for panic, and doesn't change the total.
     *
     * @param {Test} test
     * @param {CardPool} pool
     * @return {Promise<void>}
     */
    async check_push_stress(test, pool) {
        Object.assign(test, { panic: false, stress_check: null });
        if (!system_setting('stress', false)) return;
        const [card] = await pool.flip(1);
        test.stress_check = { ...this.to_draw(test, card), stress: true };
        test.stressed = CharacterHelper.stress(test.actor) || 0;
        test.panic = panics([test.stress_check], test.stressed);
    }

    /** @override */
    formula(test) { return test.draws.filter(draw => !draw.discarded).map(draw => draw.label).join(' + '); }

    /** @override */
    draws_html(test) {
        const use_stress = system_setting('stress', false);
        const to_html = draw => card_html(draw, [draw.discarded && 'discarded', use_stress && draw.stress && 'stress',
            use_stress && panics([draw], test.stressed) && 'panic'].filter(Boolean));
        return `<div class="playing-cards">${test.draws.map(to_html).join('')}</div>` + (test.stress_check ?
            `<div class="playing-cards stress-check"><span>Stress check:</span>${to_html(test.stress_check)}</div>` : '');
    }
}
