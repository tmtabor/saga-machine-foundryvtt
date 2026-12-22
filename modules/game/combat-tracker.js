/**
 * Combat tracker with support for marking turns complete
 *
 * @inheritDoc
 */
export class SagaMachineCombatTracker extends foundry.applications.sidebar.tabs.CombatTracker {
    /**
     * Add options for marking a combatant's turn complete or incomplete
     *
     * @inheritDoc
     * @override
     * @return {ContextMenuEntry[]}
     */
    _getEntryContextOptions() {
        const get_combatant = li => this.viewed?.combatants.get(li.dataset.combatantId);
        const can_mark = (li, complete) => {
            const combatant = get_combatant(li);
            return !!this.viewed?.started && !!combatant?.isOwner && combatant.turn_complete !== complete;
        };

        return [
            {
                label: 'Mark Turn Complete',
                icon: 'fa-solid fa-check',
                visible: li => can_mark(li, true),
                onClick: (event, li) => get_combatant(li)?.set_turn_complete(true)
            },
            {
                label: 'Mark Turn Incomplete',
                icon: 'fa-solid fa-rotate-left',
                visible: li => can_mark(li, false),
                onClick: (event, li) => get_combatant(li)?.set_turn_complete(false)
            },
            ...super._getEntryContextOptions()
        ];
    }

    /**
     * @inheritDoc
     * @override
     */
    async _onRender(context, options) {
        await super._onRender(context, options);
        for (const row of this.element.querySelectorAll('.combatant'))
            this.show_turn_complete(row, this.viewed?.combatants.get(row.dataset.combatantId));
    }

    /**
     * Update whether the combatant's row is displayed as having completed its turn
     *
     * @param {HTMLElement} row
     * @param {SagaMachineCombatant|undefined} combatant
     */
    show_turn_complete(row, combatant) {
        const complete = !!combatant?.turn_complete;
        row.classList.toggle('turn-complete', complete);

        // Rows are reused if only other parts of the tracker were rendered, so clear any existing icon
        row.querySelector('.turn-complete-icon')?.remove();
        if (!complete) return;

        const icon = document.createElement('i');
        icon.className = 'turn-complete-icon fa-solid fa-circle-check';
        icon.dataset.tooltip = 'Turn complete';
        icon.setAttribute('aria-label', 'Turn complete');
        row.querySelector('.token-name .name')?.prepend(icon);
    }
}
