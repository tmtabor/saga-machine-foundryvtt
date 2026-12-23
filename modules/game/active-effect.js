/** Short names for each stat, as used by variables in effects */
const STAT_VARIABLES = {
    str: 'strength', dex: 'dexterity', spd: 'speed', end: 'endurance',
    int: 'intelligence', per: 'perception', chr: 'charisma', det: 'determination'
};

/**
 * Extends the base ActiveEffect class to support the variables used in Saga Machine effects
 *
 * @extends {ActiveEffect}
 */
export class SagaMachineActiveEffect extends ActiveEffect {
    /**
     * Add @rank, for effects on an item, and the short name of each stat, such as @det
     *
     * Foundry only substitutes the values. The math is done by ModifierSet.parse().
     *
     * @inheritdoc
     * @override
     */
    getReplacementData(baseData) {
        const data = { ...super.getReplacementData(baseData) };
        for (const [variable, stat] of Object.entries(STAT_VARIABLES)) {
            const value = data.stats?.[stat]?.value;
            if (value !== undefined) data[variable] = value;
        }
        if (this.parent?.documentName === 'Item') data.rank = this.parent.system.rank;
        return data;
    }
}
