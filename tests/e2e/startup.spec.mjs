import { test, expect, USERS } from '../support/fixtures.mjs';

const SETTINGS = ['mechanic', 'level', 'luck_label', 'money_label', 'origin_label', 'path_label', 'luck_exp', 'stress', 'theme'];
const TYPES = {
    Actor: ['character', 'stash', 'vehicle'],
    Item: ['skill', 'trait', 'origin', 'path', 'consequence', 'item', 'ambition', 'action']
};

for (const [role, name] of [['GM', USERS.GM], ['player', USERS.PLAYER]]) {
    test(`the world loads for a ${role}`, async ({ login }) => {
        const page = await login(name);
        const state = await page.evaluate(() => ({
            user: game.user.name,
            system: game.system.id,
            test_macro: typeof game.sagamachine.sm_test_macro,
            classes: [CONFIG.Actor, CONFIG.Item, CONFIG.ActiveEffect, CONFIG.Combat, CONFIG.Combatant]
                .every(c => Object.getPrototypeOf(c.documentClass) !== c.documentClass
                    && c.documentClass !== foundry.documents[c.documentClass.documentName]),
            tracker: ui.combat instanceof CONFIG.ui.combat
                && ui.combat.constructor !== foundry.applications.sidebar.tabs.CombatTracker,
            theme: [...document.styleSheets].some(s => s.href?.includes('/systems/saga-machine/styles/unified.css'))
        }));
        expect(state).toEqual({
            user: name, system: 'saga-machine', test_macro: 'function', classes: true, tracker: true, theme: true
        });
    });
}

test('every setting and sheet is registered', async ({ login }) => {
    const page = await login(USERS.GM);
    const registered = await page.evaluate(() => ({
        settings: [...game.settings.settings.keys()].filter(k => k.startsWith('saga-machine.')).map(k => k.split('.')[1]),
        // The default sheet for each type. Class names are changed by the build, so they can't be checked.
        sheets: Object.fromEntries(['Actor', 'Item'].map(d => [d, Object.fromEntries(
            game.documentTypes[d].filter(t => t !== 'base').map(t =>
                [t, Object.entries(CONFIG[d].sheetClasses[t]).filter(([id, s]) => s.default).map(([id]) => id)]))]))
    }));
    expect(registered.settings.sort()).toEqual([...SETTINGS].sort());
    for (const [document, types] of Object.entries(TYPES)) {
        expect(Object.keys(registered.sheets[document]).sort()).toEqual([...types].sort());
        for (const type of types)
            expect(registered.sheets[document][type], `${document} ${type}`).toEqual([expect.stringMatching(/^saga-machine\./)]);
    }
});

test('the status effects are the standard consequences', async ({ login }) => {
    const page = await login(USERS.GM);
    const names = await page.evaluate(() => CONFIG.statusEffects.map(s => s.name));
    expect(names.sort()).toEqual(['Bleeding', 'Bolstered', 'Dazed', 'Defeated', 'Desire', 'Disabled', 'Dying', 'Fatigue',
        'Fear', 'Fixation', 'Grave Wound', 'Hidden', 'Hindered', 'Prone', 'Stunned', 'Wound']);
});
