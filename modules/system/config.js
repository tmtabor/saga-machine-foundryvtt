// Config objects for the system settings
import { MECHANIC_CHOICES } from "../game/mechanics/index.js";

/**
 * Register a config for the system with the specifed default
 * 
 * @param {string} key 
 * @param {*} config 
 * @param {*} default_to_set 
 */
export function register_config(key, config, default_to_set) {
    config['default'] = default_to_set;
    game.settings.register('saga-machine', key, config);
}

/**
 * The starting number of experiences player characters should have, including stat costs
 *
 * @type SettingConfig
 */
export const level_config = {
    name: 'Starting Power Level',
    hint: 'The starting power level of all player characters.',
    scope: 'world',
    config: true,
    type: Number,
    default: 120,
    choices: {
        85: "Mundane",
        120: "Novice",
        160: "Exceptional",
        200: "Distinguished",
        240: "Renowned",
        280: "Legendary",
        150: "Shadows Over Sol"
    }
}

/**
 * How tests are resolved. Its choices are every mechanic listed in modules/game/mechanics/index.js.
 *
 * @type SettingConfig
 */
export const mechanic_config = {
    name: 'Action Mechanic',
    hint: 'How tests are resolved. Chat cards that were made before changing this keep using their own.',
    scope: 'world',
    config: true,
    type: String,
    default: 'dice',
    choices: MECHANIC_CHOICES,
    requiresReload: true
}

/**
 * The label to use for Luck in this setting
 *
 * @type SettingConfig
 */
export const luck_label_config = {
    name: 'Name for Luck',
    hint: 'Luck, Edge, Karma, Moxie, etc.',
    scope: 'world',
    config: true,
    type: String,
    default: 'Luck',
    choices: {
        "Luck": "Luck",
        "Edge": "Edge",
        "Karma": "Karma",
        "Moxie": "Moxie"
    }
}

/**
 * The label to use for money in this setting
 *
 * @type SettingConfig
 */
export const money_label_config = {
    name: 'Name for Money',
    hint: 'Money, Coins, Credits, etc.',
    scope: 'world',
    config: true,
    type: String,
    default: 'Money',
    choices: {
        "Money": "Money",
        "Microcredits": "Microcredits",
        "Dollars": "Dollars",
        "Bronze Pennies": "Bronze Pennies",
        "Coins": "Coins"
    }
}

/**
 * The label to use for Origins in this setting
 *
 * @type SettingConfig
 */
export const origin_label_config = {
    name: 'Name for Origins',
    hint: 'Origins, Genelines, Species, etc.',
    scope: 'world',
    config: true,
    type: String,
    default: 'Origin',
    choices: {
        "Origin": "Origin",
        "Geneline": "Geneline",
        "Species": "Species",
        "Background": "Background",
        "People": "People"
    }
}

/**
 * The label to use for Paths in this setting
 *
 * @type SettingConfig
 */
export const path_label_config = {
    name: 'Name for Paths',
    hint: 'Paths, Roles, Careers, etc.',
    scope: 'world',
    config: true,
    type: String,
    default: 'Path',
    choices: {
        "Path": "Path",
        "Role": "Role",
        "Career": "Career",
        "Archetype": "Archetype"
    }
}

/**
 * Whether a character's starting Luck should affect their experience total (e.g. for Shadows Over Sol)
 *
 * @type SettingConfig
 */
export const luck_exp_config = {
    name: 'Starting Luck Affects Experience',
    hint: 'Used in Shadows Over Sol',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false
}

/**
 * Whether the campaign uses the optional Stress and Mental Break rules
 *
 * @type SettingConfig
 */
export const stress_config = {
    name: 'Use Stress & Mental Breaks',
    hint: 'This campaign uses the optional Stress rules.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false
}

/**
 * The theme to use for the system's sheets
 *
 * @type SettingConfig
 */
export const theme_config = {
    name: 'Theme',
    hint: 'The visual theme for character sheets and UI. Requires reload to take effect.',
    scope: 'world',
    config: true,
    type: String,
    default: 'unified',
    choices: {
        "unified": "Unified",
        "sos": "Shadows Over Sol"
    },
    onChange: () => {
        window.location.reload();
    }
}