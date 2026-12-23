/**
 * Tests, as in rolls of the dice: from the sheet to the chat card, and what can be done with the card
 *
 * Characters have 5 in every stat unless noted
 */
import { test, expect, USERS } from '../support/fixtures.mjs';
import { choose_from_menu, conditions, create_actor, create_scene, enter, expect_all_dice_rolled,
    field, get, item_row, open_sheet, open_sidebar, open_tab, set_dice, settle, test_cards, window_titled } from '../support/world.mjs';

const dialog = page => window_titled(page, 'Make Test');

const skill = (name, rank, specialization = '') =>
    ({ name, type: 'skill', system: { rank, default: 'dexterity', specialized: !!specialization, specialization } });

/** Create a character, and open the dialog for a Strength test */
async function strength_test(gm, data) {
    const alice = await create_actor(gm, { name: 'Alice', ...data });
    await open_sidebar(gm, 'chat');
    const sheet = await open_sheet(gm, alice);
    await sheet.getByText('Str', { exact: true }).click();
    await expect(dialog(gm).locator('.tagify__input').first()).toBeVisible();
    return { alice, sheet };
}

/** Add modifiers in the dialog, as a user would type them */
async function add_modifiers(page, ...modifiers) {
    const input = dialog(page).locator('.modifier-tags .tagify__input').first();
    await input.click();
    for (const modifier of modifiers) await input.pressSequentially(`${modifier},`);
    await expect(dialog(page).locator('tag')).toHaveCount(modifiers.length);
}

/** Make the test in the open dialog, with these dice, and return its card */
async function make_test(page, label, ...dice) {
    await set_dice(page, ...dice);
    await dialog(page).getByRole('button', { name: 'Make Test' }).click();
    const card = test_cards(page, label).last();
    await expect(card).toBeVisible();
    await expect_all_dice_rolled(page);
    return card;
}

const set_tn = (page, tn) => enter(dialog(page).locator('[name=tn]'), tn);
const total = card => card.locator('.dice-total');

test('a player rolls a stat from the sheet', async ({ gm, player }) => {
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, stats: { strength: 6 } });
    await open_sidebar(player, 'chat');
    const sheet = await open_sheet(player, alice);
    await sheet.getByText('Str', { exact: true }).click();
    await set_tn(player, 10);
    await make_test(player, 'Str-10', 7);

    // 7 + 6 = 13, which beats 10 by 3
    for (const page of [player, gm]) {
        const card = test_cards(page, 'Str-10');
        await expect(total(card)).toHaveText('13');
        await expect(card).toContainText('Success! Margin 3');
        await expect(card.locator('.tag')).toHaveText(['Strength +6']);
    }
});

test.describe('boons and banes', () => {
    for (const [name, modifiers, dice, result, tags] of [
        ['a boon keeps the highest', ['Aim +'], [4, 8], 13, ['Aim ⊕']],
        ['two boons roll three dice', ['Aim ++'], [4, 8, 6], 13, ['Aim ⊕⊕']],
        ['a pair with a boon adds both dice', ['Aim +'], [6, 6], 17, ['Aim ⊕', 'Pairs!']],
        ['a low pair does not beat a higher die', ['Aim ++'], [3, 3, 9], 14, ['Aim ⊕⊕']],
        ['a bane keeps the lowest', ['Dark -'], [4, 8], 9, ['Dark ⊖']],
        ['a pair with a bane is not added', ['Dark -'], [6, 6], 11, ['Dark ⊖']],
        ['one of each cancels', ['Aim +', 'Dark -'], [6], 11, ['Aim ⊕', 'Dark ⊖']],
        ['numbers are added to the total', ['Tools 2', 'Hurt -1'], [6], 12, ['Tools +2', 'Hurt -1']]
    ])
        test(name, async ({ gm }) => {
            await strength_test(gm);
            await add_modifiers(gm, ...modifiers);
            const card = await make_test(gm, 'Str', ...dice);
            await expect(total(card)).toHaveText(String(result));
            await expect(card.locator('.tag')).toHaveText(['Strength +5', ...tags]);
        });
});

test.describe('success', () => {
    for (const [name, tn, modifiers, dice, result] of [
        ['meeting the TN succeeds', 10, [], [5], 'Success! Margin 0'],
        ['one less fails', 10, [], [4], 'Failure! Margin 1'],
        ['a margin equal to the TN is critical', 7, [], [9], 'Critical Success! Margin 7'],
        ['a margin of one less is not', 7, [], [8], 'Success! Margin 6'],
        ['a total of half the TN is critical', 16, [], [3], 'Critical Failure! Margin 8'],
        ['a total of one more than half is not', 16, [], [4], 'Result: Failure! Margin 7'],
        ['double 1s with a bane is a critical failure', 6, ['Dark -'], [1, 1], 'Critical Failure! Margin 0'],
        ['double 1s with a boon is not', 6, ['Aim +'], [1, 1], 'Success! Margin 1']
    ])
        test(name, async ({ gm }) => {
            await strength_test(gm);
            await set_tn(gm, tn);
            if (modifiers.length) await add_modifiers(gm, ...modifiers);
            await expect(await make_test(gm, `Str-${tn}`, ...dice)).toContainText(result);
        });
});

test.describe('skills', () => {
    const roll_skill = async (gm, items, name) => {
        const alice = await create_actor(gm, { name: 'Alice', items });
        await open_sidebar(gm, 'chat');
        const sheet = await open_sheet(gm, alice);
        await sheet.locator('.rollable').and(gm.locator(`[data-skill="${name}"]`)).click();
        await expect(dialog(gm).locator('.tagify__input').first()).toBeVisible();
    };

    test('add their rank to their default stat', async ({ gm }) => {
        await roll_skill(gm, [skill('Athletics', 3)], 'Athletics');
        const card = await make_test(gm, 'Dex/Athletics', 6);
        await expect(total(card)).toHaveText('14');
        await expect(card.locator('.tag')).toHaveText(['Dexterity +5', 'Athletics +3']);
    });

    test('halve the stat when unskilled, rounding down', async ({ gm }) => {
        await roll_skill(gm, [], 'Unskilled');
        const card = await make_test(gm, 'Str/Unskilled', 6);
        await expect(total(card)).toHaveText('8');
        await expect(card.locator('.tag')).toHaveText(['Strength +2', 'Unskilled']);
    });

    test('may have several words and a specialization', async ({ gm }) => {
        const skills = [skill('Alternate Form', 1, 'Bear'), skill('Alternate Form', 4, 'Wolf'), skill('Form', 2, 'Wolf')];
        await roll_skill(gm, skills, 'Alternate Form (Wolf)');
        const card = await make_test(gm, 'Dex/Alternate Form (Wolf)', 6);
        await expect(total(card)).toHaveText('15');
        await expect(card.locator('.tag')).toHaveText(['Dexterity +5', 'Alternate Form (Wolf) +4']);
    });

    test('can be changed in the dialog', async ({ gm }) => {
        await roll_skill(gm, [skill('Athletics', 3), skill('Brawl', 1)], 'Athletics');
        await dialog(gm).locator('[name=stat]').selectOption('Strength');
        await dialog(gm).locator('[name=skill]').selectOption('Brawl');
        await expect(total(await make_test(gm, 'Str/Brawl', 6))).toHaveText('12');
    });
});

test.describe('attacks', () => {
    test.use({ canvas: true });

    const slash = { _id: 'testaction000001', name: 'Slash', type: 'action', system: { stat: 'strength', tn: 'Defense',
        group: 'Attacks', properties: ['Pierce 1'],
        action_effects: [{ type: 'damage', value: 3, damage_type: 'cut', when: 'success', target: 'target' }] } };

    test('use the Defense of the target, and the card can be applied to it', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice',
            items: [{ name: 'Sword', type: 'item', system: { group: 'Weapons', actions: [slash], equipped: true } }] });
        const armor = { name: 'Mail', type: 'item', system: { group: 'Armors', equipped: true, properties: ['Armor 3'] } };
        const goon = await create_actor(gm, { name: 'Goon', items: [armor], stats: { strength: 20, endurance: 20 },
            system: { scores: { defense: { tn: 11 } } } });
        const [, target] = await create_scene([gm], [alice, goon], { actorLink: true });
        await gm.evaluate(uuid => fromUuidSync(uuid).object.setTarget(true), target);
        await open_sidebar(gm, 'chat');
        const sheet = await open_sheet(gm, alice);
        await open_tab(sheet, 'Combat');
        await item_row(sheet, 'Slash').locator('.rollable').click();
        await expect(dialog(gm).locator('[name=tn]')).toHaveValue('Defense');

        // 8 + 5 = 13, which hits 11 by 2. Damage is 3 + 2.
        const card = await make_test(gm, 'Str-11', 8);
        await expect(card).toContainText('Target: Goon (Defense 11)');
        await expect(card).toContainText('Hit! Margin 2');
        await expect(card.locator('.damage')).toHaveText('5');

        // Pushing it keeps the target
        await set_dice(gm, 2, 9);
        await choose_from_menu(gm, card, 'Push Your Luck');
        const again = test_cards(gm, 'Str-11').nth(1);
        await expect(again).toContainText('Target: Goon (Defense 11)');
        await expect(again).toContainText('Hit! Margin 3');

        // Armor 3 with Pierce 1 stops 2
        await gm.evaluate(uuid => { fromUuidSync(uuid).object.control(); }, target);
        await gm.evaluate(() => Promise.all([...foundry.applications.instances.values()].filter(w => w.document).map(w => w.close())));
        await choose_from_menu(gm, test_cards(gm, 'Str-11').first(), 'Apply Damage');
        await expect.poll(async () => (await conditions(gm, goon)).consequences).toEqual(['Wound 3']);
    });
});

test.describe('Push Your Luck', () => {
    const luck = value => ({ system: { scores: { luck: { value } } } });

    test('rolls again with a boon, for one Luck', async ({ gm }) => {
        const { alice, sheet } = await strength_test(gm, luck(2));
        await set_tn(gm, 10);
        const card = await make_test(gm, 'Str-10', 2);
        await expect(card).toContainText('Failure! Margin 3');
        await set_dice(gm, 3, 9);
        await choose_from_menu(gm, card, 'Push Your Luck');
        const again = test_cards(gm, 'Str-10').nth(1);
        await expect(again).toContainText('Success! Margin 4');
        await expect(again.locator('.tag')).toHaveText(['Strength +5', 'Luck']);
        await expect_all_dice_rolled(gm);
        await expect(field(sheet, 'Luck')).toHaveValue('1');
        expect(await get(gm, alice, 'system.scores.luck.value')).toBe(1);
        // The first card is left as it was
        await expect(test_cards(gm, 'Str-10').first()).toContainText('Failure! Margin 3');
    });

    test('needs some Luck', async ({ gm }) => {
        await strength_test(gm, luck(0));
        await choose_from_menu(gm, await make_test(gm, 'Str', 2), 'Push Your Luck');
        await expect(gm.locator('#notifications')).toContainText("doesn't have enough Luck");
        await settle(gm);
        await expect(test_cards(gm, 'Str')).toHaveCount(1);
    });

    test("is not possible for someone else's character", async ({ gm, player }) => {
        const { alice } = await strength_test(gm, luck(2));
        await make_test(gm, 'Str', 2);
        await open_sidebar(player, 'chat');
        await choose_from_menu(player, test_cards(player, 'Str'), 'Push Your Luck');
        await expect(player.locator('#notifications')).toContainText("can't Push Your Luck for this character");
        await settle(player, gm);
        expect(await get(gm, alice, 'system.scores.luck.value')).toBe(2);
    });
});

test.describe('chat cards from before 0.9.0', () => {
    /** Send a card as version 0.8.0 saved it: a Strength test with a boon and a Stress boon, that rolled 4, 4 and 3 */
    async function old_card(gm) {
        const alice = await create_actor(gm, { name: 'Alice', system: { scores: { luck: { value: 2 } } } });
        await gm.evaluate(uuid => {
            const json = { _actor: { uuid }, _label: 'Str-20', target: null, target_score: null, critical: false, evaluated: true,
                margin: 7, pairs: 4, results: { _evaluated: true, _formula: '3d10kh', _total: 8, _terms: [
                    { result: 4, active: true, discarded: false }, { result: 4, active: true, discarded: false },
                    { result: 3, active: false, discarded: true }] },
                skill_value: 0, stat_value: 5, success: false, randomizer: 8, total: 13, use_pair: true, stressed: 0, panic: false,
                stat: 'strength', skill: null, boons: 2, banes: 0, modifier: 0, stress_boons: 1, tn: 20, effects: [],
                effects_evaluated: true };
            return ChatMessage.create({ flavor: '<h4 class="action">Str-20</h4>',
                content: `<h4 class="dice-total">13</h4><input type="hidden" class="test-json" value='${JSON.stringify(json)}' />` });
        }, alice);
        await open_sidebar(gm, 'chat');
        return { alice, card: test_cards(gm, 'Str-20') };
    }

    test('can have their results edited', async ({ gm }) => {
        const { card } = await old_card(gm);
        await choose_from_menu(gm, card, 'Edit Results');
        await window_titled(gm, 'Edit Results').getByRole('button', { name: 'OK' }).click();
        await expect(card.locator('.tag')).toHaveText(['Strength +5', 'Pairs!', 'Edited']);
        await expect(total(card)).toHaveText('13');
        await expect(card.locator('.part-total')).toHaveText('8');
        await expect(card.locator('.die')).toHaveText(['4', '4', '3']);
        await expect(card.locator('.die.discarded')).toHaveText(['3']);
    });

    test('can be pushed', async ({ gm }) => {
        const { alice, card } = await old_card(gm);
        await set_dice(gm, 4, 5, 10, 6);
        await choose_from_menu(gm, card.first(), 'Push Your Luck');
        await expect(card.nth(1)).toContainText('Result: Failure! Margin 5');
        await expect(total(card.nth(1))).toHaveText('15');
        await expect_all_dice_rolled(gm);
        await expect.poll(() => get(gm, alice, 'system.scores.luck.value')).toBe(1);
    });
});

test('Edit Results changes the card for everyone', async ({ gm, player }) => {
    await strength_test(gm);
    await set_tn(gm, 10);
    const card = await make_test(gm, 'Str-10', 7);
    await expect(card).toContainText('Success! Margin 2');

    await choose_from_menu(gm, card, 'Edit Results');
    const edit = window_titled(gm, 'Edit Results');
    await expect(edit.locator('[name=success]')).toBeChecked();
    await edit.locator('[name=critical]').check();
    await edit.locator('[name=margin]').fill('4');
    await edit.locator('.item-create').click();
    const effect = edit.locator('.consequence:not(.prototype)');
    await effect.locator('[name=type]').selectOption('Damage');
    await effect.locator('[name=value]').fill('9 cut Ignores');
    await edit.locator('.item-create').click();
    await effect.last().locator('[name=type]').selectOption('Message');
    await effect.last().locator('[name=value]').fill('Note: Well done');
    await edit.getByRole('button', { name: 'OK' }).click();

    for (const page of [gm, player]) {
        const edited = test_cards(page, 'Str-10');
        await expect(edited).toContainText('Critical Success! Margin 4');
        await expect(edited).toContainText('Note: Well done');
        await expect(edited.locator('.damage')).toHaveText('9');
        await expect(edited.locator('.damage-type')).toHaveText('cut');
        await expect(edited.locator('.tag').last()).toHaveText('Edited');
    }
    // Ignores passes all armor
    await expect(test_cards(gm, 'Str-10').locator('.damage')).toHaveAttribute('data-pierce', '-1');
});

test('Edit Results can remove an effect', async ({ gm }) => {
    await strength_test(gm);
    await set_tn(gm, 10);
    const card = await make_test(gm, 'Str-10', 7);
    const edit = window_titled(gm, 'Edit Results');
    await choose_from_menu(gm, card, 'Edit Results');
    await edit.locator('.item-create').click();
    await edit.locator('.consequence:not(.prototype) [name=type]').selectOption('Message');
    await edit.locator('.consequence:not(.prototype) [name=value]').fill('Note: Well done');
    await edit.getByRole('button', { name: 'OK' }).click();
    await expect(edit).toHaveCount(0);
    await expect(card).toContainText('Well done');
    await settle(gm);

    await choose_from_menu(gm, card, 'Edit Results');
    await expect(edit.locator('.consequence:not(.prototype) [name=value]')).toHaveValue('Note: Well done');
    await edit.locator('.consequence:not(.prototype) .item-delete').click();
    await edit.getByRole('button', { name: 'OK' }).click();
    await expect(card).not.toContainText('Well done');
});

test('modifiers that are still being typed count', async ({ gm }) => {
    await strength_test(gm);
    await dialog(gm).locator('.modifier-tags .tagify__input').first().pressSequentially('3');
    await expect(await make_test(gm, 'Str', 7)).toContainText('+3');
});

test.describe('hotbar macros', () => {
    const slot = (page, number) => page.locator(`#hotbar [data-slot="${number}"]`);

    test('are made by dragging a stat, and make the same test', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice', stats: { strength: 7 } });
        await open_sidebar(gm, 'chat');
        const sheet = await open_sheet(gm, alice);
        await sheet.getByText('Str', { exact: true }).dragTo(slot(gm, 1));
        await expect(slot(gm, 1)).toHaveAttribute('aria-label', 'Str');
        // Dragging the same one again uses the same macro
        await sheet.getByText('Str', { exact: true }).dragTo(slot(gm, 2));
        await expect(slot(gm, 2)).toHaveAttribute('aria-label', 'Str');
        expect(await gm.evaluate(() => game.macros.size)).toBe(1);

        await slot(gm, 2).click();
        await expect(dialog(gm).locator('[name=stat]')).toHaveValue('strength');
        await expect(total(await make_test(gm, 'Str', 4))).toHaveText('11');
    });

    test('are made by dragging a skill, with its icon', async ({ gm, player }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, 
            items: [skill('Alternate Form', 4, 'Wolf'), { ...skill('Stealth', 2), img: 'icons/svg/cowled.svg' }] });
        await open_sidebar(player, 'chat');
        const sheet = await open_sheet(player, alice);
        await sheet.locator('.rollable[data-skill="Stealth"]').dragTo(slot(player, 1));
        await expect(slot(player, 1).locator('img')).toHaveAttribute('src', /cowled\.svg$/);
        await sheet.locator('.rollable[data-skill="Alternate Form (Wolf)"]').dragTo(slot(player, 2));
        await slot(player, 2).click();
        await expect(total(await make_test(player, 'Dex/Alternate Form (Wolf)', 1))).toHaveText('10');
    });
});
