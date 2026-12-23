/**
 * Users may turn on "Disable Game Canvas" in Foundry's settings, in which case there are no tokens to select
 */
import { test, expect, USERS } from '../support/fixtures.mjs';
import { chat_cards, choose_from_menu, conditions, create_actor, get, open_sheet, open_sidebar, settle
    } from '../support/world.mjs';

test.use({ canvas: false });

const WARNING = 'No valid character selected.';

async function damage_card(gm) {
    await gm.evaluate(() => ChatMessage.create({ content:
        '<div>Hit <span class="damage" data-pierce="-1">3</span> <span class="damage-type">cut</span></div>' }));
}

test("a player's damage goes to their own character", async ({ gm, player }) => {
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, character: true });
    await damage_card(gm);
    await open_sidebar(player, 'chat');
    await choose_from_menu(player, chat_cards(player, 'Hit'), 'Apply Damage');
    await expect.poll(() => conditions(gm, alice)).toEqual({ consequences: ['Wound 3'], statuses: ['Wound'] });
});

test('a GM applying damage is asked to select a character', async ({ gm }) => {
    await damage_card(gm);
    await open_sidebar(gm, 'chat');
    await choose_from_menu(gm, chat_cards(gm, 'Hit'), 'Apply Damage');
    await expect(gm.locator('#notifications')).toContainText(WARNING);
});

test("sharing out a stash's money asks for a character, and keeps the money", async ({ gm }) => {
    const stash = await create_actor(gm, { name: 'Loot', type: 'stash', system: { wealth: { money: 100 } } });
    const sheet = await open_sheet(gm, stash);
    await sheet.locator('.distribute-money').click();
    await expect(gm.locator('#notifications')).toContainText(WARNING);
    await settle(gm);
    expect(await get(gm, stash, 'system.wealth.money')).toBe(100);
});
