/**
 * Carrying, wearing and storing equipment
 */
import { test, expect } from '../support/fixtures.mjs';
import { conditions, create_actor, create_items, enter, get, item_row, open_sheet, open_tab, settle, update }
    from '../support/world.mjs';

/** A piece of equipment */
const item = (name, system = {}) => ({ name, type: 'item', system: { group: 'Gear', ...system } });

/** The number of Hindered, once everything has finished */
async function hindered(page, actor) {
    await settle(page);
    const { consequences, statuses } = await conditions(page, actor);
    expect(statuses.length).toBe(consequences.length);
    return consequences.filter(c => c.startsWith('Hindered')).length;
}

/** Create Alice with some items, and open her inventory */
async function with_items(gm, ...items) {
    const alice = await create_actor(gm, { name: 'Alice', stats: { strength: 3, dexterity: 3, endurance: 3 } });
    const uuids = await create_items(gm, alice, ...items);
    const sheet = await open_sheet(gm, alice);
    await open_tab(sheet, 'Inventory');
    return { alice, uuids, sheet };
}

test.describe('containers', () => {
    /** The list of what is inside of a container, or in a group */
    const group = (sheet, name) => sheet.locator(`.item-group[data-name="${name}"]`);

    test('items are dragged in and out', async ({ gm }) => {
        const { alice, uuids: [pack, rope], sheet } = await with_items(gm,
            item('Backpack', { properties: ['Container 5'] }), item('Rope', { quantity: 2 }), item('Lamp', { carried: false }));
        await expect(group(sheet, 'Backpack')).toContainText('Backpack (0/5)');
        await item_row(sheet, 'Rope').dragTo(group(sheet, 'Backpack'));
        await expect(group(sheet, 'Backpack')).toContainText('Backpack (2/5)');
        await expect(item_row(group(sheet, 'Backpack'), 'Rope')).toBeVisible();
        expect(await get(gm, rope, 'system.container_id', true)).toBe(await get(gm, pack, 'id'));

        await item_row(sheet, 'Rope').dragTo(item_row(sheet, 'Lamp'));
        await expect(item_row(group(sheet, 'Gear'), 'Rope')).toBeVisible();
        await expect(group(sheet, 'Backpack')).toContainText('Backpack (0/5)');
        await settle(gm);
        expect(await gm.evaluate(uuid => fromUuidSync(uuid).items.size, alice), 'Nothing is copied').toBe(3);
    });

    /** A backpack with some rope inside. An item can only be put in a container once it exists. */
    async function with_packed_rope(gm) {
        const { alice, uuids: [backpack, rope], sheet } = await with_items(gm,
            item('Backpack', { properties: ['Container 5'] }), item('Rope'));
        const pack = await get(gm, backpack, 'id');
        await update(gm, rope, { 'system.container_id': pack });
        await expect(item_row(group(sheet, 'Backpack'), 'Rope')).toBeVisible();
        return { alice, pack, rope, sheet };
    }

    test('an item is taken out with its button', async ({ gm }) => {
        const { rope, sheet } = await with_packed_rope(gm);
        await item_row(group(sheet, 'Backpack'), 'Rope').locator('.item-remove').click();
        await expect(item_row(group(sheet, 'Gear'), 'Rope')).toBeVisible();
        expect(await get(gm, rope, 'system.container_id', true)).toBe(null);
    });

    test('what does not fit stays where it is', async ({ gm }) => {
        const { uuids: [, anvil, box], sheet } = await with_items(gm, item('Backpack', { properties: ['Container 5'] }),
            item('Anvil', { properties: ['Big 6'], carried: false }), item('Box', { quantity: 5, carried: false }));
        await item_row(sheet, 'Anvil').dragTo(group(sheet, 'Backpack'));
        await settle(gm);
        expect(await get(gm, anvil, 'system.container_id', true)).toBe(null);
        await item_row(sheet, 'Box').dragTo(group(sheet, 'Backpack'));     // Exactly fills it
        await expect(group(sheet, 'Backpack')).toContainText('Backpack (5/5)');
        expect(await get(gm, box, 'system.container_id', true)).not.toBe(null);
    });

    test('deleting one leaves what was inside', async ({ gm }) => {
        const { pack, rope, sheet } = await with_packed_rope(gm);
        await sheet.locator(`.items-header[data-id="${pack}"] .item-delete`).click();
        await expect(item_row(group(sheet, 'Gear'), 'Rope')).toBeVisible();
        expect(await get(gm, rope, 'system.container_id', true)).toBe(null);
        await expect(group(sheet, 'Backpack')).toHaveCount(0);
    });
});

test.describe('encumbrance', () => {
    test('counts each item by its size, and whether it is worn, carried or stored', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice', stats: { strength: 8, dexterity: 8, endurance: 8 } });
        const [pack, lamp] = await create_items(gm, alice, item('Backpack', { properties: ['Container 5'] }),  // 1
            item('Lamp'),                                                                                 // 0, once inside
            item('Rope', { quantity: 2 }),                                                                // 2
            item('Rifle', { properties: ['Big 3'] }),                                                     // 3
            item('Ring', { properties: ['Neg'] }), item('Eye', { properties: ['Implant 2'] }),            // 0 each
            item('Coat', { properties: ['Worn', 'Big 4'], equipped: true }),                              // 0
            item('Tent', { properties: ['Big 9'], carried: false }));                                     // 0
        await update(gm, lamp, { 'system.container_id': await get(gm, pack, 'id') });
        expect(await get(gm, alice, 'system.scores.encumbrance.value')).toBe(6);
        expect(await get(gm, alice, 'system.scores.encumbrance.max')).toBe(8);
        const sheet = await open_sheet(gm, alice);
        await open_tab(sheet, 'Inventory');
        await expect(sheet.locator('.encumbrance')).toContainText('Encumbrance 6 / 8');
        expect(await hindered(gm, alice)).toBe(0);
    });

    test('too much gives one Hindered, and less removes it', async ({ gm }) => {
        const { alice, sheet } = await with_items(gm, item('Rope', { quantity: 3 }));
        expect(await hindered(gm, alice), 'Exactly the most that can be carried').toBe(0);
        const quantity = item_row(sheet, 'Rope').locator('[data-name="system.quantity"]');
        await enter(quantity, 4);
        expect(await hindered(gm, alice)).toBe(1);
        await enter(quantity, 5);
        expect(await hindered(gm, alice)).toBe(1);
        await enter(quantity, 2);
        expect(await hindered(gm, alice)).toBe(0);
    });

    test('putting something down removes Hindered, and picking it up adds it', async ({ gm }) => {
        const { alice, uuids: [rope], sheet } = await with_items(gm, item('Rope', { quantity: 4 }));
        expect(await hindered(gm, alice)).toBe(1);
        await item_row(sheet, 'Rope').locator('.item-carry').click();
        await expect.poll(() => get(gm, rope, 'system.carried', true)).toBe(false);
        expect(await hindered(gm, alice)).toBe(0);
        await item_row(sheet, 'Rope').locator('.item-carry').click();
        await expect.poll(() => get(gm, rope, 'system.carried', true)).toBe(true);
        expect(await hindered(gm, alice)).toBe(1);
        await item_row(sheet, 'Rope').locator('.item-delete').click();
        await expect(item_row(sheet, 'Rope')).toHaveCount(0);
        expect(await hindered(gm, alice)).toBe(0);
    });

    test('someone who was already Hindered still is afterwards', async ({ gm }) => {
        const { alice, sheet } = await with_items(gm, item('Rope', { quantity: 1 }),
            { name: 'Hindered', type: 'consequence', system: { rank: 1 } });
        const quantity = item_row(sheet, 'Rope').locator('[data-name="system.quantity"]');
        await enter(quantity, 4);
        await settle(gm);
        await enter(quantity, 1);
        expect(await hindered(gm, alice)).toBe(1);
    });
});

test.describe('equipping', () => {
    test('armor counts while it is worn', async ({ gm }) => {
        const { alice, sheet } = await with_items(gm,
            item('Vest', { group: 'Armors', properties: ['Armor 3', 'Worn', 'Big 2'] }));
        const equip = item_row(sheet, 'Vest').locator('.item-equip');
        expect(await get(gm, alice, 'system.scores.armor.value')).toBe(0);
        expect(await get(gm, alice, 'system.scores.encumbrance.value')).toBe(2);
        await equip.click();
        await expect.poll(() => get(gm, alice, 'system.scores.armor.value')).toBe(3);
        expect(await get(gm, alice, 'system.scores.encumbrance.value')).toBe(0);
        await expect(equip).not.toHaveClass(/unequipped/);
        await equip.click();
        await expect.poll(() => get(gm, alice, 'system.scores.armor.value')).toBe(0);
        await expect(equip).toHaveClass(/unequipped/);
    });

    test('a weapon is equipped from its row or from its attack', async ({ gm }) => {
        const attack = { _id: 'aaaaaaaaaaaaaaaa', name: 'Slash', type: 'action', img: 'icons/svg/sword.svg', system: { group: 'Attacks',
            stat: 'strength', skill: '', tn: 'Defense', modifiers: [], properties: [], action_effects: [] } };
        const { uuids: [sword], sheet } = await with_items(gm, item('Sword', { group: 'Weapons', actions: [attack] }));
        const equipped = value => expect.poll(() => get(gm, sword, 'system.equipped', true)).toBe(value);
        const row = item_row(sheet.locator('.tab.inventory'), 'Sword');
        await row.locator('.item-equip').click();
        await equipped(true);
        await open_tab(sheet, 'Combat');
        const action = sheet.locator('.tab.combat li.item').filter({ has: gm.getByText('Slash', { exact: true }) });
        await expect(action.locator('.item-equip')).not.toHaveClass(/unequipped/);
        await action.locator('.item-equip').click();
        await equipped(false);
        await expect(action.locator('.item-equip')).toHaveClass(/unequipped/);
    });
});
