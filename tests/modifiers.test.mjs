import test from 'node:test';
import assert from 'node:assert/strict';

// The least that modifiers.js needs from Foundry
globalThis.game = { settings: { get: () => false }, system: { id: 'saga-machine' } };
const { ModifierSet } = await import('../modules/game/modifiers.js');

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
