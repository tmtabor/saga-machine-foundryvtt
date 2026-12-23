import { add_effect_from_ui, prompt_on_effect_deletion, remove_effect_from_ui, sync_status } from "../game/consequences.js"
import { create_hotbar_macro } from "./macros.js";
import { add_apply_damage, add_edit_test, add_luck_options, add_refresh_button, attach_test_data, drop_chat_damage,
    update_refresh_buttons } from "./chat.js";
import { CardPool, delete_pool, GM_POOL, prepare_pool, update_pool, uses_cards } from "../game/card-pool.js";
import { add_card_controls } from "../game/card-controls.js";

/**
 * Identifies this browser tab, since the same user may be logged in from more than one
 *
 * @type {string}
 */
const SESSION_ID = foundry.utils.randomID();

/**
 * Mark a change as being made from this session. Foundry passes the options along to every client.
 *
 * Run before a document is created, updated or deleted: Hooks.on('preCreateItem'), etc.
 *
 * @param {...*} args - The hook's arguments, which always end with the options and the user's ID
 */
export function mark_session(...args) {
    args.at(-2).saga_machine_session = SESSION_ID;
}

/**
 * Was this change made from this session? Used so that anything done in response to a change is only done once.
 *
 * @param {{saga_machine_session: string|undefined}} options
 * @param {string} id - The ID of the user who made the change
 * @return {boolean}
 */
function from_this_session(options, id) {
    return game.user.id === id && (options.saga_machine_session ?? SESSION_ID) === SESSION_ID;
}

/**
 * Should this session look after the cards, following a change? Only a GM can, since players may not create card stacks.
 *
 * @param {object} options
 * @param {string} id - The ID of the user who made the change
 * @return {boolean}
 */
function manages_cards(options, id) {
    // If this user made the change, then only from the tab that it was made in
    return uses_cards() && game.user.isActiveGM && (id !== game.user.id || from_this_session(options, id));
}

/**
 * Run every time an actor is created: Hooks.on('createActor')
 *
 * @param {SagaMachineActor} actor
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function create_actor(actor, options, id) {
    if (manages_cards(options, id) && !actor.pack) await update_pool(actor);
}

/**
 * Run every time an actor is deleted: Hooks.on('deleteActor')
 *
 * @param {SagaMachineActor} actor
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function delete_actor(actor, options, id) {
    if (manages_cards(options, id) && !actor.pack) await delete_pool(actor.id);
}

/**
 * Run every time a card is added to or removed from a stack: Hooks.on('createCard') and Hooks.on('deleteCard')
 *
 * @param {Card} card
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function change_card(card, options, id) {
    const pool = card.parent.type === 'hand' && uses_cards() && CardPool.find(CardPool.owner_of(card.parent));
    if (!pool?.actor) return;
    pool.actor.render();        // Its sheet shows the hand
    if (from_this_session(options, id)) await pool.sync_luck();
}

/**
 * Run every time a card stack is updated: Hooks.on('updateCards')
 *
 * @param {Cards} stack
 */
export function update_cards(stack) {
    if (CardPool.owner_of(stack)) update_refresh_buttons();
}

/**
 * Run every time a card stack is deleted: Hooks.on('deleteCards')
 *
 * @param {Cards} stack
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function delete_cards(stack, options, id) {
    // Replace it, unless its character was deleted too
    const owner = CardPool.owner_of(stack);
    if (owner && manages_cards(options, id) && (owner === GM_POOL || game.actors.has(owner))) await prepare_pool(owner);
}

/**
 * Run when the Cards tab of the sidebar is displayed: Hooks.on('renderCardsDirectory')
 *
 * @param {CardsDirectory} app
 * @param {HTMLElement} html
 */
export function render_cards_directory(app, html) {
    if (uses_cards() && game.user.isGM) add_card_controls(html);
}

/**
 * Run every time an actor is updated: Hooks.on('updateActor')
 *
 * @param {SagaMachineActor} actor
 * @param change
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function update_actor(actor, change, options, id) {
    // Add or remove Hindered consequences for encumbrance
    if (from_this_session(options, id) && actor.type === 'character')
        await actor.encumbrance_consequences();

    // Update the combat initiative if the actor has changed its turn type
    if (from_this_session(options, id) && game.combat && (game.user.isGM || actor.isOwner))
        game.combat.update_combatant_initiative(actor, change?.system?.fast_turn);

    // Give the character's cards the same name and owners, or create them if it now belongs to a player
    if ((change.name || change.ownership) && manages_cards(options, id) && !actor.pack && !actor.isToken)
        await update_pool(actor);
}

/**
 * Run every time an item is created: Hooks.on('createItem')
 *
 * @param {SagaMachineItem} item
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function create_item(item, options, id) {
    /* Calls for items */

    // Add or remove Hindered consequences for encumbrance
    if (from_this_session(options, id) && item.parent && item.parent.type === 'character' && item.type === 'item')
        await item.parent.encumbrance_consequences();

    // If this was dragged from a container, remove the container as a parent
    if (from_this_session(options, id) && item.parent && item.type === 'item' && item.system.container_id)
        await item.remove_from_container();

    /* Calls for consequences */

    // Sync consequences with status effects
    if (from_this_session(options, id) && item.type === "consequence" && item.parent)
        await sync_status(item.parent);
}

/**
 * Run every time an item is updated: Hooks.on('updateItem')
 *
 * @param {SagaMachineItem} item
 * @param change
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function update_item(item, change, options, id) {
    /* Calls for items */

    // Add or remove Hindered consequences for encumbrance
    if (from_this_session(options, id) && item.parent && item.parent.type === 'character' && item.type === 'item')
        await item.parent.encumbrance_consequences();

    /* Calls for consequences */

    // Sync consequences with status effects
    if (from_this_session(options, id) && item.type === "consequence" && item.parent)
        await sync_status(item.parent);
}

/**
 * Run every time an item is deleted: Hooks.on('deleteItem')
 *
 * @param {SagaMachineItem} item
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function delete_item(item, options, id) {
    /* Calls for items */

    // Add or remove Hindered consequences for encumbrance
    if (from_this_session(options, id) && item.parent && item.parent.type === 'character' && item.type === 'item')
        await item.parent.encumbrance_consequences();

    /* Calls for consequences */

    // Sync consequences with status effects
    if (from_this_session(options, id) && item.type === "consequence" && item.parent)
        await sync_status(item.parent);
}

/**
 * Run after an active effect is created: Hooks.on('createActiveEffect')
 *
 * @param {ActiveEffect} effect
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function create_active_effect(effect, options, id) {
    // If this is a status applied directly from the UI
    if (from_this_session(options, id) && !effect.origin && effect.statuses?.size && effect.target)
        await add_effect_from_ui(effect);
}

/**
 * Run before an active effect is deleted: Hooks.on('preDeleteActiveEffect')
 *
 * @param {ActiveEffect} effect
 * @param options
 * @param {string} id
 * @return {boolean}
 */
export function pre_delete_active_effect(effect, options, id) {
    let continue_forward = true;

    // If using the status UI to delete a consequence with a subject, stop and prompt
    if (game.user.id === id && !options.keep_consequence && !options.skip_prompt && !effect.origin && effect.statuses?.size &&
        (effect?.flags?.system?.subject_prompt || effect?.flags?.system?.value_prompt))
        continue_forward &&= prompt_on_effect_deletion(effect);

    return continue_forward;
}

/**
 * Run after an active effect is deleted: Hooks.on('deleteActiveEffect')
 *
 * @param {ActiveEffect} effect
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function delete_active_effect(effect, options, id) {
    // If this is a status applied directly from the UI
    if (from_this_session(options, id) && !options.keep_consequence && !effect.origin && effect.statuses?.size && effect.target)
        await remove_effect_from_ui(effect);
}

/**
 * Run after the current combat has been updated: Hooks.on('preUpdateCombat')
 *
 * @param {SagaMachineCombat} combat
 * @param update
 * @param options
 * @param {string} id
 * @return {Promise<void>}
 */
export async function pre_update_combat(combat, update, options, id){
    // Perform start of combat and start of round tasks
    if (game.user.id === id && update.round > combat.round) {
        await combat.start_of_round();
    }
}

/**
 * Run after the user drops a draggable onto the hotbar: Hooks.on('hotbarDrop')
 *
 * @param {Hotbar} bar
 * @param data
 * @param {number} slot
 * @return {Promise<void>}
 */
export async function hotbar_drop(bar, data, slot) {
    // Handle test macros dropped to the hotbar
    await create_hotbar_macro(data, slot);
}

/**
 * Run when a chat card is displayed: Hooks.on('renderChatMessageHTML')
 *
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 * @param data
 * @return {Promise<void>}
 */
export async function render_chat_message(message, html, data) {
    // Attach test data to the chat card
    await attach_test_data(html);

    // Let the hand be refreshed after using a joker
    add_refresh_button(html);
}

/**
 * Run when data is dropped on an actor sheet: Hooks.on('dropActorSheetData')
 *
 * @param {SagaMachineActor} actor
 * @param {SagaMachineActorSheet} sheet
 * @param data
 * @return {Promise<void>}
 */
export async function drop_actor_sheet_data(actor, sheet, data) {
    await drop_chat_damage(actor, data);
}

/**
 * Run when a chat card is right-clicked: Hooks.on('getChatMessageContextOptions')
 *
 * @param {HTMLElement} html
 * @param {ContextMenuEntry[]} options
 * @return {Promise<void>}
 */
export async function get_chat_log_entry_context(html, options) {
    // Add Push Your Luck, and anything else that Luck can be spent on
    add_luck_options(options);

    // Add apply Damage option
    await add_apply_damage(options);

    // Add edit Test option
    await add_edit_test(options);
}