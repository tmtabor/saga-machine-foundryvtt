import { SagaMachineActor } from "../actor/actor.js";
import { flag_scope } from "../system/utils.js";
import { Effect } from "./damage.js";

/**
 * Initiative constants for FAST / NPC / SLOW turns
 * @type {{FAST_TURN: string, SLOW_TURN: string, NPC_TURN: string}}
 */
export const INITIATIVE = {
    FAST_TURN: "3",
    NPC_TURN: "2",
    SLOW_TURN: "1"
};

/**
 * Combatant includes patched functionality to support Saga Machine's fast/slow turns
 *
 * @inheritDoc
 */
export class SagaMachineCombatant extends Combatant {
    /**
     * @inheritDoc
     * @override
     * @param formula
     * @return {*|Roll}
     */
    getInitiativeRoll(formula) {
        // If there is no attached actor, this must be an NPC
        if (!this.actor) return new Roll(INITIATIVE.NPC_TURN);

        // If this is marked as an NPC, it must be an NPC
        if (this.isNPC) return this.actor.getInitiativeRoll(INITIATIVE.NPC_TURN);

        // Otherwise, set the turn type as indicated
        else return this.actor.getInitiativeRoll();
    }

    /**
     * Returns the value of the combatant's initiative - a constant representing  a fast / NPC / slow turn
     *
     * @return {number}
     */
    getInitiativeValue() {
        return this.isNPC ? Number(INITIATIVE.NPC_TURN) :
            (this.actor.system.fast_turn ? Number(INITIATIVE.FAST_TURN) : Number(INITIATIVE.SLOW_TURN));
    }

    /**
     * The combatant's position among those with the same initiative, or -1 if it has never been given one
     *
     * The flag stores the initiative it applies to, so positions from other initiative groups are ignored.
     *
     * @return {number}
     */
    get group_index() {
        const order = this.getFlag(flag_scope(), 'group_order');
        return this.initiative !== null && order?.initiative === this.initiative ? order.index : -1;
    }

    /**
     * Combatants always go to the end of the group when their initiative changes
     *
     * @inheritDoc
     * @override
     */
    async _preUpdate(changed, options, user) {
        const allowed = await super._preUpdate(changed, options, user);
        if (allowed === false) return false;

        const initiative = changed.initiative;
        if (typeof initiative === 'number' && initiative !== this.initiative) {
            const group = this.parent?.combatants.filter(c => c !== this && c.initiative === initiative) ?? [];
            const index = Math.max(-1, ...group.map(c => c.group_index)) + 1;
            foundry.utils.setProperty(changed, `flags.${flag_scope()}.group_order`, { initiative, index });
        }
    }

    /**
     * Has this combatant been marked as having completed its turn this round?
     *
     * The flag stores a round number, so all marks lapse on their own when a new round begins.
     *
     * @return {boolean}
     */
    get turn_complete() {
        return !!this.parent?.started && this.getFlag(flag_scope(), 'completed_round') === this.parent.round;
    }

    /**
     * Mark this combatant's turn as complete or incomplete for the current round
     *
     * @param {boolean} complete
     * @return {Promise<SagaMachineCombatant>}
     */
    async set_turn_complete(complete) {
        return complete ? this.setFlag(flag_scope(), 'completed_round', this.parent.round) :
            this.unsetFlag(flag_scope(), 'completed_round');
    }
}

/**
 * Combat includes override that sets initiative based on fast / npc / slow turns
 *
 * @inheritDoc
 */
export class SagaMachineCombat extends Combat {
    /**
     * Only allow GMs to change the round, as beginning one makes tests for every combatant. Players may still end turns.
     *
     * @inheritDoc
     * @override
     */
    async _preUpdate(changed, options, user) {
        if (!user.isGM && 'round' in changed && changed.round !== this.round) {
            ui.notifications.warn('Only the GM can change the round.');
            return false;
        }
        return super._preUpdate(changed, options, user);
    }

    /**
     * @inheritDoc
     * @override
     * @param ids
     * @param formula
     * @param updateTurn
     * @param messageOptions
     * @return {Promise<SagaMachineCombat>}
     */
    async rollInitiative(ids, {formula=null, updateTurn=true, messageOptions={}}={}) {
        // Iterate over Combatants, performing an initiative roll for each
        const updates = [];
        for ( let [i, id] of (typeof ids === "string" ? [ids] : ids).entries() ) {
          // Get Combatant data
          const combatant = this.combatants.get(id);
          if (!combatant?.isOwner) continue;

          // Produce an initiative roll for the Combatant
          const roll = combatant.getInitiativeRoll(formula);
          await roll.evaluate();
          updates.push({_id: id, initiative: roll.total});
        }
        if (!updates.length) return this;

        // Update multiple combatants
        await this.updateEmbeddedDocuments("Combatant", updates);

        // Ensure the turn order remains with the same combatant
        if ( updateTurn && this.combatant?.id ) await this.update({turn: this.turns.findIndex(t => t.id === this.combatant?.id)});

        return this;
    }

    /**
     * Sort by initiative, then by custom order within the initiative group, then by ID
     *
     * Core calls this unbound, so it cannot reference `this`. Combatants without a position sort first, which ensures
     * that those moved to the end of the group are always last.
     *
     * @inheritDoc
     * @override
     * @param {SagaMachineCombatant} a
     * @param {SagaMachineCombatant} b
     * @return {number}
     */
    _sortCombatants(a, b) {
        const ia = a.initiative ?? -Infinity;
        const ib = b.initiative ?? -Infinity;
        if (ia !== ib) return ib - ia;
        return (a.group_index - b.group_index) || (a.id > b.id ? 1 : -1);
    }

    /**
     * Can the dragged combatant be moved next to the target? Only GMs may do so, and only within an initiative group.
     *
     * @param {string} dragged_id
     * @param {string} target_id
     * @return {boolean}
     */
    can_reorder(dragged_id, target_id) {
        const dragged = this.combatants.get(dragged_id);
        const target = this.combatants.get(target_id);
        return game.user.isGM && !!dragged && !!target && dragged !== target &&
            dragged.initiative !== null && dragged.initiative === target.initiative;
    }

    /**
     * Move a combatant directly before or after another in the same initiative group
     *
     * @param {string} dragged_id
     * @param {string} target_id
     * @param {boolean} after
     * @return {Promise<void>}
     */
    async reorder_combatant(dragged_id, target_id, after) {
        if (!this.can_reorder(dragged_id, target_id)) return;

        const dragged = this.combatants.get(dragged_id);
        const initiative = dragged.initiative;
        const group = this.turns.filter(c => c.initiative === initiative && c !== dragged);
        group.splice(group.findIndex(c => c.id === target_id) + (after ? 1 : 0), 0, dragged);

        // Core keeps the current turn on the same combatant when the order changes
        await this.updateEmbeddedDocuments('Combatant', group.map((c, index) => (
            { _id: c.id, [`flags.${flag_scope()}.group_order`]: { initiative, index } })));
    }

    /**
     * Assign initiative before starting, so that the first turn goes to whoever is first in the sorted order
     *
     * @inheritDoc
     * @override
     * @return {Promise<SagaMachineCombat>}
     */
    async startCombat() {
        await this.rollAll();
        return super.startCombat();
    }

    /**
     * Update the initiative of all combatants with the matching actor
     *
     * @param {SagaMachineActor} actor
     * @param {string|null|undefined} turn_type
     * @return {Promise<void>}
     */
    async update_combatant_initiative(actor, turn_type) {
        if (typeof turn_type === 'undefined' || turn_type === null) return;
        const linked_combatants = game.combat.combatants.filter(c => c.actorId === actor.id);
        for (const c of linked_combatants)
            await game.combat.change_group(c, c.getInitiativeValue());
    }

    /**
     * Move a combatant to a different initiative group, without skipping anyone's turn
     *
     * By default, core keeps the current turn on the same combatant. That would skip everyone in between if the current
     * combatant moves later in the round, or skip a combatant who moves ahead of the round's first turn. In those cases,
     * keep the current turn at the same position in the order instead.
     *
     * @param {SagaMachineCombatant} combatant
     * @param {number} initiative
     * @return {Promise<void>}
     */
    async change_group(combatant, initiative) {
        if (combatant.initiative === initiative) return;
        const moves_later = combatant === this.combatant && initiative < combatant.initiative;
        const keep_position = this.started && this.turn !== null && (this.turn === 0 || moves_later);
        await combatant.update({ initiative }, keep_position ? { combatTurn: this.turn } : {});
    }

    /**
     * Highlight Defense rolls for the GM in case this is a chase, picking out obstacles and a leg up
     *
     * @param {SagaMachineActor} actor
     * @param {boolean} willpower
     * @return {string}
     */
    chase_label(actor, willpower=false) {
        const score = willpower ? actor?.system?.scores?.willpower : actor?.system?.scores?.defense;
        if (!score) return `<span class="defense-tn">&mdash;</span>`;

        const roll = actor.system.scores.defense.roll;
        let highlight = '';
        let title = '';
        switch (roll) {
            case 1:
                highlight = 'critical failure';
                title = 'If this is a chase, the character encounters an obstacle.';
                break;
            case 9:
            case 10:
                highlight = 'critical success';
                title = 'If this is a chase, the character gains a leg up.';
                break;
        }

        return `<span class="defense-tn ${highlight}" title="${title}">${score.tn}</span>`;
    }

    /**
     * Generate the table of all combatants' defenses, grouped by PCs and NPCs
     *
     * @return {string}
     */
    defenses_table() {
        const group = (label, combatants) => {
            if (!combatants.length) return '';
            const rows = combatants.map(c => `<tr><td><strong>${Handlebars.escapeExpression(c.name)}</strong></td>` +
                `<td>${this.chase_label(c.actor)}</td><td>${this.chase_label(c.actor, true)}</td></tr>`);
            return `<tbody><tr class="defenses-group"><th colspan="3">${label}</th></tr>${rows.join('')}</tbody>`;
        };

        return '<h4><strong>Defenses This Round</strong></h4><table class="sm-table defenses-table">' +
            '<thead><tr><th>Name</th><th>Defense</th><th>Willpower</th></tr></thead>' +
            group('PCs', this.turns.filter(c => !c.isNPC)) + group('NPCs', this.turns.filter(c => c.isNPC)) +
            '</table>';
    }

    /**
     * Perform all start of combat and start of round tasks
     *
     * @return {Promise<void>}
     */
    async start_of_round(){
        /** Perform new round actions */
        const new_round = async (html) => {
            // Ensure that all combatants have a fast / slow turn marked in the order
            await this.rollAll();

            // Cycle through all combatants
            for (let c of this.combatants) {

                // Make a defense test for everyone
                if (c.actor?.type === "character")
                    await c.actor.test({
                        stat: 'defense', effects: [{"type": "defense"}], whisper: true, chat: true,
                        ...c.actor.total_modifiers({score: 'defense'})
                    });
            }

            // New Round Card - prompt players to choose fast / slow turn and display statuses
            let content = `<h3>Round ${this.round}</h3><p><strong>Choose a Fast or Slow turn now!</strong></p><table class="sm-table">`;
            for (let c of this.combatants) {
                if (c.hidden) continue; // Don't show hidden combatants
                const statuses = Array.from((c.actor?.statuses ?? new Set()).map(s => s.split(/\s|-/).map(w => w.capitalize()).join(' '))).sort().join(', ');
                content += `<tr><td><strong>${c.name}</strong></td><td>${statuses ? statuses : '&mdash;'}</td></tr>`;
            }
            content += '</table>';
            await ChatMessage.create({content: content});

            // Whisper all defenses to GM
            await ChatMessage.create({
                content: this.defenses_table(),
                whisper: game.users.filter(u => u.isGM).map(u => u.id)
            });

            // Chat messages for Bleeding and Dying consequences
            for (let c of this.combatants) {
                if (!c.actor) continue; // Combatants without an actor have no statuses

                // Test Endurance when dying, prompt to add or remove Dying conditions
                if (c.actor.statuses.has('dying') && !c.actor.statuses.has('defeated')) {
                    await ChatMessage.create({
                        speaker: ChatMessage.getSpeaker({actor: c.actor}), content:
                            `<p><strong>${c.name} is Dying!</strong></p><ul><li>Limited to 1 AP.</li><li>Making an Endurance test.` +
                            `<ul><li><em>Crit Success:</em> Lose a Dying.</li><li><em>Failure:</em> Gain a Dying.</li><li><em>3 Dying:</em> ${c.name} dies.</li></ul></li></ul>`
                    });
                    await c.actor.test({
                        stat: 'endurance', tn: c.actor.dying_tn(), chat: true,
                        effects: [{"type": "consequence", "name": "Dying", "when": "failure", "target": "self"}],
                        ...c.actor.total_modifiers({score: 'defense'})
                    });
                }

                // Note Bleeding and prompt for damage
                if (c.actor.statuses.has('bleeding') && !c.actor.statuses.has('defeated')) {
                    c.actor.items.filter(c => c.type === "consequence" && c.name === "Bleeding").forEach(b => {
                        if (b.system.rank > 0) {
                            const damage = new Effect({
                                "type": "damage",
                                "value": b.system.rank,
                                "damage_type": b.system.specialization,
                                "properties": "Ignores",
                                "when": "always",
                                "target": "self"
                            }).apply();
                            ChatMessage.create({
                                speaker: ChatMessage.getSpeaker({actor: c.actor}),
                                content: `<p><strong>${c.name} is Bleeding!</strong></p><ul><li>Right-click and select Apply Damage.</li><li>${damage.message}</li></ul>`
                            });
                        }
                    });
                }
            }
        };

        const dialog = new foundry.applications.api.DialogV2({
            window: {
                title: `Begin New Round?`,
            },
            content: `<p>Do you want to begin a new round? Make sure to prompt your players to set their defenses first, if necessary.</p>`,
            buttons: [
                {
                    action: "yes",
                    label: "Yes",
                    icon: "fas fa-check",
                    callback: new_round
                },
                {
                    action: "no", 
                    label: "No",
                    icon: "fas fa-times",
                    callback: () => {}
                }
            ],
            default: "yes"
        });
        dialog.render({ force: true });
    }
}

/**
 * Hook to modify combat tracker with a fast/slow turn toggle
 *
 */
Hooks.on('renderCombatTracker', (app, element) => {
    try {
        const combatants = app.viewed?.combatants;
        const root = element instanceof HTMLElement ? element : (element?.[0] ?? null);
        if (!root || !combatants) return;

        // Update each combatant's initiative display
        const nodes = root.querySelectorAll('.combatant');
        nodes.forEach((el) => {
            const combatant_id = el.getAttribute('data-combatant-id');
            const combatant = combatants.get(combatant_id);
            if (!combatant) return;

            const initiative = combatant.isNPC ? 'NPC' : (combatant.actor?.system?.fast_turn ? 'FAST' : 'SLOW');
            const tokenInit = el.querySelector('.token-initiative');
            if (tokenInit) {
                tokenInit.innerHTML = `<a class="combatant-control dlturnorder" title="Change Turn">${initiative}</a>`;
            }
        });

        // Toggle fast/slow on click for PCs
        const toggles = root.querySelectorAll('.dlturnorder');
        toggles.forEach((anchor) => {
            anchor.addEventListener('click', async (ev) => {
                ev.preventDefault();
                const li = (ev.currentTarget instanceof Element) ? ev.currentTarget.closest('li') : null;
                const combatant_id = li?.dataset?.combatantId;
                if (!combatant_id) return;
                const combatant = combatants.get(combatant_id);
                if (!combatant || combatant.isNPC) return;

                if (game.user.isGM || combatant.actor?.isOwner) {
                    await combatant.actor.update({ 'system.fast_turn': !combatant.actor.system.fast_turn });
                    if (app.viewed) app.viewed.setupTurns();
                }
            });
        });
    } catch (err) {
        console.error('SagaMachine renderCombatTracker hook error:', err);
    }
});
