import test from 'node:test';
import assert from 'node:assert/strict';
import { make_character, make_item, make_vehicle } from './support/stand-ins.mjs';

test('scores that are the median of three stats', async t => {
    const cases = {
        defense: ['dexterity', 'speed', 'perception'],
        willpower: ['intelligence', 'charisma', 'determination'],
        move: ['speed', 'endurance', 'determination'],
        encumbrance: ['strength', 'dexterity', 'endurance']
    };
    const all = ['strength', 'dexterity', 'speed', 'endurance', 'intelligence', 'perception', 'charisma', 'determination'];
    for (const [score, used] of Object.entries(cases))
        for (const middle of used)
            await t.test(`${score}, when it is ${middle}`, async () => {
                // One stat below, one above, and those that should not matter are far away
                const [low, high] = used.filter(stat => stat !== middle);
                const stats = { ...Object.fromEntries(all.map(stat => [stat, 20])), [low]: 1, [middle]: 4, [high]: 9 };
                const { system: { scores } } = await make_character({ stats });
                assert.equal(score === 'encumbrance' ? scores.encumbrance.max : scores[score].value, 4);
            });
});

test('Health is Strength plus Endurance', async () =>
    assert.equal((await make_character({ stats: { strength: 8, endurance: 3 } })).system.scores.health.max, 11));

test('Health of characters in the books', async t => {
    // Strength + Endurance, modifiers and printed Health. See plans/BUG_FIXES.md.
    const toughness = rank => `percent=50*${rank}`;
    const villain = 'percent=100';
    const cases = {
        'Hans of the Modin': [8, ['modifier=-1', toughness(1), villain], 20],
        'Nudoon Hardak': [13, [toughness(1), villain], 38],
        'Baron Kaluhn': [12, [toughness(1), villain], 36],
        'Krensch Deeb': [16, [toughness(2), villain], 64],
        'Supreme Priestess Itoe': [24, [toughness(3), villain], 120],
        'Corpse glom': [23, ['percent=100', villain], 92],
        'Charlie': [28, ['percent=100', 'percent=100'], 112]
    };
    for (const [name, [base, health, printed]] of Object.entries(cases))
        await t.test(name, async () => {
            const endurance = Math.floor(base / 2);
            const { system } = await make_character({ stats: { strength: base - endurance, endurance }, modifiers: { health } });
            assert.equal(system.scores.health.max, printed);
        });
});

test('armor', async t => {
    const worn = (...properties) => make_item('item', properties.join(), { group: 'Armors', equipped: true, properties });
    const scores = async (items, modifiers) => (await make_character({ items, modifiers })).system.scores;
    await t.test('only the best counts', async () => assert.equal((await scores([worn('Armor 5'), worn('Armor 3')])).armor.value, 5));
    await t.test('Bulky lowers Move', async () => assert.equal((await scores([worn('Armor 3', 'Bulky 2')])).move.value, 3));
    await t.test('Move is at least 1', async () => assert.equal((await scores([worn('Armor 3', 'Bulky 9')])).move.value, 1));
    await t.test('Iron Hide', async () => {
        const modifiers = { armor: ['natural=2'] };
        assert.equal((await scores([], modifiers)).armor.value, 2);
        assert.equal((await scores([worn('Armor 1')], modifiers)).armor.value, 1);
        assert.equal((await scores([worn('Sealed')], modifiers)).armor.value, 0);
    });
});

test('vehicles', async t => {
    // [size, handling, Health, Defense]
    for (const [size, handling, health, defense] of [[0, '', 15, 10], [1, '+', 30, 10], [2, '--', 60, 6], [3, '++', 120, 9]])
        await t.test(`size ${size}, handling ${handling || 0}`, async () => {
            const { system: { scores } } = await make_vehicle({ size, handling });
            assert.deepEqual([scores.health.max, scores.defense.tn], [health, defense]);
        });
});

test('encumbrance and container space', async t => {
    // [data, what it adds to encumbrance, the space it takes in a container]
    const cases = {
        'one item': [{}, 1, 1],
        'several': [{ quantity: 3 }, 3, 3],
        'Big': [{ properties: ['Big 4'], quantity: 2 }, 8, 8],
        'Neg': [{ properties: ['Neg'], quantity: 5 }, 0, 0],
        'an implant': [{ properties: ['Implant 2'] }, 0, 0],
        'software': [{ properties: ['Software 1'] }, 0, 0],
        'a load': [{ load: true }, 100, 100],
        'not carried': [{ carried: false }, 0, 1],
        'inside a container': [{ container_id: 'Backpack' }, 0, 1],
        'worn': [{ properties: ['Worn', 'Big 2'], equipped: true }, 0, 2],
        'Worn, but not equipped': [{ properties: ['Worn', 'Big 2'] }, 2, 2]
    };
    for (const [name, [system, encumbrance, space]] of Object.entries(cases))
        await t.test(name, async () => {
            const item = make_item('item', name, system);
            assert.equal((await make_character({ items: [item] })).system.scores.encumbrance.value, encumbrance);
            assert.equal(item.system.container_encumbrance, space);
        });
    await t.test('a container holds as much as its property says', () =>
        assert.equal(make_item('item', 'Backpack', { properties: ['Hands 1', 'Container 20'] }).system.container, 20));
    await t.test('loads in a vehicle', async () => {
        const items = [make_item('item', 'Ore', { load: true, quantity: 3 }), make_item('item', 'Rope', { quantity: 150 })];
        assert.equal((await make_vehicle({ items })).system.scores.space.value, 4);
    });
});

test('Wound Total and Fatigue', async () => {
    const items = [['Wound', 2], ['Grave Wound', 3], ['Fatigue', 4], ['Stunned', 1]].map(([name, rank]) => make_item('consequence', name, { rank }));
    const { system: { scores: { health } } } = await make_character({ items });
    assert.deepEqual([health.value, health.fatigue], [9, 4]);
});
