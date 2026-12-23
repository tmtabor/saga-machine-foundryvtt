/**
 * The places where the system connects to a running Foundry: hooks, parts of the page, stored data and active effects
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, reload, USERS } from '../support/fixtures.mjs';
import { REPO } from '../support/server.mjs';
import { chat_cards, create_actor, create_items, create_scene, get, open_sheet, open_sidebar, open_status_menu, test_cards, trait,
    update, window_titled } from '../support/world.mjs';

const template = JSON.parse(fs.readFileSync(path.join(REPO, 'template.json'), 'utf8'));

/** The hooks that every document passes through before it is changed, used to mark which session changed it */
const marked = ['Actor', 'Item', 'ActiveEffect'].flatMap(type => [
    [`preCreate${type}`, [type, 'Object', 'Object', 'user id']],
    [`preUpdate${type}`, [type, 'Object', 'Object', 'user id']],
    [`preDelete${type}`, [type, 'Object', 'user id']]
]);

/** Every hook we listen to, and the arguments we use */
const HOOKS = {
    ...Object.fromEntries(marked),
    updateActor: ['Actor', 'Object', 'Object', 'user id'],
    createItem: ['Item', 'Object', 'user id'],
    updateItem: ['Item', 'Object', 'Object', 'user id'],
    deleteItem: ['Item', 'Object', 'user id'],
    createActiveEffect: ['ActiveEffect', 'Object', 'user id'],
    deleteActiveEffect: ['ActiveEffect', 'Object', 'user id'],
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
    }, alice);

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
    /** All fields of a type, including those from its templates */
    const fields = ({ templates }, { templates: names = [], ...own }) => {
        const merge = (a, b) => {
            for (const [key, value] of Object.entries(b))
                a[key] = is_object(value) && is_object(a[key]) ? merge({ ...a[key] }, value) : value;
            return a;
        };
        return names.map(name => templates[name]).concat(own).reduce(merge, {});
    };
    const is_object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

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
        if (key === 'parent') return 'abcdefgh12345678';
        return value === null ? 7 : `${value} changed`;
    };

    for (const [document, { types, ...definition }] of Object.entries(template))
        for (const type of types)
            test(`every field of the ${type} ${document.toLowerCase()} survives a reload`, async ({ gm }) => {
                const defaults = fields(definition, definition[type]);
                const changed = change(defaults);
                const uuid = await gm.evaluate(async ({ document, type }) =>
                    (await CONFIG[document].documentClass.create({ name: 'Test', type })).uuid, { document, type });
                expect(await get(gm, uuid, 'system', true), 'A new one should have the defaults').toEqual(defaults);

                await update(gm, uuid, { system: changed });
                await reload(gm);
                expect(await get(gm, uuid, 'system', true)).toEqual(changed);
            });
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
