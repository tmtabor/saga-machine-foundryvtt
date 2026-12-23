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
 * @return {Promise<string[]>} - The UUID of each item, in the same order
 */
export async function create_items(page, actor, ...items) {
    const uuids = await page.evaluate(async ({ actor, items }) => {
        const parent = actor ? await fromUuid(actor) : null;
        // The server may create them in a different order, so choose their IDs here
        items = items.map(item => ({ ...item, _id: foundry.utils.randomID() }));
        const created = await Item.create(items, { parent, keepId: true });
        return items.map(({ _id }) => created.find(item => item.id === _id).uuid);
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

/**
 * A trait with an active effect that modifies the actor who has it
 *
 * @param {string} name
 * @param {Object.<string, string>} modifiers - Such as { 'scores.move': 'name=Fleet&modifier=1*@rank' }
 * @param {object} [system]
 * @return {object}
 */
export function trait(name, modifiers = {}, system = {}) {
    const changes = Object.entries(modifiers).map(([key, value]) =>
        ({ key: `system.modifiers.${key}`, value, type: 'add', phase: 'initial' }));
    return {
        name, type: 'trait', system: { ranked: true, rank: 1, ...system },
        effects: changes.length ? [{ name, transfer: true, system: { changes } }] : []
    };
}

/**
 * A consequence, such as one the actor already has
 *
 * @param {string} name
 * @param {object} [system]
 * @param {object} [rest]
 * @return {object}
 */
export function consequence(name, system = {}, rest = {}) {
    return { name, type: 'consequence', system: { rank: 1, ...system }, ...rest };
}

/**
 * Armor that is already being worn
 *
 * @param {string} name
 * @param {...string} properties - Such as 'Armor 3'
 * @return {object}
 */
export function armor(name, ...properties) {
    return { name, type: 'item', system: { group: 'Armors', equipped: true, properties } };
}

/**
 * Send a chat card with one or more hits to apply to someone
 *
 * @param {Page} page
 * @param {...{damage: number, type: string, pierce: number, critical: boolean}} hits - As they are written on the card
 * @return {Promise<string>} - The text that identifies the card
 */
export async function damage_card(page, ...hits) {
    const label = `Hits ${hits.map(h => h.damage).join(' and ')}`;
    const content = `<p>${label}</p>` + hits.map(({ damage, type = 'cut', pierce = 0, critical }) =>
        `<div${critical ? ' class="critical"' : ''}><span class="damage" data-pierce="${pierce}">${damage}</span>
        <span class="damage-type">${type}</span></div>`).join('');
    await page.evaluate(content => ChatMessage.create({ content }), content);
    return label;
}

/**
 * Create a scene with a token for each actor, side by side, and wait until every page has drawn it
 *
 * Needs a test that has test.use({ canvas: true })
 *
 * @param {Page[]} pages - The GM's page first
 * @param {string[]} actors - The UUID of each
 * @param {object} [token] - Extra data for the tokens, such as actorLink
 * @return {Promise<string[]>} - The UUID of each token
 */
export async function create_scene(pages, actors, token = {}) {
    const { scene, tokens } = await pages[0].evaluate(async ({ actors, token }) => {
        const tokens = [];
        for (const [i, uuid] of actors.entries()) {
            const actor = fromUuidSync(uuid);
            tokens.push((await actor.getTokenDocument({ x: 200 + i * 200, y: 200, ...token })).toObject());
        }
        // Created with its tokens, since adding them while the scene is being drawn causes errors in Foundry
        const scene = await Scene.create({ name: 'Arena', width: 1000, height: 600, padding: 0, active: true, tokens });
        return { scene: scene.id, tokens: scene.tokens.contents.sort((a, b) => a.x - b.x).map(t => t.uuid) };
    }, { actors, token });
    for (const page of pages)
        await page.waitForFunction(scene => canvas.ready && canvas.scene?.id === scene, scene);
    await settle(...pages);
    return tokens;
}

/**
 * Where a token is on the page
 *
 * @param {Page} page
 * @param {string} uuid - The token's UUID
 * @return {Promise<{x: number, y: number}>}
 */
export function token_position(page, uuid) {
    return page.evaluate(uuid => {
        const { x, y } = canvas.clientCoordinatesFromCanvas(fromUuidSync(uuid).object.center);
        return { x, y };
    }, uuid);
}

/**
 * Open the token's menu of statuses by right-clicking on it
 *
 * @param {Page} page
 * @param {string} uuid - The token's UUID
 * @return {Promise<Locator>} - The menu
 */
export async function open_status_menu(page, uuid) {
    const { x, y } = await token_position(page, uuid);
    await page.mouse.move(x, y);
    await page.waitForFunction(uuid => fromUuidSync(uuid).object.hover, uuid);
    await page.mouse.click(x, y, { button: 'right' });
    await page.locator('#token-hud [data-action="togglePalette"][data-palette="effects"]').click();
    const menu = page.locator('#token-hud .status-effects');
    await expect(menu).toBeVisible();
    return menu;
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
 * Close a window with the button in its header
 *
 * @param {Locator} window
 */
export async function close_window(window) {
    const button = window.locator('header .close, header [data-action=close]');
    // Foundry's older windows ignore their buttons for the first half second, until it adds the listeners
    await expect.poll(() => button.evaluate(b => b.dataset.action === 'close' || !!$._data(b, 'events')?.click)).toBe(true);
    await button.click();
    await expect(window).toHaveCount(0);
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
 * The field on a character's sheet for a stat or score, by its label
 *
 * @param {Locator} sheet
 * @param {string} label - Such as Str, Move or Health
 * @return {Locator}
 */
export function field(sheet, label) {
    // Vehicles have scores inside of other scores, so look next to the label itself
    return sheet.locator('.stat-label, .score-label').getByText(label, { exact: true }).locator('xpath=..').locator('input');
}

/**
 * The row of an item on a sheet
 *
 * @param {Locator} sheet
 * @param {string} name - The full name, such as Wound (left arm)
 * @return {Locator}
 */
export function item_row(sheet, name) {
    return sheet.locator('li.item[data-uuid]').filter({ has: sheet.page().getByText(name, { exact: true }) });
}

/**
 * Type a value into a field, and leave it so that it is saved
 *
 * @param {Locator} input
 * @param {string|number} value
 */
export async function enter(input, value) {
    await input.fill(String(value));
    await input.press('Tab');
}

/**
 * Change fields of a document's sheet, checking that each is saved
 *
 * @param {Page} page
 * @param {Locator} sheet
 * @param {string} uuid
 * @param {Object.<string, string|number|boolean>} fields - By name, such as { 'system.cost': 5 }
 */
export async function edit_fields(page, sheet, uuid, fields) {
    for (const [name, value] of Object.entries(fields)) {
        const input = sheet.locator(`[name="${name}"]`).first();
        if (typeof value === 'boolean') await input.setChecked(value, { force: true });
        else if (await input.evaluate(e => e.tagName === 'SELECT')) await input.selectOption(value);
        else await enter(input, value);
        await expect.poll(() => get(page, uuid, name, true), `${name} should be saved`).toEqual(value);
        await settle(page);     // The sheet is drawn again after each change
    }
}

/**
 * Write in one of a sheet's text editors, and save it
 *
 * @param {Locator} sheet
 * @param {string} target - The field that it edits, such as system.description
 * @param {string} text
 */
export async function write_text(sheet, target, text) {
    const editor = sheet.locator('.editor').filter({ has: sheet.page().locator(`[data-edit="${target}"]`) });
    await editor.hover();
    await editor.locator('.editor-edit').click();
    await editor.locator('.ProseMirror').click();
    await sheet.page().keyboard.type(text);
    await editor.locator('[data-action=save]').click();
    await expect(editor.locator('.ProseMirror')).toHaveCount(0);
    await expect(editor).toContainText(text);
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
    await expect(page.locator('#context-menu')).toHaveCount(0);     // It takes a moment to close
}
