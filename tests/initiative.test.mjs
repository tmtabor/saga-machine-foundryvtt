import test from 'node:test';
import assert from 'node:assert/strict';
import './support/stand-ins.mjs';
const { SagaMachineCombat, SagaMachineCombatant } = await import('../modules/game/combat.js');

/** A combatant that went to a position in the group for its turn type */
function combatant(id, turn, index) {
    const initiative = { fast: 3, npc: 2, slow: 1 }[turn] ?? null;
    const flag = index === undefined ? undefined : { initiative, index };
    return Object.assign(new SagaMachineCombatant(), { id, initiative, getFlag: (scope, key) => key === 'group_order' ? flag : undefined });
}

/** The IDs in order, as Foundry does it: the function is called without a combat */
const order = combatants => combatants.sort(SagaMachineCombat.prototype._sortCombatants).map(c => c.id).join(' ');

test('Fast goes first, then NPCs, then Slow, then those without a turn', () =>
    assert.equal(order([combatant('d'), combatant('c', 'slow', 0), combatant('b', 'npc', 0), combatant('a', 'fast', 0)]), 'a b c d'));

test('position decides the order within a group', () =>
    assert.equal(order([combatant('a', 'fast', 2), combatant('b', 'fast', 0), combatant('c', 'fast', 1), combatant('d', 'slow', 0)]), 'b c a d'));

test('those without a position go first, by ID', () =>
    assert.equal(order([combatant('a', 'npc', 0), combatant('c', 'npc'), combatant('b', 'npc')]), 'b c a'));

test('a position from another group is ignored', () => {
    const moved = combatant('b', 'fast', 5);
    moved.initiative = 1;
    assert.equal(moved.group_index, -1);
});

test('the turn type is from the character, except for NPCs', () => {
    const value = (isNPC, fast_turn) => Object.assign(Object.create(SagaMachineCombatant.prototype, { isNPC: { value: isNPC } }),
        { actor: { system: { fast_turn } } }).getInitiativeValue();
    assert.deepEqual([value(false, true), value(true, true), value(true, false), value(false, false)], [3, 2, 2, 1]);
});
