import test from 'node:test';
import assert from 'node:assert/strict';
import { make_character, make_item } from './support/stand-ins.mjs';
const { Test } = await import('../modules/game/tests.js');
const { Effect } = await import('../modules/game/damage.js');

/** Evaluate a test in which these dice are rolled */
async function roll(dice, data = {}, character = {}) {
    const test = new Test({ actor: await make_character(character), stat: 'strength', ...data });
    globalThis.Roll = class {
        constructor(formula) { this.formula = formula; }
        async evaluate() {
            const [, count, keep] = this.formula.match(/^(\d+)d10(k[hl]1)?$/);
            assert.equal(Number(count), dice.length, `The number of dice in ${this.formula}`);
            this.dice = [{ results: dice.map(result => ({ result })) }];
            this._total = Math[keep === 'kl1' ? 'min' : 'max'](...dice);
            return this;
        }
        get total() { return this._total; }
    };
    return test.evaluate();
}

test('totals', async t => {
    // [dice, options, total], with a stat of 5
    const cases = {
        'one die': [[4], {}, 9],
        'a boon keeps the highest': [[4, 7], { boons: 1 }, 12],
        'two boons': [[4, 7, 9], { boons: 2 }, 14],
        'a bane keeps the lowest': [[4, 7], { banes: 1 }, 9],
        'a boon and a bane cancel': [[4], { boons: 1, banes: 1 }, 9],
        'a pair adds both dice': [[6, 6], { boons: 1 }, 17],
        'a low pair does not beat a higher die': [[2, 2, 9], { boons: 2 }, 14],
        'the best of two pairs': [[5, 5, 3, 3], { boons: 3 }, 15],
        'a pair is not added with a bane': [[6, 6], { banes: 1 }, 11],
        'a modifier': [[4], { modifier: -2 }, 7],
        'unskilled halves the stat, rounding down': [[4], { skill: 'Unskilled' }, 6],
        'a skill the character does not have': [[4], { skill: 'Piloting' }, 6],
        'a skill': [[4], { skill: 'Melee' }, 12]
    };
    const items = [make_item('skill', 'Melee', { rank: 3 })];
    for (const [name, [dice, data, total]] of Object.entries(cases))
        await t.test(name, async () => assert.equal((await roll(dice, data, { items })).total, total));
});

test('success, margin and criticals', async t => {
    // [dice, options, success, critical, margin], with a stat of 5
    const cases = {
        'meeting the TN': [[5], { tn: 10 }, true, false, 0],
        'one less': [[4], { tn: 10 }, false, false, 1],
        'a margin one less than the TN': [[6], { tn: 6 }, true, false, 5],
        'a margin equal to the TN': [[7], { tn: 6 }, true, true, 6],
        'exactly half of the TN': [[2], { tn: 14 }, false, true, 7],
        'less than half of the TN': [[1], { tn: 14 }, false, true, 8],
        'one more than half of the TN': [[3], { tn: 14 }, false, false, 6],
        'double 1s with a bane': [[1, 1], { tn: 4, banes: 1 }, false, true, 0],
        'double 1s with a boon': [[1, 1], { tn: 7, boons: 1 }, true, false, 0]
    };
    for (const [name, [dice, data, ...expected]] of Object.entries(cases))
        await t.test(name, async () => {
            const { success, critical, margin } = await roll(dice, data);
            assert.deepEqual([success, critical, margin], expected);
        });
    await t.test('without a TN', async () => assert.equal((await roll([5])).success, null));
});

test('damage', async t => {
    const strong = { actor: await make_character({ stats: { strength: 6 } }), margin: 0 };
    // [value, margin, properties, damage, pierce]
    const cases = [
        ['4', 0, '', 4, 0], ['4', 3, '', 7, 0], ['@str', 0, '', 6, 0], ['@str+2', 1, '', 9, 0], ['@str-1', 1, '', 6, 0],
        ['-3', 1, '', 0, 0], ['5', 2, 'Feeble', 3, 0], ['4', 0, 'Pierce 3', 4, 3], ['4', 0, 'Ignores', 4, Effect.IGNORES_ALL_ARMOR]
    ];
    for (const [value, margin, properties, damage, pierce] of cases)
        await t.test([value, `margin ${margin}`, properties].filter(Boolean).join(', '), () => {
            const effect = new Effect({ type: 'damage', value, damage_type: 'cut', properties }, { ...strong, margin });
            assert.match(effect.apply().message, new RegExp(`data-pierce="${pierce}">${damage}<`));
        });
});
