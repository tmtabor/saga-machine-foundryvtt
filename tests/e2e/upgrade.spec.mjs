/**
 * Opens a world that was saved by version 0.6.0 of the system, made by tests/support/make-old-world.mjs
 *
 * That version did not use @rank in math, added a second status for a consequence, and could not position combatants.
 */
import path from 'node:path';
import { begin_round, control, expect_order, expect_turn } from '../support/combat.mjs';
import { test as base, expect, open_session, unexpected_problems, USERS } from '../support/fixtures.mjs';
import { start_foundry, REPO } from '../support/server.mjs';
import { chat_cards, choose_from_menu, conditions, expect_all_dice_rolled, field, get, item_row, open_sheet, open_sidebar, open_tab, set_dice, settle,
    test_cards, update, window_titled } from '../support/world.mjs';

const WORLD = path.join(REPO, 'tests/fixtures/old-world');

const test = base.extend({
    /** Every test opens its own copy of the world */
    old: async ({ browser }, use) => {
        const server = await start_foundry({ world: WORLD });
        const sessions = [];
        try {
            await use(async (name, options) => {
                const session = await open_session(browser, server.url, name, options);
                sessions.push(session);
                return session.page;
            });
            expect(sessions.flatMap(session => unexpected_problems(session)),
                'There should be no unexpected errors in the browser console').toEqual([]);
        }
        finally {
            for (const { context } of sessions) await context.close();
            await server.stop();
        }
    }
});

/** The UUID of an actor in the world */
const actor = (page, name) => page.evaluate(name => game.actors.getName(name).uuid, name);

test('every document and sheet opens', async ({ old }) => {
    const gm = await old(USERS.GM);
    expect(await gm.evaluate(() => [game.actors, game.items, game.scenes, game.combats, game.messages, game.macros]
        .map(c => c.invalidDocumentIds.size))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await gm.evaluate(() => game.actors.map(a => a.name).sort())).toEqual(['Alice', 'Bob', 'Buried Chest', 'Goon', 'Skiff']);
    for (const name of ['Alice', 'Bob', 'Buried Chest', 'Goon', 'Skiff'])
        await expect((await open_sheet(gm, await actor(gm, name))).locator('[name=name]').first()).toHaveValue(name);
    for (const id of await gm.evaluate(() => game.actors.getName('Alice').items.map(i => i.id))) {
        const sheet = await gm.evaluateHandle(async id => {
            const { sheet } = game.actors.getName('Alice').items.get(id);
            await sheet.render({ force: true });
            return sheet.element;
        }, id);
        await expect(gm.locator(`#${await sheet.evaluate(e => CSS.escape(e.id))} [name=name]`)).not.toHaveValue('');
    }
});

test('a character keeps everything, with scores by the current rules', async ({ old }) => {
    const gm = await old(USERS.GM);
    const alice = await actor(gm, 'Alice');
    const sheet = await open_sheet(gm, alice);
    await expect(field(sheet, 'Str')).toHaveValue('6');
    await expect(field(sheet, 'Health')).toHaveValue('18');     // (6 + 6) + 50%
    await expect(field(sheet, 'Move')).toHaveValue('8');        // Median of 7, 6 and 5, + 2 ranks of Fleet of Foot
    await expect(field(sheet, 'Arm')).toHaveValue('3');
    await expect(sheet.getByText('Trade (Sailor)', { exact: true })).toBeVisible();
    await open_tab(sheet, 'Combat');
    await expect(sheet.locator('.tab.combat').getByText('Slash', { exact: true })).toBeVisible();
    await open_tab(sheet, 'Advancement');
    await expect(sheet.locator('.character-notes')).toContainText('Born at sea');

    // A custom score is kept
    await expect(field(await open_sheet(gm, await actor(gm, 'Bob')), 'Move')).toHaveValue('9');
});

test('containers', async ({ old }) => {
    const gm = await old(USERS.GM);
    const sheet = await open_sheet(gm, await actor(gm, 'Alice'));
    await open_tab(sheet, 'Inventory');
    const pack = sheet.locator('.item-group[data-name="Backpack"]');
    await expect(pack).toContainText('Backpack (3/10)');
    await item_row(pack, 'Rope').locator('.item-remove').click();
    await expect(pack).toContainText('Backpack (0/10)');
    await expect(item_row(sheet.locator('.item-group[data-name="Gear"]'), 'Rope')).toBeVisible();
});

test('consequences keep their subjects and wounds, and still match their statuses', async ({ old }) => {
    const gm = await old(USERS.GM);
    const alice = await actor(gm, 'Alice');
    const all = ['Fear (Spiders) 1', 'Grave Wound (ribs) 4', 'Wound (left arm) 2', 'Wound (nose) 1'];
    expect((await conditions(gm, alice)).consequences).toEqual(all);
    expect(new Set((await conditions(gm, alice)).statuses)).toEqual(new Set(['Fear', 'Grave Wound', 'Wound']));
    expect(await get(gm, alice, 'system.scores.health.value')).toBe(7);

    // Removing one of two wounds keeps the status, and removing the other does not
    const sheet = await open_sheet(gm, alice);
    await open_tab(sheet, 'Combat');
    await item_row(sheet, 'Wound (nose)').locator('.item-delete').click();
    await settle(gm);
    expect(await conditions(gm, alice)).toEqual({ consequences: all.slice(0, 3), statuses: ['Fear', 'Grave Wound', 'Wound'] });
    await item_row(sheet, 'Wound (left arm)').locator('.item-delete').click();
    await settle(gm);
    expect(await conditions(gm, alice)).toEqual({ consequences: all.slice(0, 2), statuses: ['Fear', 'Grave Wound'] });
});

test('a vehicle and a stash', async ({ old }) => {
    const gm = await old(USERS.GM);
    const skiff = await open_sheet(gm, await actor(gm, 'Skiff'));
    await expect(field(skiff, 'Health')).toHaveValue('30');
    await expect(field(skiff, 'Defense')).toHaveValue('10');
    await expect(field(skiff, 'Space')).toHaveValue('4');
    await expect(skiff.getByText('Loads 2')).toBeVisible();
    await expect(skiff.locator('.position:not(.prototype) .character-label')).toHaveText('Alice');
    await expect(skiff.locator('.position:not(.prototype) [name=position]')).toHaveValue('Captain');

    const chest = await open_sheet(gm, await actor(gm, 'Buried Chest'));
    await expect(chest.getByText('Total Wealth')).toHaveText('Total Wealth: 175');
    await expect(item_row(chest, 'Ruby')).toBeVisible();
});

test('a combat goes on from where it was', async ({ old }) => {
    const gm = await old(USERS.GM, { canvas: true });      // The tracker lists only the combats of the scene being viewed
    await gm.waitForFunction(() => canvas.ready);
    await open_sidebar(gm, 'combat');
    await expect_order(gm, ['Alice', 'Goon', 'Goon', 'Bob']);
    await expect(gm.locator('#combat .encounter-title')).toHaveText('Round 2');
    await expect(gm.locator('#combat li.combatant').nth(1)).toHaveClass(/active/);
    await control(gm, 'nextTurn');
    await expect(gm.locator('#combat li.combatant').nth(2)).toHaveClass(/active/);

    // Changing to a Fast turn goes to the end of that group
    await update(gm, await actor(gm, 'Bob'), { 'system.fast_turn': true });
    await expect_order(gm, ['Alice', 'Bob', 'Goon', 'Goon']);
    await control(gm, 'nextRound');
    await begin_round(gm, 'Yes');
    await expect_turn(gm, 3, 'Alice');
});

test('chat cards and macros from before still work', async ({ old }) => {
    const player = await old(USERS.PLAYER);
    const alice = await actor(player, 'Alice');
    await open_sidebar(player, 'chat');
    await set_dice(player, 2, 9);
    await choose_from_menu(player, test_cards(player, 'Str-10').first(), 'Push Your Luck');
    await expect.poll(() => get(player, alice, 'system.scores.luck.value')).toBe(4);
    await expect(test_cards(player, 'Str-10')).toHaveCount(2);
    await expect_all_dice_rolled(player);
    await expect(test_cards(player, 'Str-10').last()).toContainText('15');

    const gm = await old(USERS.GM);
    await gm.locator('#hotbar [data-slot="1"]').click();
    await set_dice(gm, 4);
    await window_titled(gm, 'Make Test').getByRole('button', { name: 'Make Test' }).click();
    await open_sidebar(gm, 'chat');
    await expect(test_cards(gm, 'Str-10').last()).toContainText('10');
});
