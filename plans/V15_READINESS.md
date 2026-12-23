# Foundry v15 and v16 Readiness Plan

Prepare `saga-machine-foundryvtt` for the features Foundry removes in v15 and v16.

Tickets 1 to 13 are done, on the branch `v15-readiness` for version 0.9.0. Ticket 14 waits for v15. `sos2e` has not been updated yet: see the end of ticket 13. Each ticket below can be handed to a separate agent, along with everything above the "Tickets" heading.

## Summary

| Removed in | What we use | Where | Ticket |
|---|---|---|---|
| v15 | Global `getTemplate` and `renderTemplate` | `modules/system/utils.js:110`, `modules/game/tests.js:661` | 1 |
| v15 | `TableResult#text` | `WoundFactory.generate_wound()` in `modules/game/damage.js:294`, when the world has a Grave Wounds table | 1 |
| v16 | V1 dialogs (`new Dialog`) | Six calls, listed in tickets 3 and 4 | 3, 4 |
| v16 | V1 sheets | Every class in `modules/actor/actor-sheet.js` and `modules/item/item-sheet.js`, plus `modules/init.js:47-48` | 5 to 11 |
| v16 | `template.json` | Every field of our 3 actor types and 8 item types | 12, 13 |
| Not announced | Old-format effects in a compendium | `packs/consequences` | 2 |

`system.json` also has a `maximum` of 14, so v15 will not load the system until ticket 14 raises it.

This comes from comparing our code with the deprecations in the v14.367 source. `TableResult#text` was found later, by the test suite, because its warning only appears when a Grave Wound is drawn from a table. No other use of anything marked for removal in v15 was found. Already up to date: chat, tracker and origin menus, the `renderChatMessageHTML` hook, and message visibility options.

### v15 changes to watch

Foundry is still working on "V15 Prototype 1" (checked 2026-12-22), so this list can grow. No release date was found.

- **Dice:** `DiceTerm` and `PoolTerm` are being reorganized. `Test.from_json()` in `modules/game/tests.js` rebuilds saved dice by hand, for Push Your Luck and Edit Results.
- **Sheet themes:** how themes apply to document sheets is changing.
- **PixiJS:** Foundry is moving to its own version of this drawing library. We have no canvas code, so no effect is expected.

## Decisions

- **Convert the sheets first, then replace `template.json`.** Only one large part changes at a time.
- **Keep supporting v14** until the v16 work is finished. Every change here must work in v14.
- **Convert one sheet at a time.** V1 and V2 sheets can run side by side in v14 and v15, so the system stays usable throughout.
- **Keep the current look and behavior.** This is not a redesign.
- **Foundry's V2 title bar is fine.** Options such as "Sheet" move into its menu. The inside of each window stays the same.
- **This is the start of 0.9.0.** List noticeable changes under 0.9.0 in `CHANGELOG.md`. Leave the version number alone until `sos2e` is updated too, since both always match.
- **Tickets 1 to 13 are being done now.** `sos2e` is updated closer to the release of 0.9.0. Ticket 14 waits for v15.
- **No jQuery in converted code.** V2 windows pass plain page elements. No plan to remove jQuery from Foundry was found, so other jQuery code can wait.

## Context for every ticket

- **Repo:** `/Users/tmtabor/PycharmProjects/saga-machine-foundryvtt`, a Foundry VTT game system in plain JavaScript with Handlebars templates.
- **Foundry source:** `~/Downloads/Foundry Virtual Tabletop.app/Contents/Resources/app`, in `client/` and `common/`. Read it instead of relying on memory. The V2 classes are in `client/applications/api/` and `client/applications/sheets/`.
- **Building:** Foundry loads the committed `dist/`, not `modules/`. After changing `modules/`, run `npm run build`, delete `.parcel-cache`, and commit `dist/`.
- **Testing:** the browser tests named below, such as `rolls`, are the layer 3 files in [TEST_PLAN.md](TEST_PLAN.md). If a ticket needs one that does not exist yet, stop and say so.
- **Test data:** use a separate Foundry data folder, or a copy of a world. Never change the user's own worlds or installed systems.
- **`sos2e`:** `tmtabor/sos2e-foundryvtt` includes this repo as a submodule, uses our code and templates, and links its `template.json` to ours. Do not change it in these tickets, but list anything it will need in the commit message.
- **Git:** work on a branch called `v15-readiness`, with at least one commit per ticket. Do not push or merge.

### Rules for converted windows

1. Use `foundry.applications.api.DialogV2` for dialogs. Use `HandlebarsApplicationMixin` with `ActorSheetV2` or `ItemSheetV2` for sheets.
2. Do not change document data while preparing a sheet. V1 `getData()` gives our code a copy, and we write display values into `context.data.system`. V2 gives us the live document, so put display values in the context instead.
3. Keep existing CSS class names where possible. The styles are in `styles/unified.css` and `styles/sos.css`. Check both, in light and dark themes.
4. Keep each window's ID format, such as `saga-machine-actor-<uuid>`, so a linked token and its actor don't clash.
5. Read-only and limited viewers must see the same things as before, and must not be able to edit.
6. Compare the old and new windows side by side before removing the old one.

### Every ticket is done when

- Its own conditions are met.
- `npm test` and the browser tests for its area pass, with no new console errors.
- Its warnings no longer appear, and its lines are removed from `tests/foundry/deprecations.json` if that file exists.

## Tickets

### 1. Replace what v15 removes

**Needs:** nothing. Can be done now.

- In `load_template_partials()` in `modules/system/utils.js`, use `foundry.applications.handlebars.getTemplate`.
- In `test_dialog()` in `modules/game/tests.js`, use `foundry.applications.handlebars.renderTemplate`.
- In `WoundFactory.generate_wound()` in `modules/game/damage.js`, replace `.text` on the drawn result. In v14 it returns `description` for a text result and `name` for any other type, so use the same two fields: `result.type === 'text' ? result.description : result.name`. Both already exist in v14.

**Done when:** every sheet type and the test dialog open without a warning about either global, the character sheet's header, sidebar and inventory still appear, and a Grave Wound drawn from a table has the same descriptor and description as before, without a warning. The `damage` tests and "opening every window" in `tests/foundry/contract.spec.mjs` cover the table.

### 2. Update the compendiums

**Needs:** `compendiums` and `consequences` tests.

The compendiums that have content were last saved in Foundry v12. In `packs/consequences`, six effects hold 27 changes in the old format, with a numeric `mode` under `changes`. Foundry now uses a text `type` under `system.changes`. It converts them on loading, but that code is marked deprecated.

- Work on a copy of `packs/`. Open it in v14 and re-save every entry through Foundry.
- Stop Foundry before copying the result back, so the database files are complete.

**Done when:** no old-format changes remain in the stored data, and a comparison of every entry shows the same names, IDs, folders, images, system values and effect results.

### 3. Convert the consequence and wound dialogs

**Needs:** `consequences` and `damage` tests.

| Dialog | Where |
|---|---|
| Subject prompt | `modules/game/consequences.js:210` |
| Subject and value prompt | `modules/game/consequences.js:243` |
| Which consequence to remove | `modules/game/consequences.js:310` |
| Wound descriptor | `modules/actor/actor.js:353` |

**Watch for:** Enter, Escape, starting focus, and closing without choosing. Check what each one does now and keep it. Prompts must still appear only in the tab that made the change.

**Done when:** all four are V2 and use no jQuery.

### 4. Convert the test and Edit Results dialogs

**Needs:** `rolls` tests.

- **Test dialog:** `modules/game/tests.js:664`, with `templates/apps/test-dialog.html`.
- **Edit Results:** `modules/system/chat.js:166`.

**Watch for:** the test dialog's modifier and property boxes use Tagify, which must start after the window is drawn. Changing the stat, score or skill updates other fields. Edit Results adds and removes consequence rows by copying a hidden one.

**Done when:** both are V2, use no jQuery, and no `new Dialog` remains in `modules/`.

### 5. Item sheet base and the ambition sheet

**Needs:** `item-sheets` tests.

- Build a V2 version of `SagaMachineItemSheet` beside the V1 one: window options, tabs, scroll positions, image picker, saving on change, and the text editor.
- Include its shared features: actions, active effects, and the items an origin or path provides.
- Convert `AmbitionSheet`, the simplest sheet, to prove it. It replaces the first of 15 `{{editor}}` uses in the templates.
- Describe the pattern in a comment on the base class for the next tickets.

**Done when:** ambitions use the V2 sheet, and all other sheets still work on V1.

### 6. Skill, trait, origin, path, consequence and physical item sheets

**Needs:** ticket 5, and the `item-sheets` and `trait-effects` tests.

- Convert them in that order, with a commit for each.
- The classes are in `modules/item/item-sheet.js`, and the templates are in `templates/items/`.

**Watch for:** adding, editing, disabling and deleting effects on traits and consequences. Right-clicking shows or hides the items an origin or path provides.

**Done when:** all six use V2.

### 7. Action sheet

**Needs:** ticket 6, and the `item-sheets` and `rolls` tests.

`ActionSheet` is the hardest item sheet, because an action can be its own item or be stored inside another item's `system.actions` list. For stored actions, it currently:

- Overrides the V1-only methods `_getSubmitData()` and `_onSubmit()`.
- Removes the temporary effect fields, merges the form into a temporary item, and saves the parent's whole list.

Keep how tags are saved: several can be typed before they are saved on leaving the box, closing the sheet adds one that is still being typed, and they are always saved as a list.

It also has two selects that share the name `system.stat`, Tagify boxes for modifiers and properties, and a list of effect rows.

**Done when:** both kinds of action can be created, edited, saved and reopened with the same stored data as before, and the V1 item sheet base is deleted.

### 8. Actor sheet base and the stash sheet

**Needs:** ticket 5, and the `actor-sheets` and `items` tests.

- Build a V2 version of `SagaMachineActorSheet`: list grouping, item create, edit, delete and quantity changes, expanding descriptions, sending to chat, the origins menu, score clicks, and dragging.
- Include the limited view, `templates/actors/limited-sheet.html`.
- Convert `StashSheet`, including Distribute Money.

**Watch for:**
- Dragging into and out of containers and groups, and dragging to the hotbar.
- Inputs inside a draggable row must stay usable.
- `drop_actor_sheet_data()` in `modules/system/hooks.js` must still handle damage dragged from chat. The V2 sheet also calls the `dropActorSheetData` hook.

**Done when:** stashes use V2, and characters and vehicles still work on V1.

### 9. Vehicle sheet

**Needs:** ticket 8, and the `actor-sheets` tests.

Convert `VehicleSheet`.

**Watch for:** crew positions, which are drawn by copying a hidden row; the lock; dropping, opening and removing crew; choosing who performs an action; and data that loads asynchronously.

**Done when:** vehicles use V2.

### 10. Character sheet

**Needs:** ticket 8, and the `actor-sheets`, `rolls`, `items` and `multi-user` tests.

Convert `CharacterSheet`, with its PC and NPC templates and the three files in `templates/partials/`.

**Watch for:**
- Left and right clicks on scores, starting Luck and custom mode.
- Dodge, parry and resist.
- Equipping and carrying items, and right-clicking items on the NPC sheet.
- Changing between PC and NPC while the sheet is open.

**Done when:** characters use V2 in every view.

### 11. Remove the last V1 code

**Needs:** tickets 3 to 10.

- Delete the V1 actor sheet base.
- Replace the two `foundry.appv1` lines in `modules/init.js`. Only our sheets should be offered for our types.
- Remove styles that nothing uses any more.

**Done when:** no `appv1`, `activateListeners`, `getData` or `new Dialog` remains in `modules/`, and no V1 warning appears in the full test suite.

### 12. List every stored field

**Needs:** nothing. Makes no code changes.

A data model removes fields it doesn't know, so a missing field means lost data. `template.json` currently allows unknown fields through. Write `plans/DATA_MODELS.md` with every field of each type:

- Its path, type, default, and whether it can be empty or null.
- Whether it is saved or only calculated. For example, `prepareDerivedData()`, the score helpers and `parse_properties()` add calculated values such as `armor`, `loads` and `container`.
- What writes it: `template.json`, code, sheets, compendiums or effects.

Known to be saved but missing from `template.json`: `scores.willpower.roll`, written by `modules/game/damage.js`. Expect others. Also look for fields that hold more than one kind of value, such as text in a number field.

**Done when:** every field in `template.json`, the code, the compendiums and the older test world is in the list.

### 13. Replace `template.json` with data models

**Needs:** tickets 11 and 12, and the `upgrade`, `trait-effects` and `compendiums` tests.

- Write a `TypeDataModel` for each of the 11 types, using the list from ticket 12, and register them in `CONFIG.Actor.dataModels` and `CONFIG.Item.dataModels`.
- List the types under `documentTypes` in `system.json`, then delete `template.json`.
- Convert old values in `migrateData()`. Don't reject a document because of one bad value.
- Update `plans/SM_CORE.md`, which uses `template.json` for its default values.

**Watch for:**
- Effects that add to the `system.modifiers` lists. With a data model, Foundry applies them through the field instead of guessing the type, so check commas, numbers and `@rank`.
- Actions stored inside items, which are plain data in a list.
- `sos2e` must list the same types in its own `system.json` before it takes this change.

**Done when:** the older world and every compendium entry open with no stored value lost or changed, and all scores match the previous version.

**Done.** `DATA_MODELS.md` has the fields, and the few that were dropped on purpose. An item's `system.parent` had to be renamed to `system.container_id`.

**What `sos2e` needs when it takes this change:**
- Copy `documentTypes` from our `system.json` into its own. Without it, Foundry won't recognize any of our types.
- Delete its `template.json`, a link to ours, which no longer exists.
- Load `styles/windows.css` if it lists its own stylesheets, and rebuild its `dist/`.
- Run `values from older versions` and the upgrade checks against a copy of a world that was made with it.

### 14. Test on v15

**Needs:** ticket 1 and the full test suite. It does not need tickets 2 to 13.

Start when Foundry releases a v15 version ready for package testing.

- Read the release notes, then repeat the search for deprecations in the new source.
- Follow "Testing a new Foundry version" in [TEST_PLAN.md](TEST_PLAN.md).
- Check "v15 changes to watch" above, especially Push Your Luck and Edit Results on old chat cards.
- Fix the differences, then raise `verified` and `maximum` in `system.json`.

**Done when:** the full suite passes on v14 and v15.

## Order

1. Ticket 1 now.
2. Build the test suite.
3. Tickets 2 to 11 in order. Tickets 5 to 7 (items) and 8 to 10 (actors) can overlap once ticket 5 is done.
4. Ticket 12 at any time, then 13.
5. Ticket 14 as soon as v15 is ready, even if the others are unfinished.

## Sources

- Foundry v14.367 source, installed locally
- [System Data Models](https://foundryvtt.com/article/system-data-models/), Foundry's guide to replacing `template.json`
- [Foundry's V15 Prototype 1 issue list](https://github.com/foundryvtt/foundryvtt/milestone/194)
