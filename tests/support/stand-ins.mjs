/**
 * The least that the system's modules need from Foundry in order to load, for testing rules that are only math
 *
 * Import this before importing any modules. Anything that depends on how Foundry behaves belongs in tests/e2e instead.
 */
class Document {
    static migrateData(source) { return source; }
}

Object.assign(globalThis, {
    Actor: class extends Document {}, Item: class extends Document {}, ActiveEffect: class extends Document {},
    Combat: class extends Document {}, Combatant: class extends Document {},
    foundry: { utils: { deepClone: structuredClone, setProperty(object, path, value) {
        const keys = path.split('.');
        const last = keys.pop();
        keys.reduce((o, key) => o[key] ??= {}, object)[last] = value;
    } } },
    Hooks: { on() {}, once() {} },
    game: { system: { id: 'saga-machine' }, settings: { get: (scope, key) => globalThis.test_settings[key] } },
    test_settings: { level: 100, stress: false, luck_exp: false }
});

const { default: template } = await import('../../template.json', { with: { type: 'json' } });
const { SagaMachineActor, CharacterHelper, VehicleHelper } = await import('../../modules/actor/actor.js');
const { SagaMachineItem } = await import('../../modules/item/item.js');

/** The data that a type starts with */
function defaults(kind, type) {
    const { templates = [], ...own } = template[kind][type];
    return structuredClone(Object.assign({}, ...templates.map(name => template[kind].templates[name]), own));
}

/**
 * An item with its properties calculated
 *
 * @param {string} type
 * @param {string} name
 * @param {object} [system]
 */
export function make_item(type, name, system = {}) {
    const item = Object.assign(new SagaMachineItem(), { id: name, name, type,
        system: { ...defaults('Item', type), ...structuredClone(system) } });
    item.parse_properties();
    return item;
}

/**
 * A character with its scores calculated
 *
 * @param {object} [options]
 * @param {Object.<string, number>} [options.stats] - Any that are not 5
 * @param {object[]} [options.items]
 * @param {Object.<string, string[]>} [options.modifiers] - Modifiers to scores, as in an active effect
 */
export async function make_character({ stats = {}, items = [], modifiers = {} } = {}) {
    const actor = Object.assign(new SagaMachineActor(), { type: 'character', items, system: defaults('Actor', 'character') });
    actor._source = { system: structuredClone(actor.system) };
    for (const [stat, value] of Object.entries(stats)) actor.system.stats[stat].value = value;
    Object.assign(actor.system.modifiers.scores, modifiers);
    await CharacterHelper.calculate_scores(actor);
    return actor;
}

/** A vehicle with its scores calculated */
export async function make_vehicle({ size = 0, handling = '', items = [] } = {}) {
    const actor = Object.assign(new SagaMachineActor(), { type: 'vehicle', items, system: defaults('Actor', 'vehicle') });
    actor.system.scores.size.value = size;
    actor.system.scores.handling.label = handling;
    await VehicleHelper.calculate_scores(actor);
    return actor;
}
