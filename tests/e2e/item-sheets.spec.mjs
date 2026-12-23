/**
 * The sheets for each type of item
 */
import { test, expect, reload } from '../support/fixtures.mjs';
import { close_window, create_actor, create_items, edit_fields, enter, get, open_sheet, open_tab, settle, window_titled,
    write_text } from '../support/world.mjs';

/** What can be edited on each type's sheet, by tab */
const TYPES = {
    ambition: { fields: { '': { 'system.type': 'Short-term' } }, description: 'Description' },
    consequence: { fields: { '': { 'system.rank': 3, 'system.specialized': true, 'system.specialization': 'left arm' } },
        description: 'Description' },
    item: { fields: { '': { 'system.quantity': 3, 'system.group': 'Weapons' }, Basics: { 'system.tl': 2,
        'system.availability': 'rare', 'system.cost': 50, 'system.carried': false, 'system.equipped': true, 'system.uses': 6,
        'system.load': true } }, description: 'Description' },
    origin: { fields: { '': { 'system.cost': 4 }, Basics: { 'system.stats': 'Strength 6' } }, description: 'Description' },
    path: { fields: { Basics: { 'system.stats': 'Speed 6' } }, description: 'Description' },
    skill: { fields: { '': { 'system.group': 'Powers' }, Basics: { 'system.specialized': true, 'system.specialization': 'Wolf',
        'system.rank': 4, 'system.default': 'charisma', 'system.free_ranks': 1 } }, description: 'Description' },
    trait: { fields: { '': { 'system.cost': 5, 'system.group': 'Augmentations' }, Basics: { 'system.specialized': true,
        'system.specialization': 'Wolf', 'system.ranked': true, 'system.rank': 2 } }, description: 'Description' }
};

for (const [type, { fields, description }] of Object.entries(TYPES))
    test(`${type}: changes are saved`, async ({ gm }) => {
        const [uuid] = await create_items(gm, null, { name: 'Thing', type });
        const sheet = await open_sheet(gm, uuid);
        for (const [tab, values] of Object.entries(fields)) {
            if (tab) await open_tab(sheet, tab);
            await edit_fields(gm, sheet, uuid, values);
        }
        await open_tab(sheet, description);
        await write_text(sheet, 'system.description', 'Good to have');
        await edit_fields(gm, sheet, uuid, { name: 'Special Thing' });

        await reload(gm);
        const again = await open_sheet(gm, uuid);
        await expect(again.locator('[name=name]')).toHaveValue('Special Thing');
        for (const [name, value] of Object.entries(Object.assign({}, ...Object.values(fields)))) {
            const input = again.locator(`[name="${name}"]`).first();
            if (typeof value === 'boolean') await expect(input, name).toBeChecked({ checked: value });
            else await expect(input, name).toHaveValue(String(value));
        }
        await open_tab(again, description);
        await expect(again.locator('.editor')).toContainText('Good to have');
    });

/** The box that holds the tags of an action's modifiers or properties */
const tags = (sheet, name) => sheet.locator(`.tagify:has(+ [name="system.${name}"])`);

/** Add tags, waiting for each to be saved, since the sheet is then drawn again */
async function add_tags(page, sheet, uuid, name, ...values) {
    for (const [i, value] of values.entries()) {
        await tags(sheet, name).locator('.tagify__input').click();
        await page.keyboard.type(value);
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await get(page, uuid, `system.${name}`, true)).length).toBe(i + 1);
        await settle(page);
    }
}

/** The effects listed on an action's sheet */
const effects = sheet => sheet.locator('.action-effect:not(.prototype)');

test('action: changes are saved', async ({ gm }) => {
    const alice = await create_actor(gm, { name: 'Alice' });
    const [uuid] = await create_items(gm, alice, { name: 'Slash', type: 'action' });
    const sheet = await open_sheet(gm, uuid);
    await edit_fields(gm, sheet, uuid, { 'system.group': 'Attacks', 'system.stat': 'dexterity', 'system.skill': 'Melee',
        'system.tn': 'Defense', 'system.attack_option': true });
    await add_tags(gm, sheet, uuid, 'modifiers', 'Aim +', '2');
    await add_tags(gm, sheet, uuid, 'properties', 'Pierce 2');
    await expect.poll(() => get(gm, uuid, 'system.modifiers', true)).toEqual(['Aim ⊕', '2']);
    await expect.poll(() => get(gm, uuid, 'system.properties', true)).toEqual(['Pierce 2']);
    await open_tab(sheet, 'Description');
    await write_text(sheet, 'system.description', 'A wide swing');

    await reload(gm);
    const again = await open_sheet(gm, uuid);
    await expect(again.locator('[name="system.group"]')).toHaveValue('Attacks');
    await expect(again.locator('select.stat')).toHaveValue('dexterity');
    await expect(again.locator('[name="system.skill"]')).toHaveValue('Melee');
    await expect(again.locator('[name="system.tn"]')).toHaveValue('Defense');
    await expect(again.locator('[name="system.attack_option"]')).toBeChecked();
    await expect(tags(again, 'modifiers').locator('.tagify__tag')).toHaveText(['Aim ⊕', '2']);
    await expect(tags(again, 'properties').locator('.tagify__tag')).toHaveText(['Pierce 2']);
    await open_tab(again, 'Description');
    await expect(again).toContainText('A wide swing');

    // Changing something else keeps them, and they can be removed. The tags take 0.1 seconds to be ready to save after the
    // sheet is drawn. Before that they would be saved as text, which has the same effect but isn't what is expected here.
    await expect(again.locator('[name="system.modifiers"]')).toHaveValue(/^\[/);
    await edit_fields(gm, again, uuid, { name: 'Slash Twice' });
    expect(await get(gm, uuid, 'system.modifiers', true)).toEqual(['Aim ⊕', '2']);
    await open_tab(again, 'Basics');
    await tags(again, 'modifiers').locator('.tagify__tag').first().locator('.tagify__tag__removeBtn').click();
    await expect.poll(() => get(gm, uuid, 'system.modifiers', true)).toEqual(['2']);
});

test('action: a stat and a score replace each other', async ({ gm }) => {
    const alice = await create_actor(gm, { name: 'Alice' });
    const [uuid] = await create_items(gm, alice, { name: 'Resist', type: 'action' });
    const sheet = await open_sheet(gm, uuid);
    await sheet.locator('select.score').selectOption('willpower');
    await expect.poll(() => get(gm, uuid, 'system.stat', true)).toBe('willpower');
    await settle(gm);
    await sheet.locator('select.stat').selectOption('speed');
    await expect.poll(() => get(gm, uuid, 'system.stat', true)).toBe('speed');
});

test('action: effects', async ({ gm }) => {
    const alice = await create_actor(gm, { name: 'Alice' });
    const [uuid] = await create_items(gm, alice, { name: 'Slash', type: 'action' });
    const sheet = await open_sheet(gm, uuid);
    const saved = () => get(gm, uuid, 'system.action_effects', true);
    const row = effects(sheet);

    await sheet.locator('.action-row .item-create').click();
    await expect(row).toHaveCount(1);
    await enter(row.locator('[name=damage_value]'), 4);
    await expect.poll(saved).toMatchObject([{ type: 'damage', value: '4', damage_type: 'burn', when: 'success', target: 'target' }]);
    await settle(gm);
    await row.locator('[name=damage_type]').selectOption('cut');
    await expect.poll(saved).toMatchObject([{ type: 'damage', value: '4', damage_type: 'cut' }]);
    await settle(gm);

    // Change it to a consequence
    await row.locator('[name=effect_type]').selectOption('consequence');
    await settle(gm);
    await enter(row.locator('[name=consequence_name]'), 'Stunned');
    await expect.poll(saved).toMatchObject([{ type: 'consequence', name: 'Stunned' }]);
    await settle(gm);
    await row.locator('[name=effect_when]').selectOption('failure');
    await settle(gm);
    await row.locator('[name=effect_target]').selectOption('self');
    await expect.poll(saved).toMatchObject([{ type: 'consequence', name: 'Stunned', when: 'failure', target: 'self' }]);

    await reload(gm);
    const again = await open_sheet(gm, uuid);
    await expect(effects(again).locator('[name=effect_type]')).toHaveValue('consequence');
    await expect(effects(again).locator('[name=consequence_name]')).toHaveValue('Stunned');
    await expect(effects(again).locator('[name=damage_value]')).toBeHidden();
    await effects(again).locator('.item-delete').click();
    await expect.poll(saved).toEqual([]);
});

test('actions can be added to an item, edited and deleted', async ({ gm }) => {
    const alice = await create_actor(gm, { name: 'Alice' });
    const [uuid] = await create_items(gm, alice, { name: 'Sword', type: 'item',
        system: { group: 'Weapons', properties: ['Parry 1'] } });
    const sheet = await open_sheet(gm, uuid);
    await open_tab(sheet, 'Actions');
    await sheet.locator('.actions .item-create').click();
    const action = sheet.locator('.item.action');
    await expect(action).toHaveText(/Sword/);
    expect(await get(gm, uuid, 'system.actions.0', true)).toMatchObject({ name: 'Sword', type: 'action',
        system: { group: 'Attacks', properties: ['Parry 1'] } });

    await action.locator('.action-edit').click();
    const editor = gm.locator('.window-app, .application').filter({ has: gm.locator('[name="system.attack_option"]') });
    await enter(editor.locator('[name="system.skill"]'), 'Melee');
    await expect.poll(() => get(gm, uuid, 'system.actions.0.system.skill', true)).toBe('Melee');
    await settle(gm);
    await enter(editor.locator('[name=name]'), 'Slash');
    await expect.poll(() => get(gm, uuid, 'system.actions.0.name', true)).toBe('Slash');
    await expect(action).toHaveText(/Slash/);
    expect(await get(gm, uuid, 'system.actions.0.system.skill', true)).toBe('Melee');
    await close_window(editor);

    await reload(gm);
    const again = await open_sheet(gm, uuid);
    await open_tab(again, 'Actions');
    await expect(again.locator('.item.action')).toHaveText(/Slash/);
    await again.locator('.item.action .action-delete').click();
    await expect.poll(() => get(gm, uuid, 'system.actions', true)).toEqual([]);
});

test('an action added to a skill uses that skill', async ({ gm }) => {
    const [uuid] = await create_items(gm, null, { name: 'Alternate Form', type: 'skill',
        system: { group: 'Powers', default: 'charisma', specialized: true, specialization: 'Wolf' } });
    const sheet = await open_sheet(gm, uuid);
    await open_tab(sheet, 'Actions');
    await sheet.locator('.actions .item-create').click();
    await expect.poll(() => get(gm, uuid, 'system.actions.0.system', true)).toMatchObject({ group: 'Powers', stat: 'charisma',
        skill: 'Alternate Form (Wolf)' });
});

for (const type of ['item', 'trait'])
    test(`${type}: a list separated by commas`, async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice' });
        const [uuid] = await create_items(gm, alice, { name: 'Thing', type });
        const sheet = await open_sheet(gm, uuid);
        const name = type === 'item' ? 'system.properties' : 'system.requirements';
        await enter(sheet.locator(`[name="${name}"]`), 'Armor 3, Worn');
        await settle(gm);
        await reload(gm);
        const value = await get(gm, uuid, name);
        expect(Array.isArray(value) ? value : value.split(',').map(p => p.trim())).toEqual(['Armor 3', 'Worn']);
    });

test('properties are used once they are saved', async ({ gm }) => {
    const alice = await create_actor(gm, { name: 'Alice' });
    const [uuid] = await create_items(gm, alice, { name: 'Vest', type: 'item', system: { group: 'Armors', equipped: true } });
    const sheet = await open_sheet(gm, uuid);
    await enter(sheet.locator('[name="system.properties"]'), 'Armor 3, Worn');
    await expect.poll(() => get(gm, alice, 'system.scores.armor.value')).toBe(3);
    expect(await get(gm, uuid, 'system.encumbrance')).toBe(0);
});

for (const type of ['trait', 'consequence'])
    test(`${type}: active effects`, async ({ gm }) => {
        const [uuid] = await create_items(gm, null, { name: 'Thing', type });
        const sheet = await open_sheet(gm, uuid);
        await open_tab(sheet, 'Effects');
        await sheet.locator('.effect-create').click();
        const effect = sheet.locator('.item.effect');
        await expect(effect).toContainText('New Effect');
        const disabled = () => gm.evaluate(uuid => fromUuidSync(uuid).effects.contents[0]?.disabled, uuid);
        await effect.locator('.effect-toggle').click();
        await expect.poll(disabled).toBe(true);
        await expect(effect.locator('.effect-toggle')).toHaveAttribute('title', 'Effect Disabled');
        await effect.locator('.effect-toggle').click();
        await expect.poll(disabled).toBe(false);
        await settle(gm);
        await effect.locator('.effect-edit').click();
        const editor = window_titled(gm, 'New Effect');
        await expect(editor).toBeVisible();
        await close_window(editor);
        await effect.locator('.effect-delete').click();
        await expect.poll(disabled).toBeUndefined();
    });

for (const type of ['origin', 'path'])
    test(`${type}: what it provides links to items in the world`, async ({ gm }) => {
        const [melee] = await create_items(gm, null, { name: 'Melee', type: 'skill' });
        const [uuid] = await create_items(gm, null, { name: 'Soldier', type,
            system: { skills: 'Melee (Swords) 2, Tactics 1', traits: '', equipment: '' } });
        const sheet = await open_sheet(gm, uuid);
        const found = sheet.locator('.content-link:not(.broken)');
        await expect(found).toHaveText('Melee (Swords) 2');
        await expect(found).toHaveAttribute('data-uuid', melee);
        await expect(sheet.locator('.content-link.broken')).toHaveText('Tactics 1');

        // Right-click to edit the list
        const skills = sheet.locator('[name="system.skills"]');
        await expect(skills).toBeHidden();
        const list = sheet.locator('.items-provided').filter({ has: gm.locator('.content-link') });
        const { width } = await list.boundingBox();
        await list.click({ button: 'right', position: { x: width - 5, y: 5 } });      // Beside the links
        await expect(skills).toBeVisible();
        await enter(skills, 'Tactics 1');
        await expect.poll(() => get(gm, uuid, 'system.skills', true)).toBe('Tactics 1');
        await expect(found).toHaveCount(0);
    });
