/**
 * What GMs and players can do with their cards, other than making tests
 */
import { open_dialog } from "../system/dialog.js";
import { CardPool, GM_POOL, prepare_pool, require_pool, start_session } from "./card-pool.js";

/**
 * Tell everyone what a character did with its cards, but not which cards
 *
 * @param {SagaMachineActor} actor
 * @param {string} text
 */
async function announce(actor, text) {
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${text}</p>` });
}

/**
 * Draw a card, such as for a weakness or a reward
 *
 * @param {SagaMachineActor} actor
 * @return {Promise<void>}
 */
export async function draw_card(actor) {
    const pool = await require_pool(actor);
    const before = pool.hand.cards.size;
    await pool.draw_to_hand(1);
    // There may be nothing left to draw
    if (pool.hand.cards.size > before) await announce(actor, 'Draws a card.');
}

/**
 * Discard a card
 *
 * @param {SagaMachineActor} actor
 * @param {string} card_id
 * @return {Promise<void>}
 */
export async function discard_card(actor, card_id) {
    const pool = await require_pool(actor);
    if (await pool.discard([card_id])) await announce(actor, 'Discards a card.');
}

/**
 * Discard a card to lower the character's Stressed by one
 *
 * @param {SagaMachineActor} actor
 * @param {string} card_id
 * @return {Promise<void>}
 */
export async function reduce_stress(actor, card_id) {
    const stressed = actor.items.find(i => i.type === 'consequence' && i.name.toLowerCase() === 'stressed' && i.system.rank > 0);
    const pool = await require_pool(actor);
    if (!stressed || !await pool.discard([card_id])) return;
    if (stressed.system.rank > 1) await stressed.update({ 'system.rank': stressed.system.rank - 1 });
    else await stressed.delete();
    await announce(actor, 'Discards a card to reduce Stress.');
}

/**
 * Add the GM's buttons to the Cards tab of the sidebar
 *
 * @param {HTMLElement} html
 */
export function add_card_controls(html) {
    const header = html.querySelector('.directory-header');
    if (!header || header.querySelector('.card-controls')) return;

    const controls = document.createElement('div');
    controls.className = 'card-controls header-actions action-buttons flexrow';
    const add = (label, icon, action) => {
        const button = document.createElement('button');
        Object.assign(button, { type: 'button', innerHTML: `<i class="fas ${icon}"></i><span>${label}</span>` });
        button.addEventListener('click', action);
        controls.append(button);
    };
    add('Start Session', 'fa-shuffle', start_session_dialog);
    add('Open GM Hand', 'fa-cards', async () => (CardPool.find(GM_POOL) ?? await prepare_pool(GM_POOL)).hand.sheet.render({ force: true }));
    header.querySelector('.header-actions').after(controls);
}

/**
 * Ask the GM before shuffling everyone's cards and dealing new hands
 *
 * @return {Promise<void>}
 */
async function start_session_dialog() {
    const players = game.users.filter(user => user.active && !user.isGM).length;
    await open_dialog({
        title: 'Start Session',
        label: 'Start Session',
        icon: 'fas fa-shuffle',
        content: `<p>Shuffle everyone's cards, and deal each player's character a new hand? Cards that are in hand now will be lost.</p>
            <div class="form-group"><label for="players">Players present</label>
                <input type="number" id="players" name="players" value="${players}" min="0" step="1" autofocus /></div>
            <p class="hint">The GM's hand has one card for each player.</p>`,
        submit: async form => {
            await start_session(Math.max(0, Math.floor(Number(form.elements.players.value) || 0)));
            await ChatMessage.create({ content: '<p>A new session begins. Everyone has a new hand of cards.</p>' });
        }
    });
}
