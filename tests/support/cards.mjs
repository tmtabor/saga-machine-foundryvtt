/**
 * Helpers for tests about cards
 *
 * Cards are given by their short names, such as Q♠ or Joker. An owner is the UUID of a character, or null for the GM.
 */
import { expect } from '@playwright/test';
import { reload } from './fixtures.mjs';
import { settle } from './world.mjs';

/**
 * Make the world use cards, and reload every page, as happens when the GM changes the setting
 *
 * @param {Page[]} pages - The GM's page first
 * @param {{stress: boolean}} [options] - Also use Stress
 */
export async function use_cards(pages, { stress = false } = {}) {
    const [gm] = pages;
    await gm.evaluate(async stress => {
        await game.settings.set('saga-machine', 'stress', stress);
        await game.settings.set('saga-machine', 'mechanic', 'cards');
    }, stress);
    for (const page of pages) await reload(page);
    await expect.poll(async () => (await cards_of(gm, null)).pile, 'The GM should have cards').toEqual([]);
    await settle(...pages);
}

/**
 * The cards in a pool. Those left in the deck are in order, with the top one first.
 *
 * @param {Page} page
 * @param {string|null} owner
 * @return {Promise<{deck: string[], hand: string[], pile: string[], pending: string|null}>}
 */
export function cards_of(page, owner) {
    return page.evaluate(owner => {
        const id = owner ? fromUuidSync(owner).id : 'gm';
        const stacks = Object.fromEntries(game.cards.filter(c => c.flags['saga-machine']?.pool === id).map(c => [c.type, c]));
        const label = ({ suit, value }) => suit === 'joker' ? 'Joker' :
            ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][value - 1] +
            { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }[suit];
        const { deck, hand, pile } = stacks;
        const taken = new Set([hand, pile].flatMap(stack => stack ? stack.cards.map(c => c.id) : []));
        return {
            deck: deck?.cards.filter(c => !taken.has(c.id)).sort((a, b) => a.sort - b.sort).map(label),
            hand: hand?.cards.contents.sort((a, b) => a.sort - b.sort).map(label),
            pile: pile?.cards.map(label),
            pending: hand?.flags['saga-machine'].pending_joker ?? null
        };
    }, owner);
}

/**
 * Put these cards on top of the deck, in order, and the jokers that aren't among them at the bottom
 *
 * Any that are in the hand or the discard pile are taken back first.
 *
 * @param {Page} gm
 * @param {string|null} owner
 * @param {...string} cards
 */
export async function set_deck(gm, owner, ...cards) {
    await arrange(gm, owner, { cards });
}

/**
 * Put these cards in the hand, instead of those that are there
 *
 * @param {Page} gm
 * @param {string|null} owner
 * @param {...string} hand
 */
export async function set_hand(gm, owner, ...hand) {
    await arrange(gm, owner, { hand });
}

async function arrange(gm, owner, { cards = [], hand }) {
    await gm.evaluate(async ({ owner, cards, hand }) => {
        const id = owner ? fromUuidSync(owner).id : 'gm';
        const stack = type => game.cards.find(c => c.type === type && c.flags['saga-machine']?.pool === id);
        const suits = { '♣': 'clubs', '♦': 'diamonds', '♥': 'hearts', '♠': 'spades' };
        const used = new Set();
        const find = label => {
            const suit = suits[label.at(-1)] ?? 'joker';
            const value = suit === 'joker' ? 0 : ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].indexOf(label.slice(0, -1)) + 1;
            const card = stack('deck').cards.find(c => c.suit === suit && c.value === value && !used.has(c.id));
            used.add(card.id);
            return card;
        };
        const top = cards.map(find);
        const wanted = (hand ?? []).map(find);
        const remove = (s, all) => {
            const ids = s.cards.map(c => c.id).filter(id => all || used.has(id));
            return ids.length ? s.deleteEmbeddedDocuments('Card', ids) : null;
        };
        await remove(stack('hand'), !!hand);
        await remove(stack('pile'), false);
        if (wanted.length) await stack('hand').createEmbeddedDocuments('Card', wanted.map((c, sort) =>
            ({ ...c.toObject(), origin: stack('deck').id, drawn: true, sort })), { keepId: true });
        await stack('deck').updateEmbeddedDocuments('Card', stack('deck').cards.map(c => ({ _id: c.id,
            sort: top.includes(c) ? top.indexOf(c) - 1000 : c.suit === 'joker' ? 1000 : c.sort })));
    }, { owner, cards, hand });
    await settle(gm);
}

/** The cards shown in an element, such as a chat card */
export const shown_cards = locator => locator.locator('.playing-card');

/** Check that every card is in exactly one place */
export async function expect_whole_deck(page, owner) {
    const { deck, hand, pile } = await cards_of(page, owner);
    const all = [...deck, ...hand, ...pile];
    expect(all).toHaveLength(54);
    expect(new Set(all).size, 'Only the jokers are alike').toBe(53);
    expect([...hand, ...pile], 'Jokers never stay in a hand or discard pile').not.toContain('Joker');
}
