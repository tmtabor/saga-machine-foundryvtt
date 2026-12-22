# Combat Updates Plan

Three combat features for the Saga Machine Foundry VTT system. Each task below can be handed to a separate agent, along with the Context section.

## Goals

1. **Defenses card:** group the GM-only "Defenses This Round" chat card by PC/NPC, with bare numbers in table cells.
2. **Turn complete:** right-click a combatant to mark its turn complete or incomplete, with a visual indicator. Everyone is incomplete when a new round begins.
3. **Drag-and-drop:** the GM can reorder combatants within their FAST/NPC/SLOW group, never across groups.

## Decisions

Confirmed by Thorin:

- Start fresh from `main`. Copilot PRs #54, #55 and #56 are reference only.
- Turn marking is manual only. Next Turn does not mark anyone.
- The GM can mark any combatant. Players can mark combatants they own. Everyone who can see the combatant sees the indicator.

Defaults chosen while planning; change them here if they are wrong:

- "NPC" means `combatant.isNPC` (no player owner), which is what the tracker's NPC label already uses. It is not `actor.is_npc()`, which reads the sheet's NPC checkbox.
- The custom order persists between rounds. A combatant that changes group goes to the end of its new group.
- Reordering does not change whose turn it is.
- The Defenses card still includes hidden combatants, since only GMs receive it.

### Updates made during implementation (these override the text below)

- All tasks are on one branch, `combat-updates`, with one commit per task.
- v13 support is dropped: no v13 menu keys and no v13 testing.
- A combatant whose initiative changes always goes to the end of its new group. `_preUpdate` on the combatant saves the new last position. Combatants without a saved position sort first, not last.
- Only GMs can change the round, so only a GM's client runs the new-round tasks and creates the Defenses card. Players can still end turns within a round.
- The actorless combatant bug is fixed.
- Initiative is assigned before combat starts, so the first turn goes to the top of the sorted order.
- If the active combatant switches to a later group, the turn passes to the next in line. During the first turn of a round, the turn always stays at the top of the order.
- The "Begin New Round?" dialog only opens when moving forward a round.
- `@lezer/lr` is pinned in `package.json`, because newer releases break the Parcel build.
- PRs #54, #55 and #56 are already closed.
- Still to do: the `sos2e` submodule update, its manifest minimum of 14, and repeating the checks there.

## Context

### Repos and build

- Work in `tmtabor/saga-machine-foundryvtt`. Source is in `modules/`, styles in `styles/`.
- `tmtabor/sos2e-foundryvtt` includes it as the submodule `saga-machine/` and bundles it into its own `dist/sos2e.js`. The system ID is then `sos2e`, not `saga-machine`.
- `dist/` is committed and is what Foundry loads. Build with `npm install`, then `npm run build` (Parcel).
- There are no automated tests. Verify in Foundry.
- The manifest supports v13 and v14. This plan was checked against v14.367 core source only, so v13 needs a manual check.

### Current code

- `modules/game/combat.js`
  - `INITIATIVE`: FAST = 3, NPC = 2, SLOW = 1.
  - `SagaMachineCombat.start_of_round()`: opens the "Begin New Round?" dialog. Its `new_round` callback tests defenses and then builds the Defenses card.
  - `chase_label(actor, willpower)`: returns the number in a `<span>`, highlighted on a roll of 1, 9 or 10, or a dash if there is no score.
  - `renderCombatTracker` hook: replaces the initiative number with a FAST/NPC/SLOW toggle.
- `modules/system/hooks.js`: `pre_update_combat` calls `start_of_round()` when the round changes.
- `modules/init.js`: registers document classes and hooks.
- `styles/framework.css`: imported by both themes (`unified.css` and `sos.css`), so shared styles go here once.

### Foundry behavior to rely on

- **Flag scopes:** `getFlag`/`setFlag` throw unless the scope is `core`, `world`, the active system ID or an active module ID. A hard-coded `saga-machine` scope breaks under `sos2e`.
- **Player permissions:** players can update `flags` on combatants they own, but not flags on the Combat or on other combatants.
- **Active turn:** when combatants are updated, core re-sorts a copy using `_sortCombatants` and keeps the turn on the same combatant. Put ordering in `_sortCombatants` and this works without extra code.
- **Context menus:** v14 entries use `label`/`visible`/`onClick`. v13 uses `name`/`condition`/`callback`. Supplying both sets works in both, with no v14 deprecation warnings.
- **Re-rendering:** updating a combatant or the round already re-renders the tracker.

### Problems in the Copilot PRs (do not copy)

- #54 and #55 hard-code the `saga-machine` flag scope.
- #55 uses the `getCombatTrackerEntryContext` hook and jQuery `li.data()`. v14 does not call that hook, and it passes plain HTML elements.
- #55 clears flags on other players' combatants from whichever client advanced the round, which fails for players. It also marks turns automatically, which is not wanted.
- #54 stores the order on the Combat and re-sorts in `setupTurns()`, so it has to manage the active turn by hand.
- #56 groups by token disposition and drops combatants that have no token.

## Task 0: Shared groundwork (do first; Tasks 2 and 3 need it)

1. In `modules/system/utils.js`, add `flag_scope()`, returning `game.system.id`.
2. Create `modules/game/combat-tracker.js`:

```js
export class SagaMachineCombatTracker extends foundry.applications.sidebar.tabs.CombatTracker {}
```

3. In the `init` hook in `modules/init.js`, set `CONFIG.ui.combat = SagaMachineCombatTracker;`.

Leave the existing `renderCombatTracker` hook alone; it still fires for subclasses.

**Done when:** the tracker, its popout and the FAST/SLOW toggle work as before, under both system IDs.

## Task 1: Defenses card (independent)

In `new_round` in `modules/game/combat.js`, replace the "Whisper all defenses to GM" block:

- Use one table with a single header row: Name, Defense, Willpower.
- Add a "PCs" group, then an "NPCs" group, each with a heading row spanning all columns. Omit empty groups.
- Split `this.turns` by `c.isNPC`, so each group follows tracker order.
- Cells contain only the `chase_label()` output. Keep its highlights, tooltips and dash.
- Escape names with `Handlebars.escapeExpression(c.name)`.
- Keep the GM whisper. In `framework.css`, center the number columns and style the group rows, scoped to a new class such as `.defenses-table`.

**Done when:**

- A mixed fight shows PCs then NPCs, with no "Defense" or "Willpower" text in the body cells.
- A fight with only PCs or only NPCs shows one group.
- Rolls of 1, 9 and 10 are still highlighted. Vehicles show a dash for Willpower.
- Players do not see the card.

**Nearby bug, out of scope:** `new_round` reads `c.actor.type` and `c.actor.statuses` unguarded, so a combatant without an actor stops the callback before this card is created.

## Task 2: Turn complete (needs Task 0)

**Store the round number, not true/false.** A turn is complete when the combatant's `completed_round` flag equals `combat.round`. A new round then makes everyone incomplete with no reset code, extra writes or permission problems. Going back a round shows that round's marks again, unless they have since been overwritten.

1. On `SagaMachineCombatant`, add:

```js
get turn_complete() {
    return !!this.parent?.started && this.getFlag(flag_scope(), 'completed_round') === this.parent.round;
}

async set_turn_complete(complete) {
    return complete ? this.setFlag(flag_scope(), 'completed_round', this.parent.round)
                    : this.unsetFlag(flag_scope(), 'completed_round');
}
```

2. In the tracker, override `_getEntryContextOptions()`. Call `super`, then add "Mark Turn Complete" and "Mark Turn Incomplete" at the top.
   - Find the combatant with `this.viewed?.combatants.get(li.dataset.combatantId)`.
   - Show an entry only if combat has started, `combatant.isOwner` is true (always true for GMs) and it would change the state.
   - Supply both v13 and v14 keys. Argument order differs: `onClick(event, li)` but `callback(li)`.
3. In the tracker, override `_onRender()`. After `super`, toggle a `turn-complete` class on each `.combatant` and add a check icon with a "Turn complete" tooltip beside the name. Remove any existing icon first, because partial renders can reuse rows.
4. In `framework.css`, dim completed rows and color the check. Keep the look distinct from defeated (strikethrough) and hidden, and keep the active-turn outline visible.

**Done when:**

- The GM can mark anyone. A player can mark only their own combatants and sees no entries for others.
- All clients see a mark without refreshing, and it survives a reload.
- Starting a new round clears every mark, whether the GM or a player advances it, and whether the dialog is answered Yes or No.
- Next Turn changes no marks. Before combat starts, there are no menu entries.

## Task 3: Drag-and-drop reordering (needs Task 0)

**Store the order on each combatant** as a `group_order` flag: `{initiative, index}`. The index counts only while the stored initiative matches the current one, so a combatant that changes group falls to the end of the new group.

1. On `SagaMachineCombat`, override `_sortCombatants(a, b)`:
   - Compare initiative descending, treating null as lowest, as core does.
   - Then compare a valid `group_order.index` ascending. Combatants without a valid index go last.
   - Then compare by ID, as core does. Avoid `Infinity - Infinity`, which gives `NaN`.
2. On `SagaMachineCombat`, add `async reorder_combatant(dragged_id, target_id, after)`:
   - Return unless the user is a GM, the IDs differ, and both initiatives are non-null and equal.
   - Take that group from `this.turns`, move the dragged combatant, and renumber the group from 0.
   - Save with one `updateEmbeddedDocuments('Combatant', updates)` call. Do not set `turn` yourself.
3. In the tracker's `_onRender()`, for GMs only, set `draggable = true` on each row and `draggable = false` on its images, so the row is dragged rather than the picture.
4. In the tracker, override `_attachFrameListeners()`. After `super`, add delegated `dragstart`, `dragover`, `dragleave`, `drop` and `dragend` listeners to `this.element`. This runs once per frame, so listeners do not pile up on re-render.
   - Keep the dragged ID on the instance, because `dataTransfer` data cannot be read during `dragover`. Also call `setData`, which Firefox has needed to start a drag.
   - Call `preventDefault()` in `dragover` only for valid targets in the same group.
   - The pointer being above or below the row's midpoint decides before or after.
   - Clear the drag state and classes on both `drop` and `dragend`.
5. In `framework.css`, style the dragged row and separate insertion lines for above and below.

**Done when:**

- The GM can move a combatant to the first, middle and last place in each group. All clients see the new order, and it survives a reload and a new round.
- Drops on another group are refused. Rows with no initiative cannot be reordered.
- The active combatant stays active after a reorder, including when it is the one dragged, and no turn events fire.
- Switching FAST/SLOW moves a PC to the end of the new group.
- Players cannot drag. Click, double-click, right-click and the row buttons still work, in the sidebar and the popout.

## Order and handoff

- Task 1 can run alongside Task 0. Tasks 2 and 3 follow Task 0. Both edit `combat.js`, `combat-tracker.js` and `framework.css`, so run them one after the other or expect small merge conflicts.
- Use one branch per task. Do not commit `dist/` on task branches; the minified bundle will conflict.

## Integration and release

1. Merge the tasks, run `npm run build` and commit `dist/`.
2. Run every "Done when" check with a GM and a player client on v14, then smoke-test v13.
3. In `sos2e-foundryvtt`, update the `saga-machine` submodule (pinned at `4be9523`), rebuild, and repeat the checks there. This catches flag scope mistakes.
4. With Thorin's approval, bump versions and close PRs #54, #55 and #56 as superseded.
