import test from 'node:test';
import assert from 'node:assert/strict';
import './support/stand-ins.mjs';

const { SagaMachineItem } = await import('../modules/item/item.js');

const STUNNED = 'systems/saga-machine/images/consequences/stunned.svg';

/** The image of an item when loaded by the system with this ID */
function loaded_image(t, system_id, img) {
    const original = game.system.id;
    t.after(() => game.system.id = original);
    game.system.id = system_id;
    return SagaMachineItem.migrateData({ name: 'Stunned', type: 'consequence', img }).img;
}

test('images from the compendiums are found when Saga Machine is part of another system', t => {
    assert.equal(loaded_image(t, 'sos2e', STUNNED), 'systems/sos2e/saga-machine/images/consequences/stunned.svg');
});

test('images already pointing at the other system are not changed', t => {
    const img = 'systems/sos2e/saga-machine/images/consequences/stunned.svg';
    assert.equal(loaded_image(t, 'sos2e', img), img);
});

test('images from elsewhere are not changed', t => {
    for (const img of ['icons/svg/item-bag.svg', 'worlds/mine/sword.webp', undefined])
        assert.equal(loaded_image(t, 'sos2e', img), img);
});

test('images are not changed in Saga Machine itself', t => {
    assert.equal(loaded_image(t, 'saga-machine', STUNNED), STUNNED);
});
