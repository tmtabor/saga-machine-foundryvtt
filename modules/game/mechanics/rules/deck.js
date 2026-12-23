/**
 * The cards in a deck, without anything from Foundry. Don't import anything from outside this folder.
 */

/** Every rank, from lowest to highest. A card's order in its suit is its place in this list, starting from 1. */
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/** Every suit, with its symbol */
export const SUITS = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };

/** The rank of a joker, which is also what is used in place of its suit when a card is saved */
export const JOKER = 'joker';

/** What the face cards are worth in Unified and SoS 2e */
export const FACE_VALUES = { J: 4, Q: 5, K: 6 };

const RANK_NAMES = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };

/**
 * What a card is worth. Aces are low, and jokers are worth nothing.
 *
 * @param {string} rank
 * @param {{face_values: Object.<string, number>}} [options]
 * @return {number}
 */
export function card_value(rank, { face_values = FACE_VALUES } = {}) {
    if (rank === JOKER) return 0;
    return face_values[rank] ?? RANKS.indexOf(rank) + 1;
}

/**
 * The short name of a card, such as Q♠
 *
 * @param {string} rank
 * @param {string|null} suit
 * @return {string}
 */
export function card_label(rank, suit) {
    return rank === JOKER ? 'Joker' : rank + SUITS[suit];
}

/**
 * The full name of a card, such as Queen of Spades
 *
 * @param {string} rank
 * @param {string|null} suit
 * @return {string}
 */
export function card_name(rank, suit) {
    if (rank === JOKER) return 'Joker';
    return `${RANK_NAMES[rank] ?? rank} of ${suit.charAt(0).toUpperCase()}${suit.slice(1)}`;
}

/**
 * All 54 cards: thirteen in each suit, and two jokers
 *
 * @return {{rank: string, suit: string|null, order: number}[]} - "order" is the card's place in its suit, or 0 for jokers
 */
export function card_list() {
    const cards = Object.keys(SUITS).flatMap(suit => RANKS.map((rank, i) => ({ rank, suit, order: i + 1 })));
    const joker = { rank: JOKER, suit: null, order: 0 };
    return [...cards, joker, { ...joker }];
}

/**
 * A card that has been flipped or played
 *
 * @param {string} rank
 * @param {string|null} suit
 * @param {{face_values: Object.<string, number>}} [options]
 * @return {Draw}
 */
export function card_draw(rank, suit, options) {
    return { kind: 'card', rank, suit: rank === JOKER ? null : suit, value: card_value(rank, options),
        label: card_label(rank, suit), stress: false, discarded: false };
}
