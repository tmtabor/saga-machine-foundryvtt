/**
 * The sheets for characters, stashes and vehicles
 */
import { test, expect, reload, USERS } from '../support/fixtures.mjs';
import { armor, chat_cards, create_actor, create_scene, edit_fields, enter, field, get, item_row, open_sheet, open_sidebar,
    open_tab, set_dice, settle, trait, window_titled, write_text } from '../support/world.mjs';

/** The smaller number under a score, such as "Starting 5" */
const secondary = (sheet, text) => sheet.locator('.score-secondary').filter({ hasText: text });

/** Create an actor and open its sheet */
async function open_actor(gm, data) {
    const uuid = await create_actor(gm, { name: 'Alice', ...data });
    return { uuid, sheet: await open_sheet(gm, uuid) };
}

/** Reload the page, and open the sheet again */
async function reopen(gm, uuid) {
    await reload(gm);
    return open_sheet(gm, uuid);
}

test.describe('character', () => {
    test('scores come from stats', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm);
        // Every one is different, so that using the wrong stat gives the wrong score
        for (const [stat, value] of Object.entries({ strength: 8, dexterity: 2, speed: 7, endurance: 3, intelligence: 9,
            perception: 4, charisma: 1, determination: 6 }))
            await edit_fields(gm, sheet, uuid, { [`system.stats.${stat}.value`]: value });
        await expect(field(sheet, 'Def')).toHaveValue('4');        // Median of Dexterity, Speed and Perception
        await expect(field(sheet, 'Will')).toHaveValue('6');       // Median of Intelligence, Charisma and Determination
        await expect(field(sheet, 'Move')).toHaveValue('6');       // Median of Speed, Endurance and Determination
        await expect(field(sheet, 'Health')).toHaveValue('11');    // Strength + Endurance
        await expect(field(sheet, 'Arm')).toHaveValue('0');
        await open_tab(sheet, 'Inventory');                         // Median of Strength, Dexterity and Endurance
        await expect(secondary(sheet, 'Encumbrance')).toHaveText('Encumbrance 0 / 3');
    });

    test('changes are saved', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm);
        await edit_fields(gm, sheet, uuid, { 'system.stats.strength.value': 8, 'system.scores.luck.value': 3 });
        await open_tab(sheet, 'Inventory');
        await edit_fields(gm, sheet, uuid, { 'system.wealth.lifestyle': 'Wealthy', 'system.wealth.money': 250 });
        await open_tab(sheet, 'Combat');
        await edit_fields(gm, sheet, uuid, { 'system.fast_turn': true });
        await open_tab(sheet, 'Advancement');
        await edit_fields(gm, sheet, uuid, { 'system.experiences.total': 40 });
        await write_text(sheet, 'system.notes', 'Born at sea');
        await edit_fields(gm, sheet, uuid, { name: 'Alicia' });

        const again = await reopen(gm, uuid);
        await expect(again.locator('[name=name]')).toHaveValue('Alicia');
        await expect(field(again, 'Str')).toHaveValue('8');
        await expect(field(again, 'Luck')).toHaveValue('3');
        await expect(again.locator('[name="system.wealth.lifestyle"]')).toHaveValue('Wealthy');
        await expect(again.locator('[name="system.wealth.money"]')).toHaveValue('250');
        await expect(again.locator('[name="system.fast_turn"]')).toBeChecked();
        await expect(again.locator('[name="system.experiences.total"]')).toHaveValue('40');
        await open_tab(again, 'Advancement');
        await expect(again.locator('.character-notes')).toContainText('Born at sea');
    });

    test('items can be added on every tab, and deleted', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm);
        const add = async (tab, type) => {
            await open_tab(sheet, tab);
            await sheet.locator(`.item-create[data-type="${type}"]`).first().click();
            await expect(item_row(sheet, `New ${type}`)).toBeVisible();
        };
        await add('Basics', 'skill');
        await add('Combat', 'action');
        await add('Combat', 'consequence');
        await add('Inventory', 'item');
        await sheet.locator('.sheet-tabs').getByText('Advancement').click();
        await sheet.locator('.item-create[data-type="ambition"]').click();
        await expect(sheet.locator('.ambitions-list')).toContainText('New ambition');
        await sheet.locator('.origins-add').click();
        await gm.locator('#context-menu').getByText('Origin', { exact: true }).click();
        await expect(sheet.locator('.origins')).toContainText('New Origin');
        await sheet.locator('.origins-add').click();
        await gm.locator('#context-menu').getByText('Path', { exact: true }).click();
        await expect(sheet.locator('.origins')).toContainText('New Path');
        const types = () => gm.evaluate(uuid => fromUuidSync(uuid).items.map(i => i.type).sort(), uuid);
        expect(await types()).toEqual(['action', 'ambition', 'consequence', 'item', 'origin', 'path', 'skill']);

        await open_tab(sheet, 'Basics');
        await item_row(sheet, 'New skill').locator('.item-delete').click();
        await expect.poll(types).not.toContain('skill');
        await open_tab(sheet, 'Combat');
        await item_row(sheet, 'New action').locator('.action-delete').click();
        await expect.poll(types).not.toContain('action');
    });

    test('experiences are counted', async ({ gm }) => {
        // Each stat of 5 costs 15, one of 6 costs 21, and the first 100 are free. A skill of 3 costs 1 + 2 + 3, less 1 for its free rank.
        const { sheet } = await open_actor(gm, { stats: { strength: 6 }, system: { experiences: { total: 60 } }, items: [
            { name: 'Language', type: 'skill', system: { rank: 3, free_ranks: 1 } }, trait('Tough', {}, { rank: 2, cost: 4 })] });
        await open_tab(sheet, 'Advancement');
        await expect(sheet.locator('[name="system.experiences.spent"]')).toHaveValue('39');
        await expect(sheet.locator('[name="system.experiences.unspent"]')).toHaveValue('21');
        await expect(sheet.locator('[name="system.experiences.level"]')).toHaveValue('Mundane');
    });

    test('clicking a score tests it, and clicking the number under it changes that', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm, { system: { scores: { defense: { tn: 10 } } } });
        const tn = sheet.locator('[name="system.scores.defense.tn"]');
        await tn.click();
        await expect(tn).toHaveText('TN 11');
        await tn.click({ button: 'right' });
        await expect(tn).toHaveText('TN 10');
        await tn.click({ button: 'right' });
        await expect(tn).toHaveText('TN 9');
        expect(await get(gm, uuid, 'system.scores.defense.tn', true)).toBe(9);
        await expect(window_titled(gm, 'Make Test')).toHaveCount(0);

        await sheet.locator('label').getByText('Def', { exact: true }).click();
        await expect(window_titled(gm, 'Make Test').locator('[name=score]')).toHaveValue('defense');
    });

    test('starting Luck is changed by clicking, not counting traits, and is never below 0', async ({ gm }) => {
        const lucky = trait('Lucky', { 'scores.luck': 'modifier=1*@rank' }, { rank: 2 });
        const { uuid, sheet } = await open_actor(gm, { items: [lucky], system: { scores: { luck: { max: 1 } } } });
        const starting = secondary(sheet, 'Starting');
        await expect(starting).toHaveText('Starting 3');
        await starting.click();
        await expect(starting).toHaveText('Starting 4');
        expect(await get(gm, uuid, 'system.scores.luck.max', true)).toBe(2);
        for (const expected of [3, 2]) {
            await starting.click({ button: 'right' });
            await expect(starting).toHaveText(`Starting ${expected}`);
        }
        await starting.click({ button: 'right' });
        await settle(gm);
        await expect(starting).toHaveText('Starting 2');
        expect(await get(gm, uuid, 'system.scores.luck.max', true)).toBe(0);
    });

    test('right-clicking a score switches to a custom value and back', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm);
        const move = field(sheet, 'Move');
        // While it is disabled the click goes to the box behind it, so don't wait for the input itself to receive it
        const toggle = sheet => field(sheet, 'Move').click({ button: 'right', force: true });
        await expect(move).toBeDisabled();
        await toggle(sheet);
        await expect(move).toBeEnabled();
        // The field can be used right away, but the sheet is drawn again once this is saved
        await expect.poll(() => get(gm, uuid, 'system.scores.move.custom', true)).toBe(true);
        await settle(gm);
        await edit_fields(gm, sheet, uuid, { 'system.scores.move.value': 9, 'system.stats.speed.value': 8,
            'system.stats.endurance.value': 8 });
        await expect(field(sheet, 'Health')).toHaveValue('13');
        await expect(move, 'Not affected by stats').toHaveValue('9');

        const again = await reopen(gm, uuid);
        await expect(field(again, 'Move')).toHaveValue('9');
        await expect(field(again, 'Move')).toBeEnabled();
        await toggle(again);
        await expect(field(again, 'Move')).toHaveValue('8');
        await expect(field(again, 'Move')).toBeDisabled();
    });

    test('Parry and Dodge change the Defense TN, and back', async ({ gm }) => {
        const sword = { name: 'Sword', type: 'item', system: { group: 'Weapons', equipped: true, properties: ['Parry 2'] } };
        const { sheet } = await open_actor(gm, { items: [sword], system: { scores: { defense: { tn: 8 } } } });
        const tn = sheet.locator('[name="system.scores.defense.tn"]');
        await open_tab(sheet, 'Combat');
        await sheet.locator('.parry-toggle').click();
        await expect(tn).toHaveText('TN 10');
        await sheet.locator('.parry-toggle').click();
        await expect(tn).toHaveText('TN 8');

        // A Dodge replaces the TN if it is better: 5 + 7
        await sheet.locator('.dodge-toggle').click();
        await set_dice(gm, 7);
        await window_titled(gm, 'Make Test').getByRole('button', { name: 'Make Test' }).click();
        await expect(tn).toHaveText('TN 12');
        await sheet.locator('.dodge-toggle').click();
        await expect(tn).toHaveText('TN 8');
    });

    test('an NPC has its own sheet', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm, { items: [trait('Brave', {}, { ranked: false, description: 'Not afraid' })] });
        await sheet.locator('.npc-switch').click();
        await expect.poll(() => get(gm, uuid, 'system.npc', true)).toBe(true);
        await expect(sheet.locator('.sheet-tabs').getByText('Notes')).toBeVisible();
        await expect(sheet.locator('.sheet-tabs').getByText('Advancement')).toHaveCount(0);
        await sheet.getByText('Brave', { exact: true }).click();
        await expect(sheet.getByText('Not afraid')).toBeVisible();
        await sheet.getByText('Brave', { exact: true }).click({ button: 'right' });
        await expect(window_titled(gm, 'Brave')).toBeVisible();
    });
});

test.describe('stash', () => {
    test('changes are saved', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm, { name: 'Loot', type: 'stash' });
        await edit_fields(gm, sheet, uuid, { 'system.type': 'Merchant', 'system.wealth.money': 75 });
        await sheet.locator('.item-create').first().click();
        await expect(item_row(sheet, 'New item')).toBeVisible();
        await enter(item_row(sheet, 'New item').locator('[data-name="system.quantity"]'), 4);
        await settle(gm);
        await enter(item_row(sheet, 'New item').locator('[data-name="system.cost"]'), 10);
        await expect(sheet.getByText('Total Wealth')).toHaveText('Total Wealth: 115');
        await open_tab(sheet, 'Description');
        await write_text(sheet, 'system.notes', 'Under the floor');

        const again = await reopen(gm, uuid);
        await expect(again.locator('[name="system.type"]')).toHaveValue('Merchant');
        await expect(again.locator('[name="system.wealth.money"]')).toHaveValue('75');
        await expect(item_row(again, 'New item').locator('[data-name="system.quantity"]')).toHaveValue('4');
        await expect(again.getByText('Total Wealth')).toHaveText('Total Wealth: 115');
        await open_tab(again, 'Description');
        await expect(again).toContainText('Under the floor');
    });

    test.describe('on the canvas', () => {
        test.use({ canvas: true });

        test('money is shared between the selected characters', async ({ gm }) => {
            const characters = [];
            for (const name of ['Alice', 'Bob', 'Cat'])
                characters.push(await create_actor(gm, { name, system: { wealth: { money: 5 } } }));
            const tokens = await create_scene([gm], characters, { actorLink: true });
            const { uuid, sheet } = await open_actor(gm, { name: 'Loot', type: 'stash', system: { wealth: { money: 100 } } });
            await gm.evaluate(uuids => uuids.forEach(uuid => fromUuidSync(uuid).object.control({ releaseOthers: false })), tokens);
            await sheet.locator('.distribute-money').click();
            await expect.poll(() => get(gm, uuid, 'system.wealth.money')).toBe(1);
            await settle(gm);
            for (const character of characters) expect(await get(gm, character, 'system.wealth.money')).toBe(38);
            await open_sidebar(gm, 'chat');
            await expect(chat_cards(gm, 'each distributed from')).toContainText('33');
        });
    });
});

test.describe('vehicle', () => {
    test('scores come from its size, handling and armor', async ({ gm }) => {
        const { sheet } = await open_actor(gm, { name: 'Truck', type: 'vehicle', items: [armor('Plating', 'Armor 6')] });
        await expect(field(sheet, 'Defense')).toHaveValue('10');
        await expect(field(sheet, 'Health')).toHaveValue('15');
        await expect(field(sheet, 'Armor')).toHaveValue('6');
        const handling = sheet.locator('[name="system.scores.handling.label"]');
        await handling.selectOption('++');
        await expect(field(sheet, 'Defense')).toHaveValue('12');
        await handling.selectOption('-');
        await expect(field(sheet, 'Defense')).toHaveValue('9');
    });

    test('size changes Health and Defense', async ({ gm }) => {
        const { sheet } = await open_actor(gm, { name: 'Truck', type: 'vehicle', system: { scores: { size: { value: 2 } } } });
        await expect(field(sheet, 'Defense')).toHaveValue('8');
        await expect(field(sheet, 'Health')).toHaveValue('60');
    });

    test('changes are saved', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm, { name: 'Truck', type: 'vehicle' });
        await edit_fields(gm, sheet, uuid, { 'system.scores.crew.crewmen': 2, 'system.scores.crew.passengers': 6,
            'system.scores.crew.value': 4, 'system.scores.handling.label': '+' });
        await open_tab(sheet, 'Cargo');
        await sheet.locator('.item-create[data-type="item"]').first().click();
        await expect(item_row(sheet, 'New item')).toBeVisible();
        await open_tab(sheet, 'Description');
        await write_text(sheet, 'system.notes', 'Rusty');

        const again = await reopen(gm, uuid);
        await expect(again.locator('[name="system.scores.crew.crewmen"]')).toHaveValue('2');
        await expect(again.locator('[name="system.scores.crew.passengers"]')).toHaveValue('6');
        await expect(again.locator('[name="system.scores.crew.value"]')).toHaveValue('4');
        await expect(field(again, 'Defense')).toHaveValue('11');
        await open_tab(again, 'Cargo');
        await expect(item_row(again, 'New item')).toBeVisible();
        await open_tab(again, 'Description');
        await expect(again).toContainText('Rusty');
    });

    test('crew are dragged to positions', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await open_sidebar(gm, 'actors');
        const { uuid, sheet } = await open_actor(gm, { name: 'Truck', type: 'vehicle' });
        await sheet.locator('.lock-toggle').click();
        await sheet.locator('.position-create').click();
        const position = sheet.locator('.position:not(.prototype)');
        await expect(position).toHaveCount(1);
        await settle(gm);
        if (await sheet.locator('.lock-toggle.locked').count()) await sheet.locator('.lock-toggle').click();
        await position.locator('[name=position]').selectOption('Gunner');
        await expect.poll(() => get(gm, uuid, 'system.scores.crew.positions.0.position')).toBe('Gunner');

        const id = await get(gm, alice, 'id');
        await gm.locator(`#actors [data-entry-id="${id}"]`).dragTo(position);
        await expect(position.locator('.character-label')).toHaveText('Alice');

        const again = await reopen(gm, uuid);
        const saved = again.locator('.position:not(.prototype)');
        await expect(saved.locator('.character-label')).toHaveText('Alice');
        await expect(saved.locator('[name=position]')).toHaveValue('Gunner');
        await saved.locator('img.crewman').click();
        await expect(window_titled(gm, 'Alice')).toBeVisible();
    });

    test('positions can only be changed while unlocked', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm, { name: 'Truck', type: 'vehicle',
            system: { scores: { crew: { positions: [{ position: 'Medic', character: '' }] } } } });
        const position = sheet.locator('.position [name=position]');
        await expect(position).toBeDisabled();
        await expect(sheet.locator('.position-create')).toBeHidden();
        await expect(sheet.locator('.position .rollable')).toHaveCount(2);

        // Stays unlocked after a change
        await sheet.locator('.lock-toggle').click();
        await position.selectOption('Captain');
        await expect.poll(() => get(gm, uuid, 'system.scores.crew.positions.0.position')).toBe('Captain');
        await settle(gm);
        await expect(position).toBeEnabled();
        await sheet.locator('.position-delete').click();
        await expect.poll(() => get(gm, uuid, 'system.scores.crew.positions.length')).toBe(0);
        await sheet.locator('.lock-toggle').click();
        await expect(sheet.locator('.position-create')).toBeHidden();
    });
});

test.describe('every sheet', () => {
    test('clicking a name shows and hides the description', async ({ gm }) => {
        const items = ['Brave', 'Calm'].map(name => trait(name, {}, { ranked: false, description: `<p>About ${name}</p>` }));
        const { sheet } = await open_actor(gm, { items });
        await item_row(sheet, 'Brave').locator('.expandable').click();
        await expect(sheet.getByText('About Brave')).toBeVisible();
        await item_row(sheet, 'Brave').locator('.expandable').click();
        await expect(sheet.getByText('About Brave')).toBeHidden();

        // NPC sheets show one at a time
        const npc = await open_actor(gm, { name: 'Goon', system: { npc: true }, items });
        await npc.sheet.locator('.expandable', { hasText: 'Brave' }).click();
        await expect(npc.sheet.getByText('About Brave')).toBeVisible();
        await npc.sheet.locator('.expandable', { hasText: 'Calm' }).click();
        await expect(npc.sheet.getByText('About Calm')).toBeVisible();
        await expect(npc.sheet.getByText('About Brave')).toBeHidden();
    });

    test('a folder of items can be dropped on it', async ({ gm }) => {
        await gm.evaluate(async () => {
            const folder = await Folder.create({ name: 'Gear', type: 'Item' });
            await Item.create([{ name: 'Rope', type: 'item', folder: folder.id }, { name: 'Lamp', type: 'item', folder: folder.id }]);
        });
        await open_sidebar(gm, 'items');
        const { sheet } = await open_actor(gm, {});
        await gm.locator('#items .folder-header', { hasText: 'Gear' }).dragTo(sheet.locator('.sheet-body'));
        await open_tab(sheet, 'Inventory');
        await expect(item_row(sheet, 'Rope')).toBeVisible();
        await expect(item_row(sheet, 'Lamp')).toBeVisible();
    });

    test('values set by an active effect are not saved as if they were entered', async ({ gm }) => {
        const { uuid, sheet } = await open_actor(gm, { system: { wealth: { money: 10 } } });
        await gm.evaluate(uuid => fromUuidSync(uuid).createEmbeddedDocuments('ActiveEffect',
            [{ name: 'Rich', changes: [{ key: 'system.wealth.money', mode: 5, value: '500' }] }]), uuid);
        await expect.poll(() => get(gm, uuid, 'system.wealth.money')).toBe(500);
        await settle(gm);
        await open_tab(sheet, 'Advancement');
        await edit_fields(gm, sheet, uuid, { 'system.experiences.total': 7 });
        expect(await get(gm, uuid, 'system.wealth.money', true)).toBe(10);
    });

    test('someone who may only look at it cannot change it', async ({ gm, player }) => {
        const uuid = await create_actor(gm, { ownership: { default: 2 }, items: [trait('Brave', {}, { ranked: false })] });
        await settle(gm, player);
        const sheet = await open_sheet(player, uuid);
        await expect(item_row(sheet, 'Brave')).toBeVisible();
        await expect(sheet.locator('[name=name]')).toBeDisabled();
        await sheet.locator('.item-delete').first().click();
        await sheet.locator('.item-create').first().click();
        await settle(gm, player);
        expect(await get(gm, uuid, 'items.size')).toBe(1);
    });
});
