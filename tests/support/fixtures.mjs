import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import { is_deprecation, known_deprecation } from './deprecations.mjs';
import { start_foundry } from './server.mjs';
import { track_activity } from './world.mjs';

export { expect };

/** The users in every test world */
export const USERS = { GM: 'Gamemaster', ASSISTANT: 'Assistant', PLAYER: 'Player One', PLAYER_2: 'Player Two' };

/**
 * The settings and fixtures shared by all browser tests
 *
 * Fixtures:
 *   foundry - The server, which is shared by all tests in a worker. Each worker has its own.
 *   login   - Opens a new browser session for the named user: await login(USERS.PLAYER)
 *   gm      - A page logged in as the GM. The world is emptied when a test that uses it ends.
 *   player  - A page logged in as the first player
 *
 * Any console error on any of these pages fails the test, as does any deprecation warning that isn't in
 * tests/foundry/deprecations.json
 */
export const test = base.extend({
    /** Draw the canvas? It is slower, so only tests that use tokens need it: test.use({ canvas: true }) */
    canvas: [false, { option: true }],

    /** Patterns for console errors that the test causes on purpose: test.use({ allowed_errors: [/message/] }) */
    allowed_errors: [[], { option: true }],

    foundry: [async ({ browser }, use) => {
        const server = await start_foundry();
        try {
            await create_users(browser, server);
            await use(server);
        }
        finally { await server.stop(); }
    }, { scope: 'worker', timeout: 90_000 }],

    login: async ({ browser, foundry, canvas, allowed_errors }, use, info) => {
        const sessions = [];
        const log_start = foundry.log().length;
        await use(async name => {
            const session = await open_session(browser, foundry.url, name, { canvas });
            sessions.push(session);
            return session.page;
        });

        // Keep the server log for each failure
        const problems = sessions.flatMap(session => unexpected_problems(session, allowed_errors));
        if (info.status !== info.expectedStatus || problems.length) {
            const file = info.outputPath('foundry.log');
            fs.writeFileSync(file, foundry.log().slice(log_start));
            info.attachments.push({ name: 'foundry.log', path: file, contentType: 'text/plain' });
        }
        for (const { context } of sessions) await context.close();
        expect(problems, 'There should be no unexpected errors in the browser console').toEqual([]);
    },

    gm: async ({ login }, use) => {
        const page = await login(USERS.GM);
        await use(page);
        await empty_world(page);
    },

    // Depends on gm so that the world is always emptied, after this page has finished with it
    player: async ({ gm, login }, use) => {
        await use(await login(USERS.PLAYER));
    }
});

/**
 * Log in to the test world
 *
 * @param {Browser} browser
 * @param {string} url
 * @param {string} name - The name of the user
 * @param {{canvas: boolean}} options
 * @return {Promise<{name: string, page: Page, context: BrowserContext, problems: string[]}>}
 */
export async function open_session(browser, url, name, { canvas = false } = {}) {
    const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
    await context.addInitScript(no_canvas => {
        if (location.protocol === 'about:') return;     // The blank page that a new tab starts with
        localStorage.setItem('core.noCanvas', String(no_canvas));
        // Foundry gives a tour, a scene and welcome messages to GMs whose world is empty, as these always are
        document.addEventListener('DOMContentLoaded', () =>
            Hooks.once('setup', () => { game.nue.initialize = () => {}; }));
    }, !canvas);

    // Watch every tab, including any opened later by second_tab()
    const problems = [];
    context.on('page', page => {
        page.setDefaultTimeout(10_000);
        page.on('pageerror', e => problems.push(e.stack || e.message || String(e)));
        page.on('console', message => {
            if (message.type() === 'error' || is_deprecation(message.text())) problems.push(message.text());
        });
    });
    const page = await context.newPage();

    await join(page, url, name);
    return { name, page, context, problems };
}

/**
 * Fill in the login form, and wait until the world is ready to use
 */
async function join(page, url, name) {
    await page.goto(`${url}/join`);
    // The world lists its users by name in some versions of Foundry, and has a text field in others
    const list = page.locator('select[name=userid]');
    const field = page.locator('input[name=username]');
    await list.or(field).first().waitFor();
    if (await list.count()) await list.selectOption({ label: name });
    else await field.fill(name);
    await page.locator('button[name=join]').click();
    await ready(page);
}

/**
 * Wait for the world to finish loading, then open the sidebar
 *
 * @param {Page} page
 */
export async function ready(page) {
    await page.waitForFunction(() => globalThis.game?.ready, null, { timeout: 30_000 });
    await page.evaluate(() => ui.sidebar.expand());
    await expect(page.locator('#sidebar-content')).toHaveClass(/expanded/);
    await track_activity(page);
    // Players who have no character are asked to choose one
    await page.evaluate(() => Promise.all([...foundry.applications.instances.values()]
        .filter(app => app.document === game.user).map(app => app.close({ animate: false }))));
}

/**
 * Open the world in another tab, as the same user
 *
 * @param {Page} page
 * @return {Promise<Page>}
 */
export async function second_tab(page) {
    const tab = await page.context().newPage();
    await tab.goto(page.url());
    await ready(tab);
    return tab;
}

/**
 * Reload the page, as a user would to see whether their changes were saved
 *
 * @param {Page} page
 */
export async function reload(page) {
    await page.reload();
    await ready(page);
}

/**
 * Add the users that every test world has
 */
async function create_users(browser, server) {
    const { page, context } = await open_session(browser, server.url, USERS.GM);
    await page.evaluate(async users => {
        await User.create([
            { name: users.ASSISTANT, role: CONST.USER_ROLES.ASSISTANT },
            { name: users.PLAYER, role: CONST.USER_ROLES.PLAYER },
            { name: users.PLAYER_2, role: CONST.USER_ROLES.PLAYER }
        ]);
        await game.togglePause(false, { broadcast: true });
        // Text floating up from tokens causes errors in Foundry if the scene is deleted before it finishes
        await game.settings.set('core', 'scrollingStatusText', false);
    }, USERS);
    await context.close();
}

/**
 * Delete everything in the world except for its users
 */
async function empty_world(page) {
    await page.evaluate(async () => {
        // Before deleting any cards, since they would be replaced
        for (const [key, value] of [['mechanic', 'dice'], ['stress', false]])
            if (game.settings.get('saga-machine', key) !== value) await game.settings.set('saga-machine', key, value);
        for (const collection of [game.combats, game.scenes, game.actors, game.items, game.messages, game.macros,
            game.cards, game.folders, game.journal, game.tables])
            if (collection.size)
                await collection.documentClass.deleteDocuments(collection.map(d => d.id), { skip_prompt: true, chatNotification: false });
        for (const user of game.users) {
            if (user.character) await user.update({ character: null });
            const slots = Object.keys(user.hotbar);
            if (slots.length) await user.update({ hotbar: {} }, { recursive: false, diff: false });
        }
    });
}

/**
 * The console errors from a session that are not expected
 *
 * @param {{name: string, problems: string[]}} session
 * @param {RegExp[]} [allowed_errors]
 * @return {string[]}
 */
export function unexpected_problems({ name, problems }, allowed_errors = []) {
    return problems.filter(p => !is_allowed(p, allowed_errors)).map(p => `[${name}] ${p}`);
}

/**
 * Is this console message expected?
 */
function is_allowed(message, allowed_errors) {
    if (is_deprecation(message)) return !!known_deprecation(message);
    return allowed_errors.some(pattern => pattern.test(message));
}
