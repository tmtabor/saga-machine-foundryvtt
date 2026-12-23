/**
 * What the system relies on from Foundry. If a new version of Foundry breaks something, look at these failures first.
 */
import { test, expect, reload, USERS } from '../support/fixtures.mjs';
import { is_deprecation, KNOWN_DEPRECATIONS, known_deprecation } from '../support/deprecations.mjs';
import { start_foundry } from '../support/server.mjs';
import { chat_cards, choose_from_menu, create_actor, open_sheet, open_sidebar, open_tab, settle, test_cards,
    window_titled } from '../support/world.mjs';

/** What our sheets of both actors and items override */
const SHEET_OVERRIDES = ['title', 'form', '_initializeApplicationOptions', '_configureRenderParts', '_canRender',
    '_prepareContext', '_renderHTML', '_attachPartListeners', '_toggleDisabled', '_onChangeForm', '_processFormData',
    '_preClose', 'static DEFAULT_OPTIONS'];

/**
 * Every class we extend: where Foundry keeps it, where our version is registered, and what our version overrides
 *
 * A method belongs here if our version would silently stop being used after Foundry renamed its own.
 */
const CLASSES = {
    'foundry.documents.Actor': {
        ours: 'CONFIG.Actor.documentClass',
        overrides: ['prepareDerivedData', 'getRollData']
    },
    'foundry.documents.Item': {
        ours: 'CONFIG.Item.documentClass',
        overrides: ['static migrateData', 'prepareDerivedData', '_preCreate']
    },
    'foundry.documents.ActiveEffect': {
        ours: 'CONFIG.ActiveEffect.documentClass',
        overrides: ['getReplacementData']
    },
    'foundry.documents.Combat': {
        ours: 'CONFIG.Combat.documentClass',
        overrides: ['_preUpdate', 'rollInitiative', '_sortCombatants', 'startCombat']
    },
    'foundry.documents.Combatant': {
        ours: 'CONFIG.Combatant.documentClass',
        overrides: ['getInitiativeRoll', '_preUpdate']
    },
    'foundry.applications.sidebar.tabs.CombatTracker': {
        ours: 'CONFIG.ui.combat',
        overrides: ['_getEntryContextOptions', '_onRender', '_attachFrameListeners']
    },
    'foundry.applications.sheets.ActorSheetV2': {
        ours: 'CONFIG.Actor.sheetClasses',
        overrides: [...SHEET_OVERRIDES, '_dragDrop', '_canDragStart', '_onDragStart', '_onDropFolder']
    },
    'foundry.applications.sheets.ItemSheetV2': {
        ours: 'CONFIG.Item.sheetClasses',
        overrides: [...SHEET_OVERRIDES, '_onDropActiveEffect', '_processSubmitData']
    }
};

/** Everything else we use from Foundry by name */
const FUNCTIONS = [
    'Cards.prototype.pass',
    'foundry.dice.MersenneTwister.random',
    'foundry.applications.api.DialogV2',
    'foundry.applications.api.DialogV2.prototype.render',
    'foundry.applications.api.HandlebarsApplicationMixin',
    'foundry.applications.elements.HTMLProseMirrorElement.create',
    'foundry.applications.handlebars.getTemplate',
    'foundry.applications.handlebars.renderTemplate',
    'foundry.applications.ux.ContextMenu.implementation',
    'foundry.applications.ux.DragDrop.implementation',
    'foundry.applications.ux.TextEditor.implementation.getDragEventData',
    'foundry.applications.ux.TextEditor.implementation.enrichHTML',
    'foundry.dice.terms.Die',
    'foundry.dice.terms.Die.prototype.mapRandomFace',
    'foundry.documents.collections.Actors.registerSheet',
    'foundry.documents.collections.Actors.unregisterSheet',
    'foundry.documents.collections.Items.registerSheet',
    'foundry.documents.collections.Items.unregisterSheet',
    'foundry.documents.ChatMessage.getSpeaker',
    'foundry.documents.ChatMessage.updateDocuments',
    'foundry.documents.Actor.prototype.toggleStatusEffect',
    'foundry.documents.RollTable.prototype.draw',
    'foundry.documents.User.prototype.assignHotbarMacro',
    'foundry.documents.User.prototype.can',
    'foundry.documents.Combat.prototype.nextTurn',
    'foundry.documents.Combat.prototype.nextRound',
    'foundry.documents.Combat.prototype.rollAll',
    'foundry.documents.Combat.prototype.setupTurns',
    'foundry.data.fields.ArrayField.prototype._cast',
    'foundry.data.fields.NumberField.prototype.clean',
    'foundry.data.fields.StringField.prototype._cast',
    'foundry.data.fields.BooleanField',
    'foundry.data.fields.HTMLField',
    'foundry.data.fields.ObjectField',
    'foundry.data.fields.SchemaField',
    'foundry.abstract.TypeDataModel.migrateData',
    'foundry.utils.deepClone',
    'foundry.utils.escapeHTML',
    'foundry.utils.expandObject',
    'foundry.utils.flattenObject',
    'foundry.utils.getProperty',
    'foundry.utils.getRoute',
    'foundry.utils.mergeObject',
    'foundry.utils.randomID',
    'foundry.utils.setProperty',
    'ActiveEffect', 'Actor', 'ChatMessage', 'Combat', 'Combatant', 'Item', 'Macro', 'Roll',
    'Hooks.on', 'Hooks.once', 'fromUuid', 'fromUuidSync',
    'Handlebars.registerHelper', 'Handlebars.registerPartial', 'Handlebars.escapeExpression',
    'String.prototype.capitalize', 'String.prototype.slugify',
    'game.settings.get', 'game.settings.register', 'ui.notifications.warn'
];

for (const [parent, { ours, overrides }] of Object.entries(CLASSES))
    test(`${parent} still has everything we override`, async ({ login }) => {
        const page = await login(USERS.GM);
        const result = await page.evaluate(({ parent, ours }) => {
            const find = path => foundry.utils.getProperty(globalThis, path);
            const theirs = find(parent);
            if (!theirs) return { missing: parent };

            // Sheets are registered by document type, and share a base class that is ours too
            const registered = find(ours);
            const classes = new Set();
            let base = theirs;
            for (let c of typeof registered === 'function' ? [registered] :
                Object.values(registered).flatMap(Object.values).filter(s => s.default).map(s => s.cls))
                for (; c !== theirs; c = Object.getPrototypeOf(c)) {
                    if (!c?.prototype) return { not_extended: ours };
                    // Foundry's own class for templates is between our sheets and its sheets
                    if (c.name === 'HandlebarsApplication') base = c;
                    else classes.add(c);
                }

            const built_in = new Set(['constructor', 'length', 'name', 'prototype', '_schema']);
            const names = object => Reflect.ownKeys(object).filter(n => typeof n === 'string' && !built_in.has(n));
            const own = [...new Set([...classes].flatMap(c =>
                [...names(c.prototype), ...names(c).map(n => `static ${n}`)]))];
            const in_parent = own.filter(n => n.startsWith('static ') ? n.slice(7) in base : n in base.prototype);
            return { classes: classes.size, own, in_parent };
        }, { parent, ours });

        expect(result.missing, 'The Foundry class should exist').toBeUndefined();
        expect(result.not_extended, 'Our class should extend it').toBeUndefined();
        expect(result.classes).toBeGreaterThan(0);
        expect(overrides.filter(n => !result.own.includes(n)), 'Listed here, but not in our class').toEqual([]);
        expect(overrides.filter(n => !result.in_parent.includes(n)), 'No longer in the Foundry class').toEqual([]);
        // Either add a new override to the list, or rename a method that has the same name as one of Foundry's by accident
        expect(result.in_parent.filter(n => !overrides.includes(n)), 'Overridden, but not listed here').toEqual([]);
    });

test('every Foundry function we use exists', async ({ login }) => {
    const page = await login(USERS.GM);
    const missing = await page.evaluate(paths => paths.filter(path =>
        typeof path.split('.').reduce((object, key) => object?.[key], globalThis) !== 'function'), FUNCTIONS);
    expect(missing).toEqual([]);
});

/** Check the warnings given against the list */
function compare_warnings(messages, source) {
    expect(messages.filter(m => known_deprecation(m)?.source !== source), 'New warnings').toEqual([]);
    for (const known of KNOWN_DEPRECATIONS.filter(d => d.source === source)) {
        if (messages.some(m => known_deprecation(m) === known)) continue;
        const description = `No longer given, so it can be removed from deprecations.json: ${known.warning}`;
        test.info().annotations.push({ type: 'deprecation', description });
        console.log(description);
    }
}

test('Foundry gives no new warnings about the system itself', async ({ browser }) => {
    // Only shown on the setup screen
    const server = await start_foundry({ setup: true });
    try {
        const page = await browser.newPage();
        await page.goto(`${server.url}/setup`);
        await page.waitForFunction(() => globalThis.game?.data?.packageWarnings);
        const { error = [], warning = [] } = await page.evaluate(() => game.data.packageWarnings['saga-machine'] ?? {});
        await page.close();
        expect(error).toEqual([]);
        compare_warnings(warning, 'package');
    }
    finally { await server.stop(); }
});

test('opening every window gives no new deprecation warnings', async ({ gm, player }) => {
    test.setTimeout(120_000);
    const seen = new Set();
    for (const page of [gm, player])
        page.on('console', message => { if (is_deprecation(message.text())) seen.add(message.text()); });
    // Some are given while the world is loading, which was before this test could listen for them
    await reload(gm);

    const items = await gm.evaluate(() => game.documentTypes.Item.filter(t => t !== 'base'));
    const action = { _id: 'testaction000001', name: 'Slash', type: 'action', system: { stat: 'strength', tn: '10' } };
    const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER, items: [
        ...items.map(type => ({ name: `A ${type}`, type })), { name: 'Sword', type: 'item', system: { actions: [action] } }] });
    const goon = await create_actor(gm, { name: 'Goon', system: { npc: true }, ownership: { default: 1 } });
    const stash = await create_actor(gm, { name: 'Stash', type: 'stash' });
    const truck = await create_actor(gm, { name: 'Truck', type: 'vehicle' });

    // Every sheet. The player only has limited permission for the Goon, which has its own sheet.
    const open_and_close = async (page, uuid) => {
        await open_sheet(page, uuid);
        await page.evaluate(async uuid => { await (await fromUuid(uuid)).sheet.close(); }, uuid);
    };
    for (const uuid of [goon, stash, truck]) await open_and_close(gm, uuid);
    await open_and_close(player, goon);
    for (const item of await gm.evaluate(uuid => fromUuidSync(uuid).items.map(i => i.uuid), alice))
        await open_and_close(gm, item);
    const effect = await gm.evaluate(async uuid =>
        (await ActiveEffect.create({ name: 'Test' }, { parent: fromUuidSync(uuid).items.contents[0] })).uuid, alice);
    await open_and_close(gm, effect);

    // The test dialog, and the menus of the card it makes
    await open_sidebar(gm, 'chat');
    const sheet = await open_sheet(gm, alice);
    await sheet.getByText('Str', { exact: true }).click();
    await window_titled(gm, 'Make Test').getByRole('button', { name: 'Make Test' }).click();
    await choose_from_menu(gm, test_cards(gm, 'Str'), 'Edit Results');
    await window_titled(gm, 'Edit Results').getByRole('button', { name: 'OK' }).click();
    await open_tab(sheet, 'Inventory');
    await sheet.getByTitle('Display Sword').first().click({ force: true });
    await window_titled(gm, 'Choose Action').getByRole('button', { name: 'Display in Chat' }).click();
    await gm.evaluate(uuid => fromUuidSync(uuid).sheet.close(), alice);

    // Every other dialog
    const status = id => gm.evaluate(({ alice, id }) => { fromUuidSync(alice).toggleStatusEffect(id); }, { alice, id });
    await status('fear');
    await window_titled(gm, 'Specify Subject of Fear').getByRole('button', { name: 'OK' }).click();
    await status('wound');
    await window_titled(gm, 'Specify Descriptor and Value').getByRole('button', { name: 'OK' }).click();
    await settle(gm);
    await status('wound');
    await window_titled(gm, 'Select Which Wound to Remove').getByRole('button', { name: 'Remove' }).click();
    await gm.evaluate(uuid => { fromUuidSync(uuid).apply_damage(2, 'cut', false, 0); }, alice);
    await window_titled(gm, 'Describe Wound').getByRole('button', { name: 'OK' }).click();

    await gm.evaluate(async uuid => {
        await RollTable.create({ name: 'Grave Wounds', formula: '1d1',
            results: [{ type: 'text', description: 'Lost Eye: Half blind', range: [1, 1] }] });
        fromUuidSync(uuid).apply_damage(2, 'cut', true, 0);
    }, alice);
    await window_titled(gm, 'Describe Grave Wound').getByRole('button', { name: 'OK' }).click();

    // Combat
    await open_sidebar(gm, 'combat');
    await gm.evaluate(async uuids => {
        const combat = await Combat.create({ active: true });
        await combat.createEmbeddedDocuments('Combatant', uuids.map(uuid => ({ actorId: fromUuidSync(uuid).id })));
        combat.startCombat();
    }, [alice, goon, truck]);
    await window_titled(gm, 'Begin New Round?').getByRole('button', { name: 'Yes' }).click();
    await open_sidebar(gm, 'chat');
    await expect(chat_cards(gm, 'Defenses This Round')).toBeVisible();
    await gm.evaluate(() => ui.combat.renderPopout());

    await settle(gm, player);
    compare_warnings([...seen], 'browser');
});
