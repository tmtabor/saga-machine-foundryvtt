/**
 * Data transfer type that identifies combatants being dragged within the tracker
 *
 * @type {string}
 */
const DRAG_TYPE = 'application/x-saga-machine-combatant';

/**
 * Combat tracker with support for marking turns complete and reordering combatants within their initiative group
 *
 * @inheritDoc
 */
export class SagaMachineCombatTracker extends foundry.applications.sidebar.tabs.CombatTracker {
    /**
     * ID of the combatant being dragged, as data transfer contents can't be read until the drop
     *
     * @type {string|null}
     */
    dragged_id = null;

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
        for (const row of this.element.querySelectorAll('.combatant')) {
            const combatant = this.viewed?.combatants.get(row.dataset.combatantId);
            this.show_turn_complete(row, combatant);

            // Allow GMs to drag rows, but not the images inside, which are draggable by default. Combatants without
            // initiative aren't in a group, so there is nowhere to drop them.
            if (game.user.isGM) {
                row.draggable = typeof combatant?.initiative === 'number';
                row.querySelectorAll('img').forEach(img => img.draggable = false);
            }
        }
    }

    /**
     * @inheritDoc
     * @override
     */
    _attachFrameListeners() {
        super._attachFrameListeners();
        this.element.addEventListener('dragstart', this.on_drag_start.bind(this));
        this.element.addEventListener('dragover', this.on_drag_over.bind(this));
        this.element.addEventListener('dragleave', this.on_drag_leave.bind(this));
        this.element.addEventListener('drop', this.on_drop.bind(this));
        this.element.addEventListener('dragend', this.end_drag.bind(this));
    }

    /**
     * Begin dragging a combatant
     *
     * @param {DragEvent} event
     */
    on_drag_start(event) {
        const row = event.target.closest?.('.combatant');
        if (!row || !game.user.isGM) return;
        this.dragged_id = row.dataset.combatantId;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(DRAG_TYPE, this.dragged_id);
        row.classList.add('dragging');
    }

    /**
     * Show where the combatant would be inserted, if this is a valid place to drop it
     *
     * @param {DragEvent} event
     */
    on_drag_over(event) {
        this.clear_drop_indicator();
        const target = this.drop_target(event);
        if (!target) return;
        event.preventDefault();     // Marks this as a valid place to drop
        event.dataTransfer.dropEffect = 'move';
        target.row.classList.add(target.after ? 'drop-after' : 'drop-before');
    }

    /**
     * Remove the insertion line when the drag leaves the tracker
     *
     * @param {DragEvent} event
     */
    on_drag_leave(event) {
        if (!this.element.contains(event.relatedTarget)) this.clear_drop_indicator();
    }

    /**
     * Move the dragged combatant to where it was dropped
     *
     * @param {DragEvent} event
     * @return {Promise<void>}
     */
    async on_drop(event) {
        const target = this.drop_target(event);
        const dragged_id = this.dragged_id;
        this.end_drag();
        if (!target) return;
        event.preventDefault();
        await this.viewed.reorder_combatant(dragged_id, target.row.dataset.combatantId, target.after);
    }

    /**
     * Clear all drag state
     */
    end_drag() {
        this.dragged_id = null;
        this.clear_drop_indicator();
        this.element.querySelectorAll('.combatant.dragging').forEach(row => row.classList.remove('dragging'));
    }

    /**
     * Remove the insertion line
     */
    clear_drop_indicator() {
        this.element.querySelectorAll('.drop-before, .drop-after').forEach(row =>
            row.classList.remove('drop-before', 'drop-after'));
    }

    /**
     * Get the row under the pointer and whether to insert after it, or null if the combatant can't be dropped there
     *
     * @param {DragEvent} event
     * @return {{row: HTMLElement, after: boolean}|null}
     */
    drop_target(event) {
        if (!this.dragged_id || !event.dataTransfer.types.includes(DRAG_TYPE)) return null;
        const row = event.target.closest?.('.combatant');
        if (!row || !this.viewed?.can_reorder(this.dragged_id, row.dataset.combatantId)) return null;
        const { top, height } = row.getBoundingClientRect();
        return { row, after: event.clientY > top + height / 2 };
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
