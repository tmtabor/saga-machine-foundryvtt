/**
 * The rules for dice and cards on their own. Expected values are from Shadows Over Sol 2e, pp. 99-111.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { card_draw, card_list, card_name, card_value } from '../modules/game/mechanics/rules/deck.js';
import { net_boons, outcome_unified, panics, resolve_unified, skill_adds } from '../modules/game/mechanics/rules/unified.js';

const die = value => ({ kind: 'die', rank: String(value), suit: null, value, label: String(value), stress: false, discarded: false });

const SUITS = { '♣': 'clubs', '♦': 'diamonds', '♥': 'hearts', '♠': 'spades' };

/** A card by its short name, such as Q♠ */
const card = label => label === 'Joker' ? card_draw('joker', null) : card_draw(label.slice(0, -1), SUITS[label.at(-1)]);

/** Work out a test from its dice or cards, as Test does */
function roll({ dice, cards, boons = 0, banes = 0, stat = 5, skill, tn = null }) {
    const net = net_boons(boons, banes);
    const effect = skill_adds(stat, skill ?? 0, skill !== undefined);
    const { draws, randomizer, combo, joker } = resolve_unified(dice?.map(die) ?? cards.split(' ').map(card), net);
    const total = randomizer + effect.stat + effect.skill;
    return { randomizer, combo, total, joker,
        used: draws.filter(d => !d.discarded).map(d => dice ? d.value : d.label), ...outcome_unified({ total, tn, net, draws, joker }) };
}

test('results', async t => {
    const cases = {
        'a pair': [{ boons: 1, dice: [8, 8] }, { randomizer: 16, combo: 'Pairs!', used: [8, 8] }],
        'three of a kind only counts two, but can beat a higher die': [{ boons: 3, dice: [6, 6, 6, 9] }, { randomizer: 12, used: [6, 6] }],
        'a low pair does not beat a higher die': [{ boons: 2, dice: [2, 2, 9] }, { randomizer: 9, combo: null, used: [9] }],
        'the best of two pairs': [{ boons: 3, dice: [3, 5, 3, 5] }, { randomizer: 10, used: [5, 5] }],
        'a bane keeps the lowest': [{ banes: 1, dice: [8, 3] }, { randomizer: 3, combo: null, used: [3] }],
        'a pair with a bane is not added': [{ banes: 1, dice: [6, 6] }, { randomizer: 6, combo: null, used: [6] }],
        'boons and banes cancel': [{ boons: 1, banes: 1, dice: [6] }, { randomizer: 6, used: [6] }],
        'a skill adds its rank': [{ stat: 5, skill: 3, tn: 10, dice: [2] }, { total: 10, success: true, critical: false, margin: 0 }],
        'unskilled halves the stat, rounding down': [{ stat: 7, skill: 0, tn: 10, dice: [9] }, { total: 12, success: true, margin: 2 }],
        'double 1s with a bane': [{ banes: 1, tn: 4, dice: [1, 1] }, { success: false, critical: true, margin: 0 }],
        'double 1s with a bane that would have failed': [{ banes: 1, tn: 10, dice: [1, 1] }, { success: false, critical: true, margin: 4 }],
        'double 1s with a boon': [{ boons: 1, tn: 7, dice: [1, 1] }, { success: true, critical: false, margin: 0 }],
        'exactly half of the TN': [{ stat: 4, tn: 12, dice: [2] }, { total: 6, success: false, critical: true, margin: 6 }],
        'without a TN': [{ dice: [1] }, { total: 6, success: null, critical: null, margin: null }]
    };
    for (const [name, [data, expected]] of Object.entries(cases))
        await t.test(name, () => assert.partialDeepStrictEqual(roll(data), expected));
});

test('cards', async t => {
    const cases = {
        // The examples on pp. 105 and 106
        'Mylia': [{ stat: 6, skill: 3, tn: 12, cards: '8♥' }, { total: 17, success: true }],
        'Jiri, with a bane': [{ stat: 5, skill: 4, tn: 12, banes: 1, cards: '2♠ 10♣' }, { total: 11, success: false, critical: false, used: ['2♠'] }],
        'Hassan, with a pair of queens': [{ stat: 5, skill: 3, tn: 10, boons: 2, cards: '5♥ Q♠ Q♦' }, { total: 18, success: true, combo: 'Pairs!', used: ['Q♠', 'Q♦'] }],
        'Marek, after replacing a card': [{ stat: 5, skill: 2, cards: '10♠' }, { total: 17 }],

        'a 4 and a jack are worth the same, but are not a pair': [{ boons: 1, cards: '4♥ J♥' }, { randomizer: 4, combo: null }],
        'aces are low': [{ boons: 1, cards: 'A♥ 2♥' }, { randomizer: 2, used: ['2♥'] }],
        'two aces with a bane': [{ banes: 1, tn: 6, cards: 'A♥ A♠' }, { success: false, critical: true, margin: 0 }],
        'two aces with a boon are only a pair': [{ boons: 1, tn: 6, cards: 'A♥ A♠' }, { randomizer: 2, combo: 'Pairs!', success: true }],

        'a joker': [{ tn: 5, cards: 'Joker' }, { randomizer: 0, joker: true, success: false, critical: true, margin: 0 }],
        'a joker that would have failed': [{ tn: 7, cards: 'Joker' }, { success: false, critical: true, margin: 2 }],
        'a joker without a TN': [{ cards: 'Joker' }, { total: 5, success: false, critical: true, margin: null }],
        'boons avoid a joker': [{ boons: 1, tn: 7, cards: 'Joker 2♥' }, { joker: false, success: true, critical: false, used: ['2♥'] }],
        'banes use a joker': [{ banes: 1, tn: 10, cards: '9♥ Joker' }, { joker: true, success: false, critical: true, used: ['Joker'] }],
        'two jokers are not a pair': [{ boons: 1, tn: 10, cards: 'Joker Joker' }, { joker: true, combo: null, critical: true }]
    };
    for (const [name, [data, expected]] of Object.entries(cases))
        await t.test(name, () => assert.partialDeepStrictEqual(roll(data), expected));
});

test('a deck has 54 different cards, two of them jokers', () => {
    const cards = card_list();
    assert.equal(cards.length, 54);
    assert.equal(cards.filter(c => c.rank === 'joker').length, 2);
    assert.equal(new Set(cards.map(c => card_name(c.rank, c.suit))).size, 53);
    assert.deepEqual(['A', '10', 'J', 'Q', 'K', 'joker'].map(rank => card_value(rank)), [1, 10, 4, 5, 6, 0]);
    assert.equal(card_draw('Q', 'spades').label, 'Q♠');
});

test('resolving does not change the draws it was given', () => {
    const draws = [die(3), die(8)];
    resolve_unified(draws, 1);
    assert.deepEqual(draws, [die(3), die(8)]);
});

test('panic', () => {
    const stress = value => ({ ...die(value), stress: true });
    assert.equal(panics([die(1), stress(3)], 2), false, 'only the Stress die counts');
    assert.equal(panics([die(9), stress(2)], 2), true, 'equal to the Stressed value');
    assert.equal(panics([stress(0)], 0), false, 'without any Stress');
});
