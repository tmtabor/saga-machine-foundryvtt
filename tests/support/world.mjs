/**
 * Helpers for setting up a world, and for waiting until something has happened in it
 *
 * Code may set up data directly, but what a test is about should be done through the page, as a user would.
 */
import { expect } from '@playwright/test';

/*********
 * DICE  *
 *********/

/**
 * Set the results of the next d10s rolled on this page, in order. The system's own roll code still runs.
 *
 * Once some have been set, rolling more dice than were set is an error, which fails the test.
 *
 * @param {Page} page
 * @param {...number} results
 */
export async function set_dice(page, ...results) {
    await page.evaluate(results => {
        const queue = [...results];
        globalThis.test_dice = queue;
        CONFIG.Dice.randomUniform = () => {
            if (!queue.length) throw new Error('More dice were rolled than the test expected');
            return (10.5 - queue.shift()) / 10;     // The opposite of DiceTerm#mapRandomFace, for ten faces
        };
    }, results);
}

/**
 * Check that every die set by set_dice() was rolled
 *
 * @param {Page} page
 */
export async function expect_all_dice_rolled(page) {
    expect(await page.evaluate(() => globalThis.test_dice), 'Every die should have been rolled').toEqual([]);
}

/**
 * Set the result of Math.random(), which the system uses to describe wounds. 0 picks the first of each list.
 *
 * @param {Page} page
 * @param {number} value
 */
export async function set_random(page, value = 0) {
    await page.evaluate(value => { Math.random = () => value; }, value);
}

/*************
 * DOCUMENTS *
 *************/

/**
 * Create an actor, and wait until everything that follows from that has finished
 *
 * @param {Page} page - The page of a GM
 * @param {object} data
 * @param {string} [data.name]
 * @param {string} [data.type]
 * @param {string} [data.owner] - The name of a player who owns it
 * @param {boolean} [data.character] - Also make it the owner's assigned character
 * @param {object} [data.stats] - A value for each stat that isn't 5
 * @param {object} [data.system]
 * @param {object[]} [data.items]
 * @return {Promise<string>} - The actor's UUID
 */
export async function create_actor(page, { name = 'Alice', type = 'character', owner, character, stats = {},
    system = {}, items = [], ...rest } = {}) {
    const uuid = await page.evaluate(async ({ name, type, owner, character, stats, system, items, rest }) => {
        const user = owner && game.users.getName(owner);
        const data = { name, type, system: foundry.utils.deepClone(system), ...rest };
        if (user) data.ownership = { default: 0, [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER };
        for (const [stat, value] of Object.entries(stats))
            foundry.utils.setProperty(data.system, `stats.${stat}.value`, value);
        const actor = await Actor.create(data);
        if (items.length) await actor.createEmbeddedDocuments('Item', items);
        if (user && character) await user.update({ character: actor.id });
        return actor.uuid;
    }, { name, type, owner, character, stats, system, items, rest });
    await settle(page);
    return uuid;
}

/**
 * Create items, on an actor if given one, or otherwise in the world
 *
 * @param {Page} page
 * @param {string|null} actor - The actor's UUID
 * @param {...object} items
 * @return {Promise<string[]>} - The UUID of each item
 */
export async function create_items(page, actor, ...items) {
    const uuids = await page.evaluate(async ({ actor, items }) => {
        const parent = actor ? await fromUuid(actor) : null;
        return (await Item.create(items, { parent })).map(item => item.uuid);
    }, { actor, items });
    await settle(page);
    return uuids;
}

/**
 * Update any document
 *
 * @param {Page} page
 * @param {string} uuid
 * @param {object} changes
 */
export async function update(page, uuid, changes) {
    await page.evaluate(async ({ uuid, changes }) => { await (await fromUuid(uuid)).update(changes); }, { uuid, changes });
    await settle(page);
}

/**
 * Read a value from a document, such as system.scores.health.max
 *
 * @param {Page} page
 * @param {string} uuid
 * @param {string} path
 * @param {boolean} [saved] - Read the saved value, instead of the one calculated from it
 * @return {Promise<*>}
 */
export function get(page, uuid, path, saved = false) {
    return page.evaluate(({ uuid, path, saved }) => {
        const document = fromUuidSync(uuid);
        return foundry.utils.getProperty(saved ? document?._source : document, path);
    }, { uuid, path, saved });
}

/**
 * The actor's consequences and statuses, in alphabetical order
 *
 * @param {Page} page
 * @param {string} uuid
 * @return {Promise<{consequences: string[], statuses: string[]}>} - Each consequence is its full name and rank
 */
export function conditions(page, uuid) {
    return page.evaluate(uuid => {
        const actor = fromUuidSync(uuid);
        return {
            consequences: actor.items.filter(i => i.type === 'consequence')
                .map(i => `${i.system.full_name} ${i.system.rank}`).sort(),
            statuses: actor.effects.map(e => e.name).sort()
        };
    }, uuid);
}

/***********
 * WAITING *
 ***********/

/**
 * Wait until nothing is happening: every request has been answered, and the answers have led to no more requests
 *
 * Use this before checking that something did NOT happen. When checking that something did, wait for that instead.
 *
 * Pass every page involved. Each makes a round trip to the server, so that it has also received all earlier changes.
 *
 * @param {...Page} pages
 */
export async function settle(...pages) {
    const activity = () => Promise.all(pages.map(page => page.evaluate(() => globalThis.test_activity.quiet())));
    let before = await activity();
    for (;;) {
        const after = await activity();
        if (after.join() === before.join()) return;
        before = after;
    }
}

/**
 * Keep track of the messages between this page and the server, for settle(). Run each time a page is loaded.
 *
 * @param {Page} page
 */
export async function track_activity(page) {
    await page.evaluate(() => {
        let count = 0;          // Messages sent and received, other than those sent here
        let pending = 0;        // Messages sent that have not been answered
        const { socket } = game;
        const emit = socket.emit;
        const ignored = new Set(['time', 'userActivity']);

        socket.onAny(event => { if (!ignored.has(event)) count++; });
        socket.emit = function (event, ...args) {
            const answer = args.at(-1);
            if (!ignored.has(event) && typeof answer === 'function') {
                count++;
                pending++;
                args[args.length - 1] = (...response) => {
                    count++;
                    pending--;
                    return answer(...response);
                };
            }
            return emit.call(this, event, ...args);
        };

        const round_trip = () => new Promise(resolve => emit.call(socket, 'time', resolve));
        globalThis.test_activity = {
            // Resolves with the number of messages, once several round trips in a row have passed without any
            async quiet() {
                for (let previous = -1, unchanged = 0; unchanged < 3;) {
                    await round_trip();
                    await new Promise(resolve => setTimeout(resolve));      // Let anything waiting on it run
                    unchanged = !pending && previous === count ? unchanged + 1 : 0;
                    previous = count;
                }
                return count;
            }
        };
    });
}

/***********
 * WINDOWS *
 ***********/

/**
 * Find an open window or dialog by its title. Works for both of Foundry's window frameworks.
 *
 * @param {Page} page
 * @param {string|RegExp} title
 * @return {Locator}
 */
export function window_titled(page, title) {
    return page.locator('.window-app, .application, dialog').filter({
        has: page.locator('.window-title', { hasText: title })
    });
}

/**
 * Open a document's sheet
 *
 * @param {Page} page
 * @param {string} uuid
 * @return {Promise<Locator>}
 */
export async function open_sheet(page, uuid) {
    const { name } = await page.evaluate(async uuid => {
        const document = await fromUuid(uuid);
        document.sheet.render(true);
        return { name: document.name };
    }, uuid);
    const sheet = window_titled(page, name);
    await expect(sheet).toBeVisible();
    return sheet;
}

/**
 * Switch to one of the tabs of a sheet
 *
 * @param {Locator} sheet
 * @param {string} name
 */
export async function open_tab(sheet, name) {
    await sheet.locator('.sheet-tabs').getByText(name, { exact: true }).click();
}

/**
 * Open one of the tabs in the sidebar
 *
 * @param {Page} page
 * @param {string} tab - chat, combat, actors, items, etc.
 */
export async function open_sidebar(page, tab) {
    await page.locator(`#sidebar-tabs [data-tab="${tab}"]`).click();
    await expect(page.locator(`#sidebar-content #${tab}`)).toBeVisible();
}

/**
 * The cards in the chat log, newest last. The chat tab must be open to click on them.
 *
 * @param {Page} page
 * @param {string|RegExp} [text] - Only those with this text. Playwright ignores its case unless it is a RegExp.
 * @return {Locator}
 */
export function chat_cards(page, text) {
    const cards = page.locator('#chat .chat-log > .chat-message');
    return text ? cards.filter({ hasText: text }) : cards;
}

/**
 * The chat cards made by a test, such as Str/Athletics-10
 *
 * @param {Page} page
 * @param {string} label
 * @return {Locator}
 */
export function test_cards(page, label) {
    return chat_cards(page).filter({ has: page.locator('h4.action').getByText(label, { exact: true }) });
}

/**
 * Choose an entry in the menu opened by right-clicking an element
 *
 * @param {Page} page
 * @param {Locator} target
 * @param {string} label
 */
export async function choose_from_menu(page, target, label) {
    await target.click({ button: 'right' });
    await page.locator('#context-menu').getByText(label, { exact: true }).click();
}
