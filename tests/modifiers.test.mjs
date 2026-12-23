import test from 'node:test';
import assert from 'node:assert/strict';

// The least that modifiers.js needs from Foundry
globalThis.game = { settings: { get: () => false }, system: { id: 'saga-machine' } };
const { apply_modifiers, do_math, ModifierSet } = await import('../modules/game/modifiers.js');

const parse = (...raw) => ModifierSet.parse(raw);
const total = (...raw) => ModifierSet.total_modifiers(parse(...raw));

test('parses every parameter', () => {
    const [mod] = parse('name=Hidden&description=For the tooltip&boons=1&banes=2&modifier=-3&divide=2&percent=50&stress_boons=1');
    assert.equal(mod._name, 'Hidden');
    assert.equal(mod.description, 'For the tooltip');
    assert.deepEqual([mod.boons, mod.banes, mod.modifier, mod.divide, mod.percent, mod.stress_boons], [1, 2, -3, 2, 50, 1]);
});

test('the description defaults to the name', () => assert.equal(parse('name=Dazed&banes=1')[0].description, 'Dazed'));

test('totals boons, banes and modifiers', () => {
    const result = total('name=Hidden&boons=1', 'name=Dazed&banes=1', 'name=Size&modifier=-2', 'boons=2&modifier=5');
    assert.deepEqual([result.boons, result.banes, result.modifier], [3, 1, 3]);
    assert.equal(result.tags.length, 4);
});

test('no modifiers', () => {
    const result = total();
    assert.deepEqual([result.boons, result.banes, result.modifier, result.divide], [0, 0, 0, 1]);
});

test('halving on its own', () => assert.equal(total('divide=2').divide, 2));

test('calculates scores', async t => {
    const cases = [
        [6, ['divide=2'], 3],
        [6, ['divide=2', 'modifier=1'], 3],
        [6, ['divide=2', 'modifier=-2'], 2],
        [7, ['divide=2', 'divide=2'], 1],
        [16, ['percent=50'], 24],
        [16, ['percent=100', 'modifier=-4'], 24],
        // Printed stat blocks, from the plan
        [8, ['modifier=-1', 'percent=50', 'percent=100'], 20],
        [13, ['percent=50', 'percent=100'], 38],
        [13, ['percent=100', 'percent=50'], 38],
        [12, ['percent=50', 'percent=100'], 36],
        [16, ['percent=100', 'percent=100'], 64],
        [24, ['percent=150', 'percent=100'], 120],
        [28, ['percent=100', 'percent=100'], 112],
        [5, ['percent=100', 'modifier=-2'], 6],     // Cat's Move
        [6, ['percent=100', 'modifier=1'], 14],     // Tiger's Move
        [7, ['divide=2'], 3]                        // Cat's Health
    ];
    for (const [base, raw, expected] of cases)
        await t.test(`${base} with ${raw.join(', ')} is ${expected}`, () => assert.equal(apply_modifiers(base, total(...raw)), expected));
});

test('does math', async t => {
    const cases = { '1': 1, '-4': -4, '+2': 2, '50*2': 100, '-2*3': -6, '(1+2)*2': 6, '1+2*3': 7, '2--2': 4, '3*-2': -6,
        ' 2 * 3 ': 6, '10-3-2': 5, '7/2': 3, '-1*5+9': 4, '1.5*2': 3, '-2*0': 0, '': 0 };
    for (const [text, expected] of Object.entries(cases))
        await t.test(`"${text}" is ${expected}`, () => assert.equal(do_math(text), expected));
    await t.test('missing values are 0', () => assert.equal(do_math(null), 0));
});

test('rejects anything other than math', async t => {
    const warn = t.mock.method(console, 'warn', () => {});
    const rejected = ['1*@rank', 'alert(1)', '2 2', '2+', '(2', '2)', '1/0', '2**3', '0x10', 'null'];
    for (const text of rejected) assert.equal(do_math(text), 0, text);
    assert.equal(warn.mock.callCount(), rejected.length);
});

test('does math in parameters, including +', () => {
    assert.equal(parse('percent=50*2')[0].percent, 100);
    assert.equal(parse('name=Swarm&modifier=-1*5+9')[0].modifier, 4);
    assert.equal(parse('name=Fleet+of+Foot&modifier=1')[0]._name, 'Fleet of Foot');
});

test('natural armor uses only the highest value', () => {
    assert.equal(total('name=Iron Hide&natural=2', 'natural=1').natural, 2);
    assert.equal(total('modifier=1').natural, 0);
});
