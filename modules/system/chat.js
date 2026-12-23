import { Test } from "../game/tests.js";
import { Effect } from "../game/damage.js";
import { get_mechanic, MECHANICS } from "../game/mechanics/index.js";
import { ActionHelper } from "../item/item.js";
import { CardPool, pool_owner } from "../game/card-pool.js";
import { system_setting, token_actor } from "./utils.js";
import { open_dialog } from "./dialog.js";

/**
 * Read the damage of every hit on a chat card
 *
 * @param {HTMLElement} html
 * @return {{damage: number, damageType: string, critical: boolean, pierce: number}[]}
 */
function damage_hits(html) {
    // Only the first hit can be a critical hit
    const critical = !!html.querySelector('.critical');
    return [...html.querySelectorAll('.damage')].map((element, i) => ({
        damage: Number(element.textContent),
        damageType: element.parentElement.querySelector('.damage-type')?.textContent ?? '',
        critical: critical && i === 0,
        pierce: Number(element.dataset.pierce) || 0
    }));
}

/**
 * Attach test data to the chat card
 *
 * @param {HTMLElement} html
 * @return {Promise<void>}
 */
export async function attach_test_data(html) {
    if (!html.querySelector('.damage')) return;  // Do nothing if no damage to attach

    const hits = damage_hits(html);

    // Attach drag listener
    html.setAttribute("draggable", true);	// Add draggable and dragstart listener
    html.addEventListener("dragstart", ev => {
        ev.currentTarget.dataset['hits'] = JSON.stringify(hits);
        ev.dataTransfer.setData("text/plain", JSON.stringify({hits: hits}));
    }, false);
}

/**
 * Add a button to a test that used a joker, for refreshing the character's hand. It is only shown to the character's
 * owners, and until the hand has been refreshed or the joker has been replaced.
 *
 * @param {HTMLElement} html
 */
export function add_refresh_button(html) {
    const json = html.querySelector('.test-json')?.value;
    const { joker, id, mechanic, _actor } = json ? JSON.parse(json) : {};
    const actor = joker && token_actor(_actor);
    if (!actor?.isOwner) return;

    const button = document.createElement('button');
    Object.assign(button, { type: 'button', className: 'refresh-hand', innerHTML: '<i class="fas fa-cards"></i> Refresh Hand' });
    Object.assign(button.dataset, { test: id, pool: pool_owner(actor) });
    button.addEventListener('click', async () => {
        button.disabled = true;
        try { await get_mechanic(mechanic).refresh_hand(CardPool.find(button.dataset.pool)); }
        finally { button.disabled = false; }
    });
    html.querySelector('.message-content').append(button);
    update_refresh_buttons([button]);
}

/**
 * Show only the refresh buttons that can still be used
 *
 * @param {Iterable<HTMLButtonElement>} [buttons] - All of them, if not given
 */
export function update_refresh_buttons(buttons = document.querySelectorAll('button.refresh-hand')) {
    for (const button of buttons)
        button.hidden = CardPool.find(button.dataset.pool)?.pending_joker !== button.dataset.test;
}

/**
 * Check whether the actor can take damage, giving a warning if it can't. Stashes have no Health or Armor.
 *
 * @param {SagaMachineActor} actor
 * @return {boolean}
 */
function can_take_damage(actor) {
    if (actor.type !== 'stash') return true;
    ui.notifications.warn(`${actor.name} can't take damage.`);
    return false;
}

/**
 * Apply damage from a chat card, dropped onto an actor's character sheet
 *
 * @param {SagaMachineActor} actor
 * @param data
 * @return {Promise<void>}
 */
export async function drop_chat_damage(actor, data) {
    if (data['hits'] && can_take_damage(actor))
        for (let hit of data['hits'])
            await actor.apply_damage(hit['damage'], hit['damageType'], hit['critical'], hit['pierce']);
}

/**
 * Recreate the test that made a chat card
 *
 * @param {HTMLElement} html
 * @return {Test|null} - Null if it isn't a test's card
 */
export function card_test(html) {
    const json = html.querySelector('.test-json')?.value;
    return json ? Test.from_json(JSON.parse(json)) : null;
}

/**
 * Check whether the user may spend Luck on a test, giving a warning if not
 *
 * @param {Test} test
 * @param {string} name - What it would be spent on
 * @return {boolean}
 */
function can_spend_luck(test, name) {
    let problem = null;
    if (!test.actor?.isOwner) problem = `You can't ${name} for this character.`;
    else if (test.rules.luck_left(test) <= 0)
        problem = `The character doesn't have enough ${system_setting('luck_label', 'Luck')}.`;
    if (problem) ui.notifications.warn(problem);
    return !problem;
}

/**
 * Add what Luck can be spent on to the menu of chat cards
 *
 * The menu is made once for the whole chat log, but cards may have been made with different mechanics. So this adds what
 * every mechanic offers, and each card only shows its own.
 *
 * @param {ContextMenuEntry[]} options
 */
export function add_luck_options(options) {
    for (const mechanic of Object.values(MECHANICS))
        for (const { name, icon, run } of mechanic.luck_options())
            options.push({
                label: name,
                icon: `<i class="${icon}"></i>`,
                visible: html => {
                    const json = html.querySelector('.test-json')?.value;
                    return !!json && get_mechanic(JSON.parse(json).mechanic) === mechanic;
                },
                onClick: async (event, html) => {
                    const test = card_test(html);
                    if (can_spend_luck(test, name)) await run(test, html);
                }
            });
}

/**
 * Add the Apply Damage menu option to chat cards
 *
 * @param {ContextMenuEntry[]} options
 * @return {Promise<void>}
 */
export async function add_apply_damage(options) {
    options.push({
        label: 'Apply Damage',
        icon: '<i class="fas fa-user-minus"></i>',
        visible: html => !!html.querySelector('.damage'),
        onClick: (event, html) => {
            // Get all selected tokens. There is no token layer if the user has disabled the canvas.
            let tokens = game?.canvas?.tokens?.controlled ?? [];

            // If there are no valid tokens, and you are the GM, give a warning
            if (!tokens.length && game.user.isGM) { ui.notifications.warn("No valid character selected."); return; }

            // Filter for owned token actors, falling back to player character is none are selected
            let valid_tokens = tokens.filter(t => t?.document?.actor?.isOwner);
            if (!valid_tokens.length && game.user.character) valid_tokens = [game.user.character];

            // For all valid actors
            for (let token of valid_tokens) {
                let actor = token?.document?.actor || token;
                if (actor && actor.isOwner && can_take_damage(actor)) {
                    for (const { damage, damageType, critical, pierce } of damage_hits(html))
                        actor.apply_damage(damage, damageType, critical, pierce);
                }
            }
        }
    });
}

/**
 * Add the Edit Test menu option to chat cards for GMs
 *
 * @param {ContextMenuEntry[]} options
 * @return {Promise<void>}
 */
export async function add_edit_test(options) {
    options.push({
        label: 'Edit Results',
        icon: '<i class="fa fa-edit"></i>',
        visible: html => game.user.isGM && !!html.querySelector('.test-json'),
        onClick: (event, html) => {
            const message_id = html.dataset.messageId;
            const test = card_test(html);

            // Open edit dialog
            open_dialog({
                title: `Edit Results`,
                content: `
                    <div>
                        <div class="form-group">
                            <label for="critical">Success</label>
                            <input type="checkbox" name="success" ${test.success ? 'checked' : ''}>
                        </div>
                        <div class="form-group">
                            <label for="critical">Critical</label>
                            <input type="checkbox" name="critical" ${test.critical ? 'checked' : ''}>
                        </div>
                        <div class="form-group">
                            <label for="value">Margin</label>
                            <input type="number" name="margin" value="${test.margin}" autofocus>
                        </div>
                        <div class="sheet-body">
                            <ol class="items-list consequence-list">
                                <li class="item flexrow items-header consequence-row">
                                    <div class="item-name">Type</div>
                                    <div class="item-name">Value</div>
                                    <div class="item-controls">
                                        <a class="item-control item-create" title="Create effect"><i class="fas fa-plus"></i> Add</a>
                                    </div>
                                </li>
                
                                <li class="item flexrow consequence consequence-row prototype">
                                    <select class="item-input item-name" name="type">
                                        <option value="damage">Damage</option>
                                        <option value="consequence">Consequence</option>
                                        <option value="defense">Defense</option>
                                        <option value="message">Message</option>
                                    </select>
                                    <input class="item-input item-name" type="text" name="value" value="" />
                                    <div class="item-controls">
                                        <a class="item-control item-delete" title="Delete Item"><i class="fas fa-trash"></i></a>
                                    </div>
                                </li>
                            </ol>
                        </div>
                    </div>`,
                render: form => {
                    const list = form.querySelector('.consequence-list');
                    const prototype = form.querySelector('.consequence.prototype');
                    const add_row = (type, value) => {
                        const row = prototype.cloneNode(true);
                        row.classList.remove('prototype');
                        if (type) row.querySelector('[name=type]').value = type;
                        row.querySelector('[name=value]').value = value;
                        list.append(row);
                    };

                    // Fill out existing consequences
                    for (const effect of test.effects || []) {
                        let value = '';
                        switch (effect.type) {
                            case 'consequence': value = effect.name; break;
                            case 'damage': value = `${Number(effect.value) + (Number(effect.margin) || Number(test.margin))} ${effect.damage_type} ${effect.properties}`; break;
                            case 'message': value = `${effect.key}: ${effect.value}`; break;
                        }
                        add_row(effect.type, value);
                    }

                    list.addEventListener('click', event => {
                        if (event.target.closest('.item-create')) add_row(null, '');
                        else if (event.target.closest('.item-delete')) event.target.closest('.consequence').remove();
                    });
                },
                submit: async form => {
                    // Set values based on the contents of the form
                    const { success, critical, margin } = form.elements;
                    test.success = success.checked;
                    test.critical = critical.checked;
                    test.margin = Number(margin.value);
                    test.edited = true;

                    test.effects = [...form.querySelectorAll('.consequence:not(.prototype)')].map(row => {
                        const type = row.querySelector('[name=type]').value;
                        const value = row.querySelector('[name=value]').value;

                        const params = {};
                        if      (type === 'consequence') params.name = value.trim();
                        else if (type === 'message') {
                            const parts = value.split(': ');
                            if (parts.length >= 2) [params.key, params.value] = [parts[0], parts[1]];
                            else [params.key, params.value] = ['Message', parts[0]];
                        }
                        else if (type === 'damage') {
                            const parts = value.split(' ');
                            params.value = Number(parts?.[0]) - test.margin;
                            params.damage_type = parts?.[1];
                            if (parts.length >= 3) params.properties = ActionHelper.parse_properties(parts.slice(2).join(' '));
                        }

                        const effect = new Effect({type: type, ...params}, test);
                        effect.apply(test.success ? 'success' : 'failure');
                        return effect;
                    });

                    // Save edited card
                    await ChatMessage.updateDocuments([{_id: message_id, content: test.content(), flavor: test.flavor()}], {});
                }
            });
        }
    });
}
