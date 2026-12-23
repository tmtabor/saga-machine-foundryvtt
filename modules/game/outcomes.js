import { ActionHelper } from "../item/item.js";
import { capitalize, token_actor } from "../system/utils.js";
import { Effect } from "./damage.js";

/**
 * The result of a test against one target. A test has one of these for each target, or a single one if it has no targets.
 *
 * If there are several targets, anything that isn't about one of them, such as the ammo used, is in an extra "shared" one.
 */
export class Outcome {
    test = null;
    uuid = null;            // The target's actor. Null if there is no target.
    name = null;            // Kept in case the target is deleted
    score = null;           // Defense or Willpower
    tn = null;              // Null if there is no TN, or the target doesn't have the score. 0 if it hasn't been rolled yet.
    success = null;
    critical = null;
    margin = null;
    shared = false;
    edited = false;         // Changed by hand with Edit Results
    effects = [];

    /** What is saved in the chat card, other than the effects */
    static SAVED = ['uuid', 'name', 'score', 'tn', 'success', 'critical', 'margin', 'shared', 'edited'];

    /**
     * @param {Test|null} test - Only needed to work out results, not to read them from a chat card
     * @param {object} [data] - Any of the fields above
     */
    constructor(test, data = {}) {
        for (const key of Outcome.SAVED) if (key in data) this[key] = data[key];
        this.test = test;
        this.effects = (data.effects ?? []).map(effect => new Effect(effect, this));
    }

    /**
     * Compare a test with an actor's score
     *
     * @param {Test} test
     * @param {SagaMachineActor} actor
     * @param {string} score - Defense or Willpower
     * @return {Outcome} - Without its results
     */
    static against(test, actor, score) {
        return new Outcome(test, { uuid: actor.uuid, name: actor.token?.name ?? actor.name, score,
            tn: actor.system.scores?.[score.toLowerCase()]?.tn ?? null });
    }

    /**
     * Read the outcomes saved in a chat card
     *
     * @param {object} json - The card's test
     * @param {Test|null} [test]
     * @return {Outcome[]}
     */
    static from_card(json, test = null) {
        if (json.outcomes) return json.outcomes.map(data => new Outcome(test, data));

        // Cards from before a test could have several targets
        const { target, target_score, tn, success, critical, margin, edited, effects } = json;
        return [new Outcome(test, { uuid: target?.uuid ?? null, name: token_actor(target ?? {})?.name ?? null,
            score: target_score, tn, success, critical, margin, edited, effects })];
    }

    // What effects need to know about the test
    get actor() { return this.test.actor; }
    get randomizer() { return this.test.randomizer; }

    /**
     * The target, or null if there is none or it has been deleted
     *
     * @return {SagaMachineActor|null}
     */
    get target() { return this.uuid ? token_actor(this) : null; }

    /**
     * Whether this is a miss with an area attack, which still deals some damage
     *
     * @return {boolean}
     */
    get area_miss() { return !!this.tn && !this.success && !!this.score && ActionHelper.is_area(this.test.properties); }

    /**
     * What the margin adds to the damage. The margin of a miss is subtracted.
     *
     * @return {number}
     */
    get damage_margin() { return this.area_miss ? -this.margin : Number(this.margin); }

    /**
     * Work out success, critical and margin from the test's total
     */
    resolve() {
        if (!this.tn) return Object.assign(this, { success: null, critical: null, margin: null });

        this.margin = Math.abs(this.test.total - this.tn);
        this.success = this.test.total >= this.tn;
        this.critical = this.margin >= this.tn || this.test.total < this.tn / 2;

        // Double 1's with a bane is always a critical failure
        if (this.test.is_double_ones()) {
            if (this.success) this.margin = 0;
            Object.assign(this, { success: false, critical: true });
        }
        return this;
    }

    /**
     * Work out the effects of the action on this target
     *
     * @param {Effect[]} [effects] - The effects of the action. Not used if they have been edited by hand.
     */
    apply_effects(effects = []) {
        const properties = this.test.properties;
        if (!this.edited) {
            this.effects = effects.map(effect => new Effect(Effect.to_json(effect), this));
            if (ActionHelper.has_property(properties, 'Auto')) this.add_auto_hits();
            if (!this.shared && ActionHelper.has_property(properties, 'Stun'))
                this.effects.push(new Effect({ type: 'consequence', name: 'Stunned', when: 'success', target: 'target',
                    stun: true }, this));

            const ordering = ['defense', 'damage', 'consequence', 'message'];
            this.effects.sort((a, b) => ordering.indexOf(a.type) - ordering.indexOf(b.type));
        }

        const when = this.success ? 'success' : (this.tn ? 'failure' : 'always');
        for (const effect of this.effects) {
            // Damage comes before consequences, so it is already known whether any was dealt
            const despite_miss = this.area_miss && effect.when === 'success' &&
                (effect.type === 'damage' || effect.stun && this.effects.some(e => e.damage > 0));
            effect.apply(despite_miss ? 'success' : when,
                { properties: !this.edited && properties.length ? properties : effect.properties });
        }
    }

    /**
     * Add the extra hits of automatic fire: one for every Margin 5, each dealing 5 less than the one before
     */
    add_auto_hits() {
        if (!this.success) return;
        const { value = 0, damage_type = 'sm' } = this.effects.find(effect => effect.type === 'damage') ?? {};
        for (let margin = this.margin - 5; margin > 0; margin -= 5)
            this.effects.push(new Effect({ type: 'damage', value, damage_type, margin, when: 'success', target: 'target' }, this));
    }

    /**
     * The damage to apply to the target. Only the first hit can be critical, and a critical miss isn't.
     *
     * @return {{damage: number, damageType: string, critical: boolean, pierce: number}[]}
     */
    hits() {
        return this.effects.filter(effect => effect.damage != null).map(({ damage, damage_type, pierce }, i) =>
            ({ damage, damageType: damage_type ?? '', critical: !!this.critical && !!this.success && i === 0, pierce }));
    }

    /**
     * The target and result, as HTML for the chat card
     *
     * @return {string}
     */
    result_html() {
        let html = '';
        if (this.name) {
            const score = capitalize(this.score);
            const tn = this.tn ? `${score} ${this.tn}` : (this.tn === null ? `no ${score}` : `no ${score} TN yet`);
            html += `<div><strong>Target:</strong> ${this.name} (${tn})</div>`;
        }
        if (this.tn) {
            const message = (this.critical ? 'Critical ' : '') +
                (this.score ? (this.success ? 'Hit!' : 'Miss!') : (this.success ? 'Success!' : 'Failure!'));
            const css_class = (this.critical ? 'critical ' : '') + (this.success ? 'success' : 'failure');
            html += `<div><strong>Result:</strong> <span class="${css_class}">${message}</span> Margin ${this.margin}</div>`;
        }
        return html;
    }

    /**
     * The effects, as HTML for the chat card
     *
     * @return {string}
     */
    effects_html() { return this.effects.map(effect => effect.message).join(''); }

    /**
     * What to save in the chat card
     *
     * @return {object}
     */
    to_json() {
        const json = { effects: this.effects.map(effect => Effect.to_json(effect)) };
        for (const key of Outcome.SAVED) json[key] = this[key];
        return json;
    }
}
