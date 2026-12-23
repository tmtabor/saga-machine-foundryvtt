import { Test } from "../game/tests.js";
import { Effect } from "../game/damage.js";
import { Outcome } from "../game/outcomes.js";
import { ActionHelper } from "../item/item.js";
import { system_setting, token_actor } from "./utils.js";

/**
 * Read the damage of every hit from the text of a chat card. This is only for cards that don't say who was targeted.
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
 * Read who was targeted from a test's chat card, and the hits on each
 *
 * @param {object|null} json - The test
 * @param {object[]} card_hits - Every hit on the card
 * @return {{uuid: string, name: string, hits: object[]}[]}
 */
function targets_hit(json, card_hits) {
    if (!json) return [];
    // Older cards didn't save the damage, but only had one target
    return Outcome.from_card(json).filter(outcome => outcome.uuid)
        .map(outcome => ({ uuid: outcome.uuid, name: outcome.name, hits: json.outcomes ? outcome.hits() : card_hits }));
}

/**
 * Read the test saved in a chat card
 *
 * @param {HTMLElement} html
 * @return {object|null} - Null if it isn't a test's card
 */
function read_test(html) {
    const json = html.querySelector('.test-json')?.value;
    return json ? JSON.parse(json) : null;
}

/**
 * Attach test data to the chat card
 *
 * @param {jQuery} $html
 * @return {Promise<void>}
 */
export async function attach_test_data($html) {
    const html = $html[0];
    const hits = damage_hits(html);
    const test = read_test(html);

    // Do nothing if there is no damage to attach. An attack that missed may still hit someone who wasn't targeted.
    if (!hits.length && !targets_hit(test, hits).length) return;

    // Attach drag listener
    html.setAttribute("draggable", true);	// Add draggable and dragstart listener
    html.addEventListener("dragstart", ev =>
        ev.dataTransfer.setData("text/plain", JSON.stringify({ hits, test })), false);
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
 * Apply hits to an actor
 *
 * @param {SagaMachineActor} actor
 * @param {{damage: number, damageType: string, critical: boolean, pierce: number}[]} hits
 * @return {Promise<void>}
 */
async function apply_hits(actor, hits) {
    for (const { damage, damageType, critical, pierce } of hits)
        await actor.apply_damage(damage, damageType, critical, pierce);
}

/**
 * Apply damage from a chat card, dropped onto an actor's character sheet
 *
 * @param {SagaMachineActor} actor
 * @param {{hits: object[], test: object|null}} data
 * @return {Promise<void>}
 */
export async function drop_chat_damage(actor, data) {
    if (!data['hits'] || !can_take_damage(actor)) return;

    const targets = targets_hit(data['test'], data['hits']);
    if (!targets.length) return apply_hits(actor, data['hits']);

    const target = targets.find(target => target.uuid === actor.uuid);
    if (!target) return prompt_untargeted_damage(actor, data['test']);
    if (!target.hits.length) return ui.notifications.info(`This attack doesn't damage ${target.name}.`);
    return apply_hits(actor, target.hits);
}

/**
 * Work out what an attack does to someone who wasn't targeted, and ask before applying it
 *
 * @param {SagaMachineActor} actor
 * @param {object} json - The test
 * @return {Promise<void>}
 */
async function prompt_untargeted_damage(actor, json) {
    if (!token_actor(json._actor ?? {}))
        return ui.notifications.warn("The attacker no longer exists, so the damage can't be worked out.");

    // Leave out anything that would change the actor. This is only a preview.
    const test = Test.from_json(json);
    const { score } = test.outcomes.find(outcome => outcome.score);
    const outcome = Outcome.against(test, actor, score).resolve();
    outcome.apply_effects(test.effects.filter(effect => ['damage', 'consequence'].includes(effect.type)));

    const hits = outcome.hits();
    const cancel = { action: 'cancel', label: hits.length ? 'Cancel' : 'Close', icon: 'fas fa-times' };
    const apply = { action: 'apply', label: 'Apply Damage', icon: 'fas fa-user-minus', default: true };
    const answer = await foundry.applications.api.DialogV2.wait({
        window: { title: 'Apply Damage' },
        position: { width: 400 },
        content: `<p><strong>${outcome.name}</strong> wasn't a target of this attack.</p>
            <div>${outcome.result_html()}${outcome.effects_html()}</div>
            <p>${hits.length ? 'Apply this damage, minus any armor?' : 'It would not deal any damage.'}</p>`,
        buttons: hits.length ? [apply, cancel] : [cancel],
        rejectClose: false
    });
    if (answer === 'apply') await apply_hits(actor, hits);
}

/**
 * Apply each target's own damage, for those that the user owns
 *
 * @param {{uuid: string, name: string, hits: object[]}[]} targets
 */
function apply_to_targets(targets) {
    const not_owned = [], missing = [];
    for (const { uuid, name, hits } of targets.filter(target => target.hits.length)) {
        const actor = token_actor({ uuid });
        if (!actor) missing.push(name);
        else if (!actor.isOwner) not_owned.push(name);
        else if (can_take_damage(actor)) apply_hits(actor, hits);
    }
    if (not_owned.length) ui.notifications.warn(`Only a GM or owner can apply damage to ${not_owned.join(', ')}.`);
    if (missing.length) ui.notifications.warn(`No longer exists: ${missing.join(', ')}.`);
}

/**
 * Add the Push Luck menu item to chat cards
 *
 * @param {ContextMenuEntry[]} options
 * @return {Promise<void>}
 */
export async function add_push_luck(options) {
    options.push({
        label: 'Push Your Luck',
        icon: '<i class="fas fa-dice"></i>',
        visible: html => !!$(html).find('.test-json').length,
        onClick: async (event, html) => {
            const $html = $(html);
            // Recreate test object from json
            const test = Test.from_json(JSON.parse($html.find('.test-json').val()));

            // Check for ownership
            if (!test?.actor?.isOwner)
                return ui.notifications.warn("You can't Push Your Luck for this character.");

            // Check for enough luck
            if (test?.actor?.system?.scores?.luck?.value <= 0)
                return ui.notifications.warn("The character doesn't have enough Luck.");

            // Add additional boon, mark luck tag and re-evaluate
            test.boons++;
            if (system_setting('stress', false))
                test.stress_boons++;
            test.use_luck = true;
            await test.evaluate()

            // Decrement luck
            test.actor.update({'system.scores.luck.value': test.actor.system.scores.luck.value - 1});

            // Apply any immediate test consequences
            await test.apply_effects();

            // Display the new chat card
            await test.to_chat({ whisper: $html.hasClass('whisper'), rolls: [test.results] });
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
        visible: html => !!$(html).find('.damage').length,
        onClick: (event, html) => {
            // If the card says who was targeted, apply it to them
            const hits = damage_hits(html);
            const targets = targets_hit(read_test(html), hits);
            if (targets.length) return apply_to_targets(targets);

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
                if (actor && actor.isOwner && can_take_damage(actor)) apply_hits(actor, hits);
            }
        }
    });
}

/**
 * Write an effect as text, for editing it
 *
 * @param {Effect} effect
 * @param {Outcome} outcome
 * @return {string}
 */
function effect_text(effect, outcome) {
    switch (effect.type) {
        case 'consequence': return effect.name ?? '';
        case 'damage': return [effect.base_damage() + (Number(effect.margin) || outcome.damage_margin), effect.damage_type,
            effect.properties].filter(part => part != null).join(' ').trim();
        case 'message': return `${effect.key}: ${effect.value}`;
        default: return '';
    }
}

/**
 * Turn the text of an effect back into its properties. The opposite of effect_text().
 *
 * @param {string} type
 * @param {string} text
 * @param {Outcome} outcome
 * @return {object}
 */
function parse_effect(type, text, outcome) {
    if (type === 'consequence') return { name: text.trim() };
    if (type === 'message') {
        const parts = text.split(': ');
        return parts.length >= 2 ? { key: parts[0], value: parts.slice(1).join(': ') } : { key: 'Message', value: parts[0] };
    }
    if (type === 'damage') {
        const [damage, damage_type, ...properties] = text.split(' ');
        const params = { value: Number(damage) - outcome.damage_margin, damage_type, margin: null };
        if (properties.length) params.properties = ActionHelper.parse_properties(properties.join(' '));
        return params;
    }
    return {};
}

/**
 * The fields for editing one outcome of a test
 *
 * @param {Outcome} outcome
 * @param {string|null} title - Only needed if there are several outcomes
 * @return {string}
 */
function outcome_fields(outcome, title) {
    const results = outcome.shared ? '' : `
        <div class="form-group">
            <label>Success</label>
            <input type="checkbox" name="success" ${outcome.success ? 'checked' : ''}>
        </div>
        <div class="form-group">
            <label>Critical</label>
            <input type="checkbox" name="critical" ${outcome.critical ? 'checked' : ''}>
        </div>
        <div class="form-group">
            <label>Margin</label>
            <input type="number" name="margin" value="${outcome.margin ?? ''}" autofocus>
        </div>`;
    return `
        <section class="edit-outcome">
            ${title ? `<h3>${title}</h3>` : ''}
            ${results}
            <div class="sheet-body">
                <ol class="items-list consequence-list">
                    <li class="item flexrow items-header consequence-row">
                        <div class="item-name">Type</div>
                        <div class="item-name">Value</div>
                        <div class="item-controls">
                            <a class="item-control item-create" title="Create effect"><i class="fas fa-plus"></i> Add</a>
                        </div>
                    </li>
                </ol>
            </div>
        </section>`;
}

const EFFECT_ROW = `
    <li class="item flexrow consequence consequence-row">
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
    </li>`;

/**
 * Add a row for editing an effect
 *
 * @param {HTMLElement} section
 * @param {object} [effect]
 * @param {number} [effect.index] - Which of the outcome's effects this was
 * @param {string} [effect.type]
 * @param {string} [effect.text]
 */
function add_effect_row(section, { index = '', type = 'damage', text = '' } = {}) {
    const list = section.querySelector('.consequence-list');
    list.insertAdjacentHTML('beforeend', EFFECT_ROW);
    const row = list.lastElementChild;
    row.dataset.index = index;
    row.querySelector('[name=type]').value = type;
    row.querySelector('[name=value]').value = text;
}

/**
 * Read what was entered for one outcome
 *
 * @param {HTMLElement} section
 * @return {{success: boolean, critical: boolean, margin: number, rows: {index: string, type: string, text: string}[]}}
 */
function read_fields(section) {
    const field = name => section.querySelector(`[name=${name}]`);
    return {
        success: !!field('success')?.checked, critical: !!field('critical')?.checked, margin: Number(field('margin')?.value),
        rows: [...section.querySelectorAll('.consequence')].map(row => ({ index: row.dataset.index,
            type: row.querySelector('[name=type]').value, text: row.querySelector('[name=value]').value }))
    };
}

/**
 * Change an outcome to what was entered
 *
 * @param {Outcome} outcome
 * @param {object} before - From read_fields(), before anything was changed
 * @param {object} after
 */
function edit_outcome(outcome, before, { success, critical, margin, rows }) {
    if (!outcome.shared) Object.assign(outcome, { success, critical, margin });
    outcome.edited = true;
    outcome.effects = rows.map(({ index, type, text }) => {
        // If this effect wasn't changed, keep the rest of it, such as only happening on a success
        const old = before.rows.find(row => row.index === index && row.type === type && row.text === text);
        if (old && type !== 'damage') return outcome.effects[index];
        return new Effect({ ...(old ? Effect.to_json(outcome.effects[index]) : {}), type,
            ...parse_effect(type, text, outcome) }, outcome);
    });
    outcome.apply_effects();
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
            const test = Test.from_json(read_test(html));
            const { outcomes } = test;
            const title = outcome => outcomes.length > 1 ? (outcome.shared ? 'All Targets' : outcome.name) : null;
            const sections = $html => [...$html[0].querySelectorAll('.edit-outcome')];
            let before;

            // Open edit dialog
            new Dialog({
                title: `Edit Results`,
                content: `<form class="saga-machine edit-results">
                    ${outcomes.map(outcome => outcome_fields(outcome, title(outcome))).join('')}</form>`,
                render: $html => {
                    for (const [i, section] of sections($html).entries()) {
                        for (const [index, effect] of outcomes[i].effects.entries())
                            add_effect_row(section, { index, type: effect.type, text: effect_text(effect, outcomes[i]) });

                        section.addEventListener('click', event => {
                            if (event.target.closest('.item-create')) add_effect_row(section);
                            else if (event.target.closest('.item-delete')) event.target.closest('.consequence').remove();
                        });
                    }
                    before = sections($html).map(read_fields);
                },
                buttons: {
                    Edit: {
                        icon: "<i class='fas fa-check'></i>",
                        label: 'OK',
                        callback: async $html => {
                            // Only change the outcomes that were edited
                            const after = sections($html).map(read_fields);
                            const edited = [...outcomes.keys()].filter(i => JSON.stringify(before[i]) !== JSON.stringify(after[i]));
                            for (const i of edited) {
                                edit_outcome(outcomes[i], before[i], after[i]);
                                test.edited = true;
                            }
                            test.copy_first_outcome();

                            // Save edited card
                            await ChatMessage.updateDocuments([{_id: message_id, content: test.content(), flavor: test.flavor()}], {});
                        }
                    }
                }
            }).render({ force: true });
        }
    });
}
