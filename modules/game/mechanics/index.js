import { DiceMechanic } from "./dice.js";
import { CardMechanic } from "./cards.js";
import { system_setting } from "../../system/utils.js";

/**
 * Every way to resolve a test, by its ID
 *
 * @type {Object.<string, ActionMechanic>}
 */
export const MECHANICS = Object.fromEntries([new DiceMechanic(), new CardMechanic()].map(mechanic => [mechanic.id, mechanic]));

/**
 * The choices for the setting: the name of each mechanic, by its ID
 *
 * @type {Object.<string, string>}
 */
export const MECHANIC_CHOICES = Object.fromEntries(Object.values(MECHANICS).map(m => [m.id, m.constructor.label]));

/**
 * Get a mechanic by its ID. Chat cards from before there was a choice have none, and are dice.
 *
 * @param {string} [id]
 * @return {ActionMechanic}
 */
export function get_mechanic(id) {
    return MECHANICS[id] ?? MECHANICS.dice;
}

/**
 * The mechanic that this world uses for new tests
 *
 * @return {ActionMechanic}
 */
export function active_mechanic() {
    return get_mechanic(system_setting('mechanic', 'dice'));
}
