/**
 * The rules of Saga Machine Unified and Shadows Over Sol 2e for turning dice or cards into a result
 *
 * These are only math, so that they can be tested without Foundry. Don't import anything from outside this folder.
 */

/**
 * One die or card
 *
 * @typedef {object} Draw
 * @property {'die'|'flush-die'|'card'} kind
 * @property {string} rank - A, 2-10, J, Q, K or joker. For dice, the number.
 * @property {string|null} suit - clubs, diamonds, hearts, spades or null
 * @property {number} value - The number it is worth
 * @property {string} label - For display, such as Q♠
 * @property {boolean} stress - Represents a Stress boon
 * @property {boolean} discarded - Not used in the result
 */

/**
 * What the rules make of some draws
 *
 * @typedef {object} Resolution
 * @property {Draw[]} draws - Copies, with "discarded" set
 * @property {number} randomizer - The result of the dice or cards alone
 * @property {string|null} combo - Such as Pairs!
 * @property {boolean} joker - A joker was used
 */

/** The tag for a pair */
export const PAIRS = 'Pairs!';

/**
 * Boons and banes cancel each other out
 *
 * @param {number} boons
 * @param {number} banes
 * @return {number} - Negative if there are more banes
 */
export function net_boons(boons, banes) {
    return boons - banes;
}

/**
 * Whether a draw is a joker
 *
 * @param {Draw} draw
 * @return {boolean}
 */
const is_joker = draw => draw.rank === 'joker';

/**
 * Find the pair worth the most. Only matching ranks are a pair: a 4 and a jack are both worth 4, but don't match.
 *
 * @param {Draw[]} draws
 * @return {Draw[]|null}
 */
function best_pair(draws) {
    let best = null;
    for (const [i, draw] of draws.entries()) {
        const match = !is_joker(draw) && draws.slice(i + 1).find(other => other.rank === draw.rank);
        if (match && (!best || draw.value > best[0].value)) best = [draw, match];
    }
    return best;
}

/**
 * Choose which dice or cards to use. Net boons use the highest, or a pair if that is better. Net banes use the lowest.
 *
 * A joker is worth 0, so boons avoid it and banes don't.
 *
 * @param {Draw[]} draws
 * @param {number} net - Boons minus banes
 * @return {Resolution}
 */
export function resolve_unified(draws, net) {
    let used = [draws.reduce((best, draw) => (net < 0 ? draw.value < best.value : draw.value > best.value) ? draw : best)];
    let combo = null;

    const pair = net > 0 ? best_pair(draws) : null;
    if (pair && pair[0].value * 2 > used[0].value) {
        used = pair;
        combo = PAIRS;
    }

    return {
        draws: draws.map(draw => ({ ...draw, discarded: !used.includes(draw) })),
        randomizer: used.reduce((sum, draw) => sum + draw.value, 0),
        combo,
        joker: used.some(is_joker)
    };
}

/**
 * What a skill does to a test: it adds its rank, or the stat is halved if the character doesn't have it
 *
 * @param {number} stat
 * @param {number} rank
 * @param {boolean} has_skill - Whether the test calls for a skill
 * @return {{stat: number, skill: number, boons: number, banes: number}}
 */
export function skill_adds(stat, rank, has_skill) {
    return { stat: has_skill && !rank ? Math.floor(stat / 2) : stat, skill: has_skill ? rank : 0, boons: 0, banes: 0 };
}

/**
 * Whether a test succeeded, and by how much
 *
 * @param {object} test
 * @param {number} test.total
 * @param {number|null} test.tn
 * @param {number} test.net - Boons minus banes
 * @param {Draw[]} test.draws
 * @param {boolean} [test.joker] - A joker was used
 * @return {{success: boolean|null, critical: boolean|null, margin: number|null}} - All null if there is no TN, except
 *     that using a joker is always a critical failure
 */
export function outcome_unified({ total, tn, net, draws, joker = false }) {
    if (!tn) return joker ? { success: false, critical: true, margin: null } : { success: null, critical: null, margin: null };

    const margin = Math.abs(total - tn);
    const success = total >= tn;
    const double_ones = net < 0 && draws.filter(draw => draw.value === 1).length >= 2;
    if (joker || double_ones) return { success: false, critical: true, margin: success ? 0 : margin };
    return { success, critical: margin >= tn || total <= tn / 2, margin };
}

/**
 * Whether a character panics, from the draws that represent Stress boons
 *
 * @param {Draw[]} draws
 * @param {number} stressed - The character's Stressed value
 * @return {boolean}
 */
export function panics(draws, stressed) {
    return stressed > 0 && draws.some(draw => draw.stress && draw.value <= stressed);
}
