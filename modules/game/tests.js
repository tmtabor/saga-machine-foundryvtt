import Tagify from "../libraries/tagify.min.js";
import { capitalize, parse_skill, system_setting, test_label, token_actor, saga_machine_path } from "../system/utils.js";
import { ModifierSet } from "./modifiers.js";
import { Effect } from "./damage.js";
import { ActionHelper } from "../item/item.js";
import { CharacterHelper } from "../actor/actor.js";
import { open_dialog } from "../system/dialog.js";
import { active_mechanic, get_mechanic } from "./mechanics/index.js";
import { DiceMechanic } from "./mechanics/dice.js";
import { PAIRS, panics } from "./mechanics/rules/unified.js";

/**
 * Register Handlebars helpers for test dialog
 */
Hooks.once("init", async () => {
    // Register handlebars helpers
    Handlebars.registerHelper("skillSelect", (selected, options) => {
        const escapedValue = RegExp.escape(Handlebars.escapeExpression(selected));
        const rgx = new RegExp(` value=[\"']${escapedValue}[\"\']`);
        const html = options.fn(this);
        return html.replace(rgx, "$& selected");
    });
});

/**
 * The following constants were moved from the templates to code due to deprecations in Foundry 12
 */

/**
 * Used to build the stat dropdown in the test dialog
 */
export const STAT_OPTIONS = {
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

export const SCORE_OPTIONS = {
    '': '--',
    'defense': 'Defense',
    'willpower': 'Willpower'
};


export const VEHICLE_SCORE_OPTIONS = {
    '': '--',
    'defense': 'Defense',
    'crew': 'Crew'
};

/**
 * Object representing a Saga Machine test
 */
export class Test {
    _actor = null;
    _label = null;

    target = null;
    target_score = null;
    critical = false;
    evaluated = false;
    margin = null;
    mechanic = null;        // The ID of the ActionMechanic that resolves this test
    draws = [];             // The dice or cards, as plain data
    combo = null;           // Such as Pairs!
    joker = false;          // Whether a joker was used
    stress_check = null;    // A card flipped only to check for panic, after pushing your luck
    results = null;         // The Foundry roll. Only for dice that were just rolled, and only used by their mechanic.
    skill_boons = 0;        // Boons and banes from the skill itself, which some mechanics use instead of adding its rank
    skill_banes = 0;
    skill_value = 0;
    stat_value = 0;
    success = false;
    randomizer = null;
    total = null;
    use_pair = false;
    stressed = 0;
    panic = false;

    /**
     * Initialize test from a dataset and validate
     *
     * @param dataset
     */
    constructor(dataset) {
        Object.assign(this, dataset);
        this.mechanic ??= active_mechanic().id;
        this.validate();
    }

    /**
     * Ensure that the test has all the critical properties necessary to evaluate it
     */
    validate() {
        // Make sure the dataset has all the required components, throw an error if not
        let valid = (this.sceneId && this.tokenId || this.actorId || this.actor) && this.actor && this.actor.system &&
            ((this.actor.system?.stats && this.actor.system?.stats[this.stat]) ||
             (this.actor.system?.scores && this.actor.system?.scores[this.stat]) || !this.stat);
        if (!valid)
            throw `Test missing required data: scene=${this.sceneId}, token=${this.tokenId}, actor=${this.actorId}, stat=${this.stat}`;

        // Ensure that numeric parts of the dataset are represented as numbers
        if (this.tn && !isNaN(this.tn)) this.tn = Number(this.tn);
        if (this.boons && !isNaN(this.boons)) this.boons = Number(this.boons); else this.boons = 0;
        if (this.banes && !isNaN(this.banes)) this.banes = Number(this.banes); else this.banes = 0;
        if (this.modifier && !isNaN(this.modifier)) this.modifier = Number(this.modifier); else this.modifier = 0;
        if (this.stress_boons && !isNaN(this.stress_boons)) this.stress_boons = Number(this.stress_boons); else this.stress_boons = 0;

        // Parse the effects, if any
        if (this.effects) {
            // If the effects are already parsed, return
            if (Array.isArray(this.effects) && this.effects.every(c => c instanceof Effect))
                return;

            // Otherwise, parse them if a string
            let effects_list = null;
            if (typeof this.effects === 'string') effects_list = JSON.parse(this.effects);
            else effects_list = this.effects;

            // And transform the into effect objects
            if (!Array.isArray(effects_list)) effects_list = [effects_list];
            for (let i = 0; i < effects_list.length; i++)
                effects_list[i] = new Effect(effects_list[i], this);
            this.effects = effects_list;
        }
    }

    /**
     * Set the actor making the test
     *
     * @param {SagaMachineActor} actor
     */
    set actor(actor) {
        this._actor = actor;
    }

    /**
     * Get the actor making the test, returning null if not specified
     *
     * @return {SagaMachineActor|null}
     */
    get actor() {
        if (this._actor) return this._actor;    // Return the cached actor, if available

        // Get the actor corresponding to the token, if any
        if (this.sceneId && this.tokenId) {
            const scene = game.scenes.get(sceneId);
            if (!scene) return null;
            const token_data = scene.items.get(tokenId);
            if (!token_data) return null;
            const token = new Token(token_data);
            this._actor = token.actor;
            return this._actor;
        }

        // Otherwise, get the canonical actor
        this._actor = game.actors.get(this.actorId) || null
        return this._actor;
    }

    /**
     * Generate the Saga Machine label for the test
     *
     * @returns {string}
     */
    get label() {
        if (this._label) return this._label;

        // Lazily generate the label
        this._label = test_label(this.stat, this.skill, this.tn);
        return this._label;
    }

    /**
     * The rules that resolve this test
     *
     * @return {ActionMechanic}
     */
    get rules() { return get_mechanic(this.mechanic); }

    /**
     * How many boons are left after they cancel out with banes, or a negative number if there are more banes
     *
     * @return {number}
     */
    net_boons() {
        return this.boons + this.skill_boons - this.banes - this.skill_banes;
    }

    /**
     * Look up the rank of the skill specified in the test
     *
     * @return {number}
     */
    lookup_skill() {
        // Separate skill name from specialization
        const { skill, specialization } = parse_skill(this.skill);

        // If no specialization, filter skills
        let matching_skills = [];
        if (!specialization) {
            matching_skills = this.actor.items.filter(item => item.type === 'skill' && item.name === skill);
        }

        // Otherwise, filter by both
        else {
            matching_skills = this.actor.items.filter(item => item.type === 'skill' && item.name === skill &&
                item.system.specialization === specialization);
        }

        // If there are no matching skills, try searching by full name
        if (!matching_skills.length) {
            matching_skills = this.actor.items.filter(item => item.type === 'skill' && item.name === this.skill);
        }

        // If there are still no matching skills, return 0
        if (!matching_skills.length) return 0;

        // Otherwise, look up the rank and return
        else return Number(matching_skills[0].system.rank);
    }

    /**
     * Look up the actor's stat (or score) and skill, and what they do under these rules
     */
    look_up_abilities() {
        // Look up the stat or score value
        const stat = this.stat ? (this.stat in (this.actor.system?.stats || []) ?
            this.actor.system?.stats[this.stat].value : this.actor.system?.scores[this.stat].value) : 0;

        // Get the skill rank. If 0, the actor is unskilled.
        const rank = this.skill && this.skill !== 'Unskilled' ? this.lookup_skill() : 0;

        const effect = this.rules.skill_effect(this, stat, rank);
        Object.assign(this, { stat_value: effect.stat, skill_value: effect.skill,
            skill_boons: effect.boons, skill_banes: effect.banes });
    }

    /**
     * If Stress is being used, check for Panic
     */
    check_stress() {
        // If using Stress
        if (system_setting('stress', false)) {
            // Get the Stressed value
            const stressed = CharacterHelper.stress(this.actor) || 0;

            // Check for Panic
            const panic = panics(this.draws, stressed);
            return [stressed, panic];
        }
        // Not using stress, no panic
        else return [0, false];
    }

    /**
     * Look up the Defense or Willpower TN of the targeted token
     *
     * @returns {[number, SagaMachineActor|null, string|number]} - TN value, target actor, TN string (defense, willpower)
     */
    lookup_tn() {
        // Already known, such as when Luck is spent on a test that was made earlier
        if (typeof this.tn !== 'string') return [this.tn, this.target, this.target_score];

        const is_defense = this.tn.toLowerCase() === 'defense';
        const is_willpower = this.tn.toLowerCase() === 'willpower';
        if (!is_defense && !is_willpower) return false;

        const actor = game?.user?.targets?.values()?.next()?.value?.actor;
        const scores = actor?.system?.scores;
        if (!scores) return [null, null, null];

        // Set properties and return
        const tn = is_defense ? scores.defense.tn : scores.willpower.tn;
        return [tn, actor, this.tn];
    }

    /**
     * Evaluate the test
     *
     * @returns {Promise<Test>}
     */
    async evaluate() {
        // Look up the stat and skill first, since some rules turn skills into boons
        this.look_up_abilities();
        this.draws = await this.rules.draw(this);
        this.resolve();
        [this.stressed, this.panic] = this.check_stress();

        // Do anything that follows from the result, mark as evaluated and return
        await this.rules.after_test(this);
        this.evaluated = true;
        return this;
    }

    /**
     * Work out the result from the dice or cards that have been drawn
     */
    resolve() {
        const { draws, randomizer, combo, joker } = this.rules.resolve(this, this.draws);
        Object.assign(this, { draws, randomizer, combo, joker, use_pair: combo === PAIRS });
        this.total = randomizer + this.stat_value + this.skill_value + this.modifier;

        // Determine success, critical and calculate the margin
        [this.tn, this.target, this.target_score] = this.lookup_tn();
        Object.assign(this, this.rules.outcome(this));
    }

    /**
     * Apply the effects of the action, depending on success or failure
     *
     * @param dataset
     * @return {Promise<void>}
     */
    async apply_effects(dataset) {
        if (!this.effects) this.effects = []; // Init effects, if needed
        const properties = dataset?.properties || this.properties || [];
        if (!this.effects_evaluated) {
            // Handle extra hits and shots from the Auto property
            if (ActionHelper.has_property(properties, 'Auto')) {
                const base_attack = this.basic_attack_damage() || {value: 0, damage_type: 'sm'};
                for (let m_count = this.margin - 5; m_count > 0; m_count -= 5)
                    this.effects.push(new Effect({
                        type: 'damage',
                        value: base_attack.value,
                        damage_type: base_attack.damage_type,
                        margin: m_count,
                        when: 'success',
                        target: 'target',
                        properties: properties
                    }, this));
                this.effects.push(new Effect({
                    type: 'message',
                    key: 'Ammo',
                    value: `Automatic fire consumes ${ActionHelper.property_value(properties, 'Auto')} shots.`
                }, this));
            }

            // Handle the Stun property
            if (ActionHelper.has_property(properties, 'Stun'))
                this.effects.push(new Effect({
                    type: 'consequence',
                    name: 'Stunned',
                    when: 'success',
                    target: 'target'
                }, this));

            const ordering = ['defense', 'damage', 'consequence', 'message'];
            this.effects.sort((a, b) => {
                if (ordering.indexOf(a.type) > ordering.indexOf(b.type)) return 1;
                if (ordering.indexOf(a.type) < ordering.indexOf(b.type)) return -1;
                if (ordering.indexOf(a.type) === ordering.indexOf(b.type)) return 0;
            });
            this.effects_evaluated = true;
        }

        // Apply effects
        const when = this.success ? 'success' : (this.tn ? 'failure' : 'always');
        for (let c of this.effects) c.apply(when, dataset);
    }

    /**
     * Get the test's first 'damage' type Effect object, return null is no matches
     *
     * @return {Effect|null}
     */
    basic_attack_damage() {
        const damage_effects = this.effects.filter(c => c.type === 'damage');
        if (damage_effects.length) return damage_effects[0];
        else return null;
    }

    /**
     * Whether the test succeeded and by how much, or nothing if there is no TN
     *
     * @return {string}
     */
    result_html() {
        // Using a joker is a critical failure, even without a TN
        if (!this.tn && !this.joker) return '';
        const message = (this.critical ? 'Critical ' : '') +
            (this.target_score ? (this.success ? 'Hit!' : 'Miss!') : (this.success ? 'Success!' : 'Failure!'));
        const css_class = (this.critical ? 'critical ' : '') + (this.success ? 'success' : 'failure');
        return `<div><strong>Result:</strong> <span class="${css_class}">${message}</span>${this.tn ? ` Margin ${this.margin}` : ''}</div>`;
    }

    /**
     * Return the "flavor" portion of the test's chat card
     *
     * @return {string}
     */
    flavor() {
        // Create target and result messages
        const target_message = this.target ?
            `<div><strong>Target:</strong> ${this.target.name} (${capitalize(this.target_score)} ${this.tn})</div>` : '';
        const result_message = this.result_html();

        // Create the effect message, if any
        let effect_message = '';
        if (this.panic) effect_message += '<div><strong>Panic:</strong> <span class="panic">Make a Panic test!</span></div>';
        if (this.effects)
            for (let c of this.effects)
                effect_message += c.message;

        // Get the label for Luck
        const luck_label = system_setting('luck_label', 'Luck');

        // Create the tags
        let tags = '';
        if (!!this.stat) tags += `<span class="tag">${capitalize(this.stat)} +${this.stat_value}</span>`;
        if (!!this.skill && this.skill !== 'Unskilled') tags += `<span class="tag">${this.skill} +${this.skill_value}</span>`;
        if (this.skill && this.skill_value === 0) tags += '<span class="tag">Unskilled</span>';
        if (!!this.tags && this.tags.length) this.tags.forEach(t => tags += `<span class="tag">${t}</span>`);
        if (this.combo) tags += `<span class="tag">${this.combo}</span>`;
        if (this.use_luck) tags += `<span class="tag">${luck_label}</span>`;
        if (this.edited) tags += '<span class="tag">Edited</span>';

        // Return the result
        return `<h4 class="action">${this.label}</h4>
                ${target_message} 
                ${result_message} 
                ${effect_message}
                <hr />
                <div class="tags">${tags}</div>`;
    }

    /**
     * Return the "content" portion of the test's chat card
     *
     * @return {string}
     */
    content() {
        const stat_span = this.stat_value ? `+ <span title="Stat">${this.stat_value}</span>` : '';
        const skill_span = this.skill_value ? `+ <span title="Skill">${this.skill_value}</span>` : '';
        const modifier_span = this.modifier ? `+ <span title="Modifier">${this.modifier}</span>` : '';
        const test_json = JSON.stringify(Test.to_json(this));
        const formula = this.rules.formula(this);

        return `
            <div class="dice-roll">
                <div class="dice-result">
                    <div class="dice-formula">
                        ${formula} ${skill_span} ${stat_span} ${modifier_span}
                    </div>
                    <div class="dice-tooltip">
                        <section class="tooltip-part">
                            <div class="dice">
                                <header class="part-header flexrow">
                                    <span class="part-formula">${formula}</span>
                                    <span class="part-total">${this.randomizer}</span>
                                </header>
                                ${this.rules.draws_html(this)}
                            </div>
                        </section>
                    </div>
                    <h4 class="dice-total">${this.total}</h4>
                </div>
            </div>
            <input type="hidden" class="test-json" value='${test_json}' />`;
    }

    /**
     * Send the test to chat
     *
     * @param {boolean} whisper
     * @param {Roll[]|null} rolls
     * @return {Promise<void>}
     */
    async to_chat({whisper = false, rolls = null}) {
        if (rolls) {
            if (!Array.isArray(rolls)) rolls = [rolls];                 // Ensure this is an array
            rolls = rolls.map(r => JSON.stringify(r.toJSON()));     // Convert to what ChatMessage expects
        }

        // Send the message to chat
        await ChatMessage.create({
            content: this.content(),
            flavor: this.flavor(),
            rolls: rolls ? rolls : (whisper ? [] : this.rules.rolls(this)),  // Foundry 12: Setting rolls may interfere with whisper functionality
            speaker: ChatMessage.getSpeaker({ actor: this.actor }),
            whisper: whisper ? game.users.filter(u => u.isGM || u.character?.id === this.actor?.id ).map(u => u.id) : []
        });
    }

    /**
     * Create a json representation of the specified test
     *
     * @param test
     * @return {*}
     */
    static to_json(test) {
        const json = {};
        for (let [key, value] of Object.entries(test)) {
            // For basic data, copy it over to the JSON
            if (typeof value === 'string' || typeof value === 'number' ||
                typeof value === 'boolean' || value === null)
                json[key] = value;

            // Special handling for _actor and target
            else if (key === '_actor' || key === 'target') {
                json[key] = { uuid: value.uuid };
            }

            // Special handling for effects
            else if (key === 'effects') {
                const effect_json = [];
                for (let con of test.effects)
                    effect_json.push(Effect.to_json(con));
                json[key] = effect_json;
            }

            // The dice or cards
            else if (key === 'draws' || key === 'stress_check') json[key] = value;
        }

        return json;
    }

    /**
     * Create a Test object from the given json representation
     *
     * @param obj
     * @return {Test}
     */
    static from_json(obj) {
        const dataset = {};
        for (let [key, value] of Object.entries(obj)) {
            // For basic data, copy it over to the JSON
            if (typeof value === 'string' || typeof value === 'number' ||
                typeof value === 'boolean' || value === null)
                dataset[key] = obj[key]

            // Special handling for _actor and target
            else if (key === '_actor' || key === 'target') {
                if (value instanceof game.sagamachine.SagaMachineActor) dataset[key] = value;
                else dataset[key] = token_actor(value);
            }

            // Special handling for effects
            else if (key === 'effects') dataset[key] = value;

            // The dice or cards
            else if (key === 'draws' || key === 'stress_check') dataset[key] = value;
        }

        // Cards from before there was a choice of mechanic
        if (!obj.mechanic) Object.assign(dataset, { mechanic: DiceMechanic.id, ...DiceMechanic.read_old_card(obj) });

        return new Test(dataset);
    }
}

/**
 * Show a test dialog for the test provided in the dataset
 *
 * @param dataset - Dataset with test parameters
 * @param callback - Optional callback to be executed when test is resolved, passes Test object as parameter
 * @return {Promise<void>}
 */
export async function test_dialog(dataset, callback=null) {
    const actor = token_actor(dataset);
    const score_options = actor.type === 'vehicle' ? VEHICLE_SCORE_OPTIONS : SCORE_OPTIONS;

    const dialog_content = await foundry.applications.handlebars.renderTemplate(
        `${saga_machine_path()}/templates/apps/test-dialog.html`,
        {skills: actor.items.filter(i => i.type === 'skill').sort((a, b) => a.name > b.name ? 1 : -1), STAT_OPTIONS: STAT_OPTIONS, SCORE_OPTIONS: score_options, ...dataset});

    await open_dialog({
        title: "Make Test",
        content: dialog_content,
        label: "Make Test",
        render: form => {
            const { stat, score, skill, tn, modifiers, properties } = form.elements;

            // Initialize the modifiers (tag) widget
            const modifier_tagify = new Tagify(modifiers, {
                duplicates: true,
                transformTag: tag_data => {
                    tag_data.style = ModifierSet.color(tag_data.value);
                    if (isNaN(parseInt(tag_data.value.split(" ").at(-1))))
                        tag_data.value = tag_data.value.replaceAll('+', '⊕').replaceAll('-', '⊖');
                }
            });
            const initial_tags = foundry.utils.deepClone(modifier_tagify.value);
            modifier_tagify.addTags(actor.modifiers(dataset).map(m => m.tag())); // Add modifiers from consequences

            // Tagify the properties
            new Tagify(properties, {
                duplicates: true,
                transformTag: tag_data => {
                    tag_data.style = ModifierSet.GRAY;
                }
            });

            // Redo modifiers when the stat, score, TN or properties is changed
            const redo_modifiers = () => {
                // Get the new test parameters
                const modified_dataset = JSON.parse(JSON.stringify(dataset)); // Clone the dataset because deepCopy isn't working
                for (const field of [stat, score, skill, tn]) modified_dataset[field.name] = field.value;

                // Parse Tagify JSON and put it in the expected format
                modified_dataset.properties = JSON.parse(properties.value || "[]").map(p => p.value).join(',');

                // Get the new modifiers and set the tag widget
                modifier_tagify.removeAllTags();
                modifier_tagify.addTags(initial_tags);
                modifier_tagify.addTags(actor.modifiers(modified_dataset).map(m => m.tag()));
            };
            for (const field of [stat, score, skill, tn, properties]) field.addEventListener('change', redo_modifiers);
        },
        submit: async form => {
            // Wait for the modifier widget to add what was typed, which it does shortly after losing focus
            await new Promise(resolve => setTimeout(resolve, 200));

            // Gather form data
            const { stat, score, skill, tn, modifiers, effects } = form.elements;
            const { boons, banes, modifier, tags, stress_boons } = ModifierSet.total_modifiers(
                ModifierSet.list_from_string(modifiers.value)
            );

            // Create and evaluate the test
            const test = new Test({
                actor: actor,
                stat: stat.value || score.value,
                skill: skill.value || null,
                boons: boons || 0,
                banes: banes || 0,
                modifier: modifier || 0,
                stress_boons: stress_boons || 0,
                tags: tags,
                tn: tn.value || null,
                effects: effects.value || null
            });
            try { await test.evaluate(); }
            catch (e) { return ui.notifications.error(e.message ?? e, { console: true }); }

            // Apply any immediate test effects
            await test.apply_effects(dataset);

            // Send the message to chat
            const whisper = !!dataset['whisper'];
            await test.to_chat({whisper: whisper});

            // Make the callback, if provided
            if (callback) await callback(test);
        }
    });
}
