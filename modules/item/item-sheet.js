import Tagify from "../libraries/tagify.min.js";
import { SCORE_OPTIONS, STAT_OPTIONS } from "../game/tests.js";
import { ActionHelper, SagaMachineItem } from "./item.js";
import { ModifierSet } from "../game/modifiers.js";
import { SagaMachineSheet } from "../system/sheet.js";
import { mock_id } from "../system/utils.js";
import { Effect } from "../game/damage.js";

/**
 * The following constants were moved from the templates to code due to deprecations in Foundry 12
 */

/**
 * Used to build the type dropdown on the Ambitions sheet
 */
export const AMBITION_TYPES = {
    'Long-term': 'Long-term',
    'Short-term': 'Short-term',
    'Party': 'Party',
    'Quest': 'Quest'
};

/**
 * Used to build the default stat dropdown on the Skill sheet
 */
export const SKILL_DEFAULTS = {
    '': '--',
    'strength': 'Strength',
    'dexterity': 'Dexterity',
    'speed': 'Speed',
    'endurance': 'Endurance',
    'intelligence': 'Intelligence',
    'perception': 'Perception',
    'charisma': 'Charisma',
    'determination': 'Determination'
};

/**
 * Used to build the availability dropdown on the Item sheet
 */
export const ITEM_AVAILABILITY = {
    'common': 'Common',
    'uncommon': 'Uncommon',
    'rare': 'Rare',
    'exotic': 'Exotic'
};

/**
 * What the sheets of every type of item have in common
 */
export class SagaMachineItemSheet extends SagaMachineSheet(foundry.applications.sheets.ItemSheetV2) {
    /** @override */
    static DEFAULT_OPTIONS = {
        classes: ['item'],
        position: { width: 600, height: 360 }
    };

    /** @override */
    static SCROLLABLE = ['.basics', '.actions', '.effects', '.description'];

    /** @override */
    get template() { return `templates/items/${this.item.type}-sheet.html`; }

    /** @override */
    activate_listeners(form) {
        super.activate_listeners(form);

        this.listen('.actions .item-create', 'click', this.add_action);
        this.listen('.actions .action-edit', 'click', this.edit_action);
        this.listen('.actions .action-delete', 'click', this.delete_action);

        this.listen('.effect-create', 'click', this.on_create_effect);
        this.listen('.effect-edit', 'click', this.on_edit_effect);
        this.listen('.effect-delete', 'click', this.on_delete_effect);
        this.listen('.effect-toggle', 'click', this.on_toggle_effect);
    }

    /**
     * Ignore effects dropped onto items, since not every type of item shows its effects
     *
     * @override
     */
    async _onDropActiveEffect() { return null; }

    /**************************************
     * METHODS THAT HANDLE ACTIVE EFFECTS *
     **************************************/

    /**
     * Find the effect in the row that was clicked
     *
     * @param {Event} event
     * @return {ActiveEffect|undefined}
     */
    clicked_effect(event) { return this.item.effects.get(event.currentTarget.closest('.effect').dataset.id); }

    /**
     * Handle creating active effects
     *
     * @return {Promise<void>}
     */
    async on_create_effect() { await ActiveEffect.create({ name: 'New Effect' }, { parent: this.item }); }

    /**
     * Handle editing active effects
     *
     * @param {Event} event
     */
    on_edit_effect(event) { this.clicked_effect(event)?.sheet.render({ force: true }); }

    /**
     * Handle deleting active effects
     *
     * @param {Event} event
     * @return {Promise<void>}
     */
    async on_delete_effect(event) { await this.clicked_effect(event)?.delete(); }

    /**
     * Effect activate / disabled
     *
     * @param {Event} event
     * @return {Promise<void>}
     */
    async on_toggle_effect(event) {
        const effect = this.clicked_effect(event);
        await effect?.update({ disabled: !effect.disabled });
    }

    /*******************************
     * METHODS THAT HANDLE ACTIONS *
     *******************************/

    /**
     * Add a new action to the list
     */
    async add_action() {
        // Assemble the default action spec, based on item type and properties
        const { name, img, type, system } = this.item;
        const spec = { name, type: 'action', _id: mock_id(), img, system: {} };
        if (system.description) spec.system.description = system.description;
        if (type === 'item') {
            spec.system.properties = system.properties;
            if (system.group === 'Weapons') spec.system.group = 'Attacks';
        }
        if (type === 'skill') {
            spec.system.skill = system.full_name;
            spec.system.stat = system.default;
            if (system.group === 'Powers') spec.system.group = 'Powers';
            if (['Maneuvers', 'Opening Moves', 'Stances'].includes(system.group)) spec.system.group = 'Attacks';
        }

        const action = new SagaMachineItem(spec, { parent: this.item, parentCollection: this.item.collection });
        await this.item.update({ 'system.actions': [...system.actions, action.toJSON()] });
    }

    /**
     * Edit an action in the list
     *
     * @param {Event} event
     */
    edit_action(event) {
        const data = this.item.system.actions[event.currentTarget.closest('.action').dataset.id];
        if (!data) return;
        const action = new SagaMachineItem(data, { parent: this.item, parentCollection: this.item.collection });
        action.sheet.render({ force: true });
    }

    /**
     * Delete an action from the list
     *
     * @param {Event} event
     */
    async delete_action(event) {
        const index = Number(event.currentTarget.closest('.action').dataset.id);
        await this.item.update({ 'system.actions': this.item.system.actions.filter((_, i) => i !== index) });
    }
}

/**
 * Item sheet functionality for skills
 */
export class SkillSheet extends SagaMachineItemSheet {
    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.data.system.SKILL_DEFAULTS = SKILL_DEFAULTS;
        return context;
    }
}

/**
 * Item sheet functionality for traits
 */
export class TraitSheet extends SagaMachineItemSheet {}

/**
 * Item sheet functionality for origins
 */
export class OriginSheet extends SagaMachineItemSheet {
    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const { system } = context.data;
        system.skills_provided = this.items_provided('skill', system.skills);
        system.traits_provided = this.items_provided('trait', system.traits);
        system.equipment_provided = this.items_provided('item', system.equipment);
        return context;
    }

    /** @override */
    activate_listeners(form) {
        super.activate_listeners(form);
        this.listen('.items-provided', 'contextmenu', this.toggle_items_provided);
    }

    /**
     * Toggle edit/display of provided fields
     *
     * @param {Event} event
     */
    toggle_items_provided(event) {
        event.preventDefault();
        for (const element of event.currentTarget.parentElement.querySelectorAll('.items-provided'))
            element.style.display = element.checkVisibility() ? 'none' : 'block';
    }

    /**
     * Turn a list of what is provided into links
     *
     * @param {string} type - The type of SagaMachineItem
     * @param {string} property - The comma separated list of items to parse
     * @return {string}
     */
    items_provided(type, property) {
        if (!property) return '&horbar;';

        const { escapeHTML } = foundry.utils;
        return property.split(',').map(raw_name => {
            const match = this.matching_item(type, raw_name.trim());
            const { item } = match;
            const text = escapeHTML(raw_name.trim());
            const [name, specialization, rank] = [match.name, match.specialization, match.rank].map(t => escapeHTML(t));
            const details = `data-specialization="${specialization}" data-rank="${rank}"`;
            if (!item) return `<a class="content-link broken" draggable="true" data-type="${type}" data-name="${name}" ${details}><i class="fas fa-unlink"></i>${text}</a>`;
            return `<a class="content-link" draggable="true" data-uuid="${item.uuid}" data-id="${item.id}" data-type="Item" ${details} data-tooltip="Item"><i class="fas fa-suitcase"></i>${text}</a>`;
        }).join(', ');
    }

    /**
     * Find the SagaMachineItem that matches the name and specialization
     *
     * @param {string} type - The SagaMachineItem type
     * @param {string} raw_name - The raw name in "Name (Specialization) Rank" format
     * @return {{item: SagaMachineItem|null, name: string, specialization: string, rank: string}}
     */
    matching_item(type, raw_name) {
        // Extract rank
        let rank = raw_name.split(' ').at(-1);
        if (isNaN(Number(rank))) rank = '';

        const specialization = raw_name.match(/\(([^)]+)\)/)?.[1] ?? '';
        const name = raw_name.slice(0, raw_name.length - rank.length).split('(')[0].trim();
        return { item: game.items.find(i => i.type === type && i.name === name) ?? null, name, specialization, rank };
    }
}

/**
 * Item sheet functionality for paths
 */
export class PathSheet extends OriginSheet {}

/**
 * Item sheet functionality for consequence
 */
export class ConsequenceSheet extends SagaMachineItemSheet {}

/**
 * Item sheet functionality for items
 */
export class PhysicalItemSheet extends SagaMachineItemSheet {
    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.data.system.ITEM_AVAILABILITY = ITEM_AVAILABILITY;
        context.data.system.properties = context.data.system.properties.join(', ');
        return context;
    }
}

/**
 * Item sheet functionality for ambitions
 */
export class AmbitionSheet extends SagaMachineItemSheet {
    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.data.system.AMBITION_TYPES = AMBITION_TYPES;
        return context;
    }
}

/**
 * Fields that are part of an effect, instead of the action itself
 *
 * @type {string[]}
 */
const EFFECT_FIELDS = ['consequence_name', 'consequence_subject', 'damage_type', 'damage_value', 'effect_target', 'effect_type',
    'effect_when', 'message_key', 'message_value'];

/**
 * Item sheet functionality for actions. An action may be an item of an actor, or stored inside of the item that provides it.
 */
export class ActionSheet extends SagaMachineItemSheet {
    /** @override */
    static DEFAULT_OPTIONS = {
        position: { width: 550, height: 600 }
    };

    /**
     * Whether the action is stored inside of another item
     *
     * @return {boolean}
     */
    get is_inside_item() { return this.item.parent instanceof SagaMachineItem; }

    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const { system } = context.data;
        for (const name of ['modifiers', 'properties'])
            if (Array.isArray(system[name])) system[name] = system[name].join(',');
        return Object.assign(context, { STAT_OPTIONS, SCORE_OPTIONS, actor: this.actor });
    }

    /** @override */
    activate_listeners(form) {
        super.activate_listeners(form);

        // Initialize the Tagify widgets used for modifiers and properties
        for (const input of form.querySelectorAll('.tag-input')) {
            const tagify = new Tagify(input, {
                duplicates: true,
                transformTag: tag_data => {
                    tag_data.style = ModifierSet.color(tag_data.value);
                    if (isNaN(parseInt(tag_data.value.split(" ").at(-1))))
                        tag_data.value = tag_data.value.replaceAll('+', '⊕').replaceAll('-', '⊖');
                }
            });
            this.save_tags_on_leaving(tagify);
        }

        // Blank other score or stat with new selection
        const [stat, score] = ['stat', 'score'].map(name => form.querySelector(`select.${name}[name="system.stat"]`));
        stat.addEventListener('change', () => score.value = '');
        score.addEventListener('change', () => stat.value = '');

        // Handle effects
        this.draw_effects(form);
        this.listen('.action-row .item-create', 'click', this.add_effect);
    }

    /**
     * Save changes to a tag widget once the user leaves it, instead of after each tag. Saving draws the sheet again, which
     * would interrupt anyone typing several.
     *
     * @param {Tagify} tagify
     */
    save_tags_on_leaving(tagify) {
        const { originalInput: input, scope } = tagify.DOM;
        let unsaved = false;

        const save = () => {
            const has_focus = scope.contains(document.activeElement);
            if (!unsaved || has_focus || !input.isConnected) return;
            unsaved = false;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        };

        // Hold every change that Tagify reports. When the user leaves, it reports one before it adds any text that was still
        // being typed, so wait for it to finish before saving.
        input.addEventListener('change', event => {
            if (!event.simulated) return;
            event.stopImmediatePropagation();
            unsaved = true;
            setTimeout(save);
        });
        scope.addEventListener('focusout', () => setTimeout(save));
    }

    /**
     * Add any tag that was still being typed before closing, which saves the sheet. Pressing Close doesn't leave the widget.
     *
     * @inheritDoc
     * @override
     */
    async _preClose(options) {
        for (const { __tagify: tagify } of this.form.querySelectorAll('.tag-input')) {
            const text = tagify?.DOM.input.textContent.trim();
            if (text) tagify.addTags(text, true);
        }
        await super._preClose(options);
    }

    /**
     * Special handling for the stat, tags and effects
     *
     * @inheritDoc
     * @override
     */
    _processFormData(event, form, form_data) {
        const data = form_data.object;

        // There are separate lists of stats and scores, and at least one of them is blank
        if (Array.isArray(data['system.stat'])) data['system.stat'] = data['system.stat'].find(stat => stat) ?? '';

        // Ask each tag widget for its tags, since it takes a moment to copy them to its input. Until then the input has out of
        // date or plain text.
        for (const input of form.querySelectorAll('.tag-input'))
            if (input.name in data && input.__tagify) data[input.name] = input.__tagify.value.map(tag => tag.value);

        // Effects are saved by update_effects()
        for (const name of EFFECT_FIELDS) delete data[name];

        return super._processFormData(event, form, form_data);
    }

    /**
     * Save an action that is inside of another item to that item's list of actions
     *
     * @inheritDoc
     * @override
     */
    async _processSubmitData(event, form, data, options) {
        if (!this.is_inside_item) return super._processSubmitData(event, form, data, options);

        const { parent } = this.item;
        const index = ActionHelper.parent_action_index(parent, this.item.id);
        if (index < 0) return;
        foundry.utils.mergeObject(this.item, data);
        await parent.update({ 'system.actions': parent.system.actions.with(index, this.item.toObject(false)) });

        // Unlike other items, the sheet isn't drawn again on its own. Only do so if needed, since it interrupts typing.
        if (!event.target || event.target.tagName === 'PROSE-MIRROR') this.render();
    }

    /*******************************
     * METHODS THAT HANDLE EFFECTS *
     *******************************/

    /**
     * Render the list of effects
     *
     * @param {HTMLFormElement} form
     */
    draw_effects(form) {
        for (const effect of this.item.system.action_effects ?? []) {
            const row = this.add_effect();
            const values = { effect_type: effect.type, effect_when: effect.when, effect_target: effect.target };
            if (effect.type === 'damage') Object.assign(values, { damage_value: effect.value, damage_type: effect.damage_type });
            if (effect.type === 'consequence')
                Object.assign(values, { consequence_name: effect.name, consequence_subject: effect.subject });
            if (effect.type === 'message') Object.assign(values, { message_key: effect.key, message_value: effect.value });
            for (const [name, value] of Object.entries(values)) row.querySelector(`[name=${name}]`).value = value ?? '';

            // Only show the parameters of this type of effect
            for (const box of row.querySelector('.action-props').children)
                box.classList.toggle('hidden', !box.classList.contains(`action-${effect.type}`));
        }
    }

    /**
     * Add a new effect to the list
     *
     * @return {HTMLElement} - Its row
     */
    add_effect() {
        const row = this.form.querySelector('.action-effect.prototype').cloneNode(true);
        row.classList.remove('prototype');
        row.addEventListener('change', this.update_effects.bind(this));
        row.querySelector('.item-delete').addEventListener('click', event => {
            row.remove();
            this.update_effects(event);
        });
        this.form.querySelector('ol.action-list').append(row);
        return row;
    }

    /**
     * Handle changes to the effects form
     *
     * @param {Event} event
     */
    async update_effects(event) {
        event.stopPropagation();

        const effects = [];
        for (const row of this.form.querySelectorAll('.action-effect:not(.prototype)')) {
            const value = name => row.querySelector(`[name=${name}]`).value.trim();
            const type = value('effect_type');
            const dataset = { type, when: value('effect_when'), target: value('effect_target') };
            if (type === 'damage') Object.assign(dataset, { value: value('damage_value'), damage_type: value('damage_type') });
            else if (type === 'consequence')
                Object.assign(dataset, { name: value('consequence_name'), subject: value('consequence_subject') || null });
            else if (type === 'message')
                Object.assign(dataset, { key: value('message_key') || null, value: value('message_value') });
            try { effects.push(Effect.to_json(new Effect(dataset))); } catch (e) {}     // Leave out any that aren't valid
        }

        if (this.is_inside_item) await this.submit({ updateData: { system: { action_effects: effects } } });
        else await this.item.update({ 'system.action_effects': effects });
    }
}
