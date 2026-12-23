/**
 * Helpers for tests about combat
 */
import { expect } from '@playwright/test';
import { create_actor, open_sidebar, settle, window_titled } from './world.mjs';

/**
 * Create a combat and open the tracker on every page
 *
 * @param {Page[]} pages - The GM's page first
 * @param {...{name: string, owner: string, fast: boolean, hidden: boolean, actor: false}} fighters - Those with an owner
 *     are PCs, and the rest are NPCs. Within each group they start in the order given. All other data is for the actor.
 * @return {Promise<Object.<string, string>>} - The UUID of each actor, by name
 */
export async function create_combat(pages, ...fighters) {
    const [gm] = pages;
    const actors = {};
    for (const { hidden, fast = false, actor = true, system, ...data } of fighters)
        if (actor) actors[data.name] = await create_actor(gm, { ...data, system: { fast_turn: fast, ...system } });
    await gm.evaluate(async ({ fighters, actors }) => {
        const combat = await Combat.create({ active: true });
        // Those that have not been given a position are sorted by ID
        await combat.createEmbeddedDocuments('Combatant', fighters.map(({ name, hidden = false }, i) => ({
            _id: `combatant${String(i).padStart(7, '0')}`, name, hidden,
            actorId: actors[name] ? fromUuidSync(actors[name]).id : null
        })), { keepId: true });
    }, { fighters, actors });
    for (const page of pages) await open_sidebar(page, 'combat');
    await settle(...pages);
    return actors;
}

/** The tracker, or its popout */
export const tracker = (page, id = 'combat') => page.locator(`#${id}`);

/** A combatant's row in the tracker */
export function combatant(page, name, id) {
    return tracker(page, id).locator('li.combatant')
        .filter({ has: page.locator('.token-name .name').getByText(name, { exact: true }) });
}

/** Check the order of the combatants, as shown in the tracker */
export async function expect_order(page, names, id) {
    await expect(tracker(page, id).locator('li.combatant .token-name .name')).toHaveText(names);
}

/** Check whose turn it is, as shown in the tracker */
export async function expect_turn(page, round, name) {
    await expect(tracker(page).locator('.encounter-title')).toHaveText(`Round ${round}`);
    await expect(tracker(page).locator('li.combatant.active .token-name .name')).toHaveText(name);
}

/** Click one of the tracker's buttons: startCombat, nextTurn, nextRound, previousRound, etc. */
export async function control(page, action) {
    await tracker(page).locator(`.combat-controls [data-action=${action}]`).last().click();
}

/**
 * Answer the question asked when a round begins
 *
 * @param {Page} page
 * @param {'Yes'|'No'} answer
 */
export async function begin_round(page, answer = 'No') {
    const dialog = window_titled(page, 'Begin New Round?');
    await dialog.getByRole('button', { name: answer }).click();
    await expect(dialog).toHaveCount(0);
    await settle(page);
}

/** Start the combat, without any of the tasks for a new round */
export async function start(gm) {
    await control(gm, 'startCombat');
    await begin_round(gm);
}
