/**
 * The combat tracker: marking turns as complete, and changing the order by dragging
 */
import { test, expect, reload, USERS } from '../support/fixtures.mjs';
import { begin_round, combatant, control, create_combat, expect_order, expect_turn, start } from '../support/combat.mjs';
import { choose_from_menu, open_sidebar, settle } from '../support/world.mjs';

const owner = USERS.PLAYER;
const COMPLETE = 'Mark Turn Complete';
const INCOMPLETE = 'Mark Turn Incomplete';
const npc = name => ({ name });

/** Check which combatants are shown as complete */
async function expect_complete(pages, ...names) {
    for (const page of pages) {
        await expect(page.locator('#combat li.combatant.turn-complete .name')).toHaveText(names);
        await expect(page.locator('#combat .turn-complete-icon')).toHaveCount(names.length);
    }
}

/** The entries in the menu opened by right-clicking a combatant */
async function menu(page, name) {
    await combatant(page, name).click({ button: 'right' });
    await settle(page);
    const entries = await page.locator('#context-menu .context-item').allTextContents();
    if (entries.length) {
        await page.keyboard.press('Escape');
        await expect(page.locator('#context-menu')).toHaveCount(0);
    }
    return entries.map(e => e.trim());
}

/** Drag a combatant onto the top or bottom half of another */
async function drag(page, name, target, half, id) {
    const row = combatant(page, target, id);
    const { width, height } = await row.boundingBox();
    await combatant(page, name, id).dragTo(row,
        { targetPosition: { x: width / 2, y: half === 'top' ? 3 : height - 3 } });
    await settle(page);
}

test.describe('turn complete', () => {
    test('is shown to everyone until the next round', async ({ gm, player }) => {
        await create_combat([gm, player], { name: 'Alice', owner }, { name: 'Bob', owner: USERS.PLAYER_2 }, npc('Goon'));
        await start(gm);
        await choose_from_menu(gm, combatant(gm, 'Goon'), COMPLETE);
        await expect_complete([gm, player], 'Goon');
        await choose_from_menu(player, combatant(player, 'Alice'), COMPLETE);
        await expect_complete([gm, player], 'Goon', 'Alice');
        // It is separate from whose turn it is
        await expect_turn(gm, 1, 'Goon');

        await choose_from_menu(player, combatant(player, 'Alice'), INCOMPLETE);
        await expect_complete([gm, player], 'Goon');
        await reload(player);
        await open_sidebar(player, 'combat');
        await expect_complete([player], 'Goon');

        await control(gm, 'nextRound');
        await begin_round(gm);
        await expect_turn(player, 2, 'Goon');
        await expect_complete([gm, player]);
    });

    test('may be set by the GM for anyone, and by players for their own', async ({ gm, player }) => {
        await create_combat([gm, player], { name: 'Alice', owner }, { name: 'Bob', owner: USERS.PLAYER_2 }, npc('Goon'));
        expect(await menu(gm, 'Goon'), 'Not before combat begins').not.toContain(COMPLETE);
        await start(gm);
        for (const name of ['Alice', 'Bob', 'Goon']) {
            const entries = await menu(gm, name);
            expect(entries).toContain(COMPLETE);
            expect(entries).not.toContain(INCOMPLETE);
        }
        expect(await menu(player, 'Alice')).toContain(COMPLETE);
        expect(await menu(player, 'Bob')).not.toContain(COMPLETE);
        expect(await menu(player, 'Goon')).not.toContain(COMPLETE);
    });
});

test.describe('dragging', () => {
    test('moves first, middle and last, for everyone, and is saved', async ({ gm, player }) => {
        await create_combat([gm, player], npc('A'), npc('B'), npc('C'), npc('D'));
        await start(gm);
        await expect_order(gm, ['A', 'B', 'C', 'D']);
        await drag(gm, 'C', 'A', 'top');
        await expect_order(gm, ['C', 'A', 'B', 'D']);
        await drag(gm, 'C', 'D', 'bottom');
        await expect_order(gm, ['A', 'B', 'D', 'C']);
        await drag(gm, 'A', 'B', 'bottom');
        await expect_order(gm, ['B', 'A', 'D', 'C']);
        await drag(gm, 'C', 'D', 'top');
        for (const page of [gm, player]) await expect_order(page, ['B', 'A', 'C', 'D']);
        // It is still the turn of the one who was first
        await expect_turn(gm, 1, 'A');

        for (const page of [gm, player]) {
            await reload(page);
            await open_sidebar(page, 'combat');
            await expect_order(page, ['B', 'A', 'C', 'D']);
        }
        // And in later rounds
        await control(gm, 'nextRound');
        await begin_round(gm);
        await expect_order(gm, ['B', 'A', 'C', 'D']);
    });

    test('stays within the group', async ({ gm }) => {
        await create_combat([gm], { name: 'Fast', owner, fast: true }, npc('A'), npc('B'), { name: 'Slow', owner });
        await start(gm);
        for (const [name, target, half] of [['B', 'Fast', 'top'], ['B', 'Slow', 'bottom'], ['Slow', 'A', 'top'], ['Fast', 'A', 'bottom']]) {
            await drag(gm, name, target, half);
            await expect_order(gm, ['Fast', 'A', 'B', 'Slow']);
        }
        await expect(gm.locator('#combat .drop-before, #combat .drop-after, #combat .dragging')).toHaveCount(0);
        await drag(gm, 'B', 'A', 'top');
        await expect_order(gm, ['Fast', 'B', 'A', 'Slow']);
    });

    test('is not possible for players', async ({ gm, player }) => {
        await create_combat([gm, player], { name: 'A', owner }, { name: 'B', owner });
        await start(gm);
        await drag(player, 'B', 'A', 'top');
        await settle(gm);
        for (const page of [gm, player]) await expect_order(page, ['A', 'B']);
    });
});

test('the popout does everything the sidebar does', async ({ gm }) => {
    await create_combat([gm], npc('A'), npc('B'), { name: 'Alice', owner });
    await start(gm);
    await open_sidebar(gm, 'chat');
    await gm.locator('#sidebar-tabs [data-tab="combat"]').click({ button: 'right' });
    const id = 'combat-popout';
    await expect_order(gm, ['A', 'B', 'Alice'], id);

    await drag(gm, 'B', 'A', 'top', id);
    await expect_order(gm, ['B', 'A', 'Alice'], id);
    await choose_from_menu(gm, combatant(gm, 'A', id), COMPLETE);
    await expect(combatant(gm, 'A', id)).toHaveClass(/turn-complete/);
    await combatant(gm, 'Alice', id).locator('.dlturnorder').click();
    await expect_order(gm, ['Alice', 'B', 'A'], id);
    await open_sidebar(gm, 'combat');
    await expect_order(gm, ['Alice', 'B', 'A']);
    await expect_complete([gm], 'A');
});
