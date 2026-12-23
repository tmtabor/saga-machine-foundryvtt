/**
 * The rules for dice and cards on their own. Expected values are from Shadows Over Sol 2e, pp. 99-111.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { net_boons, outcome_unified, panics, resolve_unified, skill_adds } from '../modules/game/mechanics/rules/unified.js';

const die = value => ({ kind: 'die', rank: String(value), suit: null, value, label: String(value), stress: false, discarded: false });

/** Work out a test from its dice, as Test does */
function roll({ dice, boons = 0, banes = 0, stat = 5, skill, tn = null }) {
    const net = net_boons(boons, banes);
    const effect = skill_adds(stat, skill ?? 0, skill !== undefined);
    const { draws, randomizer, combo } = resolve_unified(dice.map(die), net);
    const total = randomizer + effect.stat + effect.skill;
    return { randomizer, combo, total, used: draws.filter(d => !d.discarded).map(d => d.value), ...outcome_unified({ total, tn, net, draws }) };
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
