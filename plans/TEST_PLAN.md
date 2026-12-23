# Test Suite Plan

Build an automated test suite for `saga-machine-foundryvtt` that catches two kinds of regression:

1. Our own changes breaking existing Saga Machine behavior.
2. A new Foundry version changing something the system relies on.

Nothing here has been implemented yet. Each ticket below can be handed to a separate agent, along with everything above the "Tickets" heading.

## Decisions

- **All tests run on the local machine.** There are no GitHub Actions or other hosted runs.
- **`sos2e-foundryvtt` is out of scope**, and so is `sos2e-core`.
- **Upgrade tests use a small made-up world.** No real campaign data goes in the repo, which is public.
- **Browser tests use a real Foundry server.** A simulated Foundry would keep passing after the real one changed.
- **Playwright runs the browser tests**, as a development-only dependency.
- **No screenshot comparisons for now.** They fail over harmless differences.

## Where we are now

- `npm test` runs `tests/modifiers.test.mjs` and `tests/utils.test.mjs`. They cover modifier maths and skill-name parsing only.
- Damage, tests, combat, consequences, sheets and chat have no permanent tests. They have been checked with throwaway browser scripts, which depend on fixed delays and a shared world. Reuse the ideas from those scripts, not the code.

## The three layers

| Layer | Command | Needs Foundry | Catches |
|---|---|---|---|
| 1. Rules | `npm test` | No | Wrong maths or rules |
| 2. Foundry contract | `npm run test:foundry` | Yes | Missing or changed Foundry features, new deprecation warnings |
| 3. Behavior | `npm run test:e2e` | Yes | Features that are broken for a GM or player |

`npm run test:all` runs all three in that order.

| When | Run |
|---|---|
| While working on a change | `npm test`, plus the browser file for that area |
| Before merging into `main` | `npm run test:all` |
| When a Foundry version is released | `npm run test:all` against the old and new versions |

## Layout

```
playwright.config.mjs
tests/
  *.test.mjs           Layer 1 (existing location)
  foundry/             Layer 2
    contract.spec.mjs
    deprecations.json
  e2e/                 Layer 3, one file per area
  support/             Server start and stop, login, dice, factories, waiting
  fixtures/            Made-up older world
```

`npm test` must run only `tests/*.test.mjs`, so it never tries to run the browser files.

## Test environment

### Separate data folder

Each run creates a temporary Foundry data folder, passes it with `--dataPath`, and deletes it at the end. It contains:

- A **copy** of the built system. Do not link to the repo, because Foundry writes to the files in `packs/` when it opens them.
- A new, empty world. The support code adds the users: a GM, an Assistant and two players.
- A copy of the local `license.json`. It must never be committed, printed or included in test reports.

The suite must never read or write the worlds, systems or modules in the normal Foundry data folder. The license file is the only thing it reads there.

Foundry's license allows several local copies as long as only the license owner can access them, so the test server must not be reachable from other machines. If the license check fails, stop with a clear message and never work around it.

### Choosing the Foundry version

| Variable | Meaning | Default |
|---|---|---|
| `FOUNDRY_APP` | The Foundry app folder that contains `main.js` | The copy in `~/Downloads` |
| `FOUNDRY_LICENSE` | The `license.json` to copy | The normal Foundry config folder |

Print the Foundry version at the start of every run. `system.json` has a `maximum` of 14, which would stop a v15 server from loading the system. When testing a newer version, raise it in the temporary copy only.

### Build check

Browser tests load `dist/`, because that is what users get. Before they start, build into a temporary folder and compare it with the committed `dist/`. Stop with "run `npm run build`" if they differ.

## Reliability rules

1. **No fixed delays.** Wait for the actual change, such as a document updating or a window opening. To check that something does *not* happen, wait for a later event that proves processing has finished.
2. **Fixed dice.** Tests set the dice results through Foundry's random number source, so the system's own roll code still runs.
3. **Independent tests.** Each test creates its own data and removes it, so tests pass alone and in any order.
4. **No automatic retries.** A test that only sometimes passes is a bug to fix.
5. **Real clicks for user actions.** Code may set up data, but the action being tested goes through the page.
6. **Any unexpected console error fails the test.**
7. **Each test is proven.** Break the feature on purpose, confirm that the test fails, then restore it.
8. **Expected values come from the rules**, not from copying whatever the code returns.
9. **Failures are easy to diagnose.** Keep a screenshot, a Playwright trace and the server log for each failure, outside git.

Start with one browser worker. Foundry allows one login per user at a time, so any later parallel workers each need their own server, port and data folder.

## Coverage

### Layer 1: rules

| Area | Cases |
|---|---|
| Modifiers | Already covered. Add any gaps found in `ModifierSet` |
| Tests | Success, failure, margin, criticals, boons and banes, target numbers, opposed defenses |
| Damage | Armor, piercing, resistance, vulnerability, immunity, damage types, which wound results |
| Scores | Health, Defense, Willpower, Move and Luck from known stat blocks |
| Initiative | Group sorting, Fast and Slow turns, ties, reordering |
| Containers | Loads, nesting, encumbrance |

Move a calculation into a plain function only when it cannot be tested otherwise. Everything else that needs Foundry belongs in layer 3.

### Layer 2: Foundry contract

- **Classes we extend:** Actor, Item, ActiveEffect, Combat, Combatant, the combat tracker, and the V1 actor and item sheets.
- **Methods we override:** each still exists on the parent class. This includes private ones such as `_sortCombatants`, `_onRender`, `_attachFrameListeners` and `_getEntryContextOptions`.
- **Hooks we listen to:** each still fires, with the arguments we use, when its action is performed.
- **Page elements we attach to:** the combat tracker, chat messages, chat menu, token status menu and hotbar.
- **Data models:** a document of every type in `template.json` can be created, and keeps its data after a reload.
- **Active effects:** changes apply in the expected order, and `@rank` and the stat variables resolve.
- **Deprecation warnings:** compared with `deprecations.json`, which lists each known warning, where it comes from and when Foundry removes it. A new warning fails. A listed warning that no longer appears is reported so it can be removed.

### Layer 3: behavior

| File | Cases |
|---|---|
| `startup` | World loads with no errors; settings and sheets are registered |
| `actor-sheets` | Character, stash and vehicle: open, edit, save, reload; score clicks; Luck; custom mode |
| `item-sheets` | All eight item types: open, edit, save, reload; tags; actions; modifiers |
| `rolls` | Test dialog, chat card, boons and banes, spending Luck, editing a test, macros and the hotbar |
| `damage` | Applying from chat; armor; wounds; Grave Wounds; dying; hits at the same moment; stash warning |
| `consequences` | Add and remove from the token menu, sheet, drag and damage; subject prompts; one copy of each; actor, then world, then compendium, then blank lookup |
| `trait-effects` | Rank changes; stat variables; natural armor; Bulky; halving and doubling |
| `combat` | Start, turns and rounds; Fast and Slow; defenses card; marks; drag order; actorless combatants; pop-out tracker |
| `items` | Containers, drag and drop, encumbrance, equipping |
| `multi-user` | GM and player permissions; the same user in two tabs; prompts only in the acting tab; unlinked tokens |
| `compendiums` | Every entry in all five packs loads and opens; every image exists |
| `upgrade` | The made-up older world opens; its scores, consequences, containers and combat are correct |

## Known Foundry removals

| Removed in | What we use | Work |
|---|---|---|
| v15 | Global `getTemplate` (`modules/system/utils.js`) and `renderTemplate` (`modules/game/tests.js`) | Small. Use `foundry.applications.handlebars` instead |
| v16 | The V1 window framework: every actor and item sheet, and every `new Dialog` | Large |
| v16 | `template.json`, which defines every field of our actors and items | Large |

These are covered by [V15_READINESS.md](V15_READINESS.md), not this plan. Ticket 5 records them in `deprecations.json`. The layer 3 sheet tests should be in place before the V1 migration starts, so select elements by visible label or a stable attribute, not by V1 window classes.

## Testing a new Foundry version

1. Download the new version to its own folder. Keep the old one.
2. Run `npm run test:all` with the old version. It must pass.
3. Run it again with `FOUNDRY_APP` set to the new version.
4. Anything that fails only in step 3 is caused by the Foundry change. Look at layer 2 failures first, because they often explain the layer 3 ones.
5. Fix the failures, run both versions again, then update `verified` and `maximum` in `system.json`.

## Context for every ticket

- Repo: `/Users/tmtabor/PycharmProjects/saga-machine-foundryvtt`, a Foundry VTT v14 game system in plain JavaScript. The reliability rules above are mandatory.
- Foundry app: `~/Downloads/Foundry Virtual Tabletop.app/Contents/Resources/app` (`node main.js`). Its source is in `client/` and `common/`.
- Foundry loads the committed `dist/`, not `modules/`. After changing `modules/`, run `npm run build`, delete `.parcel-cache`, and commit `dist/`.
- Everything runs locally. `sos2e` is out of scope. Never touch the normal Foundry data folder, except to read `license.json`. Never commit or print the license.
- Work on one branch, `test-suite`, with one commit or more per ticket. Do not push or merge.
- If a test finds a system bug, report it and stop. Do not change system code or weaken the test without approval.
- **Standard finish line for tickets 7 to 19:** every listed case is tested, each test was seen to fail when its feature was broken on purpose, the new file passes three times in a row, and `npm test` passes.

## Tickets

### A. Foundation

#### 1. Start and stop a separate Foundry
- **Build:** `tests/support/server.mjs`. Create a temporary data folder, copy in the system and `license.json`, write a minimal world, start Foundry with `--dataPath` on a free port, wait until `/join` responds, then stop it and delete the folder.
- **Settings:** `FOUNDRY_APP` and `FOUNDRY_LICENSE`. For a newer Foundry, raise `maximum` in the copied `system.json` only.
- **Watch for:** copy `packs/`, never link it, because Foundry writes to it. The server must not be reachable from other machines; check how Foundry can be limited to this one. If the license is refused, stop and report it.
- **Done when:** ten starts and stops leave no process or folder behind, including after an error or Ctrl+C, and the normal data folder is unchanged.

#### 2. Playwright and login
- **Needs:** 1.
- **Build:** the Playwright dev dependency, `playwright.config.mjs` (one worker, no retries, trace and screenshot on failure), users (GM, Assistant, two players), a login helper, and `npm run test:e2e`. Limit `npm test` to `tests/*.test.mjs`. Ignore reports in git.
- **Also:** any unexpected console error fails the test. Known deprecations are allowed temporarily until ticket 5.
- **First test:** `tests/e2e/startup.spec.mjs`. The world loads as GM and player, with sheets and settings registered (`modules/init.js`).
- **Done when:** it passes ten times in a row, and a deliberate console error fails it.

#### 3. Fixed dice, factories and waiting
- **Needs:** 2.
- **Build:** helpers in `tests/support/` to set the next d10 results through Foundry's random source, create actors and items, remove them afterwards, and wait for a document, window or chat card.
- **Watch for:** `random_member()` in `modules/system/utils.js` uses `Math.random`, so wound descriptions need their own control.
- **First test:** a player rolls from the sheet with set dice, and the chat card shows the exact total and outcome.
- **Done when:** it passes ten times in a row with no fixed delays.

#### 4. Build check
- **Needs:** 2.
- **Build:** before browser tests, build into a temporary folder, compare with `dist/`, and stop with "run `npm run build`" if they differ. Add `npm run test:all`.
- **Done when:** two builds of the same code match, and an unbuilt change to `modules/` is caught. If builds are not repeatable, propose another check.

### B. Foundry contract

#### 5. Classes, methods and deprecations
- **Needs:** 3.
- **Build:** `tests/foundry/contract.spec.mjs`, `deprecations.json` and `npm run test:foundry`. Check each class we extend, and each parent method we override, in `modules/actor`, `modules/item` and `modules/game`.
- **Deprecations:** open every sheet and dialog and compare warnings with the list. New ones fail; missing ones are reported. Record `getTemplate` and `renderTemplate` (v15), and V1 windows and `template.json` (v16). The `template.json` warning comes from the server, not the browser.
- **Done when:** removing any one class or method fails with its name, and ticket 2's temporary allowance is gone.

#### 6. Hooks, page elements and data
- **Needs:** 5.
- **Test:** each hook in `modules/init.js` fires with the arguments we use; the tracker, chat, token menu and hotbar elements we attach to exist; every type in `template.json` survives a reload; `@rank` and stat variables resolve in effects.
- **Done when:** every registered hook is covered, and a renamed hook fails with its name.

### C. Behavior tests, in `tests/e2e/`

Each needs 1 to 6.

#### 7. `consequences`: adding and removing
- **Code:** `modules/game/consequences.js`, `modules/system/hooks.js`.
- **Test:** token menu, sheet, drag and damage each give one item and one status; removing either removes both; subject prompts for Fear, Desire, Fixation and wounds.

#### 8. `consequences`: lookup
- **Code:** `find_consequence()` in `modules/game/consequences.js`.
- **Test:** the actor's copy wins, then the world, then compendiums, then a blank one. An uncustomized world copy is skipped. No world items are created.

#### 9. `damage`
- **Code:** `apply_damage()` and `apply_hit()` in `modules/actor/actor.js`, `modules/game/damage.js`, `modules/system/chat.js`.
- **Test:** applying from chat; armor and pierce; immunity, resistance and vulnerability; wounds, Grave Wounds and dying; hits at the same moment; the warning for stashes.

#### 10. `trait-effects`
- **Code:** `modules/game/modifiers.js`, `modules/game/active-effect.js`. Rules and expected numbers: `plans/BUG_FIXES.md`.
- **Test:** rank changes, stat variables, natural armor, Bulky, Luck, Prone halving, and separate doublings multiplying.

#### 11. `combat`: turns and rounds
- **Code:** `modules/game/combat.js`. Design: `plans/COMBAT_UPDATES.md`.
- **Test:** starting, next turn and next round; Fast and Slow, with switchers going to the end of their group; only GMs advance the round; combatants without an actor; the GM-only defenses card.

#### 12. `combat`: tracker
- **Code:** `modules/game/combat-tracker.js`.
- **Test:** turn-complete marks and who may set them; dragging first, middle and last; no dragging between groups; order after a reload; the pop-out tracker.

#### 13. `multi-user`
- **Code:** `mark_session()` in `modules/system/hooks.js`.
- **Test:** one user in two tabs gets one copy and a prompt only in the acting tab; player permissions; unlinked tokens.

#### 14. `rolls`
- **Code:** `modules/game/tests.js`, `modules/system/chat.js`, `modules/system/macros.js`.
- **Test:** the test dialog, boons and banes, pushing luck, Edit Results, skills with several words such as `Alternate Form (Wolf)`, and hotbar macros.

#### 15. `actor-sheets`
- **Code:** `modules/actor/actor-sheet.js`.
- **Test:** character, stash and vehicle open, edit, save and reload; score clicks; Luck; custom mode.
- **Watch for:** V1 windows will be replaced, so select by label or stable attribute, not window classes.

#### 16. `item-sheets`
- **Code:** `modules/item/item-sheet.js`.
- **Test:** all eight item types open, edit, save and reload; property tags; actions; modifiers. The selector rule in 15 applies.

#### 17. `items` and `compendiums`
- **Code:** `modules/item/item.js`, `modules/actor/actor-sheet.js`, `packs/`.
- **Test:** containers, drag in and out, encumbrance adding and removing one Hindered, and equipping. Then every entry in all five packs opens and every image exists.
- **Done when:** the standard finish line is met, and an entry with a missing image is reported by name.

### D. Rules, upgrades and guide

#### 18. Rules tests without Foundry
- **Needs:** nothing, so it can run at any time.
- **First:** add the missing `.js` to the imports at `modules/system/macros.js:3` and `modules/actor/actor.js:7`, then rebuild. This change is approved with the ticket.
- **Build:** tests in `tests/*.test.mjs` for margins, criticals, damage, scores, initiative sorting and container loads. Use small stand-ins only to let files load; anything needing real Foundry behavior stays in section C.
- **Expected values:** from printed rules or stat blocks, not from current output.

#### 19. Older world
- **Needs:** 1 to 6.
- **Build:** a small made-up world in `tests/fixtures/`, made with commit `1095be1` (version 0.6.0). If that will not run on v14, use the oldest commit that will. Record which one.
- **Include:** containers, consequences with subjects, wounds, a vehicle, a stash and an active combat.
- **Test:** `upgrade.spec.mjs` opens a copy in the current version and checks all of it.

#### 20. Guide and final check
- **Needs:** all others.
- **Build:** a "Testing" section in `README.md`: setup, commands, choosing a Foundry version, adding a test and updating `deprecations.json`.
- **Done when:** someone can follow it from a fresh clone, and `npm run test:all` passes three times in a row.

### Order

- 1 to 6 go in order. After that, 7 to 17 and 19 can be done in any order. Do 7 to 13 first if possible, because that is where most past bugs were.
- Agents can work at the same time only in separate worktrees, each with its own Foundry server.

## After this plan

- Every bug fix adds a test that fails without the fix.
- Every new feature adds tests in the matching file.
- Changes merge into `main` only after `npm run test:all` passes.
