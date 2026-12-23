# Guide for AI agents

Saga Machine Unified is a game system for [Foundry Virtual Tabletop](https://foundryvtt.com/) (VTT), written in plain JavaScript with Handlebars templates and jQuery. There is no TypeScript or framework. Its ID is `saga-machine`, and it supports Foundry v14 only. API docs: https://foundryvtt.com/api/v14/

## The essentials

- **Foundry loads `dist/`, not `modules/`.** After changing `modules/`, run `npm run build`, delete `.parcel-cache`, and commit `dist/` with your change.
- **Test every change.** Run `npm test` and the browser tests for the area. Run `npm run test:all` before merging into `main`.
- **Every bug fix needs a test that fails without the fix**, and new features need tests too.
- **Add every change that players, GMs or developers would notice to [CHANGELOG.md](CHANGELOG.md)**, in the same commit. Put it under the unreleased version at the top, as Added, Changed or Fixed, and describe what people will see rather than the code. Leave out tests, plans and internal changes.
- **This repo is public.** Never commit a Foundry license, real campaign data, or text from the rulebooks.
- **Don't touch the normal Foundry data folder**, where people keep their real worlds. The tests make their own.

## Structure

```
system.json                  The manifest, including the list of actor and item types
modules/                     Source code. main.js is the entry point, and init.js registers everything.
  actor/, item/              The document classes (scores, damage, encumbrance, etc.) and their sheets
  game/                      Tests (rolls), damage, consequences, modifiers, active effects and combat
  game/mechanics/            How tests are resolved: with dice or cards. rules/ has the math, without Foundry.
  system/                    Hooks, chat card menu, settings, macros, and what all sheets and dialogs share
  libraries/                 Tagify, minified. Don't edit.
templates/, styles/          Handlebars templates, and CSS. unified.css and sos.css are themes, chosen by a setting.
packs/                       Compendiums, as LevelDB databases
dist/                        Built by Parcel. Committed. Don't edit by hand.
tests/                       Has its own AGENTS.md
plans/                       Designs, decisions and tickets for larger pieces of work
```

Actor types: `character`, `stash`, `vehicle`. An NPC is a `character` with `system.npc` set.
Item types: `skill`, `trait`, `origin`, `path`, `consequence`, `item`, `ambition`, `action`.

## How things work

- **Actions** are stored as plain data in `system.actions` of the item that provides them, not as separate documents. They can also be items of an actor.
- **Consequences and statuses:** a consequence is an item. Each standard one has a matching status (active effect) on the actor. Whichever is added or removed, `hooks.js` and `consequences.js` do the same to the other. One that falls to 0 is deleted. Defeated is only a status.
- **Finding a consequence** (`find_consequence()`) looks at the actor, then the world, then the compendiums, and otherwise makes a blank one. It never creates items in the world.
- **Modifiers** are text in active effects, such as `name=Toughness&percent=50*@rank`, added to `system.modifiers.*`. `ModifierSet.parse()` does the math.
- **Hooks run on every connected client**, including another tab of the same user. Anything done in response must be done once: check `from_this_session()` in `hooks.js`.
- **Changes in quick succession** to the same actor go through `run_in_order()`, so that each sees the results of the last. Damage, encumbrance and status matching depend on this.
- **Data models:** `modules/system/data-models.js` has every field that is saved, explained in `plans/DATA_MODELS.md`. Foundry drops any other, so add new ones there. Calculated values are added to `system` when an actor or item is prepared.
- **Mechanics:** the `mechanic` setting chooses how new tests are resolved. `Test` leaves everything about dice or cards to an `ActionMechanic`, listed in `mechanics/index.js`. Each chat card saves its mechanic and its dice or cards as plain data, so it keeps working after the setting changes.
- **Cards** (`card-pool.js`): each player's character has a deck, hand and discard pile, and all others use the GM's. The active GM creates them. Luck is a copy of the hand's size. Every card drawn goes through the discard pile, which keeps two people from drawing the same one.
- **Containers:** an item inside one has the container's ID in `system.container_id`. A data model can't have a field named `parent`.
- **The canvas may be disabled.** Then there is no `canvas.tokens`, so use `?.`.

## Rules that are easy to get wrong

Get expected values from the printed rules, never from what the code returns. `plans/BUG_FIXES.md` has the evidence for these.

- Always round down.
- Order for scores: add flat modifiers, then apply Toughness, then doublings and halvings. Separate doublings multiply, so two give x4.
- Frail is a flat -4 Health.
- Boons keep the highest die and banes the lowest. With net boons, a pair adds both dice.
- A test is critical if the margin is at least the TN, or the total is half of the TN or less. Double 1s with net banes is a critical failure.
- With cards, pairs need the same rank, not the same value. A used joker is always a critical failure, and may still be replaced by pushing your luck until the hand is refreshed.
- Move is never less than 1. Natural armor counts only when no armor is worn.
- Lucky and Unlucky apply even when a score is in custom mode.
- Only GMs may begin a round, and only GMs see the defenses card.
- Stashes can't be damaged. They are skipped, with a short warning.

## Shared with Shadows Over Sol

`sos2e-foundryvtt` is a separate system that includes this repo as a submodule, with its own ID and settings. So:

- Never hardcode `systems/saga-machine` in code. Use `saga_machine_path()` for paths, `localize_image()` for images from compendiums, and `flag_scope()` for flags.
- Settings are always stored under `saga-machine`. Read them with `system_setting()`.
- Both systems always have the same version number. Don't change a version or publish a release unless asked.
- `init_saga_machine()` and its options are used by the other system.

## Testing

| Command | Checks | Time |
|---|---|---|
| `npm test` | Rules and math, without Foundry | A second |
| `npm run test:foundry` | What the system needs from Foundry, and new deprecation warnings | A few minutes |
| `npm run test:e2e` | Features, in a real browser with a real Foundry server | 10 minutes or more |
| `npm run test:all` | All of the above | |

To run one area: `npm run test:e2e -- damage -g "Pierce"`. Browser tests need a licensed copy of Foundry on this computer. "Testing" in the [README](README.md) explains setup, choosing a Foundry version and updating `deprecations.json`.

- **Prove each new test.** Break the feature on purpose, see the test fail for the right reason, then restore it.
- If a test finds a bug in the system, report it. Don't weaken the test to make it pass.
- Don't edit `tests/` or `modules/` while browser tests are running.
- Read [tests/AGENTS.md](tests/AGENTS.md) before adding or changing a test.

## Conventions

- `snake_case` for our functions, methods and variables. Overridden Foundry methods keep their own names.
- JSDoc on functions, with types. Comments explain why, not what.
- Match the indentation of the file: `actor-sheet.js` uses tabs, and most others use four spaces.
- Imports need the `.js` extension, or Node can't load them for `npm test`.
- Work on a branch. Commit messages say what changed in plain words, such as "Fix Apply Damage when the canvas is disabled".

## Windows

- Every sheet extends `SagaMachineSheet` in `modules/system/sheet.js`, which explains how its template works. Dialogs with one button use `open_dialog()` in `modules/system/dialog.js`.
- A sheet is drawn again after every change. Values for display go in `context.data`, which is a copy, and never on the actor or item.
- Don't use jQuery, or anything in `foundry.appv1`.
- `styles/windows.css` has the basic look of windows, and the themes are written on top of it.

## Upcoming Foundry changes

Nothing that Foundry has marked for removal is still used. `plans/V15_READINESS.md` has what to do when v15 is released.
