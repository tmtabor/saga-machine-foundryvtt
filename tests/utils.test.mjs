import test from 'node:test';
import assert from 'node:assert/strict';
import { parse_skill } from '../modules/system/utils.js';

test('separates skills from specializations', async t => {
    const cases = [
        ['Melee', 'Melee', null],
        ['Trade (Chef)', 'Trade', 'Chef'],
        ['Alternate Form', 'Alternate Form', null],
        ['Alternate Form (Wolf)', 'Alternate Form', 'Wolf'],
        ['Vehicles (Space Craft)', 'Vehicles', 'Space Craft'],
        ['Lore (Old) (New)', 'Lore (Old)', 'New'],
        ['', '', null]
    ];
    for (const [full_name, skill, specialization] of cases)
        await t.test(full_name || 'no skill', () => assert.deepEqual(parse_skill(full_name), { skill, specialization }));
});
