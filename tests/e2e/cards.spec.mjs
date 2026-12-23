/**
 * Tests that are resolved with cards, by the rules in "Playing With Cards" in Shadows Over Sol 2e, pp. 104-106
 *
 * Characters have 5 in every stat, and 5 Luck, unless noted
 */
import { test, expect, reload, second_tab, USERS } from '../support/fixtures.mjs';
import { begin_round, control, create_combat } from '../support/combat.mjs';
import { cards_of, expect_whole_deck, set_deck, set_hand, shown_cards, use_cards } from '../support/cards.mjs';
import { chat_cards, choose_from_menu, close_window, conditions, consequence, create_actor, enter, field, get, open_sheet,
    open_sidebar, set_dice, settle, test_cards, update, window_titled } from '../support/world.mjs';

const dialog = page => window_titled(page, 'Make Test');
const total = card => card.locator('.dice-total');
const luck = (value, max = 5) => ({ scores: { luck: { value, max } } });

/** Make a test from the character's sheet, and return its chat card */
async function make_test(page, actor, { stat = 'Str', tn, modifiers = [] } = {}) {
    await open_sidebar(page, 'chat');
    const sheet = await open_sheet(page, actor);
    await sheet.getByText(stat, { exact: true }).click();
    const input = dialog(page).locator('.modifier-tags .tagify__input').first();
    await expect(input).toBeVisible();
    if (tn) await enter(dialog(page).locator('[name=tn]'), tn);
    if (modifiers.length) await input.click();
    for (const modifier of modifiers) await input.pressSequentially(`${modifier},`);
    await expect(dialog(page).locator('.modifier-tags tag')).toHaveCount(modifiers.length);
    const label = tn ? `${stat}-${tn}` : stat;
    const before = await test_cards(page, label).count();
    await dialog(page).getByRole('button', { name: 'Make Test' }).click();
    const card = test_cards(page, label).nth(before);
    await expect(card).toBeVisible();
    await close_window(sheet);
    await settle(page);
    return card;
}

/** Make a test without its dialog */
async function quick_test(page, actor, data) {
    await page.evaluate(async ({ actor, data }) => { await fromUuidSync(actor).test({ chat: true, ...data }); }, { actor, data });
    await settle(page);
}

test.describe('everyone has cards', () => {
    test('with a hand as large as their Luck, which only they can see', async ({ gm, player, login }) => {
        const other = await login(USERS.PLAYER_2);
        await use_cards([gm, player, other]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, system: luck(1, 3) });
        const goon = await create_actor(gm, { name: 'Goon' });
        await settle(gm, player, other);

        const { hand, pile } = await cards_of(player, alice);
        expect(hand).toHaveLength(3);
        expect(pile).toEqual([]);
        await expect_whole_deck(player, alice);
        expect(await get(player, alice, 'system.scores.luck.value')).toBe(3);

        // NPCs use the GM's cards, of which there is one for each player who is present
        expect((await cards_of(gm, goon)).deck).toBeUndefined();
        await expect_whole_deck(gm, null);
        const visible = page => page.evaluate(() => game.cards.filter(c => c.visible).map(c => c.name).sort());
        expect(await visible(player)).toEqual(['Alice: Deck', 'Alice: Discard Pile', 'Alice: Hand']);
        expect(await visible(other)).toEqual([]);

        // The same cards are there after reloading
        await reload(gm);
        await settle(gm);
        expect((await cards_of(gm, alice)).hand).toEqual(hand);
        expect(await gm.evaluate(() => game.cards.size)).toBe(6);
    });

    test.describe('and when their owner changes', () => {
        // Foundry gives this error whenever ownership changes while the canvas is disabled
        test.use({ allowed_errors: [/reading 'cycleTokens'/] });

        test('the cards follow the character', async ({ gm, player, login }) => {
            const other = await login(USERS.PLAYER_2);
            await use_cards([gm, player, other]);
            const alice = await create_actor(gm, { name: 'Alice' });
            expect(await gm.evaluate(() => game.cards.size)).toBe(3);

            // Give her to a player, then to the other one
            const give = async name => {
                const users = await gm.evaluate(name => Object.fromEntries(game.users.filter(u => !u.isGM)
                    .map(u => [u.id, u.name === name ? 3 : 0])), name);
                await update(gm, alice, { ownership: users });
                await settle(gm, player, other);
            };
            const owns = page => page.evaluate(() => game.cards.filter(c => c.isOwner).length);
            await give(USERS.PLAYER);
            expect([await owns(player), await owns(other)]).toEqual([3, 0]);
            await give(USERS.PLAYER_2);
            expect([await owns(player), await owns(other)]).toEqual([0, 3]);
            await update(gm, alice, { name: 'Alicia' });
            expect(await other.evaluate(() => game.cards.filter(c => c.isOwner).map(c => c.name).sort()))
                .toEqual(['Alicia: Deck', 'Alicia: Discard Pile', 'Alicia: Hand']);

            // A stack that is deleted by mistake is replaced
            await gm.evaluate(() => game.cards.getName('Alicia: Deck').delete());
            await settle(gm);
            await expect_whole_deck(gm, alice);
            expect((await cards_of(gm, alice)).hand).toHaveLength(5);

            await gm.evaluate(uuid => fromUuidSync(uuid).delete(), alice);
            await settle(gm);
            expect(await gm.evaluate(() => game.cards.map(c => c.name).sort())).toEqual(['GM: Deck', 'GM: Discard Pile', 'GM: Hand']);
        });
    });

    test('once each, even with the GM in two tabs', async ({ gm }) => {
        await use_cards([gm]);
        await second_tab(gm);
        await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        expect(await gm.evaluate(() => game.cards.size)).toBe(6);
    });

    test('but not in a world that uses dice', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, system: luck(2) });
        await reload(gm);
        await settle(gm);
        expect(await gm.evaluate(() => game.cards.size + game.folders.size)).toBe(0);
        const sheet = await open_sheet(gm, alice);
        await expect(field(sheet, 'Luck')).toBeEnabled();
        await expect(sheet.locator('.hand')).toHaveCount(0);
        await close_window(sheet);
        await open_sidebar(gm, 'cards');
        await expect(gm.getByRole('button', { name: 'Start Session' })).toHaveCount(0);
    });
});

test.describe('the deck', () => {
    test('stays whole after 200 cards', async ({ gm, player }) => {
        await use_cards([gm, player]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await player.evaluate(async uuid => {
            for (let i = 0; i < 50; i++) await fromUuidSync(uuid).test({ stat: 'strength', boons: i % 2 ? 3 : 0, banes: i % 2 ? 0 : 3 });
        }, alice);
        await settle(player, gm);
        for (const page of [player, gm]) await expect_whole_deck(page, alice);
        expect(await get(gm, alice, 'system.scores.luck.value')).toBe((await cards_of(gm, alice)).hand.length);
    });

    test.describe('used by a GM and a player at once', () => {
        // Foundry gives this error when two people take the same card, and then the system takes another
        test.use({ allowed_errors: [/already exists within the parent collection/] });

        test('never gives both the same card', async ({ gm, player }) => {
            await use_cards([gm, player]);
            const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
            await set_deck(gm, alice);      // The jokers are at the bottom, so it won't be shuffled
            await settle(gm, player);
            const flip = page => page.evaluate(async uuid => {
                const flipped = [];
                for (let i = 0; i < 10; i++) flipped.push(...(await fromUuidSync(uuid).test({ stat: 'strength', boons: 1 })).draws);
                return flipped.map(draw => draw.label);
            }, alice);
            const flipped = (await Promise.all([flip(gm), flip(player)])).flat();
            expect(flipped).toHaveLength(40);
            expect(new Set(flipped).size).toBe(40);
            await settle(gm, player);
            await expect_whole_deck(gm, alice);
        });
    });

    test('is shuffled when it runs out', async ({ gm }) => {
        await use_cards([gm]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice);
        await set_deck(gm, alice);
        // 49 cards, then 3 of the 5 that are left, then 4 more than there are
        await quick_test(gm, alice, { stat: 'strength', boons: 48 });
        expect((await cards_of(gm, alice)).pile).toHaveLength(49);
        await quick_test(gm, alice, { stat: 'strength', boons: 7 });
        const cards = shown_cards(test_cards(gm, 'Str').last());
        await expect(cards).toHaveCount(8);
        await expect_whole_deck(gm, alice);
    });
});

test.describe('tests', () => {
    test('flip cards instead of rolling dice', async ({ gm, player }) => {
        await use_cards([gm, player]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_deck(gm, alice, '5♥', 'Q♠', 'Q♦', '2♠', '10♣');
        const card = await make_test(player, alice, { tn: 10, modifiers: ['Bribe +', 'Help +'] });
        for (const page of [player, gm]) {
            const shown = test_cards(page, 'Str-10');
            await expect(total(shown)).toHaveText('15');
            await expect(shown).toContainText('Result: Success! Margin 5');
            await expect(shown.locator('.tag')).toHaveText(['Strength +5', 'Bribe ⊕', 'Help ⊕', 'Pairs!']);
            await expect(shown_cards(shown)).toHaveText(['5♥', 'Q♠', 'Q♦']);
            await expect(shown.locator('.playing-card.discarded')).toHaveText(['5♥']);
            await expect(shown.locator('.playing-card.red')).toHaveText(['5♥', 'Q♦']);
            await expect(shown.locator('.dice-formula')).toContainText('Q♠ + Q♦ + 5');
        }
        // The next test goes on from there
        await expect(total(await make_test(player, alice, { tn: 12, modifiers: ['Dark -'] }))).toHaveText('7');
        expect((await cards_of(gm, alice)).pile.sort()).toEqual(['5♥', 'Q♠', 'Q♦', '2♠', '10♣'].sort());

        // The GM can edit the results
        await open_sidebar(gm, 'chat');
        await choose_from_menu(gm, test_cards(gm, 'Str-10'), 'Edit Results');
        const edit = window_titled(gm, 'Edit Results');
        await edit.locator('[name=margin]').fill('9');
        await edit.getByRole('button', { name: 'OK' }).click();
        await expect(card).toContainText('Margin 9');
        await expect(shown_cards(card)).toHaveText(['5♥', 'Q♠', 'Q♦']);
    });

    test("use each character's own deck at the start of a round, and the GM's for NPCs", async ({ gm, player }) => {
        await use_cards([gm, player]);
        const { Alice, Goon, Thug } = await create_combat([gm], { name: 'Alice', owner: USERS.PLAYER, character: true }, { name: 'Goon' }, { name: 'Thug' });
        await set_deck(gm, Alice, '9♥');
        await set_deck(gm, null, '3♣', 'K♣');
        await control(gm, 'startCombat');
        await begin_round(gm, 'Yes');
        await expect(chat_cards(gm, 'Defenses This Round')).toHaveCount(1);
        await settle(gm, player);
        const tns = [];
        for (const actor of [Alice, Goon, Thug])
            tns.push(await get(gm, actor, 'system.scores.defense.tn') - await get(gm, actor, 'system.scores.defense.value'));
        expect(tns).toEqual([9, 3, 6]);
        expect((await cards_of(gm, Alice)).pile).toEqual(['9♥']);
        // The tests are whispered, so the player only sees their own
        await open_sidebar(player, 'chat');
        await expect(shown_cards(chat_cards(player))).toHaveText(['9♥']);
    });

    test('panic when the last card, for a Stress boon, is no more than Stressed', async ({ gm }) => {
        await use_cards([gm], { stress: true });
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, items: [consequence('Stressed', { rank: 2 })] });
        for (const [cards, panic] of [[['2♥', '3♥'], false], [['3♠', '2♠'], true], [['4♠', 'Joker'], true]]) {
            await set_deck(gm, alice, ...cards);
            await quick_test(gm, alice, { stat: 'strength', boons: 1, stress_boons: 1 });
            const card = test_cards(gm, 'Str').last();
            await expect(card.locator('.playing-card.stress')).toHaveText([cards[1]]);
            await expect(card.getByText('Make a Panic test!')).toHaveCount(panic ? 1 : 0);
        }
    });

    test('of a player whose cards have not been made yet explain why', async ({ gm, player }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        // Before the GM's page has been reloaded
        await gm.evaluate(() => game.settings.set('saga-machine', 'mechanic', 'cards'));
        await settle(gm, player);
        const message = await player.evaluate(uuid => fromUuidSync(uuid).test({ stat: 'strength' }).catch(e => e.message), alice);
        expect(message).toContain('There are no cards for Alice yet');
    });
});

test.describe('jokers', () => {
    const button = card => card.getByRole('button', { name: 'Refresh Hand' });

    test('are a critical failure, and the hand can be refreshed once', async ({ gm, player }) => {
        await use_cards([gm, player]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice, '2♥', '3♥');
        await quick_test(gm, alice, { stat: 'strength' });
        await set_deck(gm, alice, 'Joker');

        // The GM makes the test, and the player can still refresh their hand
        await quick_test(gm, alice, { stat: 'strength', tn: 5 });
        await open_sidebar(player, 'chat');
        const card = test_cards(player, 'Str-5');
        await expect(card).toContainText('Result: Critical Failure! Margin 0');
        // The discard pile is shuffled at once, but the hand waits
        expect(await cards_of(gm, alice)).toMatchObject({ hand: ['2♥', '3♥'], pile: [] });

        await button(card).click();
        await expect(button(card)).toBeHidden();
        await settle(player, gm);
        const { hand } = await cards_of(gm, alice);
        expect(hand).toHaveLength(5);
        expect(hand.slice(0, 2)).toEqual(['2♥', '3♥']);
        await expect.poll(() => get(gm, alice, 'system.scores.luck.value')).toBe(5);
        await expect_whole_deck(gm, alice);
        await quick_test(gm, alice, { stat: 'strength', boons: 1 });
        expect((await cards_of(gm, alice)).hand).toHaveLength(5);
    });

    test('refresh the hand before the next flip, drawing one if it is already full', async ({ gm, player }) => {
        await use_cards([gm, player]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice, '2♥', '3♥', '4♥', '5♥', '6♥', '7♥');
        await set_deck(gm, alice, 'Joker');
        await quick_test(gm, alice, { stat: 'defense' });
        const card = test_cards(gm, 'Defense');
        await expect(card).toContainText('Critical Failure!');
        await expect(card).not.toContainText('Margin');
        // Another player can't refresh it
        await open_sidebar(player, 'chat');
        await expect(button(test_cards(player, 'Defense'))).toBeVisible();

        await set_deck(gm, alice, '8♥', '9♥');
        await quick_test(player, alice, { stat: 'strength' });
        await expect(button(test_cards(player, 'Defense'))).toBeHidden();
        // Drawn before the flip
        expect((await cards_of(gm, alice)).hand).toEqual(['2♥', '3♥', '4♥', '5♥', '6♥', '7♥', '8♥']);
        await expect(shown_cards(test_cards(player, 'Str'))).toHaveText(['9♥']);
    });

    test('that boons avoid only shuffle the deck', async ({ gm }) => {
        await use_cards([gm]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice, '2♥');
        await set_deck(gm, alice, '8♥', 'Joker');
        await quick_test(gm, alice, { stat: 'strength', boons: 1, tn: 10 });
        await expect(test_cards(gm, 'Str-10')).toContainText('Result: Success! Margin 3');
        await expect(test_cards(gm, 'Str-10').locator('.refresh-hand')).toHaveCount(0);
        expect(await cards_of(gm, alice)).toMatchObject({ hand: ['2♥'], pile: [], pending: null });
    });

    test('are replaced when they are drawn into a hand', async ({ gm }) => {
        await use_cards([gm]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice, '2♥');
        await set_deck(gm, alice, 'Joker', 'Joker', '9♥');
        const sheet = await open_sheet(gm, alice);
        await sheet.getByRole('button', { name: 'Draw' }).click();
        await expect(shown_cards(sheet.locator('.hand'))).toHaveText(['2♥', '9♥']);
        await settle(gm);
        await expect_whole_deck(gm, alice);
    });
});

test("the GM's first hand counts every player, if none are connected", async ({ gm }) => {
    await use_cards([gm]);
    expect((await cards_of(gm, null)).hand).toHaveLength(2);
    await open_sidebar(gm, 'cards');
    await gm.getByRole('button', { name: 'Start Session' }).click();
    await expect(window_titled(gm, 'Start Session').locator('[name=players]')).toHaveValue('2');
});

test("a player with an empty hand can't push their luck", async ({ gm }) => {
    await use_cards([gm]);
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
    await set_hand(gm, alice);
    await open_sidebar(gm, 'chat');
    await quick_test(gm, alice, { stat: 'strength' });
    await choose_from_menu(gm, test_cards(gm, 'Str'), 'Push Your Luck');
    await expect(gm.locator('#notifications')).toContainText('Alice has no cards in hand.');
});

test('Start Session gives everyone a new hand', async ({ gm, player }) => {
    await use_cards([gm, player]);
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, system: luck(4, 4) });
    await set_hand(gm, alice, '2♥');
    await set_deck(gm, alice, 'Joker');
    await quick_test(gm, alice, { stat: 'strength' });

    await open_sidebar(gm, 'cards');
    await gm.getByRole('button', { name: 'Start Session' }).click();
    const ask = window_titled(gm, 'Start Session');
    await expect(ask.locator('[name=players]')).toHaveValue('1');      // Player One
    await ask.locator('[name=players]').fill('3');
    await ask.getByRole('button', { name: 'Start Session' }).click();
    await expect(chat_cards(player, 'A new session begins')).toHaveCount(1);
    await settle(gm, player);

    for (const [owner, size] of [[alice, 4], [null, 3]]) {
        expect(await cards_of(gm, owner)).toMatchObject({ pile: [], pending: null, hand: { length: size } });
        await expect_whole_deck(gm, owner);
    }
    expect(await get(player, alice, 'system.scores.luck.value')).toBe(4);
    await gm.getByRole('button', { name: 'Open GM Hand' }).click();
    await expect(window_titled(gm, 'GM: Hand').locator('[data-card-id]')).toHaveCount(3);
    // Players have neither button
    await open_sidebar(player, 'cards');
    await expect(player.locator('.card-controls')).toHaveCount(0);
});

test.describe("the hand on a character's sheet", () => {
    test('can be drawn to and discarded from by its player', async ({ gm, player }) => {
        await use_cards([gm, player]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice, '2♥', 'K♠');
        await set_deck(gm, alice, '9♣');
        await settle(gm, player);
        const sheet = await open_sheet(player, alice);
        const hand = shown_cards(sheet.locator('.hand'));
        const other_sheet = await open_sheet(gm, alice);
        await open_sidebar(gm, 'chat');
        await expect(hand).toHaveText(['2♥', 'K♠']);
        await expect(field(sheet, 'Luck')).toHaveValue('2');
        await expect(field(sheet, 'Luck')).toBeDisabled();
        await expect(sheet.getByRole('button', { name: 'Discard' })).toBeDisabled();
        await expect(sheet.getByRole('button', { name: 'Reduce Stress' })).toHaveCount(0);

        await sheet.getByRole('button', { name: 'Draw' }).click();
        await expect(hand).toHaveText(['2♥', 'K♠', '9♣']);
        await expect(field(sheet, 'Luck')).toHaveValue('3');
        await settle(player, gm);
        await hand.getByText('2♥').click();
        await sheet.getByRole('button', { name: 'Discard' }).click();
        await expect(hand).toHaveText(['K♠', '9♣']);
        await expect(shown_cards(other_sheet.locator('.hand'))).toHaveText(['K♠', '9♣']);
        await settle(player, gm);
        expect((await cards_of(gm, alice)).pile).toEqual(['2♥']);
        expect(await get(gm, alice, 'system.scores.luck.value')).toBe(2);
        // Without saying which cards they were
        await expect(chat_cards(gm)).toHaveText([/Draws a card\./, /Discards a card\./]);
        await expect(shown_cards(chat_cards(gm))).toHaveCount(0);

        // Editing something else doesn't change the Luck or the hand
        await enter(field(sheet, 'Str'), 7);
        await expect.poll(() => get(gm, alice, 'system.stats.strength.value')).toBe(7);
        await settle(player, gm);
        expect(await get(gm, alice, 'system.scores.luck.value')).toBe(2);
    });

    test('can reduce Stress', async ({ gm, player }) => {
        await use_cards([gm, player], { stress: true });
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, items: [consequence('Stressed', { rank: 2 })] });
        await set_hand(gm, alice, '2♥', 'K♠', '9♣');
        await settle(gm, player);
        const sheet = await open_sheet(player, alice);
        const hand = shown_cards(sheet.locator('.hand'));
        const button = sheet.getByRole('button', { name: 'Reduce Stress' });
        for (const [card, left, stressed] of [['K♠', ['2♥', '9♣'], ['Stressed 1']], ['2♥', ['9♣'], []]]) {
            await hand.getByText(card).click();
            await button.click();
            await expect(hand).toHaveText(left);
            await settle(player, gm);
            expect((await conditions(gm, alice)).consequences).toEqual(stressed);
        }
        await hand.getByText('9♣').click();
        await expect(sheet.getByRole('button', { name: 'Discard' })).toBeEnabled();
        await expect(button).toBeDisabled();
    });

    test("isn't shown for NPCs, who use the GM's", async ({ gm }) => {
        await use_cards([gm]);
        const goon = await create_actor(gm, { name: 'Goon', system: { npc: true } });
        await expect((await open_sheet(gm, goon)).locator('.hand')).toHaveCount(0);
    });
});

test.describe('Push Your Luck', () => {
    const push = page => window_titled(page, 'Push Your Luck');

    /** Open the dialog from a chat card, and choose cards */
    async function choose_cards(page, card, replace, play) {
        await choose_from_menu(page, card, 'Push Your Luck');
        const [from, to] = [push(page).locator('fieldset').first(), push(page).locator('fieldset').last()];
        await from.getByText(replace).first().click();
        await to.getByText(play).click();
    }
    async function play(page) {
        await push(page).getByRole('button', { name: 'Play Card' }).click();
        await expect(push(page)).toHaveCount(0);
    }

    test('replaces a card, then checks for panic', async ({ gm, player }) => {
        // Marek's example on p. 106
        await use_cards([gm, player], { stress: true });
        const marek = await create_actor(gm, { name: 'Marek', owner: USERS.PLAYER, items: [consequence('Stressed', { rank: 2 }),
            { name: 'Stealth', type: 'skill', system: { rank: 2, default: 'speed' } }] });
        await set_hand(gm, marek, '10♠', '4♣');
        await set_deck(gm, marek, '3♠', '2♥');
        await open_sidebar(player, 'chat');
        await quick_test(player, marek, { stat: 'speed', skill: 'Stealth', tn: 12 });
        const card = test_cards(player, 'Spd/Stealth-12');
        await expect(card).toContainText('Result: Failure! Margin 2');
        await choose_cards(player, card, '3♠', '10♠');
        await expect(push(player).locator('.push-result')).toHaveText(/New total: 17 \(now 10\)\s+Result: Success! Margin 5/);
        await play(player);

        const pushed = card.nth(1);
        await expect(total(pushed)).toHaveText('17');
        await expect(pushed).toContainText('Make a Panic test!');
        await expect(shown_cards(pushed)).toHaveText(['10♠', '2♥']);
        await expect(pushed.locator('.stress-check .panic')).toHaveText('2♥');
        await expect(pushed.locator('.tag')).toHaveText(['Speed +5', 'Stealth +2', 'Luck']);
        await settle(player, gm);
        expect(await cards_of(gm, marek)).toMatchObject({ hand: ['4♣'], pile: ['3♠', '10♠', '2♥'] });
        expect(await get(gm, marek, 'system.scores.luck.value')).toBe(1);
    });

    test('can make a pair, more than once', async ({ gm }) => {
        await use_cards([gm]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice, '8♦', '9♦', '9♣');
        await set_deck(gm, alice, '3♥', '8♠');
        await open_sidebar(gm, 'chat');
        await quick_test(gm, alice, { stat: 'strength', boons: 1 });
        const card = test_cards(gm, 'Str');
        await choose_cards(gm, card, '3♥', '8♦');
        await play(gm);
        await expect(total(card.nth(1))).toHaveText('21');
        await expect(card.nth(1).locator('.tag')).toHaveText(['Strength +5', 'Pairs!', 'Luck']);
        await settle(gm);
        await choose_cards(gm, card.nth(1), '8♦', '9♦');
        await play(gm);
        await expect(total(card.nth(2))).toHaveText('14');
        await expect(shown_cards(card.nth(2))).toHaveText(['9♦', '8♠']);
        // No other cards were flipped
        await settle(gm);
        expect(await cards_of(gm, alice)).toMatchObject({ hand: ['9♣'], pile: ['3♥', '8♠', '8♦', '9♦'] });
    });

    test('can replace a joker, until the hand is refreshed', async ({ gm, player }) => {
        await use_cards([gm, player]);
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await set_hand(gm, alice, '8♦', '9♦');
        await set_deck(gm, alice, 'Joker');
        await open_sidebar(player, 'chat');
        await quick_test(gm, alice, { stat: 'strength', tn: 10 });
        const card = test_cards(player, 'Str-10');
        await expect(card.locator('.refresh-hand')).toBeVisible();
        await choose_cards(player, card, 'Joker', '8♦');
        await play(player);
        await expect(card.nth(1)).toContainText('Result: Success! Margin 3');
        await expect(card.first().locator('.refresh-hand')).toBeHidden();
        await settle(player, gm);
        expect(await cards_of(gm, alice)).toMatchObject({ hand: ['9♦'], pending: null });

        await set_deck(gm, alice, 'Joker');
        await quick_test(gm, alice, { stat: 'strength', tn: 11 });
        const other = test_cards(player, 'Str-11');
        await other.locator('.refresh-hand').click();
        await expect(other.locator('.refresh-hand')).toBeHidden();
        await settle(player, gm);
        await choose_from_menu(player, other, 'Push Your Luck');
        await expect(push(player).locator('[name=replace]')).toBeDisabled();
        // With nothing that can be replaced, no card can be played
        await push(player).locator('fieldset').last().getByText('9♦').click();
        await expect(push(player).getByRole('button', { name: 'Play Card' })).toBeDisabled();
    });

    test('updates Defense, and uses the GM hand for NPCs', async ({ gm }) => {
        await use_cards([gm]);
        const goon = await create_actor(gm, { name: 'Goon' });
        await set_hand(gm, null, '10♦');
        await set_deck(gm, null, '2♣');
        await open_sidebar(gm, 'chat');
        await quick_test(gm, goon, { stat: 'defense', effects: [{ type: 'defense' }], whisper: true });
        const defense = await get(gm, goon, 'system.scores.defense.value');
        expect(await get(gm, goon, 'system.scores.defense.tn')).toBe(defense + 2);
        const card = test_cards(gm, 'Defense');
        await choose_cards(gm, card, '2♣', '10♦');
        await play(gm);
        await expect(card.nth(1)).toHaveClass(/whisper/);
        await expect.poll(() => get(gm, goon, 'system.scores.defense.tn')).toBe(defense + 10);
        await settle(gm);
        expect((await cards_of(gm, null)).hand).toEqual([]);

        await choose_from_menu(gm, card.nth(1), 'Push Your Luck');
        await expect(gm.locator('#notifications')).toContainText("The GM's hand is empty, and Goon plays cards from it");
        await expect(push(gm)).toHaveCount(0);
    });
});

test('chat cards keep the mechanic they were made with', async ({ gm }) => {
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, system: luck(2) });
    await set_dice(gm, 4);
    await quick_test(gm, alice, { stat: 'strength' });
    await use_cards([gm]);
    await set_hand(gm, alice, '8♦');
    await set_deck(gm, alice, '3♥');
    await quick_test(gm, alice, { stat: 'dexterity' });
    await open_sidebar(gm, 'chat');

    await set_dice(gm, 6, 7);
    await choose_from_menu(gm, test_cards(gm, 'Str'), 'Push Your Luck');
    await expect(test_cards(gm, 'Str').nth(1).locator('.die')).toHaveText(['6', '7']);
    await settle(gm);

    await gm.evaluate(() => game.settings.set('saga-machine', 'mechanic', 'dice'));
    await reload(gm);
    await open_sidebar(gm, 'chat');
    await choose_from_menu(gm, test_cards(gm, 'Dex'), 'Push Your Luck');
    await expect(window_titled(gm, 'Push Your Luck').locator('.playing-card')).toHaveText(['3♥', '8♦']);
});
