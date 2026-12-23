import { ActionMechanic } from "./mechanic.js";
import { outcome_unified, resolve_unified, skill_adds } from "./rules/unified.js";
import { system_setting } from "../../system/utils.js";

/**
 * What dice and cards have in common in Saga Machine Unified and Shadows Over Sol 2e
 */
export class UnifiedMechanic extends ActionMechanic {
    /** @override */
    resolve(test, draws) { return resolve_unified(draws, test.net_boons()); }

    /** @override */
    skill_effect(test, stat, rank) { return skill_adds(stat, rank, !!test.skill); }

    /** @override */
    outcome(test) {
        return outcome_unified({ total: test.total, tn: test.tn, net: test.net_boons(), draws: test.draws, joker: test.joker });
    }

    /**
     * The last dice or cards represent any Stress boons. If banes cancel some boons, one of those left still does.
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
}
