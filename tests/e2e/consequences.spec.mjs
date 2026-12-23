/**
 * Consequences are items, and each standard one has a matching status on the actor. However one is added or removed,
 * both should be.
 */
import { test, expect, USERS } from '../support/fixtures.mjs';
import { chat_cards, choose_from_menu, conditions, consequence, create_actor, create_items, create_scene, enter, get,
    item_row, open_sheet, open_sidebar, open_status_menu, open_tab, set_random, settle, window_titled } from '../support/world.mjs';

/** Check the actor's consequences and statuses, once everything has finished */
async function expect_conditions(page, actor, consequences, statuses) {
    await settle(page);
    expect(await conditions(page, actor)).toEqual({ consequences, statuses });
}

test.describe('on the canvas', () => {
    test.use({ canvas: true });

    /** Create a character with a token, and return a function that clicks on one of its statuses */
    async function with_token(gm, items = []) {
        await create_actor(gm, { name: 'Alice', items });
        const alice = await gm.evaluate(() => game.actors.getName('Alice').uuid);
        const [token] = await create_scene([gm], [alice], { actorLink: true });
        const toggle = async status => {
            const menu = gm.locator('#token-hud .status-effects');
            if (!await menu.isVisible()) await open_status_menu(gm, token);
            await menu.locator(`[data-status-id="${status}"]`).click();
        };
        return { alice, toggle };
    }

    test('the token menu adds and removes both', async ({ gm }) => {
        const { alice, toggle } = await with_token(gm);
        await toggle('stunned');
        await expect_conditions(gm, alice, ['Stunned 1'], ['Stunned']);
        await toggle('stunned');
        await expect_conditions(gm, alice, [], []);
    });

    test('Defeated is only a status', async ({ gm }) => {
        const { alice, toggle } = await with_token(gm);
        await toggle('defeated');
        await expect_conditions(gm, alice, [], ['Defeated']);

        // It is kept when statuses are matched to other consequences
        await toggle('stunned');
        await expect_conditions(gm, alice, ['Stunned 1'], ['Defeated', 'Stunned']);
        await toggle('stunned');
        await expect_conditions(gm, alice, [], ['Defeated']);
        await toggle('defeated');
        await expect_conditions(gm, alice, [], []);
    });

    for (const name of ['Fear', 'Desire', 'Fixation', 'Bleeding'])
        test(`${name} asks for its subject`, async ({ gm }) => {
            const { alice, toggle } = await with_token(gm);
            await toggle(name.toLowerCase());
            const dialog = window_titled(gm, `Specify Subject of ${name}`);
            await dialog.locator('[name=subject]').fill('Spiders');
            await dialog.getByRole('button', { name: 'OK' }).click();
            await expect(dialog).toHaveCount(0);
            await expect_conditions(gm, alice, [`${name} (Spiders) 1`], [name]);
        });

    for (const name of ['Wound', 'Grave Wound', 'Fatigue'])
        test(`${name} asks for its descriptor and value`, async ({ gm }) => {
            const { alice, toggle } = await with_token(gm);
            await toggle(name.toLowerCase().replace(' ', '-'));
            const dialog = window_titled(gm, `Specify Descriptor and Value of ${name}`);
            await dialog.locator('[name=subject]').fill('left arm');
            await dialog.locator('[name=value]').fill('4');
            await dialog.getByRole('button', { name: 'OK' }).click();
            await expect(dialog).toHaveCount(0);
            await expect_conditions(gm, alice, [`${name} (left arm) 4`], [name]);
        });

    test('the subject can be entered with only the keyboard, or left out', async ({ gm }) => {
        const { alice, toggle } = await with_token(gm);
        const dialog = window_titled(gm, 'Specify Subject of Fear');
        await toggle('fear');
        await expect(dialog.locator('[name=subject]')).toBeFocused();
        await gm.keyboard.type('Heights');
        await gm.keyboard.press('Enter');
        await expect(dialog).toHaveCount(0);
        await expect_conditions(gm, alice, ['Fear (Heights) 1'], ['Fear']);

        await toggle('fear');
        await expect_conditions(gm, alice, [], []);
        await toggle('fear');
        await expect(dialog.locator('[name=subject]')).toBeFocused();
        await gm.keyboard.type('Spiders');
        await gm.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await settle(gm);
        await expect_conditions(gm, alice, ['Fear 1'], ['Fear']);
    });

    test('a new Desire replaces the old one', async ({ gm }) => {
        const { alice, toggle } = await with_token(gm);
        // Two at once can only happen by adding the item directly, as dropping it on the sheet does
        await create_items(gm, alice, consequence('Prone'));
        await toggle('desire');
        const dialog = window_titled(gm, 'Specify Subject of Desire');
        await expect(dialog).toBeVisible();
        await create_items(gm, alice, consequence('Desire', { specialized: true, specialization: 'Gold' }));
        await dialog.locator('[name=subject]').fill('Fame');
        await dialog.getByRole('button', { name: 'OK' }).click();
        await expect.poll(() => conditions(gm, alice)).toEqual(
            { consequences: ['Desire (Fame) 1', 'Prone 1'], statuses: ['Desire', 'Prone'] });
    });

    test('removing one of several wounds asks which', async ({ gm }) => {
        const wound = (specialization, rank) => consequence('Wound', { specialized: true, specialization, rank });
        const { alice, toggle } = await with_token(gm, [wound('arm', 2), wound('leg', 3)]);
        await expect_conditions(gm, alice, ['Wound (arm) 2', 'Wound (leg) 3'], ['Wound']);

        const remove = async text => {
            await toggle('wound');
            const dialog = window_titled(gm, 'Select Which Wound to Remove');
            const id = await gm.evaluate(({ alice, text }) => fromUuidSync(alice).items
                .find(i => i.system.specialization === text).id, { alice, text });
            await expect(dialog.locator('form')).toContainText(`Wound (${text})`);
            await dialog.locator(`input[value="${id}"]`).check();
            await dialog.getByRole('button', { name: 'Remove' }).click();
            await expect(dialog).toHaveCount(0);
        };
        await remove('arm');
        await expect_conditions(gm, alice, ['Wound (leg) 3'], ['Wound']);
        await remove('leg');
        await expect_conditions(gm, alice, [], []);
    });
});

test.describe('on the sheet', () => {
    test('adding, changing and deleting', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice' });
        await create_items(gm, alice, consequence('Stunned'));
        await expect_conditions(gm, alice, ['Stunned 1'], ['Stunned']);
        const sheet = await open_sheet(gm, alice);
        await open_tab(sheet, 'Combat');

        const rank = item_row(sheet, 'Stunned').locator('[data-name="system.rank"]');
        await enter(rank, 2);
        await expect.poll(() => conditions(gm, alice)).toEqual({ consequences: ['Stunned 2'], statuses: ['Stunned'] });

        await item_row(sheet, 'Stunned').locator('.item-delete').click();
        await expect.poll(() => conditions(gm, alice)).toEqual({ consequences: [], statuses: [] });
        await expect_conditions(gm, alice, [], []);
    });

    test('lowering its value to 0 removes both', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice', items: [consequence('Stunned')] });
        await expect_conditions(gm, alice, ['Stunned 1'], ['Stunned']);
        const sheet = await open_sheet(gm, alice);
        await open_tab(sheet, 'Combat');
        const rank = item_row(sheet, 'Stunned').locator('[data-name="system.rank"]');
        await enter(rank, 0);
        await expect.poll(() => conditions(gm, alice)).toEqual({ consequences: [], statuses: [] });
    });

    test('a consequence that is not a standard one has no status', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice' });
        await create_items(gm, alice, consequence('Cursed'));
        await expect_conditions(gm, alice, ['Cursed 1'], []);
    });

    test('dropping one from the sidebar', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice' });
        const [prone] = await create_items(gm, null, consequence('Prone', { description: 'Lying down' }));
        await open_sidebar(gm, 'items');
        const sheet = await open_sheet(gm, alice);
        const id = await get(gm, prone, 'id');
        await gm.locator(`#items [data-entry-id="${id}"]`).dragTo(sheet);
        await expect.poll(() => conditions(gm, alice)).toEqual({ consequences: ['Prone 1'], statuses: ['Prone'] });
        await expect_conditions(gm, alice, ['Prone 1'], ['Prone']);
    });
});

test.describe('damage', () => {
    /** Apply damage to the player's character from a chat card */
    async function hit(gm, player, damage) {
        await gm.evaluate(damage => ChatMessage.create({ content:
            `<div>Hit <span class="damage" data-pierce="-1">${damage}</span> <span class="damage-type">cut</span></div>` }), damage);
        await open_sidebar(player, 'chat');
        await choose_from_menu(player, chat_cards(player, `Hit ${damage}`).last(), 'Apply Damage');
        const dialog = window_titled(player, 'Describe');
        await expect(dialog).toBeVisible();
        return dialog;
    }

    // Health is Strength + Endurance, so 10
    test('a wound asks for its descriptor', async ({ gm, player }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, character: true });
        await set_random(player);
        const dialog = await hit(gm, player, 3);
        await dialog.locator('input[type=text]').first().fill('ugly cut');
        await dialog.getByRole('button').last().click();
        await expect(dialog).toHaveCount(0);
        await expect_conditions(player, alice, ['Wound (ugly cut) 3'], ['Wound']);
    });

    test('Wound Total reaching Health gives a Grave Wound and Dying', async ({ gm, player }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, character: true });
        await set_random(player);
        await hit(gm, player, 10);
        await settle(gm, player);
        const { consequences, statuses } = await conditions(gm, alice);
        expect(statuses).toEqual(['Dying', 'Grave Wound']);
        expect(consequences).toHaveLength(2);
        expect(consequences[0]).toBe('Dying 1');
        expect(consequences[1]).toMatch(/^Grave Wound.* 10$/);
    });
});

test.describe('where a consequence comes from', () => {
    test.use({ canvas: true });

    const IMAGE = 'icons/svg/aura.svg';

    /** Add Stunned with the token menu, and return the item it gave */
    async function stun(gm, items = []) {
        const alice = await create_actor(gm, { name: 'Alice', items });
        const [token] = await create_scene([gm], [alice], { actorLink: true });
        const world = await gm.evaluate(() => game.items.map(i => i.id));
        const menu = await open_status_menu(gm, token);
        await menu.locator('[data-status-id="stunned"]').click();
        await settle(gm);
        expect(await gm.evaluate(() => game.items.map(i => i.id)), 'No world items should be created').toEqual(world);
        const stunned = await gm.evaluate(alice => fromUuidSync(alice).items.filter(i => i.name === 'Stunned')
            .map(i => ({ rank: i.system.rank, description: i.system.description, img: i.img })), alice);
        expect(stunned).toHaveLength(1);
        return stunned[0];
    }

    /** The description of Stunned in the system's own compendium */
    const compendium = gm => gm.evaluate(async () => {
        const pack = game.packs.get('saga-machine.consequences');
        return (await pack.getDocument(pack.index.getName('Stunned')._id)).system.description;
    });

    test("the actor's own comes first", async ({ gm }) => {
        await create_items(gm, null, consequence('Stunned', { description: 'From the world' }));
        // Without any value it has no status, so the menu is still able to add one
        const stunned = await stun(gm, [consequence('Stunned', { rank: 0, description: 'From the actor' })]);
        expect(stunned.description).toBe('From the actor');
    });

    test('then the world, with its own image', async ({ gm }) => {
        await create_items(gm, null, consequence('Stunned', { rank: 2, description: 'From the world' }, { img: IMAGE }));
        expect(await stun(gm)).toEqual({ rank: 2, description: 'From the world', img: IMAGE });
    });

    test('then the compendiums', async ({ gm }) => {
        const description = await compendium(gm);
        expect(description).toBeTruthy();
        const stunned = await stun(gm);
        expect(stunned).toMatchObject({ rank: 1, description });
        expect(stunned.img).toMatch(/images\/consequences\/stunned\.svg$/);
    });

    test('skipping an uncustomized one in the world', async ({ gm }) => {
        await create_items(gm, null, consequence('Stunned'));
        expect((await stun(gm)).description).toBe(await compendium(gm));
    });

    test('then a blank one', async ({ gm }) => {
        // Hide it from the compendiums, as if this system had none by that name
        await gm.evaluate(() => {
            for (const pack of game.packs)
                for (const entry of pack.index.filter(e => e.name === 'Stunned')) pack.index.delete(entry._id);
        });
        const stunned = await stun(gm);
        expect(stunned).toMatchObject({ rank: 1, description: '' });
        expect(stunned.img).toMatch(/images\/consequences\/stunned\.svg$/);
    });
});
