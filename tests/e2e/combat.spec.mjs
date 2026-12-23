/**
 * Turns and rounds: Fast turns, then NPCs, then Slow turns
 */
import { test, expect, USERS } from '../support/fixtures.mjs';
import { begin_round, combatant, control, create_combat, expect_order, expect_turn, start } from '../support/combat.mjs';
import { chat_cards, consequence, expect_all_dice_rolled, get, set_dice, settle, window_titled } from '../support/world.mjs';

const owner = USERS.PLAYER;
const ALICE = { name: 'Alice', owner };                             // Slow, unless changed
const BOB = { name: 'Bob', owner: USERS.PLAYER_2 };
const GOON = { name: 'Goon' };

const toggle = (page, name) => combatant(page, name).locator('.dlturnorder').click();

test.describe('order', () => {
    test('starting sorts by turn type, and begins with the first', async ({ gm, player }) => {
        await create_combat([gm, player], ALICE, GOON, { ...BOB, fast: true });
        await start(gm);
        for (const page of [gm, player]) {
            await expect_order(page, ['Bob', 'Goon', 'Alice']);
            await expect_turn(page, 1, 'Bob');
            await expect(page.locator('#combat .dlturnorder')).toHaveText(['FAST', 'NPC', 'SLOW']);
        }
    });

    test('next turn goes in order, and then to the next round', async ({ gm }) => {
        await create_combat([gm], ALICE, GOON, { ...BOB, fast: true });
        await start(gm);
        await control(gm, 'nextTurn');
        await expect_turn(gm, 1, 'Goon');
        await control(gm, 'nextTurn');
        await expect_turn(gm, 1, 'Alice');
        await control(gm, 'nextTurn');
        await begin_round(gm);
        await expect_turn(gm, 2, 'Bob');
        await control(gm, 'nextRound');
        await begin_round(gm);
        await expect_turn(gm, 3, 'Bob');
    });

    test('going back a round does not begin a new one', async ({ gm }) => {
        await create_combat([gm], ALICE, GOON);
        await start(gm);
        await control(gm, 'nextRound');
        await begin_round(gm);
        await control(gm, 'previousRound');
        await expect(gm.locator('#combat .encounter-title')).toHaveText('Round 1');
        await settle(gm);
        await expect(window_titled(gm, 'Begin New Round?')).toHaveCount(0);
    });
});

test.describe('changing between Fast and Slow', () => {
    test('goes to the end of the new group', async ({ gm, player }) => {
        await create_combat([gm, player], ALICE, { ...BOB, fast: true }, { name: 'Cat', owner, fast: true }, { name: 'Dan', owner });
        await start(gm);
        await expect_order(gm, ['Bob', 'Cat', 'Alice', 'Dan']);

        await toggle(player, 'Alice');
        for (const page of [gm, player]) await expect_order(page, ['Bob', 'Cat', 'Alice', 'Dan']);
        await expect(combatant(player, 'Alice').locator('.dlturnorder')).toHaveText('FAST');
        await toggle(player, 'Dan');
        await toggle(player, 'Cat');
        for (const page of [gm, player]) await expect_order(page, ['Bob', 'Alice', 'Dan', 'Cat']);
        await toggle(player, 'Cat');
        for (const page of [gm, player]) await expect_order(page, ['Bob', 'Alice', 'Dan', 'Cat']);
        await toggle(player, 'Alice');
        for (const page of [gm, player]) await expect_order(page, ['Bob', 'Dan', 'Cat', 'Alice']);
    });

    test('does nothing for NPCs, or for characters a player does not own', async ({ gm, player }) => {
        const { Goon, Bob } = await create_combat([gm, player], ALICE, BOB, GOON);
        await start(gm);
        await toggle(gm, 'Goon');
        await toggle(player, 'Bob');
        await settle(player, gm);
        expect(await get(gm, Goon, 'system.fast_turn')).toBe(false);
        expect(await get(gm, Bob, 'system.fast_turn')).toBe(false);
        await expect_order(gm, ['Goon', 'Alice', 'Bob']);
    });

    test('during your own turn passes it to whoever is next', async ({ gm }) => {
        await create_combat([gm], { ...ALICE, fast: true }, { ...BOB, fast: true }, { name: 'Cat', owner, fast: true }, GOON);
        await start(gm);
        await control(gm, 'nextTurn');
        await expect_turn(gm, 1, 'Bob');
        await toggle(gm, 'Bob');
        await expect_order(gm, ['Alice', 'Cat', 'Goon', 'Bob']);
        await expect_turn(gm, 1, 'Cat');
    });

    test('when it is not your turn does not change whose it is', async ({ gm }) => {
        await create_combat([gm], { ...ALICE, fast: true }, GOON, BOB);
        await start(gm);
        await control(gm, 'nextTurn');
        await expect_turn(gm, 1, 'Goon');
        await toggle(gm, 'Bob');
        await expect_order(gm, ['Alice', 'Bob', 'Goon']);
        await expect_turn(gm, 1, 'Goon');
    });

    test('before the first turn of a round is over, the first in order still goes first', async ({ gm }) => {
        await create_combat([gm], ALICE, GOON);
        await start(gm);
        await expect_turn(gm, 1, 'Goon');
        await toggle(gm, 'Alice');
        await expect_order(gm, ['Alice', 'Goon']);
        await expect_turn(gm, 1, 'Alice');
    });
});

test.describe('players', () => {
    test('can end their own turn', async ({ gm, player }) => {
        await create_combat([gm, player], { ...ALICE, fast: true }, GOON);
        await start(gm);
        await control(player, 'nextTurn');
        for (const page of [gm, player]) await expect_turn(page, 1, 'Goon');
    });

    test('cannot begin a new round', async ({ gm, player }) => {
        await create_combat([gm, player], ALICE, GOON);
        await start(gm);
        await control(gm, 'nextTurn');
        await expect_turn(player, 1, 'Alice');
        await control(player, 'nextTurn');
        await expect(player.locator('#notifications')).toContainText('Only the GM can change the round.');
        await settle(player, gm);
        for (const page of [gm, player]) {
            await expect_turn(page, 1, 'Alice');
            await expect(window_titled(page, 'Begin New Round?')).toHaveCount(0);
        }
    });
});

test.describe('a new round', () => {
    test('sets defenses, and lists them for the GM only', async ({ gm, player }) => {
        const { Alice, Bob, Goon } = await create_combat([gm, player], ALICE,
            { ...BOB, stats: { determination: 9, charisma: 9 } }, { ...GOON, hidden: true }, { name: 'Truck', type: 'vehicle' });
        await set_dice(gm, 1, 6, 10);                                       // In the order they were added
        await control(gm, 'startCombat');
        await begin_round(gm, 'Yes');
        await expect_all_dice_rolled(gm);

        // The score plus the die. Bob's Willpower is the median of 5, 9 and 9.
        for (const [actor, defense, willpower] of [[Alice, 6, 6], [Bob, 11, 15], [Goon, 15, 15]]) {
            expect(await get(gm, actor, 'system.scores.defense.tn')).toBe(defense);
            expect(await get(gm, actor, 'system.scores.willpower.tn')).toBe(willpower);
        }

        const card = chat_cards(gm, 'Defenses This Round');
        await expect(card).toHaveCount(1);
        const rows = await card.locator('tbody tr').evaluateAll(rows =>
            rows.map(r => [...r.cells].map(c => c.textContent.trim()).join(' ')));
        expect(rows).toEqual(['PCs', 'Alice 6 6', 'Bob 11 15', 'NPCs', 'Goon 15 15', 'Truck 10 —']);
        // 1 is an obstacle in a chase, and 9 or 10 a leg up
        await expect(card.locator('.failure')).toHaveText(['6', '6']);
        await expect(card.locator('.success')).toHaveText(['15', '15']);

        // Players see the round, but not hidden combatants or anyone's defenses
        await settle(player);
        await expect(chat_cards(player, 'Defenses This Round')).toHaveCount(0);
        await expect(chat_cards(player, 'Round 1')).toContainText('Alice');
        for (const page of [gm, player]) await expect(chat_cards(page, 'Choose a Fast or Slow turn')).not.toContainText('Goon');
    });

    test('that is declined changes nothing else', async ({ gm }) => {
        const { Alice } = await create_combat([gm], ALICE);
        await start(gm);
        await expect_turn(gm, 1, 'Alice');
        expect(await get(gm, Alice, 'system.scores.defense.tn')).toBe(0);
        await expect(chat_cards(gm)).toHaveCount(0);
    });

    test('tests for Dying, and reminds about Bleeding', async ({ gm }) => {
        const items = [consequence('Grave Wound', { rank: 14 }), consequence('Dying'),
            consequence('Bleeding', { rank: 3, specialized: true, specialization: 'cut' })];
        await create_combat([gm], { ...ALICE, items }, GOON);
        // Defense for each, and then Endurance for Alice
        await set_dice(gm, 5, 5, 2);
        await control(gm, 'startCombat');
        await begin_round(gm, 'Yes');
        await expect_all_dice_rolled(gm);

        await expect(chat_cards(gm, 'Choose a Fast or Slow turn')).toContainText('Bleeding, Dying, Grave Wound');
        await expect(chat_cards(gm, 'Alice is Dying!')).toHaveCount(1);
        await expect(chat_cards(gm, 'Goon is')).toHaveCount(0);
        // Wound Total 14 is 4 past Health, and 2 + 5 beats that
        await expect(chat_cards(gm, 'End-4')).toContainText('Success');
        await expect(chat_cards(gm, 'Alice is Bleeding!').locator('.damage')).toHaveText('3');
        await expect(chat_cards(gm, 'Alice is Bleeding!').locator('.damage-type')).toHaveText('cut');
    });

    test('works with a combatant that has no actor', async ({ gm }) => {
        await create_combat([gm], { name: 'Trap', actor: false }, ALICE);
        await set_dice(gm, 4);
        await control(gm, 'startCombat');
        await begin_round(gm, 'Yes');
        await expect_all_dice_rolled(gm);
        await expect_order(gm, ['Trap', 'Alice']);
        await expect(combatant(gm, 'Trap').locator('.dlturnorder')).toHaveText('NPC');
        await expect(chat_cards(gm, 'Defenses This Round').locator('tr').filter({ hasText: 'Trap' })).toHaveText(/Trap\s*—\s*—/);
        await expect(chat_cards(gm, 'Choose a Fast or Slow turn')).toContainText('Trap');
    });
});
