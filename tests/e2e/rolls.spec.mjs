import { test, expect, USERS } from '../support/fixtures.mjs';
import { create_actor, expect_all_dice_rolled, open_sheet, open_sidebar, set_dice, test_cards, window_titled
    } from '../support/world.mjs';

test('a player rolls a stat from the sheet', async ({ gm, player }) => {
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, stats: { strength: 6 } });
    await open_sidebar(player, 'chat');
    await set_dice(player, 7);

    const sheet = await open_sheet(player, alice);
    await sheet.getByText('Str', { exact: true }).click();
    const dialog = window_titled(player, 'Make Test');
    await dialog.locator('[name=tn]').fill('10');
    await dialog.getByRole('button', { name: 'Make Test' }).click();

    // 7 + 6 = 13, which beats 10 by 3
    for (const page of [player, gm]) {
        const card = test_cards(page, 'Str-10');
        await expect(card.locator('.dice-total')).toHaveText('13');
        await expect(card).toContainText('Success! Margin 3');
        await expect(card.locator('.tag')).toHaveText(['Strength +6']);
    }
    await expect_all_dice_rolled(player);
});
