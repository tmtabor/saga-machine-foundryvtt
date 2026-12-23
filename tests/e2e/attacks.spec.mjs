/**
 * Attacks on one or more targets: from the sheet to the chat card, and applying its damage
 *
 * Alice has 5 in every stat. Her attacks total 5 plus the die.
 */
import { test, expect, USERS } from '../support/fixtures.mjs';
import { choose_from_menu, conditions, create_actor, create_scene, expect_all_dice_rolled, get, item_row, open_sheet,
    open_sidebar, open_tab, set_dice, settle, test_cards, window_titled } from '../support/world.mjs';

test.use({ canvas: true });

/** Set up Alice with one attack, and foes with these Defenses, each targeted. Foes have a Health of 40. */
async function set_up(gm, { foes, properties = [], value = 3, others = {}, pages = [gm], owner, alice: data = {} }) {
    const action = { _id: 'testaction000001', name: 'Slash', type: 'action', system: { stat: 'strength', tn: 'Defense',
        group: 'Attacks', properties, action_effects: [{ type: 'damage', value, damage_type: 'cut', when: 'success', target: 'target' }] } };
    const alice = await create_actor(gm, { name: 'Alice', owner,
        items: [{ name: 'Sword', type: 'item', system: { group: 'Weapons', actions: [action], equipped: true } }], ...data });
    const actors = {};
    for (const [name, tn] of Object.entries({ ...foes, ...others }))
        actors[name] = await create_actor(gm, { name, stats: { strength: 20, endurance: 20 }, system: { scores: { defense: { tn } } } });
    const tokens = await create_scene(pages, [alice, ...Object.values(actors)], { actorLink: true });
    await target(pages.at(-1), tokens.slice(1, 1 + Object.keys(foes).length));
    return { alice, actors, tokens };
}

const target = (page, tokens) => page.evaluate(uuids => uuids.forEach(uuid =>
    fromUuidSync(uuid).object.setTarget(true, { releaseOthers: false })), tokens);

/** Attack from Alice's sheet with these dice, and return the card */
async function attack(page, alice, label, ...dice) {
    await open_sidebar(page, 'chat');
    const sheet = await open_sheet(page, alice);
    await open_tab(sheet, 'Combat');
    await item_row(sheet, 'Slash').locator('.rollable').click();
    const dialog = window_titled(page, 'Make Test');
    await expect(dialog.locator('[name=tn]')).toHaveValue('Defense');
    await set_dice(page, ...dice);
    await dialog.getByRole('button', { name: 'Make Test' }).click();
    const card = test_cards(page, label).last();
    await expect(card).toBeVisible();
    await expect_all_dice_rolled(page);
    await page.evaluate(() => Promise.all(Object.values(ui.windows).map(w => w.close())));
    return card;
}

const wounds = async (page, actor) => (await conditions(page, actor)).consequences;
const several = 'Str vs. Defense';

test('each target has its own result, and gets its own damage', async ({ gm }) => {
    const { alice, actors, tokens } = await set_up(gm, { foes: { Bob: 11, Carol: 14, "Dee's Dog": 6 }, others: { Eve: 5 } });
    const card = await attack(gm, alice, several, 8);
    const sections = card.locator('.outcome');
    await expect(sections).toHaveText([
        /Target: Bob \(Defense 11\)\s*Result: Hit! Margin 2\s*Damage: 5 cut/,
        /Target: Carol \(Defense 14\)\s*Result: Miss! Margin 1$/,
        /Target: Dee's Dog \(Defense 6\)\s*Result: Critical Hit! Margin 7\s*Damage: 10 cut/
    ]);
    await expect(card.locator('.flavor-text > hr')).toHaveCount(3);

    // Selecting someone else makes no difference
    await gm.evaluate(uuid => { fromUuidSync(uuid).object.control(); }, tokens.at(-1));
    await choose_from_menu(gm, card, 'Apply Damage');
    await expect.poll(() => wounds(gm, actors["Dee's Dog"])).toEqual(['Grave Wound 10']);
    await settle(gm);
    expect(await wounds(gm, actors.Bob)).toEqual(['Wound 5']);
    expect(await wounds(gm, actors.Carol)).toEqual([]);
    expect(await wounds(gm, actors.Eve)).toEqual([]);
});

test('unlinked tokens of the same actor are separate targets', async ({ gm }) => {
    const { alice } = await set_up(gm, { foes: {} });
    const goon = await create_actor(gm, { name: 'Goon', system: { scores: { defense: { tn: 11 } } } });
    const tokens = await create_scene([gm], [goon, goon], { actorLink: false });
    await gm.evaluate(async uuids => {
        await fromUuidSync(uuids[1]).update({ name: 'Boss' });
        await fromUuidSync(uuids[1]).actor.update({ 'system.scores.defense.tn': 12 });
    }, tokens);
    await target(gm, tokens);
    const card = await attack(gm, alice, several, 8);
    await expect(card.locator('.outcome')).toContainText(['Goon (Defense 11)', 'Boss (Defense 12)']);
    await choose_from_menu(gm, card, 'Apply Damage');
    const token_wounds = i => gm.evaluate(uuid => fromUuidSync(uuid).actor.items.filter(i => i.type === 'consequence')
        .map(i => i.system.rank), tokens[i]);
    await expect.poll(() => token_wounds(0)).toEqual([5]);
    await expect.poll(() => token_wounds(1)).toEqual([4]);
    expect(await wounds(gm, goon)).toEqual([]);

    // Deleting one doesn't stop the other from being damaged
    await gm.evaluate(uuid => fromUuidSync(uuid).delete(), tokens[1]);
    await choose_from_menu(gm, card, 'Apply Damage');
    await expect(gm.locator('#notifications')).toContainText('No longer exists: Boss.');
    // This reaches its Health of 10, so it gains a Grave Wound and Dying
    await expect.poll(async () => (await token_wounds(0)).length).toBe(3);
});

test('an area attack deals reduced damage on a miss, but never a Grave Wound', async ({ gm }) => {
    const { alice, actors } = await set_up(gm, { foes: { Bob: 11, Carol: 20 }, properties: ['Grenade', 'Stun', 'Str 3'], value: 13 });
    const card = await attack(gm, alice, several, 4);
    await expect(card.locator('.outcome')).toHaveText([
        /Miss! Margin 2\s*Damage: 11 cut\s*Consequence: Stunned/, /Critical Miss! Margin 11\s*Damage: 2 cut\s*Consequence: Stunned/ ]);
    await choose_from_menu(gm, card, 'Apply Damage');
    await expect.poll(() => wounds(gm, actors.Carol)).toEqual(['Wound 2']);
    await expect.poll(() => wounds(gm, actors.Bob)).toEqual(['Wound 11']);
});

test("a player can't apply damage to someone else's character", async ({ gm, player }) => {
    const { alice, actors } = await set_up(gm, { foes: { Bob: 11, Carol: 12 }, owner: USERS.PLAYER, pages: [gm, player] });
    await gm.evaluate(uuid => fromUuidSync(uuid).update({ [`ownership.${game.users.getName('Player One').id}`]: 3 }), actors.Bob);
    await settle(gm, player);
    const card = await attack(player, alice, several, 8);
    await choose_from_menu(player, card, 'Apply Damage');
    await expect(player.locator('#notifications')).toContainText('Only a GM or owner can apply damage to Carol.');
    await settle(player, gm);
    expect(await wounds(gm, actors.Bob)).toEqual(['Wound 5']);
    expect(await wounds(gm, actors.Carol)).toEqual([]);
});

test.describe('dropping the card on a sheet', () => {
    const drop = async (page, card, actor) => card.dragTo(await open_sheet(page, actor));
    const prompt = page => window_titled(page, 'Apply Damage');

    test("gives a target its own damage", async ({ gm }) => {
        const { alice, actors } = await set_up(gm, { foes: { Bob: 11, Carol: 12, Dan: 20 } });
        const card = await attack(gm, alice, several, 8);
        await drop(gm, card, actors.Carol);
        await expect.poll(() => wounds(gm, actors.Carol)).toEqual(['Wound 4']);
        await gm.evaluate(() => Promise.all(Object.values(ui.windows).map(w => w.close())));
        await drop(gm, card, actors.Dan);
        await expect(gm.locator('#notifications')).toContainText("This attack doesn't damage Dan.");
        await settle(gm);
        await expect(prompt(gm)).toHaveCount(0);
        expect(await wounds(gm, actors.Dan)).toEqual([]);
        expect(await wounds(gm, actors.Bob)).toEqual([]);
    });

    test('asks first for anyone else, with damage from their own score', async ({ gm }) => {
        // Nobody is hit, but Eve would be
        const { alice, actors } = await set_up(gm, { foes: { Bob: 15 }, others: { Eve: 7, Fay: 16 } });
        const card = await attack(gm, alice, 'Str-15', 8);
        await expect(card).toContainText('Miss! Margin 2');
        await drop(gm, card, actors.Eve);
        await expect(prompt(gm)).toContainText("Eve wasn't a target of this attack.");
        await expect(prompt(gm)).toContainText(/Eve \(Defense 7\)\s*Result: Hit! Margin 6\s*Damage: 9 cut/);
        await prompt(gm).getByRole('button', { name: 'Cancel' }).click();
        await settle(gm);
        expect(await wounds(gm, actors.Eve)).toEqual([]);

        await drop(gm, card, actors.Eve);
        await prompt(gm).getByRole('button', { name: 'Apply Damage' }).click();
        await expect.poll(() => wounds(gm, actors.Eve)).toEqual(['Wound 9']);
        await gm.evaluate(() => Promise.all(Object.values(ui.windows).map(w => w.close())));

        await drop(gm, card, actors.Fay);
        await expect(prompt(gm)).toContainText('It would not deal any damage.');
        await expect(prompt(gm).getByRole('button', { name: 'Apply Damage' })).toHaveCount(0);
        await prompt(gm).locator('button[data-action=cancel]').click();
    });
});

test('Push Your Luck is compared with the same targets', async ({ gm }) => {
    const { alice, actors } = await set_up(gm, { foes: { Bob: 8, Carol: 14 }, properties: ['Auto 5', 'Pierce 2'] });
    // Auto gives a boon
    const card = await attack(gm, alice, several, 4, 3);
    await expect(card.locator('.outcome')).toHaveText([/Bob.*Hit! Margin 1\s*Damage: 4 cut$/s, /Carol.*Miss! Margin 5$/s, /consumes 5 shots/]);

    // Those targeted now, and their new scores, don't matter
    await gm.evaluate(uuid => { game.user.targets.clear(); return fromUuidSync(uuid).update({ 'system.scores.defense.tn': 20 }); }, actors.Bob);
    await set_dice(gm, 1, 5, 9);
    await choose_from_menu(gm, card, 'Push Your Luck');
    const pushed = test_cards(gm, several).nth(1);
    await expect(pushed.locator('.outcome')).toHaveText([/Bob \(Defense 8\)\s*Result: Hit! Margin 6\s*Damage: 9 cut\s*Damage: 4 cut$/,
        /Carol \(Defense 14\)\s*Result: Hit! Margin 0\s*Damage: 3 cut$/, /consumes 5 shots/]);
    await expect(pushed.locator('.damage').first()).toHaveAttribute('data-pierce', '2');
});

test('Edit Results changes each target separately', async ({ gm }) => {
    const { alice, actors } = await set_up(gm, { foes: { Bob: 11, Carol: 14 }, properties: ['Pierce 2'] });
    const card = await attack(gm, alice, several, 8);
    await choose_from_menu(gm, card, 'Edit Results');
    const edit = window_titled(gm, 'Edit Results');
    const sections = edit.locator('.edit-outcome');
    await expect(sections.locator('h3')).toHaveText(['Bob', 'Carol']);
    await expect(sections.first().locator('[name=value]')).toHaveValue('5 cut Pierce 2');
    await sections.first().locator('[name=value]').fill('8 cut Pierce 2');
    await edit.getByRole('button', { name: 'OK' }).click();

    // Carol is still missed
    await expect(card.locator('.outcome')).toHaveText([/Bob.*Hit! Margin 2\s*Damage: 8 cut$/s, /Carol.*Miss! Margin 1$/s]);
    await expect(card.locator('.tag').last()).toHaveText('Edited');
    await expect(edit).toHaveCount(0);      // A menu opened while it closes may not stay open
    await settle(gm);
    await choose_from_menu(gm, card, 'Apply Damage');
    await expect.poll(() => wounds(gm, actors.Bob)).toEqual(['Wound 8']);
    expect(await wounds(gm, actors.Carol)).toEqual([]);

    // Turning her miss into a hit
    await choose_from_menu(gm, card, 'Edit Results');
    await sections.last().locator('[name=success]').check();
    await sections.last().locator('[name=value]').fill('6 cut');
    await edit.getByRole('button', { name: 'OK' }).click();
    await expect(card.locator('.outcome')).toHaveText([/Bob.*Damage: 8 cut$/s, /Carol.*Hit! Margin 1\s*Damage: 6 cut$/s]);
});

test('a card from before there could be several targets still works', async ({ gm }) => {
    const { alice, actors } = await set_up(gm, { foes: { Bob: 11 }, others: { Eve: 7 } });
    await gm.evaluate(({ alice, bob }) => {
        const base = { type: 'damage', value: 3, damage_type: 'cut', when: 'success', target: 'target', properties: ['Auto 5'] };
        const hit = n => `<div><strong>Damage:</strong> <span class="damage" data-pierce="0">${n}</span> <span class="damage-type">cut</span></div>`;
        const json = { _actor: { uuid: alice }, _label: 'Str-11', target: { uuid: bob }, target_score: 'Defense', tn: 11, stat: 'strength',
            critical: false, evaluated: true, margin: 6, success: true, skill_value: 0, stat_value: 5, modifier: 0, total: 17, randomizer: 12,
            boons: 0, banes: 0, stress_boons: 0, effects_evaluated: true,
            effects: [{ ...base, message: hit(9) }, { ...base, margin: 1, message: hit(4) }, { type: 'message', key: 'Ammo', value: 'x', message: 'Ammo' }],
            results: { _evaluated: true, _formula: '2d10kh1', _total: 12, _terms: [{ result: 6, active: true }, { result: 6, active: true }] } };
        return ChatMessage.create({ flavor: `<h4 class="action">Str-11</h4><span class="success">Hit!</span>${hit(9)}${hit(4)}`,
            content: `<input type="hidden" class="test-json" value='${JSON.stringify(json)}' />` });
    }, { alice, bob: actors.Bob });
    await open_sidebar(gm, 'chat');
    const card = test_cards(gm, 'Str-11').first();
    await choose_from_menu(gm, card, 'Apply Damage');
    await expect.poll(() => wounds(gm, actors.Bob)).toEqual(['Wound 4', 'Wound 9']);

    // 17 beats 7 by 10, which gives one extra hit
    await card.dragTo(await open_sheet(gm, actors.Eve));
    const prompt = window_titled(gm, 'Apply Damage');
    await expect(prompt).toContainText(/Hit! Margin 10\s*Damage: 13 cut\s*Damage: 8 cut/);
    await prompt.getByRole('button', { name: 'Cancel' }).click();

    await set_dice(gm, 10, 1);
    await choose_from_menu(gm, card, 'Push Your Luck');
    const pushed = test_cards(gm, 'Str-11').nth(1);
    await expect(pushed).toContainText(/Target: Bob \(Defense 11\)\s*Result: Hit! Margin 4\s*Damage: 7 cut\s*Ammo/);
    await expect(pushed.locator('.damage')).toHaveCount(1);
    expect(await get(gm, alice, 'system.scores.luck.value')).toBe(4);
});
