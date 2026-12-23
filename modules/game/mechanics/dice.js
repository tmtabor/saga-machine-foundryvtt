import { ActionMechanic } from "./mechanic.js";
import { outcome_unified, resolve_unified, skill_adds } from "./rules/unified.js";
import { system_setting } from "../../system/utils.js";

/**
 * Turn one of the results of a Foundry roll into a draw
 *
 * @param {{result: number, discarded: boolean|undefined}} die
 * @return {Draw}
 */
const to_draw = die => ({ kind: 'die', rank: String(die.result), suit: null, value: die.result, label: String(die.result),
    stress: false, discarded: !!die.discarded });

/**
 * Dice, as in Saga Machine Unified and Shadows Over Sol 2e. The only code that uses Foundry's rolls.
 */
export class DiceMechanic extends ActionMechanic {
    /** @override */
    static id = 'dice';

    /** @override */
    static label = 'Dice (Unified / SoS 2e)';

    /** @override */
    async draw(test) {
        test.results = await new Roll(DiceMechanic.syntax(test.net_boons())).evaluate();
        return this.mark_stress(test, test.results.dice[0].results.map(to_draw));
    }

    /**
     * What to roll. Net boons keep the highest die, and net banes the lowest.
     *
     * @param {number} net - Boons minus banes
     * @return {string}
     */
    static syntax(net) {
        if (!net) return '1d10';
        return `${Math.abs(net) + 1}d10${net > 0 ? 'kh1' : 'kl1'}`;
    }

    /**
     * The last dice represent any Stress boons. If banes cancel some boons, one of the dice left still does.
     *
     * @param {Test} test
     * @param {Draw[]} draws
     * @return {Draw[]}
     */
    mark_stress(test, draws) {
        if (system_setting('stress', false))
            for (const draw of test.stress_boons ? draws.slice(-test.stress_boons) : []) draw.stress = true;
        return draws;
    }

    /** @override */
    resolve(test, draws) {
        const resolution = resolve_unified(draws, test.net_boons());

        // Foundry also shows the roll, and doesn't know about pairs
        if (test.results) {
            test.results._total = resolution.randomizer;
            test.results.dice[0].results.forEach((die, i) => {
                die.discarded = resolution.draws[i].discarded;
                die.active = !die.discarded;
            });
        }
        return resolution;
    }

    /** @override */
    skill_effect(test, stat, rank) { return skill_adds(stat, rank, !!test.skill); }

    /** @override */
    outcome(test) {
        return outcome_unified({ total: test.total, tn: test.tn, net: test.net_boons(), draws: test.draws });
    }

    /** @override */
    luck_options() {
        return [{ id: 'push', name: 'Push Your Luck', icon: 'fas fa-dice', run: (test, card) => this.push(test, card) }];
    }

    /**
     * Spend one Luck to roll again with another boon
     *
     * @param {Test} test
     * @param {HTMLElement} card
     * @return {Promise<void>}
     */
    async push(test, card) {
        // Add additional boon, mark luck tag and re-evaluate
        test.boons++;
        if (system_setting('stress', false)) test.stress_boons++;
        test.use_luck = true;
        await test.evaluate();

        // Decrement luck
        test.actor.update({ 'system.scores.luck.value': test.actor.system.scores.luck.value - 1 });

        // Apply any immediate test consequences, and display the new chat card
        await test.apply_effects();
        await test.to_chat({ whisper: card.classList.contains('whisper'), rolls: this.rolls(test) });
    }

    /** @override */
    formula(test) { return DiceMechanic.syntax(test.net_boons()); }

    /** @override */
    draws_html(test) {
        const use_stress = system_setting('stress', false);
        return test.draws.map(({ label, value, discarded, stress }) => {
            const classes = ['roll', 'die', 'd10', discarded && 'discarded', use_stress && stress && 'stress',
                use_stress && value <= test.stressed && 'panic'];
            return `<li class="${classes.filter(Boolean).join(' ')}">${label}</li>`;
        }).join('');
    }

    /** @override */
    rolls(test) { return test.results ? [test.results] : []; }

    /**
     * Read the dice of a chat card from before 0.9.0, which saved a Foundry roll instead
     *
     * @param {object} json - The saved test
     * @return {{draws: Draw[], randomizer: number, combo: string|null}}
     */
    static read_old_card({ results, stress_boons, use_pair }) {
        const draws = results._terms.map(to_draw);
        for (const draw of stress_boons ? draws.slice(-stress_boons) : []) draw.stress = true;
        return { draws, randomizer: results._total, combo: use_pair ? 'Pairs!' : null };
    }
}
