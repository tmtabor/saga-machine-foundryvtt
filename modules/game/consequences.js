import { localize_image, run_in_order, saga_machine_path, system_setting } from "../system/utils.js";

/**
 * Put the standard Saga Machine consequences in the formated expected for Foundry status effects
 *
 * @return {{img: string, statuses: string[], name: string, id: string, flags:{core: {overlay: string[]}, system: *}}[]}
 */
export const generate_conditions = () => {
    const system_conditions = [];
    const standard_consequences = ['Bleeding', 'Bolstered', 'Dazed', 'Defeated', 'Desire', 'Disabled', 'Dying', 'Fatigue',
      'Fear', 'Fixation', 'Grave Wound', 'Hidden', 'Hindered', 'Prone', 'Stunned', 'Wound'];
    const use_stress = system_setting('stress', false);
    if (use_stress) standard_consequences.splice(14, 0, 'Stressed');

    // Generate and append an object for each consequence
    standard_consequences.forEach(consequence => system_conditions.push({
        img: `${saga_machine_path()}/images/consequences/${consequence.slugify()}.svg`,
        statuses: [consequence.slugify()],
        name: consequence,
        id: consequence.slugify(),
        flags: {
            core: { overlay: ['Defeated'].includes(consequence) },
            system: {
                subject_prompt: ['Bleeding', 'Desire', 'Fear', 'Fixation'].includes(consequence),
                value_prompt: ['Fatigue', 'Grave Wound', 'Wound'].includes(consequence),
                remove_others: ['Desire', 'Fixation'].includes(consequence),
                no_consequence: ['Defeated', 'Unconscious'].includes(consequence)
            }
        }
    }));

    return system_conditions;
}

/**
 * Look up a consequence by name. Checks the actor first, then the world, then the compendiums, and only falls back to
 * a blank consequence if none of those have it. Nothing is added to the actor or the world.
 *
 * @param {string} name - The name of the consequence
 * @param {SagaMachineActor} actor - The actor to check
 * @param {boolean} skip_actor - Skip checking the actor? For consequences like wounds, where each one is separate
 * @return {Promise<{existing: SagaMachineItem|null, data: {}|null}>} - Either the consequence already on the actor, or
 *     the data to create it from
 */
export async function find_consequence({name, actor, skip_actor=false}) {
    const matches = item => item.type === 'consequence' && item.name === name;

    const existing = skip_actor ? null : actor?.items.find(matches);
    if (existing) return { existing, data: null };

    const source = game.items.find(i => matches(i) && !is_blank(i)) ?? await compendium_consequence(name);
    return { existing: null, data: source ? copy_data(source) : blank_consequence(name) };
}

/**
 * Is this an untouched blank consequence? Earlier versions saved these to the world when no match was found, and they
 * should not take priority over the full versions in the compendiums.
 *
 * @param {SagaMachineItem} item
 * @return {boolean}
 */
function is_blank(item) {
    const default_icons = [foundry.documents.BaseItem.DEFAULT_ICON, `${saga_machine_path()}/images/defaults/consequence.svg`];
    return !item.system.description && !item.effects.size && default_icons.includes(item.img);
}

/**
 * Find a consequence in the compendiums, preferring those from the world and modules over those from the system
 *
 * @param {string} name
 * @return {Promise<SagaMachineItem|null>}
 */
async function compendium_consequence(name) {
    const priority = ['world', 'module', 'system'];
    const packs = game.packs.filter(p => p.documentName === 'Item' && p.visible)
        .sort((a, b) => priority.indexOf(a.metadata.packageType) - priority.indexOf(b.metadata.packageType));

    for (const pack of packs) {
        const entry = pack.index.find(e => e.type === 'consequence' && e.name === name);
        if (!entry) continue;
        try { return await pack.getDocument(entry._id); }
        catch (err) { console.warn(`Unable to load ${name} from ${pack.collection}`, err); }
    }
    return null;
}

/**
 * Get the data needed to create a copy of the consequence
 *
 * @param {SagaMachineItem} source
 * @return {{}}
 */
function copy_data(source) {
    const data = source.toObject();
    for (const key of ['_id', 'folder', 'sort', 'ownership']) delete data[key];

    // Standard consequences from the system's compendiums use the same image as their status
    const status = source.pack && game.packs.get(source.pack)?.metadata.packageType === 'system' &&
        CONFIG.statusEffects.find(e => e.name === source.name);
    data.img = status ? status.img : localize_image(data.img);

    data.system.rank ||= 1;
    return data;
}

/**
 * Get the data for a consequence that has only a name and, if it is a standard consequence, an image
 *
 * @param {string} name
 * @return {{}}
 */
function blank_consequence(name) {
    const status = CONFIG.statusEffects.find(e => e.name === name);
    const { subject_prompt, value_prompt } = status?.flags.system ?? {};
    const data = { name, type: 'consequence', system: { rank: 1, specialized: !!(subject_prompt || value_prompt) } };
    if (status) data.img = status.img;
    return data;
}

/**
 * The last status sync requested for each actor, by UUID
 *
 * @type {Map<string, Promise<void>>}
 */
const pending_syncs = new Map();

/**
 * Sync the actor's status effects with its consequences
 *
 * Syncs for the same actor run one at a time. Otherwise, changes in quick succession, such as creating a consequence
 * and then setting its rank, would each add the same missing status.
 *
 * @param actor - The actor to sync
 * @return {Promise<void>}
 */
export async function sync_status(actor) {
    await run_in_order(pending_syncs, actor.uuid, () => update_statuses(actor));
}

/**
 * Add and remove the actor's status effects to match its consequences
 *
 * @param actor - The actor to update
 * @return {Promise<void>}
 */
async function update_statuses(actor) {
    // Get the consequences and statuses
    const consequences = new Set(actor.items.filter(item => item.type === "consequence" && item.system.rank > 0 &&
        game.sagamachine.standard_consequences.includes(item.name)).map(c => c.name.slugify()));
    const statuses = actor.statuses;

    // Get the items that need synced
    const add_set = consequences.difference(statuses);
    const remove_set = statuses.difference(consequences);

    // Special case for defeated and unconscious, which have no consequence
    remove_set.delete('defeated');
    remove_set.delete('unconscious');

    // Add missing statuses
    const status_list = [];
    CONFIG.statusEffects.forEach(e => {
        if (add_set.has(e.id)) status_list.push(foundry.utils.deepClone(e));
    });
    if (status_list.length)
        await actor.createEmbeddedDocuments("ActiveEffect", status_list);

    // Remove stale statuses. None of their consequences have any value left, so there is no need to ask which to remove.
    if (remove_set.size)
        await actor.deleteEmbeddedDocuments("ActiveEffect",
            actor.effects.filter(e => remove_set.has(e.name.slugify())).map(e => e.id), { skip_prompt: true });

    // Remove duplicate statuses, if necessary
    const status_set = new Set(actor.effects.map(e => e.name));
    if (status_set.size !== actor.effects.size) {
        for (const s of status_set) {
            if (!game.sagamachine.standard_consequences.includes(s)) return;
            const matches = actor.effects.filter(e => e.name === s);
            if (matches.length > 1) {
                matches.shift();
                // Only the duplicates are being removed, so the consequence itself needs to be kept
                await actor.deleteEmbeddedDocuments("ActiveEffect", matches.map(e => e.id), { keep_consequence: true });
            }
        }
    }
}

/**
 * Sync the item's active effects with its parent actor
 *
 * @param item - The item with active effects to sync
 * @param delete_only - Only delete active effects, do not add
 * @return {Promise<void>}
 */
export async function sync_effects(item, delete_only=false) {
    // Find item effects, delete those effects, return if delete_only
    const matches = item.parent.effects.filter(e => e.origin === item.uuid);
    for (let e of matches) e.delete();
    if (delete_only) return;

    // Copy all item effects to actor
    const copies = [];
    for (let e of item.effects) copies.push(e.clone({ parent: item.parent, origin: item.uuid }));
    item.parent.createEmbeddedDocuments('ActiveEffect', copies);
}

/**
 * Evaluate variables embedded in active effects
 *
 * @param value - Active effect value
 * @param item - Item to which the active effect belongs
 * @return {string} - The evaluated active effect value
 */
export function evaluate_formula(value, item) {
    function substitute_variables(raw, item) {
        raw = raw.replaceAll('@rank', item.system.rank);
        if (item.parent)
            raw =     raw.replaceAll('@str', item.parent.system.stats.strength.value)
                         .replaceAll('@dex', item.parent.system.stats.dexterity.value)
                         .replaceAll('@spd', item.parent.system.stats.speed.value)
                         .replaceAll('@end', item.parent.system.stats.endurance.value)
                         .replaceAll('@int', item.parent.system.stats.intelligence.value)
                         .replaceAll('@per', item.parent.system.stats.perception.value)
                         .replaceAll('@chr', item.parent.system.stats.charisma.value)
                         .replaceAll('@det', item.parent.system.stats.determination.value);
        return raw;
    }

    const do_math = raw => Function(`'use strict'; return (${raw})`)();
    const to_evaluate = ['boons', 'banes', 'modifier', 'divide', 'percent'];
    const params = new URLSearchParams(value.replaceAll('+', '%2b'));
    for (const p of to_evaluate)
        if (params.has(p)) params.set(p, do_math(substitute_variables(params.get(p), item)));

    return params.toString();
}

/**
 * Evaluate all @-style variables in active effect and replace with the literal values
 *
 * @param {ActiveEffect} effect
 * @return {Promise<boolean>}
 */
export async function evaluate_effect_variables(effect) {
    const item = await fromUuid(effect.origin);               // Get the item
    if (!item) return true;                                                 // If not valid item, do nothing
    for (let change of effect.changes)                                 // For each change in the Active Effect
        change.value = evaluate_formula(change.value, item);                // Replace variables, do math
    await effect.updateSource({'changes': effect.changes});                 // Update the effect being added

    return true;
}

/**
 * Sync effects applied from the UI with consequences on the actor - after adding an effect
 *
 * @param {ActiveEffect} effect
 * @return {Promise<void>}
 */
export async function add_effect_from_ui(effect) {
        const actor = effect.target;

        // If this status doesn't have a corresponding consequence, return
        if (effect?.flags?.system?.no_consequence) return;

        // Look up the consequence, return if it is already on the actor
        const { existing, data } = await find_consequence({ name: effect.name, actor });
        if (existing) return;

        // Add a copy to the actor
        const [consequence] = await actor.createEmbeddedDocuments('Item', [data]);
        if (!consequence) return;

        // If this consequence accepts a subject, prompt the user for it
        if (effect?.flags?.system?.subject_prompt)
            new Dialog({
                title: `Specify Subject of ${consequence.name}`,
                content: `
                    <form>
                        <div class="form-group">
                            <label for="subject">Subject</label>
                            <input type="text" name="subject" value="" autofocus>
                        </div>
                    </form>`,
                buttons:{
                    Confirm: {
                        icon: "<i class='fas fa-check'></i>",
                        label: 'OK',
                        callback: async (html) => {
                            const subject = html.find("[name=subject]").val().trim();  // Get the user set subject

                            // Update the subject
                            await consequence.update({
                                'system.specialized': true, 'system.specialization': subject, 'system.rank': 1
                            });

                            // Special case for Desire and Fixated: remove other copies with a different subject
                            if (effect?.flags?.system?.remove_others)
                                actor.items.filter(c => c.name === consequence.name && c.type === "consequence" &&
                                    c.system.specialization !== subject).forEach(c => c.delete());
                        }
                    }
                },
                default: 'Confirm'
            }).render({ force: true });

        // Prompt for consequence value
        if (effect?.flags?.system?.value_prompt)
            new Dialog({
                title: `Specify Descriptor and Value of ${consequence.name}`,
                content: `
                    <form>
                        <div class="grid grid-2col">
                            <label for="subject">Descriptor (optional)</label>
                            <input type="text" name="subject" value="" autofocus>
                            <label for="value">Value</label>
                            <input type="number" name="value" value="1">
                        </div>
                    </form>`,
                buttons:{
                    Confirm: {
                        icon: "<i class='fas fa-check'></i>",
                        label: 'OK',
                        callback: async (html) => {
                            const subject = html.find("[name=subject]").val().trim();       // Get the user set subject
                            const value = parseInt(html.find("[name=value]").val()) || 1;   // Get the user set value

                            // Update the subject and value
                            const update = { 'system.rank': value };
                            if (subject) Object.assign(update, { 'system.specialized': true, 'system.specialization': subject });
                            await consequence.update(update);
                        }
                    }
                },
                default: 'Confirm'
            }).render({ force: true });
}

/**
 * Sync effects applied from the UI with consequences on the actor - after removing an effect
 *
 * @param {ActiveEffect} effect
 * @return {Promise<void>}
 */
export async function remove_effect_from_ui(effect) {
    const actor = effect.target

    // Get the existing consequence on this actor, if one exists
    let consequences = actor.items.filter(c => c.name === effect.name && c.type === "consequence");

    // Remove any matching consequences
    if (consequences.length)
        await actor.deleteEmbeddedDocuments("Item", consequences.map(c => c.id));
}

/**
 * When removing an effect from the UI that is ambiguious (e.g. has multiple instances or subjects), prompt the user
 *
 * @param {ActiveEffect} effect
 * @return {boolean}
 */
export function prompt_on_effect_deletion(effect) {
        const actor = effect.target

        let consequences = actor.items.filter(c => c.name === effect.name && c.type === "consequence");
        if (!consequences.length) return true;
        if (consequences.length > 1 || effect?.flags?.system?.value_prompt) {
            let content = '<form><div class="grid grid-2col">';
            consequences.forEach(c => {
                const rank_display = effect?.flags?.system?.value_prompt || c.system.rank > 1 ? c.system.rank : '';
                content += `<input type="radio" name="consequence" value="${c.id}" />
                            <label for="consequence">${c.system.full_name} ${rank_display}</label>`
            });
            content += '</div></form>';

            new Dialog({
                title: `Select Which ${consequences[0].name} to Remove`,
                content: content,
                buttons: {
                    Confirm: {
                        icon: "<i class='fa fa-trash'></i>",
                        label: 'Remove',
                        callback: async (html) => {
                            const delete_id = html.find("input[name=consequence]:checked").val();
                            if (delete_id) await actor.deleteEmbeddedDocuments("Item", [delete_id]);
                        }
                    }
                },
                default: 'Confirm'
            }).render({ force: true });

            return false;
        }

        return true;
}
