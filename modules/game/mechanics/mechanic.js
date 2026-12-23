import { system_setting } from "../../system/utils.js";

/**
 * How a test is resolved: with dice or cards, and by which rules. Each way is a subclass of this, listed in index.js.
 *
 * A mechanic keeps no information of its own. Everything about a test is on the Test, which is saved in its chat card.
 */
export class ActionMechanic {
    /**
     * What is saved in the setting, and in every chat card
     *
     * @type {string}
     */
    static id;

    /**
     * The name shown in the setting
     *
     * @type {string}
     */
    static label;

    /**
     * Whether everyone needs a deck and a hand of cards
     *
     * @type {boolean}
     */
    uses_cards = false;

    /** @return {string} */
    get id() { return this.constructor.id; }

    /**
     * Roll the dice or flip the cards
     *
     * @param {Test} test
     * @return {Promise<Draw[]>}
     */
    async draw(test) { throw new Error('Not implemented'); }

    /**
     * Choose which of the dice or cards to use
     *
     * @param {Test} test
     * @param {Draw[]} draws
     * @return {Resolution}
     */
    resolve(test, draws) { throw new Error('Not implemented'); }

    /**
     * What a skill, or not having one, does to the test
     *
     * @param {Test} test
     * @param {number} stat
     * @param {number} rank
     * @return {{stat: number, skill: number, boons: number, banes: number}}
     */
    skill_effect(test, stat, rank) { throw new Error('Not implemented'); }

    /**
     * Whether the test succeeded, once its total is known
     *
     * @param {Test} test
     * @return {{success: boolean|null, critical: boolean|null, margin: number|null}}
     */
    outcome(test) { throw new Error('Not implemented'); }

    /**
     * Do anything that follows from the result, once the test has been evaluated
     *
     * @param {Test} test
     * @return {Promise<void>}
     */
    async after_test(test) {}

    /**
     * What Luck can be spent on once a test has been made, which is offered in the chat card's menu
     *
     * @return {{id: string, name: string, icon: string, run: function(Test, HTMLElement): Promise<void>}[]} - Each is run
     *     with the test and its chat card
     */
    luck_options() { return []; }

    /**
     * How much Luck can be spent on this test
     *
     * @param {Test} test
     * @return {number}
     */
    luck_left(test) { return test.actor.system.scores?.luck?.value ?? 0; }

    /**
     * What to tell the user when there is no Luck left to spend on this test
     *
     * @param {Test} test
     * @return {string}
     */
    no_luck_message(test) { return `The character doesn't have enough ${system_setting('luck_label', 'Luck')}.`; }

    /**
     * What was rolled or flipped, as text for the chat card
     *
     * @param {Test} test
     * @return {string}
     */
    formula(test) { return ''; }

    /**
     * Every die or card, as HTML for the chat card
     *
     * @param {Test} test
     * @return {string}
     */
    draws_html(test) { return ''; }

    /**
     * Rolls for the chat message, which let dice make a sound or be animated
     *
     * @param {Test} test
     * @return {Roll[]}
     */
    rolls(test) { return []; }
}
