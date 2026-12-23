/**
 * Applying damage to an actor, from a chat card
 *
 * Characters here have 5 in every stat, so Health is Strength + Endurance = 10
 */
import { test, expect, USERS } from '../support/fixtures.mjs';
import { armor, chat_cards, choose_from_menu, conditions, consequence, create_actor, create_scene, damage_card, get,
    open_sheet, open_sidebar, set_random, settle, trait, window_titled } from '../support/world.mjs';

/** Create the player's character, apply the hits to it, and return its consequences and statuses */
async function hit(gm, player, { items = [], stats }, ...hits) {
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, character: true, items, stats });
    await set_random(player);
    const label = await damage_card(gm, ...hits);
    await open_sidebar(player, 'chat');
    await choose_from_menu(player, chat_cards(player, label), 'Apply Damage');
    await settle(gm, player);
    return { alice, ...await conditions(gm, alice) };
}

const immune = (name, specialization) => trait(name, {}, { ranked: false, specialized: true, specialization });

test.describe('armor', () => {
    const worn = [armor('Mail', 'Armor 3')];
    for (const [name, pierce, wound] of [
        ['reduces damage', 0, 2],
        ['Pierce ignores part of it', 2, 4],
        ['Pierce higher than the armor does not add damage', 6, 5],
        ['Ignores passes all of it', -1, 5]
    ])
        test(name, async ({ gm, player }) => {
            const { consequences, statuses } = await hit(gm, player, { items: worn }, { damage: 5, pierce });
            expect(consequences).toEqual([`Wound ${wound}`]);
            expect(statuses).toEqual(['Wound']);
        });

    test('that stops all of it leaves no wound', async ({ gm, player }) => {
        const { consequences, statuses } = await hit(gm, player, { items: worn }, { damage: 3 });
        expect({ consequences, statuses }).toEqual({ consequences: [], statuses: [] });
        await expect(window_titled(player, 'Describe')).toHaveCount(0);
    });
});

test.describe('traits', () => {
    for (const [name, damage, expected, message] of [
        ['Immunity', 5, [], 'Ignoring damage'],
        ['Vulnerability', 3, ['Wound 6'], 'Doubling damage'],
        ['Resistance', 5, ['Wound 2'], 'Halving damage']
    ]) {
        // Several types may be listed, with capital letters
        const items = [immune(name, 'Fr, Cut')];
        test(name, async ({ gm, player }) => {
            expect((await hit(gm, player, { items }, { damage })).consequences).toEqual(expected);
            await expect(chat_cards(player, message)).toHaveCount(1);
        });
        test(`${name} to another type`, async ({ gm, player }) => {
            expect((await hit(gm, player, { items }, { damage, type: 'pi' })).consequences).toEqual([`Wound ${damage}`]);
            await expect(chat_cards(player, message)).toHaveCount(0);
        });
    }
});

test.describe('wounds', () => {
    const names = list => list.map(c => c.replace(/ \(.*\)/, ''));

    test('are described by their type', async ({ gm, player }) => {
        const { alice } = await hit(gm, player, {}, { damage: 3, type: 'pi' });
        const dialog = window_titled(player, 'Describe Wound');
        await expect(dialog.locator('[name=descriptor]')).toHaveValue('arm stab');
        await dialog.getByRole('button', { name: 'OK' }).click();
        await expect.poll(async () => (await conditions(gm, alice)).consequences).toEqual(['Wound (arm stab) 3']);
    });

    test('fatigue damage gives Fatigue', async ({ gm, player }) => {
        const { consequences, statuses } = await hit(gm, player, {}, { damage: 3, type: 'fat' });
        expect({ consequences, statuses }).toEqual({ consequences: ['Fatigue 3'], statuses: ['Fatigue'] });
        await expect(window_titled(player, 'Describe Fatigue').locator('[name=descriptor]')).toHaveValue('tired');
    });

    test('a critical hit gives a Grave Wound', async ({ gm, player }) => {
        const { consequences, statuses } = await hit(gm, player, {}, { damage: 3, critical: true });
        expect({ consequences, statuses }).toEqual({ consequences: ['Grave Wound 3'], statuses: ['Grave Wound'] });
    });

    test('a Grave Wound is drawn from the table, if there is one', async ({ gm, player }) => {
        await gm.evaluate(() => RollTable.create({ name: 'Grave Wounds', formula: '1d1', ownership: { default: 2 },
            results: [{ type: 'text', description: 'Lost Eye: Half blind', range: [1, 1] }] }));
        const { alice } = await hit(gm, player, {}, { damage: 3, critical: true });
        const dialog = window_titled(player, 'Describe Grave Wound');
        await expect(dialog.locator('[name=descriptor]')).toHaveValue('Lost Eye');
        await dialog.getByRole('button', { name: 'OK' }).click();
        await expect.poll(async () => (await conditions(gm, alice)).consequences).toEqual(['Grave Wound (Lost Eye) 3']);
        const description = await gm.evaluate(uuid => fromUuidSync(uuid).items.contents[0].system.description, alice);
        expect(description).toContain('Half blind');
    });

    test('Wound Total one below Health is not dying', async ({ gm, player }) => {
        const items = [consequence('Wound', { rank: 6 })];
        const { consequences } = await hit(gm, player, { items }, { damage: 3 });
        expect(consequences).toEqual(['Wound 3', 'Wound 6']);
    });

    test('Wound Total reaching Health gives a Grave Wound and Dying', async ({ gm, player }) => {
        const items = [consequence('Wound', { rank: 7 })];
        const { consequences, statuses } = await hit(gm, player, { items }, { damage: 3 });
        expect(consequences).toEqual(['Dying 1', 'Grave Wound 3', 'Wound 7']);
        expect(statuses).toEqual(['Dying', 'Grave Wound', 'Wound']);
        await expect(chat_cards(gm, 'Alice takes a Grave Wound')).toHaveCount(1);
    });

    test('Dying increases with each multiple of Health', async ({ gm, player }) => {
        const { consequences } = await hit(gm, player, {}, { damage: 20 });
        expect(consequences).toEqual(['Dying 2', 'Grave Wound 20']);
    });

    test('any damage past Health increases Dying', async ({ gm, player }) => {
        const items = [consequence('Grave Wound', { rank: 12 }), consequence('Dying')];
        const { consequences } = await hit(gm, player, { items }, { damage: 1 });
        expect(consequences).toEqual(['Dying 2', 'Grave Wound 1', 'Grave Wound 12']);
    });

    test('Dying 3 is dead', async ({ gm, player }) => {
        const { consequences, statuses } = await hit(gm, player, {}, { damage: 30 });
        expect(consequences).toEqual(['Dying 3', 'Grave Wound 30']);
        expect(statuses).toEqual(['Defeated', 'Dying', 'Grave Wound']);
        await expect(chat_cards(gm, 'Alice is dead')).toHaveCount(1);
    });

    test('Fatigue reaching Health may knock someone out, but not kill them', async ({ gm, player }) => {
        const items = [consequence('Fatigue', { rank: 6 })];
        const { consequences } = await hit(gm, player, { items }, { damage: 5, type: 'fat' });
        expect(consequences).toEqual(['Fatigue 5', 'Fatigue 6']);
        await expect(chat_cards(gm, 'must succeed at an End-11 test')).toHaveCount(1);
    });

    test('hits at the same moment each count the ones before', async ({ gm, player }) => {
        const { consequences, statuses } = await hit(gm, player, {}, { damage: 6 }, { damage: 4 }, { damage: 1 });
        // 6 is a Wound, 4 more reaches Health, and 1 more is past it, but not by enough to be dying again
        expect(names(consequences)).toEqual(['Dying 1', 'Grave Wound 1', 'Grave Wound 4', 'Wound 6']);
        expect(statuses).toEqual(['Dying', 'Grave Wound', 'Wound']);
    });

    test('only the first hit of a critical is critical', async ({ gm, player }) => {
        const { consequences } = await hit(gm, player, {}, { damage: 2, critical: true }, { damage: 3 });
        expect(consequences).toEqual(['Grave Wound 2', 'Wound 3']);
    });
});

test.describe('who is damaged', () => {
    test('dropping the card on a sheet', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice', items: [armor('Mail', 'Armor 1')] });
        const label = await damage_card(gm, { damage: 4 });
        await open_sidebar(gm, 'chat');
        const sheet = await open_sheet(gm, alice);
        await chat_cards(gm, label).dragTo(sheet);
        await expect.poll(() => conditions(gm, alice)).toEqual({ consequences: ['Wound 3'], statuses: ['Wound'] });
    });

    test('dropping the card on a stash gives a warning', async ({ gm }) => {
        const loot = await create_actor(gm, { name: 'Loot', type: 'stash' });
        const label = await damage_card(gm, { damage: 4 });
        await open_sidebar(gm, 'chat');
        const sheet = await open_sheet(gm, loot);
        await chat_cards(gm, label).dragTo(sheet);
        await expect(gm.locator('#notifications')).toContainText("Loot can't take damage.");
        await settle(gm);
        expect(await get(gm, loot, 'items.size')).toBe(0);
    });

    test.describe('with tokens', () => {
        test.use({ canvas: true });

        test('every selected token except a stash, which gives a warning', async ({ gm }) => {
            const actors = [];
            for (const [name, type] of [['Alice', 'character'], ['Loot', 'stash'], ['Truck', 'vehicle'], ['Bob', 'character']])
                actors.push(await create_actor(gm, { name, type }));
            const tokens = await create_scene([gm], actors, { actorLink: true });
            await gm.evaluate(uuids => uuids.forEach(uuid => fromUuidSync(uuid).object.control({ releaseOthers: false })),
                tokens.slice(0, 3));
            const label = await damage_card(gm, { damage: 4 });
            await open_sidebar(gm, 'chat');
            await choose_from_menu(gm, chat_cards(gm, label), 'Apply Damage');
            await expect(gm.locator('#notifications')).toContainText("Loot can't take damage.");
            await settle(gm);
            const [alice, loot, truck, bob] = await Promise.all(actors.map(a => conditions(gm, a)));
            expect(alice.consequences).toEqual(['Wound 4']);
            expect(loot.consequences).toEqual([]);
            expect(truck.consequences).toEqual(['Wound 4']);
            expect(bob.consequences).toEqual([]);
        });
    });
});
