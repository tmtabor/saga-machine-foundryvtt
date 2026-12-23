/**
 * Makes tests/fixtures/old-world, a small world saved by an older version of the system, for upgrade.spec.mjs
 *
 *     node tests/support/make-old-world.mjs
 *
 * There should be no need to run this again, unless the test needs something that the world does not have. Everything is
 * created by the older version's own code, so that it is saved the way that version saved it.
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { open_session, USERS } from './fixtures.mjs';
import { exit_on_signals, REPO, start_foundry } from './server.mjs';
import { settle } from './world.mjs';

/** Version 0.6.0, the last before consequences, damage, modifiers and combat were changed */
const COMMIT = '1095be1';
const WORLD = path.join(REPO, 'tests/fixtures/old-world');

exit_on_signals();
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-machine-old-'));
const system = path.join(temporary, 'system');
fs.mkdirSync(system);
execFileSync('tar', ['-x', '-C', system], { input: execFileSync('git', ['archive', COMMIT],
    { cwd: REPO, maxBuffer: 1 << 30 }) });

const server = await start_foundry({ system, save_to: path.join(temporary, 'world') });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
    const { page } = await open_session(browser, server.url, USERS.GM, { canvas: true });

    await page.evaluate(async users => {
        await User.create([
            { name: users.ASSISTANT, role: CONST.USER_ROLES.ASSISTANT },
            { name: users.PLAYER, role: CONST.USER_ROLES.PLAYER },
            { name: users.PLAYER_2, role: CONST.USER_ROLES.PLAYER }
        ]);
        await game.togglePause(false, { broadcast: true });
        await game.settings.set('core', 'scrollingStatusText', false);
    }, USERS);

    // Characters
    await page.evaluate(async ({ PLAYER: player, PLAYER_2: player_2 }) => {
        const owner = game.users.getName(player);
        const alice = await Actor.create({ name: 'Alice', type: 'character', ownership: { default: 0, [owner.id]: 3 }, system: {
            stats: { strength: { value: 6 }, endurance: { value: 6 }, speed: { value: 7 } }, fast_turn: true,
            wealth: { lifestyle: 'Comfortable', money: 120 }, notes: '<p>Born at sea</p>', experiences: { total: 30 } } });
        await owner.update({ character: alice.id });
        await Actor.create([
            { name: 'Bob', type: 'character', ownership: { default: 0, [game.users.getName(player_2).id]: 3 }, system: { scores: { move: { value: 9, custom: true } } } },
            { name: 'Goon', type: 'character', system: { npc: true } }
        ]);
    }, USERS);
    await settle(page);

    // Skills, traits and equipment
    await page.evaluate(async () => {
        const alice = game.actors.getName('Alice');
        const effect = (name, key, value) => [{ name, transfer: true, system: { changes: [{ key, value, type: 'add' }] } }];
        await alice.createEmbeddedDocuments('Item', [
            { name: 'Trade', type: 'skill', system: { rank: 3, default: 'intelligence', specialized: true, specialization: 'Sailor' } },
            { name: 'Toughness', type: 'trait', system: { ranked: true, rank: 1, cost: 4 },
                effects: effect('Toughness', 'system.modifiers.scores.health', 'name=Toughness&percent=50*@rank') },
            { name: 'Fleet of Foot', type: 'trait', system: { ranked: true, rank: 2, cost: 2 },
                effects: effect('Fleet of Foot', 'system.modifiers.scores.move', 'name=Fleet of Foot&modifier=1*@rank') }
        ]);
        const [pack] = await alice.createEmbeddedDocuments('Item', [
            { name: 'Backpack', type: 'item', system: { group: 'Gear', properties: ['Container 10'] } }]);
        const [rope] = await alice.createEmbeddedDocuments('Item', [
            { name: 'Rope', type: 'item', system: { group: 'Gear', quantity: 3 } }]);
        await rope.update({ 'system.parent': pack.id });
        await alice.createEmbeddedDocuments('Item', [
            { name: 'Vest', type: 'item', system: { group: 'Armors', equipped: true, properties: 'Armor 3, Worn' } },
            { name: 'Sword', type: 'item', system: { group: 'Weapons', equipped: true, properties: ['Parry 1'], actions: [
                { _id: 'swordslash000000', name: 'Slash', type: 'action', img: 'icons/svg/sword.svg', system: {
                    group: 'Attacks', stat: 'strength', skill: '', tn: '10', modifiers: [], properties: ['Pierce 1'],
                    action_effects: [{ type: 'damage', value: '@str', damage_type: 'cut', when: 'success', target: 'target' }] } }] } }
        ]);
    });
    await settle(page);

    // Consequences, whose statuses are added by the system. Fear is added from its status, as in the token's menu, which
    // copies the one in the world.
    await page.evaluate(async () => {
        await Item.create({ name: 'Fear', type: 'consequence', system: { rank: 1, specialized: true, description: '<p>Scary</p>' } });
        await game.actors.getName('Alice').toggleStatusEffect('fear');
    });
    const dialog = page.locator('.dialog').filter({ hasText: 'Fear' });
    await dialog.locator('input').fill('Spiders');
    await dialog.getByRole('button', { name: 'OK' }).click();
    await settle(page);
    const consequences = [['Wound', 'left arm', 2], ['Wound', 'nose', 1], ['Grave Wound', 'ribs', 4]];
    for (const [name, specialization, rank] of consequences) {
        await page.evaluate(system => game.actors.getName('Alice').createEmbeddedDocuments('Item',
            [{ name: system.name, type: 'consequence', system: { specialized: true, ...system, name: undefined } }]),
            { name, specialization, rank });
        await settle(page);
    }

    // A vehicle, with crew, and a stash
    await page.evaluate(async () => {
        const vehicle = await Actor.create({ name: 'Skiff', type: 'vehicle', system: { scores: { size: { value: 1 },
            handling: { label: '+' }, move: { value: 12 }, space: { max: 4 },
            crew: { value: 4, crewmen: 1, passengers: 3, positions: [{ position: 'Captain', character: game.actors.getName('Alice').uuid }] } } } });
        await vehicle.createEmbeddedDocuments('Item', [{ name: 'Salt', type: 'item', system: { load: true, quantity: 2, cost: 30 } }]);
        const stash = await Actor.create({ name: 'Buried Chest', type: 'stash', system: { type: 'Stash', wealth: { money: 75 } } });
        await stash.createEmbeddedDocuments('Item', [{ name: 'Ruby', type: 'item', system: { cost: 50, quantity: 2 } }]);
    });
    await settle(page);

    // A test in the chat log, and a macro for one
    await page.evaluate(async () => {
        const alice = game.actors.getName('Alice');
        CONFIG.Dice.randomUniform = () => 0.35;     // Always rolls a 7
        await alice.test({ stat: 'strength', tn: 10, chat: true });
        const data = JSON.stringify({ type: 'Test', stat: 'strength', tn: '10', uuid: alice.uuid });
        const macro = await Macro.create({ name: 'Str-10', type: 'script', command: `game.sagamachine.sm_test_macro(${data});` });
        await game.user.assignHotbarMacro(macro, 1);
    });
    await settle(page);

    // A combat in its second round
    await page.evaluate(async () => {
        const tokens = [];
        for (const [i, name] of ['Alice', 'Bob', 'Goon', 'Goon'].entries())
            tokens.push((await game.actors.getName(name).getTokenDocument({ x: 200 + i * 200, y: 200, actorLink: name !== 'Goon' })).toObject());
        await Scene.create({ name: 'Arena', width: 1200, height: 600, padding: 0, active: true, tokens });
    });
    await page.waitForFunction(() => canvas.ready && canvas.scene?.name === 'Arena');
    await page.evaluate(async () => {
        const combat = await Combat.create({ scene: canvas.scene.id, active: true });
        await combat.createEmbeddedDocuments('Combatant', canvas.scene.tokens.map(t =>
            ({ tokenId: t.id, sceneId: canvas.scene.id, actorId: t.actorId })));
        await combat.startCombat();
    });
    await settle(page);
    await page.locator('dialog, .application').getByRole('button', { name: 'Yes' }).click();
    await settle(page);
    await page.evaluate(() => game.combat.update({ round: 2, turn: 1 }));
    await settle(page);
    await page.locator('dialog, .application').getByRole('button', { name: 'Yes' }).click();
    await settle(page);
    console.log(await page.evaluate(() => JSON.stringify({
        version: game.system.version, turn: game.combat.turn, round: game.combat.round, turns: game.combat.turns.map(c => [c.name, c.initiative]),
        effects: game.actors.map(a => [a.name, a.effects.map(e => [e.name, e.origin])]),
        items: game.actors.getName('Alice').items.map(i => [i.name, i.system.full_name, i.system.rank, i.system.parent]),
        scores: game.actors.getName('Alice').system.scores, world: game.items.map(i => i.name), messages: game.messages.size
    }, null, 1)));
}
finally {
    await browser.close();
    await server.stop();
}

// Leave out what LevelDB makes again each time
for (const file of fs.readdirSync(path.join(temporary, 'world'), { recursive: true }))
    if (/(^|\/)(LOG|LOG\.old|LOCK)$/.test(file)) fs.rmSync(path.join(temporary, 'world', file));
fs.rmSync(WORLD, { recursive: true, force: true });
fs.cpSync(path.join(temporary, 'world'), WORLD, { recursive: true });
fs.rmSync(temporary, { recursive: true, force: true });
console.log(`Saved to ${path.relative(REPO, WORLD)}`);
process.exit(0);
