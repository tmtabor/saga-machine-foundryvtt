import { test_dialog } from "../game/tests.js";
import { ActionHelper, SagaMachineItem } from "../item/item.js";
import { CharacterHelper } from "./actor.js";
import { SagaMachineSheet, slide } from "../system/sheet.js";
import { system_setting, saga_machine_path, load_template_partials } from "../system/utils.js";
import { CardPool, pool_owner, read_card, uses_cards } from "../game/card-pool.js";
import { discard_card, draw_card, reduce_stress } from "../game/card-controls.js";
import { card_html } from "../game/mechanics/cards.js";

/**
 * What _prepareContext() gives to the templates. "data" is a copy of the actor's data, with values for display added.
 *
 * @typedef {{cssClass: string, editable: boolean, document: SagaMachineActor, data: object, owner: boolean}} Context
 */

/**
 * Handlebars library - used by Foundry VTT
 *
 * @external Handlebars
 * @link https://handlebarsjs.com/api-reference/
 */

/**
 * Register a Handlebars helper
 *
 * @function Handlebars.registerHelper
 * @link https://handlebarsjs.com/api-reference/
 */

/**
 * Register Handlebars helpers and partials: Hooks.once('init')
 */
Hooks.once("init", async () => {
	// Register handlebars helpers
	Handlebars.registerHelper("is_GM", () => game.user.isGM);
	Handlebars.registerHelper("is_weapon", item => item?.system?.group?.toLowerCase() === 'weapons');
	Handlebars.registerHelper("is_wearable",
		item => item.system.group.toLowerCase() === 'armors' || item.system.group.toLowerCase() === 'apparel');
	Handlebars.registerHelper("has_uses", item => Number.isFinite(parseInt(item.system.uses)));
	Handlebars.registerHelper('if_equal', (arg1, arg2, options) => arg1 === arg2 ? options.fn(this) : options.inverse(this));
    Handlebars.registerHelper('system_path', (path) => `${saga_machine_path()}/${path}`);

	// Register handlebars partials
    await load_template_partials([
        {name: 'character-header', path: `${saga_machine_path()}/templates/partials/character-header.html`},
        {name: 'character-sidebar', path: `${saga_machine_path()}/templates/partials/character-sidebar.html`},
        {name: 'character-inventory', path: `${saga_machine_path()}/templates/partials/character-inventory.html`}
    ]);
});

/**
 * The following constants were moved from the templates to code due to deprecations in Foundry 12
 */

/**
 * Used to build the lifestyle dropdown in the character inventory
 */
export const LIFESTYLES = {
	'Broke': 'Broke',
	'Poor': 'Poor',
	'Struggling': 'Struggling',
	'Average': 'Average',
	'Comfortable': 'Comfortable',
	'Wealthy': 'Wealthy',
	'Very Wealthy': 'Very Wealthy',
	'Filthy Rich': 'Filthy Rich'
};

/**
 * Used to build the type dropdown on the Stash sheet
 */
export const STASH_TYPES = {
	'Stash': 'Stash',
	'Merchant': 'Merchant',
};

/**
 * Used to build the availability dropdown on the Vehicle sheet
 */
export const VEHICLE_AVAILABILITY = {
	'common': 'Common',
	'uncommon': 'Uncommon',
	'rare': 'Rare',
	'exotic': 'Exotic'
};

/**
 * Used to build the handling dropdown on the Vehicle sheet
 */
export const VEHICLE_HANDLING = {
	'++': '⊕⊕',
	'+': '⊕',
	'': '—',
	'-': '⊖',
	'--': '⊖⊖'
};

/**
 * The crew positions of a vehicle
 */
export const VEHICLE_POSITIONS = {
	'Captain': 'Captain',
	'Driver/Pilot': 'Driver / Pilot',
	'Engineer': 'Engineer',
	'Gunner': 'Gunner',
	'Jammer': 'Jammer',
	'Marine': 'Marine',
	'Mechanic': 'Mechanic',
	'Medic': 'Medic',
	'Passenger': 'Passenger'
};

/**
 * The tests that each crew position has buttons for. The icon is the name of the skill, unless there is another here.
 *
 * @type {Object.<string, {name: string, stat: string, skill: string, tn: string|number, icon: string?, label: string?}[]>}
 */
const POSITION_ACTIONS = {
	'Captain': [
		{ name: 'Coordinate', stat: 'charisma', skill: 'Persuade', tn: 12 },
		{ name: 'Inspire', stat: 'perception', skill: 'Empathy', tn: 12 }
	],
	'Driver/Pilot': [
		{ name: 'Regain Control', stat: 'speed', skill: 'Vehicles', tn: 12 },
		{ name: 'Evasive Actions', stat: 'speed', skill: 'Vehicles', tn: '' },
		{ name: 'Close', stat: 'speed', skill: 'Vehicles', tn: '', label: 'Vehicles vs. Vehicles' },
		{ name: 'Escape', stat: 'speed', skill: 'Vehicles', tn: '', label: 'Vehicles vs. Vehicles' },
		{ name: 'On Alert', stat: 'speed', skill: 'Vehicles', tn: 12 }
	],
	'Engineer': [
		{ name: 'Reroute Power', stat: 'intelligence', skill: 'Academics (Engineering)', tn: 12, icon: 'academics' },
		{ name: 'Boost', stat: 'intelligence', skill: 'Academics (Engineering)', tn: 12, icon: 'academics' }
	],
	'Gunner': [
		{ name: 'Point Defense', stat: 'dexterity', skill: 'Projectiles', tn: '', label: 'Projectiles vs. Projectiles' }
	],
	'Jammer': [
		{ name: 'Jam', stat: 'intelligence', skill: 'Academics (Computing)', tn: 12, icon: 'academics' },
		{ name: 'Unjam', stat: 'intelligence', skill: 'Academics (Computing)', tn: 12, icon: 'academics' },
		{ name: 'Countermeasures', stat: 'intelligence', skill: 'Academics (Computing)', tn: '', icon: 'academics',
			label: 'Academics (Computing) vs. Academics (Computing)' }
	],
	'Marine': [
		{ name: 'Board', stat: 'strength', skill: 'Athletics', tn: 12 }
	],
	'Mechanic': [
		{ name: 'Repair', stat: 'dexterity', skill: 'Trade (Mechanic)', tn: 10, icon: 'trade' },
		{ name: 'Jury-rig', stat: 'dexterity', skill: 'Trade (Mechanic)', tn: 12, icon: 'trade' },
		{ name: 'Recalibrate', stat: 'dexterity', skill: 'Trade (Mechanic)', tn: 12, icon: 'trade' }
	],
	'Medic': [
		{ name: 'Treat', stat: 'dexterity', skill: 'Medicine', tn: 10, label: 'Dex/Medicine-10' },
		{ name: 'Counsel', stat: 'perception', skill: 'Empathy', tn: 12 }
	]
};

/**
 * What the sheets of every type of actor have in common. Meant to be extended for specific actor types.
 */
export class SagaMachineActorSheet extends SagaMachineSheet(foundry.applications.sheets.ActorSheetV2) {

	/**********************************
	 * METHODS THAT SET BASIC OPTIONS *
	 **********************************/

	/** @override */
	static DEFAULT_OPTIONS = {
		classes: ['actor'],
		position: { width: 850, height: 650 }
	};

	/** @override */
	static SCROLLABLE = ['.sheet-body', '.basics', '.combat', '.inventory', '.advancement'];

	/** @override */
	static RICH_TEXT = ['system.notes', 'system.gmnotes'];

	/**
	 * Marks the actor of a token that isn't linked
	 *
	 * @override
	 */
	get title() {
		return this.actor.isToken ? `[${game.i18n.localize('DOCUMENT.Token')}] ${this.actor.name}` : this.actor.name;
	}

	/**
	 * Whether the user may only see the most basic information
	 *
	 * @return {boolean}
	 */
	get is_limited() { return !game.user.isGM && this.actor.limited; }

	/** @override */
	get template() { return `templates/actors/${this.is_limited ? 'limited' : this.actor.type}-sheet.html`; }

	/**********************************
	 * METHODS THAT HANDLE SHEET DATA *
	 **********************************/

	/**
	 * @inheritDoc
	 * @override
	 * @return {Promise<Context>}
	 */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const { system } = context.data;

		// Filter and sort all item lists for the character
		system.ambitions = this.items('ambition', null, (a, b) => a.system.type > b.system.type ? 1 : -1);
		system.paths = this.items('path');
		system.origins = this.items('origin');
		system.all_skills = this.items('skill');
		system.skill_groups = this.skills_and_traits(system.all_skills, 'General Skills');
		system.all_traits = this.items('trait');
		system.trait_groups = this.skills_and_traits(system.all_traits, 'General Traits', ['General Traits', 'Weaknesses']);
		system.consequences = this.items('consequence');
		system.equipment = this.items('item');
		system.containers = this.items('item', i => !!i.system.container);

		return context;
	}

	/**
	 * Leave out values that are set by active effects, or else they would be saved as if the user had entered them
	 *
	 * @inheritDoc
	 * @override
	 */
	_processFormData(event, form, form_data) {
		for (const path of Object.keys(foundry.utils.flattenObject(this.actor.overrides))) delete form_data.object[path];
		return super._processFormData(event, form, form_data);
	}

	/**
	 * Get all items of the specified type, apply an optional secondary filter and sort (alphabetically by default).
	 *
	 * @param {string} type - Item type (e.g. 'skill', 'trait', 'consequence')
	 * @param {Function} [filter] - Optional filtering function
	 * @param {Function} [sort] - Optional sorting function
	 * @returns {SagaMachineItem[]}
	 */
	items(type, filter, sort) {
		if (!filter) filter = () => true;
		if (!sort) sort = (a, b) => a.name > b.name ? 1 : -1;
		return this.actor.items.filter(item => item.type === type && filter(item)).sort(sort);
	}

	/**
	 * Return list of all actions provided by items or owned by the actor directly
	 *
	 * @returns {SagaMachineItem[]}
	 */
	gather_actions() {
		const actions = this.items('action');
		for (const item of this.actor.items.filter(item => item.system.actions?.length && !item.system.container_id))
			for (const action of item.system.actions)
				actions.push(new SagaMachineItem(action, { parent: item, parentCollection: item.collection }));
		return actions;
	}

	/**
	 * Organize skill or trait items into groups
	 *
	 * @param {SagaMachineItem[]} all_items - Items to be organized
	 * @param {string} default_group - Default group for new items or those without a specified group
	 * @param {string[]} display_if_empty - Groups to create even if they are empty
	 * @return {{name: string, contents: SagaMachineItem[]}[]}
	 */
	skills_and_traits(all_items, default_group, display_if_empty = null) {
		const raw_groups = this.group_items(all_items, i => i.system.group, null, null, default_group);
		const final_groups = []; // { name: String, contents: Skill[] }

		// Add empty groups
		if (display_if_empty)
			for (const c of display_if_empty)
				if (!(c in raw_groups))
					final_groups.push({name: c, contents: []});

		// Add groups
		for (const g of Object.keys(raw_groups))
			final_groups.push({name: g, contents: raw_groups[g]});

		// Sort groups by name
		final_groups.sort((a, b) => {
			if (a.name === b.name) return 0;
			if (a.name === default_group) return -1;
			if (b.name === default_group) return 1;
			if (a.name < b.name) return -1;
			if (a.name > b.name) return 1;
			return 0;
		});

		return final_groups;
	}

	/**
	 * Organize inventory by item group and by container
	 *
	 * @param {Context} context - From _prepareContext()
	 * @param {string[]} [top_groups] - Item groups to display at the top, regardless of alphabetical order
	 * @param {string} [blank] - Default group for new items or those without a specified group
	 * @return {{name: string, container: null|string, contents: SagaMachineItem[], encumbrance: number, max:number}[]}
	 */
	groups_and_containers({context, top_groups = ['Weapons', 'Armors'], blank = 'Miscellanea'}) {
		const raw_groups = this.group_items(context.data.system.equipment,
			i => i.system.container_id || i.system.group, i => !i.system.container);
		if (!context.data.system.equipment.filter(i => !i.system.container_id && !i.system.container).length)
			raw_groups[blank] = []; // Add blank group if no non-container groups

		const equipment_groups = []; // { name: String, container: null|Item, contents: Item[], encumbrance: Int, max: 0|Int }

		// Add empty containers
		for (const c of context.data.system.containers)
			if (!(c.id in raw_groups))
				equipment_groups.push({
					name: c.system.full_name,
					container: c,
					contents: [],
					encumbrance: 0,
					max: c.system.container
				});

		// Add other containers and groups
		for (const g of Object.keys(raw_groups)) {
			const container = context.data.system.containers.find(c => c.id === g)
			equipment_groups.push({
				name: container ? container.system.full_name : g,
				container: container || null,
				contents: raw_groups[g],
				encumbrance: raw_groups[g].reduce((total, i) => total + i.system.container_encumbrance, 0),
				max: container ? container.system.container : 0
			});
		}

		// Sort groups by name and whether it is a container
		equipment_groups.sort((a, b) => {
			if (a.name === b.name) return 0;
			for (let g of top_groups) {
				if (a.name === g) return -1;
				if (b.name === g) return 1;
			}

			if (!!a.container && !b.container) return 1;
			if (!!b.container && !a.container) return -1;

			if (a.name < b.name) return -1;
			if (a.name > b.name) return 1;
			return 0;
		});

		return equipment_groups;
	}

	/**
	 * Iterate over list of items and group them into a map by the specified property, optionally apply a filter
	 *
	 * @param {SagaMachineItem[]} items - LItems to group
	 * @param {string|Function} group_path - Function or string representing the group
	 * @param {Function} [filter] - Optional filtering function
	 * @param {Function} [sort] - Optional sorting function
	 * @param {string} [blank_name] - Default group for items without one
	 * @returns {Object.<string, SagaMachineItem[]>}
	 */
	group_items(items, group_path, filter, sort, blank_name) {
		if (!filter) filter = () => true;
		if (!sort) sort = (a, b) => a.name > b.name ? 1 : -1;
		if (!blank_name) blank_name = 'Miscellanea';
		const access = (object, path) => path.split('.').reduce((o, i) => o[i], object);
		const groups = {};

		for (let i of items) {
			if (!filter(i)) continue;
			let group_name = typeof group_path === 'function' ? group_path(i) : access(i, group_path);
			if (!group_name || typeof group_name !== 'string') group_name = blank_name;
			if (group_name in groups) groups[group_name].push(i);
			else groups[group_name] = [i];
		}

		// Sort all groups
		for (const k of Object.keys(groups)) groups[k].sort(sort)

		return groups;
	}

	/**
	 * Calculate health progress bar percentages
	 *
	 * @param {Context} context
	 */
	calc_health_progress_bar(context) {
		if (!context.data.system.scores.health.max) context.data.system.scores.health.percent = 0;
		else context.data.system.scores.health.percent =
			Math.round((context.data.system.scores.health.value / context.data.system.scores.health.max) * 100);
	}

	/****************************************
	 * METHODS THAT SET SHEET INTERACTIVITY *
	 ****************************************/

	/** @override */
	activate_listeners(form) {
		super.activate_listeners(form);

		this.listen('.item-create', 'click', this.on_item_create);		// Item creation
		this.listen('.item-edit', 'click', this.on_item_edit);			// Item editing
		this.listen('.item-delete', 'click', this.on_item_delete);		// Item deletion
		this.listen('.item-remove', 'click', this.on_item_remove);		// Remove item from container
		this.listen('.item .item-input', 'change', this.on_item_update);		// Update item's rank or quantity

		this.listen('.expandable', 'click', this.expand_description);	// Expand description
		this.listen('.chatable', 'click', this.chat_description);		// Send description to chat

		this.init_origins_menu(form);		// Initialize the add origin menu
		this.attach_drag_events();			// Make icons draggable to hot bar, disable drag for input elements
		this.listen('.item-group', 'drop', this.on_drop_in_group);	// Enable drop events for containers and groups
	}

	/*****************************
	 * DRAGGING FROM AND TO HERE *
	 *****************************/

	/**
	 * Items can be dragged from their rows, and anything can be dropped anywhere on the sheet
	 *
	 * @override
	 */
	get _dragDrop() {
		return this.#drag_drop ??= new foundry.applications.ux.DragDrop.implementation({
			dragSelector: '.items-list .item',
			permissions: { dragstart: this._canDragStart.bind(this), drop: this._canDragDrop.bind(this) },
			callbacks: { dragstart: this._onDragStart.bind(this), dragover: this._onDragOver.bind(this),
				drop: this._onDrop.bind(this) }
		});
	}

	#drag_drop = null;

	/** @override */
	_canDragStart() { return this.isEditable; }

	/**
	 * Attach data to drag events
	 *
	 * @param {DragEvent} event
	 * @override
	 */
	async _onDragStart(event) {
		if ('link' in event.target.dataset) return;		// A link in a description has data of its own
		const { dataset } = event.currentTarget;
		if (dataset.type === 'Test') event.stopPropagation();

		this.attach_uuid(dataset);
		event.dataTransfer.setData("text/plain", JSON.stringify({ ...dataset, 'key-alt': event.altKey,
			'key-ctrl': event.ctrlKey, 'key-shift': event.shiftKey, 'key-meta': event.metaKey }));
	}

	/**
	 * Add a copy of every item in a folder
	 *
	 * @override
	 */
	async _onDropFolder(event, folder) {
		if (!this.actor.isOwner || folder.type !== 'Item') return null;
		const items = await Promise.all(folder.contents.map(item => item instanceof Item ? item : fromUuid(item.uuid)));
		await this.actor.createEmbeddedDocuments('Item', items.map(item => item.toObject()));
		return folder;
	}

	/**
	 * Allow tests to be dragged to the hotbar, and don't drag rows when selecting the text of an input
	 */
	attach_drag_events() {
		for (const element of this.form.querySelectorAll('.rollable')) element.draggable = true;
		this.listen('.rollable', 'dragstart', this._onDragStart);

		this.listen('.items-list .item', 'mousedown', event => {
			event.currentTarget.draggable = !event.target.closest('input, select');
		});
		this.listen('.items-list .item', 'dragstart', event => {
			event.stopPropagation();
			event.dataTransfer.effectAllowed = 'move';
			event.dataTransfer.setData('text/html', '');
		});
	}

	/**
	 * Handle dropping an item on a container or a group of items
	 *
	 * @param {DragEvent} event
	 * @return {Promise<void>}
	 */
	async on_drop_in_group(event) {
		const { id: container_id, encumbrance, max } = event.currentTarget.dataset;
		const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
		if (!data?.uuid || data.type !== 'Item') return;

		// Get the item being dropped, ignoring those that don't belong to this actor, since Foundry copies them over
		const drop_item = await fromUuid(data.uuid);
		if (drop_item?.type !== 'item' || drop_item.parent?.uuid !== this.actor.uuid) return;

		// If dropped on a loose item group, remove the item from its container
		if (!container_id) {
			if (drop_item.system.container_id) await drop_item.update({ 'system.container_id': null });
			return;
		}

		// Do nothing if the item is already in this container, or is the container itself
		if (drop_item.system.container_id === container_id || drop_item.id === container_id) return;

		// Add the item to the container if it fits, otherwise leave it where it is
		if (drop_item.system.container_encumbrance + Number(encumbrance) <= Number(max))
			await drop_item.update({ 'system.container_id': container_id });
	}

	/******************************
	 * METHODS THAT HANDLE ITEMS  *
	 ******************************/

	/**
	 * Find the item in the row that was clicked or changed
	 *
	 * @param {Event} event
	 * @return {SagaMachineItem|undefined}
	 */
	clicked_item(event) { return this.actor.items.get(event.currentTarget.closest('.item').dataset.id); }

	/**
	 * Create a new item of the specified type
	 *
	 * @param {Event} event
	 * @returns {Promise<void>}
	 */
	async on_item_create(event) {
		event.preventDefault();
		const { type, name, system } = event.currentTarget.dataset;
		await this.actor.createEmbeddedDocuments("Item", [{ name: name || `New ${type}`, type,
			system: system ? JSON.parse(system) : {} }]);
	}

	/**
	 * Open the item sheet for an actor's item
	 *
	 * @param {Event} event
	 */
	on_item_edit(event) { this.clicked_item(event)?.sheet.render({ force: true }); }

	/**
	 * Delete an item from the actor
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_item_delete(event) {
		const item = this.clicked_item(event);
		if (!item) return;
		if (item.system.container) {
			const contained = this.actor.items.filter(i => i.type === 'item' && i.system.container_id === item.id);
			await this.actor.updateEmbeddedDocuments("Item", contained.map(i => ({ _id: i.id, 'system.container_id': null })));
		}
		await item.delete();
	}

	/**
	 * Remove an item from a container
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_item_remove(event) { await this.clicked_item(event)?.update({ 'system.container_id': null }); }

	/**
	 * Update an item when a field in its row is changed
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_item_update(event) {
		await this.clicked_item(event)?.update({ [event.currentTarget.dataset.name]: Number(event.currentTarget.value) });
	}

	/**
	 * Find the item that provides the action in the row that was clicked, and the action's place in its list
	 *
	 * @param {Event} event
	 * @return {{parent: SagaMachineItem|undefined, index: number}}
	 */
	clicked_action(event) {
		const { id, parentId } = event.currentTarget.closest('.item').dataset;
		const parent = this.actor.items.get(parentId);
		return { parent, index: ActionHelper.parent_action_index(parent, id) };
	}

	/**
	 * Handle clicking the edit button on an action
	 *
	 * @param {Event} event
	 */
	on_action_edit(event) {
		if (event.currentTarget.closest('.item').dataset.parentType === 'Actor') return this.on_item_edit(event);
		const { parent, index } = this.clicked_action(event);
		if (index < 0) return;
		const action = new SagaMachineItem(parent.system.actions[index], { parent, parentCollection: parent.collection });
		action.sheet.render({ force: true });
	}

	/**
	 * Handle clicking the delete button on an action
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_action_delete(event) {
		if (event.currentTarget.closest('.item').dataset.parentType === 'Actor') return this.on_item_delete(event);
		const { parent, index } = this.clicked_action(event);
		if (index < 0) return;
		await parent.update({ 'system.actions': parent.system.actions.filter((_, i) => i !== index) });
	}

	/**
	 * Expand the description when the name is clicked
	 *
	 * @param {Event} event
	 */
	expand_description(event) {
		const row = event.currentTarget.closest('.item');
		let description = row.querySelector('.item-description');		// PC sheets
		if (!description) {												// NPC sheets, which show one at a time
			for (const other of row.closest('.items-inline').querySelectorAll('.item-description'))
				if (other.dataset.id === row.dataset.id) description = other;
				else if (other.checkVisibility()) slide(other, false);
		}
		if (description) slide(description, !description.checkVisibility());
	}

	/**
	 * Send the description to chat when the icon is clicked
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async chat_description(event) {
		const item = this.clicked_item(event);
		if (!item) return;

		// Check for actions associated with the item
		if (item.system.actions && item.system.actions.length) {
			let actions = [];
			for (let action of item.system.actions)
				actions.push(new SagaMachineItem(action, {parent: item, parentCollection: item.collection}));
			let buttons = [
				{
					action: 'display',
					icon: 'fa-solid fa-message', //`<img class="item-img" src="systems/saga-machine/images/talk.svg" title="Display ${item.name}">`,
					label: 'Display in Chat',
					callback: () => this.to_chat(item)
				}
			];
			for (let action of actions)
				buttons.push({
					action: `do_${action.name}`,
					icon: 'fa-solid fa-hand', //`<img class="item-img" src="${item.img}" title="${item.name}">`,
					label: action.name,
					callback: () => this.on_test(event, {
						type: "Test",
						option: action.system.attack_option,
						stat: action.system.stat,
						skill: action.system.skill,
						tn: action.system.tn,
						modifiers: action.system.modifiers,
						properties: action.system.properties,
						effects: action.effects_str
					})
				});

			new foundry.applications.api.DialogV2({
				window: {title: 'Choose Action' },
				content: `<p>What would you like to do?</p>`,
				buttons: buttons,
				default: "display",
				close: () => {}
			}).render({ force: true });
		}

		// If no actions, just display the chat card
		else this.to_chat(item);
	}

	/**
	 * Initialize the new origin / path menu, if necessary
	 *
	 * @param {HTMLFormElement} form
	 */
	init_origins_menu(form) {
		const choices = [['origin', system_setting('origin_label', 'Origin')], ['path', system_setting('path_label', 'Path')]];
		new foundry.applications.ux.ContextMenu.implementation(form, '.origins-add', choices.map(([type, label]) => ({
			label,
			icon: `<img class="menu-img" src="${saga_machine_path()}/images/defaults/${type}.svg" />`,
			onClick: () => this.actor.createEmbeddedDocuments("Item", [{ name: `New ${label}`, type }])
		})), { eventName: 'click', jQuery: false });
	}

	/**
	 * Handle right-click on scores: toggle on/off custom mode or decrement secondary score
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_score_toggle(event) {
		event.preventDefault();
		if (event.target.matches('.score-secondary')) await this.adjust_score(event.target, -1);
		else await this.toggle_custom(event.target);
	}

	/**
	 * Handle clicks on secondary scores to increment them
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_score_increment(event) {
		event.preventDefault();
		if (event.target.matches('.score-secondary')) await this.adjust_score(event.target, 1);
	}

	/**
	 * Attach token, scene and/or actor IDs to the given dataset
	 *
	 * @param {{}} dataset
	 */
	attach_uuid(dataset) {
		if (!dataset.uuid) dataset.uuid = this.actor.uuid;
	}

	/**
	 * Adjust the actor's score by the given value. Usually used to increment or decrement.
	 *
	 * @param {HTMLElement} target
	 * @param {number} mod
	 * @return {Promise<void>}
	 */
	async adjust_score(target, mod) {
		const score_name = target.getAttribute('name');
		// Use the saved value, since the displayed one may include modifiers
		const score = Number(foundry.utils.getProperty(this.actor._source, score_name)) || 0;

		// Make the adjustment
		await this.actor.update({ [score_name]: score_name.endsWith('luck.max') ? Math.max(score + mod, 0) : score + mod });
	}

	/**
	 * Toggle between custom mode and calculated mode for actor's score.
	 *
	 * @param {HTMLElement} element - The score's input, or something around it
	 * @return {Promise<void>}
	 */
	async toggle_custom(element) {
		const input = element.matches('.score-input') ? element : element.querySelector('.score-input');
		if (!input) return;

		// Such as system.scores.move, from system.scores.move.value
		const score_path = input.name.substring(0, input.name.lastIndexOf('.'));
		const score = foundry.utils.getProperty(this.actor, score_path);
		if (score) await this.actor.update({ [`${score_path}.custom`]: !score.custom });
	}

	/**
	 * Send chatable item to group chat
	 *
	 * @param {SagaMachineItem} item
	 */
	to_chat(item) {
		ChatMessage.create({
			flavor: `<header class="item-header"><img src="${item.img}" alt="${item.name}" /><h2>${item.name}</h2></header>`,
			content: item.system.description,
			speaker: ChatMessage.getSpeaker({actor: this.actor})
		});
	}

	/**
	 * When a roll label is clicked, open the test dialog
	 *
	 * @param event
	 * @param {null|{}} dataset
	 * @returns {Promise<void>}
	 */
	async on_test(event, dataset = null) {
		event.preventDefault();
		if (!dataset) dataset = event.currentTarget.dataset;
		this.attach_uuid(dataset);		// Attach IDs to the dataset
		dataset = await CharacterHelper.merge_attack_option(dataset); // Merge attack option, if necessary

		await test_dialog(dataset);		// Show the dialog
	}
}

/**
 * Character sheet functionality for PCs and NPCs
 */
export class CharacterSheet extends SagaMachineActorSheet {
	/** @override */
	get template() {
		if (this.is_limited) return super.template;
		return `templates/actors/${this.actor.is_pc() ? 'pc' : 'npc'}-sheet.html`;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);

		// Add the character's hand, if using cards
		context.hand = this.hand_context();

		// Add Luck label
		context.data.system.scores.luck.label = system_setting('luck_label', 'Luck');

		// Add Money label
		context.data.system.wealth.money_label = system_setting('money_label', 'Money');

		// Add constant for Lifestyles dropdown
		context.data.system.LIFESTYLES = LIFESTYLES;

		// Organize inventory
		context.data.system.equipment_groups = this.groups_and_containers({
			context: context,
			top_groups: ['Weapons', 'Armors'],
			blank: 'Miscellanea'
		});

		// Gather the list of actions
		context.data.system.actions = this.gather_actions();
		context.data.system.action_groups = this.skills_and_traits(context.data.system.actions, 'Attacks');

		// Calculate health progress bar percentages
		this.calc_health_progress_bar(context);

		// Gather defense test options
		context.data.system.defenses = this.gather_defenses(context);

		return context;
	}

	/** @override */
	activate_listeners(form) {
		super.activate_listeners(form);

		this.listen('.rollable', 'click', this.on_test);						// Open test dialog
		this.listen('.score', 'contextmenu', this.on_score_toggle);				// Toggle custom score mode on/off
		this.listen('.score', 'click', this.on_score_increment);				// Increment secondary score
		this.listen('.item-equip', 'click', this.on_item_equip);				// Item equipping
		this.listen('.item-carry', 'click', this.on_item_carry);				// Item carrying
		this.listen('.items-inline > .item', 'contextmenu', this.on_npc_edit);	// Open item on NPC sheet

		this.listen('.hand-draw', 'click', () => draw_card(this.actor));
		this.listen('.hand-discard', 'click', () => discard_card(this.actor, this.selected_card));
		this.listen('.hand-stress', 'click', () => reduce_stress(this.actor, this.selected_card));
		this.listen('.hand [name=hand-card]', 'change', this.on_card_select);
		this.update_hand_buttons();

		this.listen('.defense-test', 'click', this.on_defense_test);
		this.listen('.dodge-toggle', 'click', this.on_dodge);
		this.listen('.parry-toggle', 'click', this.on_parry);
		this.listen('.resist-toggle', 'click', this.on_resist);

		this.listen('.action-edit', 'click', this.on_action_edit);				// Action editing
		this.listen('.action-delete', 'click', this.on_action_delete);			// Action deletion
	}

	/**
	 * What the sheet shows of the character's cards. Null if there are none, or the user may not see them.
	 *
	 * @return {{cards: {id: string, html: string}[], stress: boolean}|null}
	 */
	hand_context() {
		if (!uses_cards() || !this.actor.isOwner) return null;
		const pool = CardPool.find(pool_owner(this.actor));
		// Characters that no player owns use the GM's hand, which isn't theirs alone
		if (!pool?.actor || pool.actor.id !== (this.actor.token?.actorId ?? this.actor.id)) return null;
		const cards = pool.hand.cards.contents.sort((a, b) => a.sort - b.sort)
			.map(card => ({ id: card.id, html: card_html(read_card(card)) }));
		return { cards, stress: system_setting('stress', false) };
	}

	/**
	 * The ID of the card selected in the character's hand
	 *
	 * @return {string|null}
	 */
	get selected_card() { return this.form.querySelector('.hand [name=hand-card]:checked')?.value ?? null; }

	/**
	 * Select a card, without saving the sheet
	 *
	 * @param {Event} event
	 */
	on_card_select(event) {
		event.stopPropagation();
		this.update_hand_buttons();
	}

	/**
	 * Only allow what can be done with the selected card
	 */
	update_hand_buttons() {
		const selected = !!this.selected_card;
		for (const button of this.form.querySelectorAll('.hand-discard')) button.disabled = !selected;
		for (const button of this.form.querySelectorAll('.hand-stress'))
			button.disabled = !selected || !CharacterHelper.stress(this.actor);
	}

	/**
	 * Roll for a dodge and set the Defense TN if appropriate, or toggle it off
	 *
	 * @param event
	 * @return {Promise<void>}
	 */
	async on_dodge(event) {
		event.preventDefault();
		const add_dodge = !this.actor.system.scores.defense.dodge_on;

		// Toggle off parry, if needed
		if (this.actor.system.scores.defense.parry_on) await this.on_parry(event);

		// Handle setting the Defense score upon making the test
		const set_dodge = async test => {
			const dodge_higher = test.total > this.actor.system.scores.defense.tn;
			if (dodge_higher)
				await this.actor.update({
					'system.scores.defense.tn': test.total,
					'system.scores.defense.dodge_on': true,
					'system.scores.defense.round_tn': this.actor.system.scores.defense.tn,
				});
		}

		// Prompt the user with the test dialog
		if (add_dodge) {
			let dataset = { type: "Test", score: "defense" };
			this.attach_uuid(dataset);
			await test_dialog(dataset, set_dodge);
		}
		else {
			await ChatMessage.create({
				flavor: `<div>Removing Dodge.</div><div><strong>Defense TN:</strong> ${this.actor.system.scores.defense.round_tn}</div>`,
				whisper: game.users.filter(u => u.character?.id === this.actor?.id).map(u => u.id),
				speaker: ChatMessage.getSpeaker({actor: this.actor})
			});
			await this.actor.update({
				'system.scores.defense.tn': this.actor.system.scores.defense.round_tn,
				'system.scores.defense.dodge_on': false
			});
		}
	}

	async on_resist(event) {
		event.preventDefault();
		const add_resist = !this.actor.system.scores.willpower.resist_on;

		// Handle setting the Willpower score upon making the test
		const set_willpower = async test => {
			const willpower_higher = test.total > this.actor.system.scores.willpower.tn;
			if (willpower_higher)
				await this.actor.update({
					'system.scores.willpower.tn': test.total,
					'system.scores.willpower.resist_on': true,
					'system.scores.willpower.round_tn': this.actor.system.scores.willpower.tn,
				});
		}

		// Prompt the user with the test dialog
		if (add_resist) {
			let dataset = { type: "Test", score: "willpower" };
			this.attach_uuid(dataset);
			await test_dialog(dataset, set_willpower);
		}
		else {
			await ChatMessage.create({
				flavor: `<div>Removing Resist.</div><div><strong>Willpower TN:</strong> ${this.actor.system.scores.willpower.round_tn}</div>`,
				whisper: game.users.filter(u => u.character?.id === this.actor?.id).map(u => u.id),
				speaker: ChatMessage.getSpeaker({actor: this.actor})
			});
			await this.actor.update({
				'system.scores.willpower.tn': this.actor.system.scores.willpower.round_tn,
				'system.scores.willpower.resist_on': false
			});
		}
	}

	/**
	 * Toggle the character's parry bonus on or off
	 *
	 * @param event
	 * @return {Promise<void>}
	 */
	async on_parry(event) {
		// Toggle off dodge, if needed
		if (this.actor.system.scores.defense.dodge_on) await this.on_dodge(event);

		const add_bonus = !this.actor.system.scores.defense.parry_on;
		const bonus = CharacterHelper.parry_bonus(this.actor);
		const new_tn = add_bonus ? this.actor.system.scores.defense.tn + bonus :
			this.actor.system.scores.defense.tn - bonus;

		if (add_bonus)
			await ChatMessage.create({
				flavor: `<div>${this.actor.name} Parries!</div><div><strong>Defense TN:</strong> ${new_tn}</div>`,
				speaker: ChatMessage.getSpeaker({ actor: this.actor })
			});
		else
			await ChatMessage.create({
				flavor: `<div>Removing Parry bonus.</div><div><strong>Defense TN:</strong> ${new_tn}</div>`,
				whisper: game.users.filter(u => u.character?.id === this.actor?.id ).map(u => u.id),
				speaker: ChatMessage.getSpeaker({ actor: this.actor })
			});

		await this.actor.update({
            'system.scores.defense.tn': new_tn,
            'system.scores.defense.parry_on': add_bonus
        });
	}

	/**
	 * Look up the set defense option and make a defense test for the round
	 *
	 * @param event
	 */
	async on_defense_test(event) {
		const defense_id = this.actor.system.scores.defense.test;

		// If the standard defense is set, test Defense score
		if (!defense_id) await this.on_test(event);
		else
			for (let action of this.gather_actions())
				if (action.id === defense_id) {
					const dataset = {
						type: 'Test',
						stat: action.system.stat,
						skill: action.system.skill,
						tn: action.system.tn,
						modifiers: action.system.modifiers,
						properties: action.system.properties,
						effects: action.effects_str
					};
					this.attach_uuid(dataset);
					return await test_dialog(dataset);
				}
	}

	/**
	 * Gather a list of all actions the actor has which set defense
	 *
	 * @param context
	 * @return {SagaMachineItem[]}
	 */
	gather_defenses(context) {
		const defenses = [];

		for (const action of context.data.system.actions)
			if (ActionHelper.is_defense(action.system.action_effects))
				defenses.push(action);

		return defenses;
	}

	/**
	 * Equip or un-equip an item, or the item that provides an action
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_item_equip(event) {
		const item = this.clicked_item(event) ??
			this.actor.items.get(event.currentTarget.closest('.item').dataset.parentId);
		await item?.update({ 'system.equipped': !item.system.equipped });
	}

	/**
	 * Carry or un-carry an item
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async on_item_carry(event) {
		const item = this.clicked_item(event);
		await item?.update({ 'system.carried': !item.system.carried });
	}

	/**
	 * Open item dialogs on NPC sheet
	 *
	 * @param {Event} event
	 */
	on_npc_edit(event) {
		event.preventDefault();
		this.on_item_edit(event);
	}
}

/**
 * Character sheet functionality for stashes and shops
 */
export class StashSheet extends SagaMachineActorSheet {
	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);

		// Add constant for type dropdown
		context.data.system.STASH_TYPES = STASH_TYPES;

		// Add Money label
		context.data.system.wealth.money_label = system_setting('money_label', 'Money');

		// Organize inventory
		context.data.system.equipment_groups = this.groups_and_containers({
			context: context,
			top_groups: ['Weapons', 'Armors'],
			blank: 'Miscellanea'
		});

		return context;
	}

	/** @override */
	activate_listeners(form) {
		super.activate_listeners(form);
		this.listen('.distribute-money', 'click', this.distribute_money);
	}

	/**
	 * Share the money evenly between the selected characters
	 *
	 * @return {Promise<void>}
	 */
	async distribute_money() {
		const tokens = game?.canvas?.tokens?.controlled ?? [];  // Get selected tokens (none if the canvas is disabled)
		if (!tokens.length) return ui.notifications.warn("No valid character selected.");

		let money_remaining = this.actor.system.wealth.money % tokens.length;				// Remaining on sheet
		const money_each = Math.floor(this.actor.system.wealth.money / tokens.length);	// Money for each actor

		// Update selected actors
		for (let token of tokens) {
			if (token.actor.isOwner)
				token.actor.update({'system.wealth.money': token.actor.system.wealth.money + money_each});
			else money_remaining += money_each;
		}

		// Update this actor
		this.actor.update({'system.wealth.money': money_remaining});

		// Report the exchange to chat
		const target_names = '<li>' + tokens.map(t => `@UUID[${t.actor.uuid}]{${t.name}}`).join('</li><li>') + '</li>';
		ChatMessage.create({content: `<strong>${money_each}¤</strong> each distributed from @UUID[${this.actor.uuid}]{${this.actor.name}} to:<ul style="line-height: 1.7em">${target_names}</ul>`});
	}
}

/**
 * Character sheet functionality for vehicles
 */
export class VehicleSheet extends SagaMachineActorSheet {
	/** Whether crew positions may be added, changed and deleted */
	#positions_unlocked = false;

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);

		// If this vehicle owned by the PCs?
		context.data.system.is_pc = this.actor.hasPlayerOwner;

		// Add constants for availability and handling dropdowns
		context.data.system.VEHICLE_AVAILABILITY = VEHICLE_AVAILABILITY;
		context.data.system.VEHICLE_HANDLING = VEHICLE_HANDLING;
		context.data.system.VEHICLE_POSITIONS = VEHICLE_POSITIONS;
		context.positions_unlocked = this.#positions_unlocked;

		// Organize inventory
		context.data.system.equipment_groups = this.groups_and_containers({
			context: context,
			top_groups: ['Vehicle Components', 'Trade Goods'],
			blank: 'Trade Goods'
		});

		// Gather the list of actions
		context.data.system.actions = this.gather_actions();
		context.data.system.action_groups = this.skills_and_traits(context.data.system.actions, 'Attacks');

		// Look up crewman uuids and create the active roster
		await this.lookup_crew(context);

		this.calc_health_progress_bar(context);	// Calculate health progress bar percentages
		this.calc_space_progress_bar(context);	// Calculate space progress bar percentages

		return context;
	}

	/** @override */
	activate_listeners(form) {
		super.activate_listeners(form);

		this.listen('.rollable', 'click', this.on_test);						// Open test dialog
		this.listen('.score', 'contextmenu', this.on_score_toggle);				// Toggle custom score mode on/off
		this.listen('.score', 'click', this.on_score_increment);				// Increment secondary score

		// Handle positions
		this.listen('.lock-toggle', 'click', this.toggle_lock);
		this.listen('.position', 'drop', this.drop_crewman);
		this.listen('.position', 'change', this.update_positions);
		this.listen('img.crewman', 'click', this.open_crewman);
		this.listen('.crew-delete', 'click', this.delete_crewman);
		this.listen('.position-create', 'click', this.add_position);
		this.listen('.position-delete', 'click', this.delete_position);

		// Handle actions
		this.listen('.action-crewman', 'change', event => event.stopPropagation());	// Isn't saved
		this.listen('.action-edit', 'click', this.on_action_edit);				// Action editing
		this.listen('.action-delete', 'click', this.on_action_delete);			// Action deletion
	}

	/**
	 * Leave out the fields of crew positions, which are saved by save_positions()
	 *
	 * @inheritDoc
	 * @override
	 */
	_processFormData(event, form, form_data) {
		delete form_data.object.position;
		delete form_data.object.character;
		return super._processFormData(event, form, form_data);
	}

	/**
	 * Calculate space progress bar percentages
	 *
	 * @param {Context} context
	 */
	calc_space_progress_bar(context) {
		if (!context.data.system.scores.space.max) context.data.system.scores.space.percent = 0;
		else context.data.system.scores.space.percent =
			Math.round((context.data.system.scores.space.value / context.data.system.scores.space.max) * 100);
	}

	/**
	 * When a roll label is clicked, open the test dialog, pointing to the actor in the correct crew position
	 *
	 * @override
	 * @param event
	 * @returns {Promise<void>}
	 */
	async on_test(event) {
		event.preventDefault();

		const box = event.currentTarget.closest(".item, .position");
		const crewman_uuid = box.querySelector("select.action-crewman, input[name=character]")?.value;
		event.currentTarget.dataset.uuid = crewman_uuid || this.actor.uuid;
		const dataset_overrides = !!crewman_uuid ? {} : {score: 'crew', stat: null, skill: null};

		await test_dialog({...event.currentTarget.dataset, ...dataset_overrides}); // Show the dialog
	}

	/**
	 * Look up all actors associated with the crew uuids and create the list of active crew members
	 *
	 * @param {Context} context
	 * @return {Promise<void>}
	 */
	async lookup_crew(context) {
		const { crew } = context.data.system.scores;
		for (const position of crew.positions) {
			position.actor = position.character ? await fromUuid(position.character) : null;
			if (position.actor) position.label = `${position.actor.name} (${position.position})`;
			position.actions = (POSITION_ACTIONS[position.position] ?? []).map(action => ({ ...action,
				icon: action.icon ?? action.skill.toLowerCase(),
				title: `${action.name}: ${action.label ?? `${action.skill}-${action.tn}`} test` }));
		}

		// Create the active crew roster
		crew.roster = crew.positions.filter(position => position.actor);
	}

	/**
	 * Handle dropping an actor onto a crew position
	 *
	 * @param {DragEvent} event
	 * @return {Promise<void>}
	 */
	async drop_crewman(event) {
		const input = event.currentTarget.querySelector('[name=character]');
		const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
		if (!data?.uuid || data.type !== 'Actor') return;

		const actor = await fromUuid(data.uuid);
		if (actor?.type !== 'character') return;
		input.value = actor.uuid;
		await this.save_positions();
	}

	/**
	 * Open the sheet of a member of the crew
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async open_crewman(event) {
		const uuid = event.currentTarget.closest('.position').querySelector('[name=character]').value;
		if (uuid) (await fromUuid(uuid))?.sheet.render({ force: true });
	}

	/**
	 * Remove the crewman from the selected position
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async delete_crewman(event) {
		event.currentTarget.closest('.position').querySelector('[name=character]').value = '';
		await this.save_positions();
	}

	/**
	 * Toggle on or off position editing
	 */
	toggle_lock() {
		this.#positions_unlocked = !this.#positions_unlocked;
		this.render();
	}

	/**
	 * Add a position to the vehicle
	 *
	 * @return {Promise<void>}
	 */
	async add_position() { await this.save_positions([...this.positions, { position: 'Captain', character: '' }]); }

	/**
	 * Delete a position from the vehicle
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async delete_position(event) {
		event.currentTarget.closest('.position').remove();
		await this.save_positions();
	}

	/**
	 * Save a change to a position, instead of the rest of the sheet
	 *
	 * @param {Event} event
	 * @return {Promise<void>}
	 */
	async update_positions(event) {
		event.stopPropagation();
		await this.save_positions();
	}

	/**
	 * The crew positions, as they are on the sheet
	 *
	 * @return {{position: string, character: string}[]}
	 */
	get positions() {
		return [...this.form.querySelectorAll('.position')].map(row => ({
			position: row.querySelector('[name=position]').value, character: row.querySelector('[name=character]').value
		}));
	}

	/**
	 * @param {{position: string, character: string}[]} [positions]
	 * @return {Promise<void>}
	 */
	async save_positions(positions = this.positions) {
		await this.actor.update({ 'system.scores.crew.positions': positions });
	}
}
