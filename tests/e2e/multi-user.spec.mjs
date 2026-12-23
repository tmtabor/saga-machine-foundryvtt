/**
 * Several sessions at once: the same user in two tabs, players' permissions, and tokens with their own copy of an actor
 */
import { test, expect, second_tab, USERS } from '../support/fixtures.mjs';
import { begin_round, control, create_combat } from '../support/combat.mjs';
import { chat_cards, choose_from_menu, conditions, consequence, create_actor, create_items, create_scene, damage_card,
    enter, field, get, item_row, open_sheet, open_sidebar, open_status_menu, open_tab, settle, window_titled
    } from '../support/world.mjs';

const HEAVY = { name: 'Anvil', type: 'item', system: { load: true } };

test.describe('one user in two tabs', () => {
    test('adding a consequence gives one status', async ({ gm }) => {
        const other = await second_tab(gm);
        const alice = await create_actor(gm, { name: 'Alice' });
        await create_items(gm, alice, consequence('Stunned'));
        await settle(gm, other);
        for (const page of [gm, other])
            expect(await conditions(page, alice)).toEqual({ consequences: ['Stunned 1'], statuses: ['Stunned'] });

        const sheet = await open_sheet(other, alice);
        await open_tab(sheet, 'Combat');
        await item_row(sheet, 'Stunned').locator('.item-delete').click();
        await settle(other, gm);
        for (const page of [gm, other]) expect(await conditions(page, alice)).toEqual({ consequences: [], statuses: [] });
    });

    test('too heavy a load gives one Hindered', async ({ gm }) => {
        const other = await second_tab(gm);
        const alice = await create_actor(gm, { name: 'Alice', items: [HEAVY] });
        await settle(gm, other);
        expect(await conditions(gm, alice)).toEqual({ consequences: ['Hindered (Encumbered) 1'], statuses: ['Hindered'] });
    });

    test('only the tab that applied damage asks about it', async ({ gm, player }) => {
        const other = await second_tab(player);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, character: true });
        const label = await damage_card(gm, { damage: 3 });
        await open_sidebar(player, 'chat');
        await choose_from_menu(player, chat_cards(player, label), 'Apply Damage');
        await expect(window_titled(player, 'Describe Wound')).toBeVisible();
        await settle(player, other, gm);
        expect(await conditions(gm, alice)).toEqual({ consequences: ['Wound 3'], statuses: ['Wound'] });
        for (const page of [other, gm]) await expect(window_titled(page, 'Describe Wound')).toHaveCount(0);
    });

    test('only the tab that began the round asks about it', async ({ gm }) => {
        const other = await second_tab(gm);
        await create_combat([gm], { name: 'Alice', owner: USERS.PLAYER });
        await control(gm, 'startCombat');
        await expect(window_titled(gm, 'Begin New Round?')).toBeVisible();
        await settle(gm, other);
        await expect(window_titled(other, 'Begin New Round?')).toHaveCount(0);
        await begin_round(gm, 'Yes');
        await settle(gm, other);
        await expect(chat_cards(gm, 'Defenses This Round')).toHaveCount(1);
    });

    test.describe('on the canvas', () => {
        test.use({ canvas: true });

        test('only the tab that added a status asks for its subject', async ({ gm }) => {
            const other = await second_tab(gm);
            const alice = await create_actor(gm, { name: 'Alice' });
            const [token] = await create_scene([gm, other], [alice], { actorLink: true });
            const menu = await open_status_menu(gm, token);
            await menu.locator('[data-status-id="fear"]').click();
            const dialog = window_titled(gm, 'Specify Subject of Fear');
            await expect(dialog).toBeVisible();
            await settle(gm, other);
            await expect(window_titled(other, 'Specify Subject of Fear')).toHaveCount(0);
            await dialog.locator('[name=subject]').fill('Snakes');
            await dialog.getByRole('button', { name: 'OK' }).click();
            await expect.poll(() => conditions(other, alice)).toEqual({ consequences: ['Fear (Snakes) 1'], statuses: ['Fear'] });

            await menu.locator('[data-status-id="fear"]').click();
            await expect.poll(() => conditions(other, alice)).toEqual({ consequences: [], statuses: [] });
        });
    });
});

test.describe('players', () => {
    test("see their own changes on the GM's screen, and the reverse", async ({ gm, player }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        const [gm_sheet, player_sheet] = [await open_sheet(gm, alice), await open_sheet(player, alice)];
        await enter(field(player_sheet, 'Str'), 8);
        await expect(field(gm_sheet, 'Health')).toHaveValue('13');
        await enter(field(gm_sheet, 'End'), 7);
        await expect(field(player_sheet, 'Health')).toHaveValue('15');
    });

    test("cannot change someone else's character", async ({ gm, player }) => {
        const bob = await create_actor(gm, { name: 'Bob', ownership: { default: 1 }, stats: { strength: 9 } });
        const sheet = await open_sheet(player, bob);
        await expect(sheet.locator('.stat-input')).toHaveCount(0);
        await expect(sheet).not.toContainText('Health');
    });

    test('damage only their own characters', async ({ gm, player }) => {
        const bob = await create_actor(gm, { name: 'Bob', ownership: { default: 2 } });
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, character: true });
        const label = await damage_card(gm, { damage: 3 });
        await open_sidebar(player, 'chat');
        const sheet = await open_sheet(player, bob);
        await chat_cards(player, label).dragTo(sheet, { force: true });
        await settle(player, gm);
        expect((await conditions(gm, bob)).consequences).toEqual([]);
        expect((await conditions(gm, alice)).consequences).toEqual([]);
    });

    test('can push their luck, but not edit results', async ({ gm, player }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await player.evaluate(uuid => fromUuidSync(uuid).test({ stat: 'strength', tn: 10, chat: true }), alice);
        for (const [page, edits] of [[gm, true], [player, false]]) {
            await open_sidebar(page, 'chat');
            await chat_cards(page, 'Str-10').click({ button: 'right' });
            const menu = page.locator('#context-menu');
            await expect(menu).toContainText('Push Your Luck');
            await expect(menu.getByText('Edit Results')).toHaveCount(edits ? 1 : 0);
        }
    });
});

test.describe('tokens that are not linked', () => {
    test.use({ canvas: true });

    test('each have their own consequences', async ({ gm }) => {
        const goon = await create_actor(gm, { name: 'Goon' });
        const tokens = await create_scene([gm], [goon, goon], { actorLink: false });
        const [first, second] = await Promise.all(tokens.map(t => get(gm, t, 'actor.uuid')));

        const menu = await open_status_menu(gm, tokens[0]);
        await menu.locator('[data-status-id="stunned"]').click();
        await settle(gm);
        expect(await conditions(gm, first)).toEqual({ consequences: ['Stunned 1'], statuses: ['Stunned'] });

        await gm.evaluate(uuid => fromUuidSync(uuid).object.control(), tokens[1]);
        const label = await damage_card(gm, { damage: 10 });
        await open_sidebar(gm, 'chat');
        await choose_from_menu(gm, chat_cards(gm, label), 'Apply Damage');
        await settle(gm);
        expect(await conditions(gm, first)).toEqual({ consequences: ['Stunned 1'], statuses: ['Stunned'] });
        expect(await conditions(gm, second)).toEqual(
            { consequences: ['Dying 1', 'Grave Wound 10'], statuses: ['Dying', 'Grave Wound'] });
        expect(await conditions(gm, goon)).toEqual({ consequences: [], statuses: [] });

        const dialog = window_titled(gm, 'Describe Grave Wound');
        await dialog.getByRole('button', { name: 'OK' }).click();
        await expect(dialog).toHaveCount(0);
        await (await open_status_menu(gm, tokens[0])).locator('[data-status-id="stunned"]').click();
        await settle(gm);
        expect(await conditions(gm, first)).toEqual({ consequences: [], statuses: [] });
    });
});
