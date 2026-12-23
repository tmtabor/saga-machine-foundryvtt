/**
 * The places where the system connects to a running Foundry: hooks, parts of the page, stored data and active effects
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, reload, USERS } from '../support/fixtures.mjs';
import { use_cards } from '../support/cards.mjs';
import { REPO } from '../support/server.mjs';
import { chat_cards, create_actor, create_items, create_scene, get, open_sheet, open_sidebar, open_status_menu, test_cards, trait,
    update, window_titled } from '../support/world.mjs';

/** The template.json of version 0.8.0, whose fields worlds from before data models have */
const template = JSON.parse(fs.readFileSync(path.join(REPO, 'tests/fixtures/fields-0.8.json'), 'utf8'));

const is_object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** All fields of a type, including those from its templates */
const fields = ({ templates }, { templates: names = [], ...own }) => {
    const merge = (a, b) => {
        for (const [key, value] of Object.entries(b))
            a[key] = is_object(value) && is_object(a[key]) ? merge({ ...a[key] }, value) : value;
        return a;
    };
    return names.map(name => templates[name]).concat(own).reduce(merge, {});
};

/** The hooks that every document passes through before it is changed, used to mark which session changed it */
const marked = ['Actor', 'Item', 'ActiveEffect', 'Cards', 'Card'].flatMap(type => [
    [`preCreate${type}`, [type, 'Object', 'Object', 'user id']],
    [`preUpdate${type}`, [type, 'Object', 'Object', 'user id']],
    [`preDelete${type}`, [type, 'Object', 'user id']]
]);

/** Every hook we listen to, and the arguments we use */
const HOOKS = {
    ...Object.fromEntries(marked),
    createActor: ['Actor', 'Object', 'user id'],
    updateActor: ['Actor', 'Object', 'Object', 'user id'],
    deleteActor: ['Actor', 'Object', 'user id'],
    createItem: ['Item', 'Object', 'user id'],
    updateItem: ['Item', 'Object', 'Object', 'user id'],
    deleteItem: ['Item', 'Object', 'user id'],
    createActiveEffect: ['ActiveEffect', 'Object', 'user id'],
    deleteActiveEffect: ['ActiveEffect', 'Object', 'user id'],
    createCard: ['Card', 'Object', 'user id'],
    deleteCard: ['Card', 'Object', 'user id'],
    updateCards: ['Cards', 'Object', 'Object', 'user id'],
    deleteCards: ['Cards', 'Object', 'user id'],
    renderCardsDirectory: ['Application', 'element'],
    preUpdateCombat: ['Combat', 'Object', 'Object', 'user id'],
    hotbarDrop: ['Application', 'Object', 'any'],
    renderChatMessageHTML: ['ChatMessage', 'element', 'Object'],
    dropActorSheetData: ['Actor', 'Application', 'Object'],
    getChatMessageContextOptions: ['any', 'Array'],
    renderCombatTracker: ['Application', 'element']
};

/** Hooks for starting up. If these stopped firing, nothing at all would work. */
const STARTUP_HOOKS = ['init', 'ready'];

test('every hook the system listens to is covered below', () => {
    const names = new Set();
    for (const file of fs.readdirSync(path.join(REPO, 'modules'), { recursive: true })) {
        if (!file.endsWith('.js') || file.startsWith('libraries')) continue;
        const code = fs.readFileSync(path.join(REPO, 'modules', file), 'utf8');
        for (const [, name] of code.matchAll(/Hooks\.(?:on|once)\(\s*['"`]([^'"`]+)['"`]\s*,/g)) names.add(name);
    }
    // This one is written in init.js as a loop
    expect(names.delete('${operation}${type}')).toBe(true);
    expect([...names].sort()).toEqual(
        [...STARTUP_HOOKS, 'preDeleteActiveEffect', ...Object.keys(HOOKS).filter(h => !marked.some(([m]) => m === h))].sort());
});

test('every hook fires with the arguments we use', async ({ gm }) => {
    const alice = await create_actor(gm, { name: 'Alice' });

    // Listen from the start, because some are only given once, while the world is loading
    await gm.addInitScript(hooks => {
        const describe = value => {
            if (value instanceof foundry.abstract.Document) return value.documentName;
            if (value instanceof HTMLElement) return 'element';
            if (value instanceof foundry.applications.api.ApplicationV2 || value instanceof foundry.appv1.api.Application)
                return 'Application';
            if (value === game.user.id) return 'user id';
            return foundry.utils.getType(value);
        };
        globalThis.hooks_seen = {};
        document.addEventListener('DOMContentLoaded', () => {
            for (const hook of hooks) Hooks.on(hook, (...args) => { hooks_seen[hook] ??= args.map(describe); });
        });
    }, Object.keys(HOOKS));
    await reload(gm);

    // Each kind of change
    await gm.evaluate(async uuid => {
        const alice = fromUuidSync(uuid);
        const bob = await Actor.create({ name: 'Bob', type: 'character' });
        await bob.update({ name: 'Rob' });
        await bob.delete();
        const [item] = await alice.createEmbeddedDocuments('Item', [{ name: 'Brave', type: 'trait' }]);
        await item.update({ name: 'Bold' });
        const [effect] = await alice.createEmbeddedDocuments('ActiveEffect', [{ name: 'Test' }]);
        await effect.update({ name: 'Tested' });
        await effect.delete();
        await item.delete();
        const stack = await Cards.create({ name: 'Deck', type: 'deck' });
        await stack.update({ name: 'Old Deck' });
        const [card] = await stack.createEmbeddedDocuments('Card', [{ name: 'Ace', suit: 'spades', value: 1 }]);
        await card.update({ sort: 1 });
        await card.delete();
        await stack.delete();
    }, alice);
    await open_sidebar(gm, 'cards');

    // Combat
    await open_sidebar(gm, 'combat');
    await gm.evaluate(async uuid => {
        const combat = await Combat.create({ active: true });
        await combat.createEmbeddedDocuments('Combatant', [{ actorId: fromUuidSync(uuid).id }]);
    }, alice);
    await gm.locator('#combat [data-action=startCombat]').click();
    await window_titled(gm, 'Begin New Round?').getByRole('button', { name: 'No' }).click();

    // Chat, with a card that has damage
    await open_sidebar(gm, 'chat');
    await gm.evaluate(() => ChatMessage.create({ content: 'Hit! <span class="damage">1</span>' }));
    const card = chat_cards(gm, 'Hit!');
    await card.click({ button: 'right' });
    await expect(gm.locator('#context-menu')).toBeVisible();
    await gm.keyboard.press('Escape');

    // Dragging from and to the sheet
    const sheet = await open_sheet(gm, alice);
    await sheet.getByText('Str', { exact: true }).dragTo(gm.locator('#hotbar [data-slot="1"]'));
    await card.dragTo(sheet);

    await expect.poll(() => gm.evaluate(hooks => hooks.filter(h => !globalThis.hooks_seen[h]), Object.keys(HOOKS)),
        'Hooks that never fired').toEqual([]);
    await expect(window_titled(gm, 'Describe Wound')).toBeVisible();
    const seen = await gm.evaluate(() => globalThis.hooks_seen);
    for (const [hook, args] of Object.entries(HOOKS))
        expect(seen[hook].slice(0, args.length).map((a, i) => args[i] === 'any' ? 'any' : a), hook).toEqual(args);
});

test.describe('parts of the page we attach to', () => {
    test('combat tracker', async ({ gm }) => {
        const alice = await create_actor(gm, { name: 'Alice', owner: USERS.PLAYER });
        await open_sidebar(gm, 'combat');
        const id = await gm.evaluate(async uuid => {
            const combat = await Combat.create({ active: true });
            const [combatant] = await combat.createEmbeddedDocuments('Combatant', [{ actorId: fromUuidSync(uuid).id }]);
            return combatant.id;
        }, alice);
        const row = gm.locator(`#combat li.combatant[data-combatant-id="${id}"]`);
        await expect(row.locator('.token-initiative')).toHaveCount(1);
        await expect(row.locator('.token-name .name')).toHaveText('Alice');
        // Which is where our own button goes
        await expect(row.locator('.token-initiative .dlturnorder')).toHaveText('SLOW');
    });

    test('chat cards', async ({ gm }) => {
        await open_sidebar(gm, 'chat');
        const id = await gm.evaluate(async () => (await ChatMessage.create({
            content: '<span class="damage">1</span>', flavor: '<h4 class="action">Test</h4>', whisper: [game.user.id] })).id);
        const card = test_cards(gm, 'Test');
        await expect(card).toHaveAttribute('data-message-id', id);
        await expect(card).toHaveAttribute('draggable', 'true');
        await expect(card).toHaveClass(/\bwhisper\b/);
    });

    test('Cards tab, and the artwork of a deck', async ({ gm, request, foundry }) => {
        await use_cards([gm]);
        await open_sidebar(gm, 'cards');
        await expect(gm.locator('#cards .directory-header > .header-actions + .card-controls')).toHaveCount(1);
        const images = await gm.evaluate(() => [...new Set(game.cards.getName('GM: Deck').cards.map(c => c.img))]);
        expect(images).toHaveLength(54);
        for (const image of images) expect((await request.get(`${foundry.url}/${image}`)).status(), image).toBe(200);
    });

    test('hotbar', async ({ gm }) => {
        await expect(gm.locator('#hotbar [data-slot]')).toHaveCount(10);
    });

    test.describe('on the canvas', () => {
        test.use({ canvas: true });

        test('token status menu', async ({ gm }) => {
            const alice = await create_actor(gm, { name: 'Alice' });
            const [token] = await create_scene([gm], [alice]);
            const menu = await open_status_menu(gm, token);
            const ids = await menu.locator('[data-status-id]').evaluateAll(icons => icons.map(i => i.dataset.statusId));
            expect(ids.sort()).toEqual(['bleeding', 'bolstered', 'dazed', 'defeated', 'desire', 'disabled', 'dying',
                'fatigue', 'fear', 'fixation', 'grave-wound', 'hidden', 'hindered', 'prone', 'stunned', 'wound']);
        });
    });
});

test.describe('stored data', () => {
    /** What is different since then. plans/DATA_MODELS.md has the reasons. */
    const update_fields = (document, type, fields) => {
        // These were always calculated, or empty
        delete fields.full_name;
        if (document === 'Actor') for (const name of ['ambitions', 'skills', 'traits', 'consequences', 'equipment']) delete fields[name];

        // These were saved without being listed
        if (type === 'character') fields.scores.willpower.roll = 0;
        if (type === 'stash') fields.type = 'Stash';

        if ('requirements' in fields) fields.requirements = '';
        if ('parent' in fields) {
            fields.container_id = fields.parent;
            delete fields.parent;
        }
        return fields;
    };

    /** Give every field a value other than its default */
    const change = (value, key) => {
        if (is_object(value) && Object.keys(value).length)
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, change(v, k)]));
        if (is_object(value)) return { Armor: 3 };
        if (key === 'positions') return [{ position: 'Captain', character: '' }];
        if (key === 'actions' || key === 'action_effects') return [{ name: 'Slash', type: 'action', system: { tn: '10' } }];
        if (Array.isArray(value)) return ['modifier=1', 'modifier=2'];
        if (typeof value === 'number') return value + 3;
        if (typeof value === 'boolean') return !value;
        if (key === 'container_id') return 'abcdefgh12345678';
        return value === null ? 7 : `${value} changed`.trim();
    };

    for (const [document, { types, ...definition }] of Object.entries(template))
        for (const type of types)
            test(`every field of the ${type} ${document.toLowerCase()} survives a reload`, async ({ gm }) => {
                const defaults = update_fields(document, type, fields(definition, definition[type]));
                const changed = change(defaults);
                const uuid = await gm.evaluate(async ({ document, type }) =>
                    (await CONFIG[document].documentClass.create({ name: 'Test', type })).uuid, { document, type });
                expect(await get(gm, uuid, 'system', true), 'A new one should have the defaults').toEqual(defaults);

                await update(gm, uuid, { system: changed });
                await reload(gm);
                expect(await get(gm, uuid, 'system', true)).toEqual(changed);
            });
});

test.describe('values from older versions', () => {
    /** Create a document as version 0.8.0 would have, without our data models */
    const create_old = (gm, document, data) => gm.evaluate(async ({ document, data, defaults }) => {
        const models = CONFIG[document].dataModels;
        CONFIG[document].dataModels = {};
        try {
            const system = foundry.utils.mergeObject(defaults, data.system);
            return (await CONFIG[document].documentClass.create({ ...data, system })).uuid;
        }
        finally { CONFIG[document].dataModels = models; }
    }, { document, data, defaults: structuredClone(fields(template[document], template[document][data.type])) });

    test('are converted, and never lost because one is wrong', async ({ gm }) => {
        const item = await create_old(gm, 'Item', { name: 'Vest', type: 'item', system: { properties: 'Armor 3, Worn', cost: '45',
            quantity: null, uses: '', tl: 'late', parent: 'abcdefgh12345678', group: 'Armors' } });
        const trait = await create_old(gm, 'Item', { name: 'Tough', type: 'trait', system: { rank: '2', requirements: ['Str 5', 'End 5'] } });
        const alice = await create_old(gm, 'Actor', { name: 'Alice', type: 'character',
            system: { stats: { strength: { value: '7' }, endurance: { value: 6 } }, wealth: { money: '12.5' }, notes: '<p>Hello</p>' } });
        await reload(gm);

        expect(await get(gm, item, 'system', true)).toMatchObject({ properties: ['Armor 3', 'Worn'], cost: 45, quantity: 0,
            uses: null, tl: 0, container_id: 'abcdefgh12345678', group: 'Armors' });
        expect(await get(gm, trait, 'system', true)).toMatchObject({ rank: 2, requirements: 'Str 5, End 5' });
        expect(await get(gm, alice, 'system', true)).toMatchObject({ wealth: { money: 12.5 }, notes: '<p>Hello</p>' });
        // Not 76, from putting text together
        expect(await get(gm, alice, 'system.scores.health.max')).toBe(13);
    });

    test('an item taken out of its container stays out', async ({ gm }) => {
        const item = await create_old(gm, 'Item', { name: 'Rope', type: 'item', system: { parent: 'abcdefgh12345678' } });
        await reload(gm);
        await update(gm, item, { 'system.container_id': null });
        await reload(gm);
        expect(await get(gm, item, 'system.container_id', true)).toBe(null);
    });
});

test('system.json lists every type that has a data model', async ({ gm }) => {
    const { documentTypes } = JSON.parse(fs.readFileSync(path.join(REPO, 'system.json'), 'utf8'));
    for (const document of ['Actor', 'Item'])
        expect(await gm.evaluate(d => Object.keys(CONFIG[d].dataModels).sort(), document)).toEqual(
            Object.keys(documentTypes[document]).sort());
});

test.describe('active effects', () => {
    test('variables are filled in from the item and the actor', async ({ gm }) => {
        const stats = { strength: 1, dexterity: 2, speed: 3, endurance: 4, intelligence: 6, perception: 7, charisma: 8,
            determination: 9 };
        const alice = await create_actor(gm, { stats, items: [trait('Test', {
            'scores.move': 'modifier=1*@rank',
            'scores.health': 'modifier=@str+@dex+@spd+@end+@int+@per+@chr+@det'
        }, { rank: 3 })] });
        expect(await get(gm, alice, 'system.modifiers.scores.move')).toEqual(['modifier=1*3']);
        expect(await get(gm, alice, 'system.modifiers.scores.health')).toEqual(['modifier=1+2+3+4+6+7+8+9']);
    });

    test('are added to the end of a list, in order of priority', async ({ gm }) => {
        const alice = await create_actor(gm);
        await gm.evaluate(async uuid => {
            const change = (value, priority) => ({ key: 'system.modifiers.scores.move', value, type: 'add', priority });
            await ActiveEffect.create([{ name: 'B', system: { changes: [change('second', 30), change('first', 5)] } }],
                { parent: fromUuidSync(uuid) });
        }, alice);
        expect(await get(gm, alice, 'system.modifiers.scores.move')).toEqual(['first', 'second']);
        expect(await get(gm, alice, 'system.modifiers.scores.move', true)).toEqual([]);
    });

    test('stop applying when disabled, and when the item is deleted', async ({ gm }) => {
        const alice = await create_actor(gm);
        const [swift] = await create_items(gm, alice, trait('Swift', { 'scores.move': 'percent=100' }));
        const move = () => get(gm, alice, 'system.modifiers.scores.move');
        expect(await move()).toEqual(['percent=100']);
        const disable = disabled => gm.evaluate(async ({ swift, disabled }) => {
            await fromUuidSync(swift).effects.contents[0].update({ disabled });
        }, { swift, disabled });
        await disable(true);
        expect(await move()).toEqual([]);
        await disable(false);
        expect(await move()).toEqual(['percent=100']);
        await gm.evaluate(async uuid => { await fromUuidSync(uuid).delete(); }, swift);
        expect(await move()).toEqual([]);
        expect(await get(gm, alice, 'effects.size')).toBe(0);
    });
});
