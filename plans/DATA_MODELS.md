# Data Models

Every field of every actor and item type: what it holds, and what writes it. The code is `modules/system/data-models.js`.

**Foundry only saves the fields listed there.** Any other is dropped when a document is loaded or changed. To add one, add it to the model and to this list.

This began as a survey for ticket 13 of `V15_READINESS.md`. It covered `template.json`, the code, the sheets, every compendium and the older test world, so it also has fields that were saved without being in `template.json`.

## Kinds of field

| Kind | Holds | Older values |
|---|---|---|
| number | A number, never empty unless noted | Text is converted, so `"45"` becomes 45. Empty, or text without a number, becomes the default or 0. |
| text | One line of text, or `""`. Spaces at either end are removed. | A list is joined with commas |
| list | Short texts, such as `Armor 3` | Text is split at commas |
| formatted | HTML from an editor | |
| yes/no | `true` or `false` | |
| data | Plain data that Foundry doesn't check | |

One bad value never stops a document from loading. It is converted, or replaced by the default.

**Calculated** values are set each time an actor or item is prepared. Some are also saved, because they had a place in `template.json`, but the saved value is not used unless noted.

## Actors

### Characters and vehicles

`scores.armor`, `scores.defense` and `scores.health` are the same for both.

| Field | Kind | Default | Written by |
|---|---|---|---|
| `scores.*.custom` | yes/no | no | Sheet. When on, the score is as typed and not calculated. |
| `scores.armor.value` | number | 0 | Calculated, or the sheet if custom |
| `scores.armor.properties` | data | `{}` | Calculated: the properties of all armor worn, and their values |
| `scores.defense.value` | number | 0 | Calculated for characters, or the sheet if custom |
| `scores.defense.tn` | number | 0 | Characters: the sheet, `damage.js` when defenses are rolled, and Dodge and Parry. Vehicles: calculated. |
| `scores.defense.roll` | number | 0 | `damage.js`: the dice behind the TN |
| `scores.defense.round_tn` | number | 0 | Dodge: the TN to go back to |
| `scores.defense.dodge_on`, `parry_on` | yes/no | no | Dodge and Parry, and cleared when defenses are rolled |
| `scores.defense.test` | text | `""` | Nothing. Kept because it was in `template.json`. |
| `scores.health.value`, `fatigue` | number | 0 | Calculated from consequences |
| `scores.health.max` | number | 0 | Calculated, or the sheet if custom |
| `fast_turn` | yes/no | no | Combat tracker |
| `modifiers.scores.*`, `modifiers.other.*` | list | `[]` | Active effects only, so always empty when saved |
| `notes` | formatted | `""` | Sheet |

### Characters only

| Field | Kind | Default | Written by |
|---|---|---|---|
| `stats.<stat>.value` | number | 5 | Sheet, and active effects |
| `scores.encumbrance.value` | number | 0 | Calculated |
| `scores.encumbrance.max` | number | 0 | Calculated, or the sheet if custom |
| `scores.luck.value` | number | 5 | Sheet, and spending Luck in chat |
| `scores.luck.max` | number | 5 | Sheet. The saved value is the base, and modifiers are added when prepared. |
| `scores.move.value` | number | 5 | Calculated, or the sheet if custom |
| `scores.willpower.value` | number | 0 | Calculated, or the sheet if custom |
| `scores.willpower.tn`, `round_tn` | number | 0 | As for Defense, with Resist |
| `scores.willpower.resist_on` | yes/no | no | Resist |
| `scores.willpower.roll` | number | 0 | `damage.js`. **Was not in `template.json`.** |
| `wealth.lifestyle` | text | `Average` | Sheet |
| `wealth.money` | number | 0 | Sheet, and Split Money on a stash. Can have decimals. |
| `experiences.total` | number | 0 | Sheet |
| `experiences.spent`, `unspent`, `level` | number, number, text | 0, 0, `Novice` | Calculated |
| `modifiers.stats.<stat>` | list | `[]` | Active effects only |
| `npc` | yes/no | no | Sheet |
| `gmnotes` | formatted | `""` | Sheet |

`modifiers.scores` has `move`, `defense`, `willpower`, `health`, `armor`, `luck` and `encumbrance`. `modifiers.other` has `attack`, `defense` and `bulky`.

**Calculated and never saved:** `experiences.spent_stats`, `spent_skills` and `spent_traits`.

### Vehicles only

| Field | Kind | Default | Written by |
|---|---|---|---|
| `scores.crew.value` | number, or empty | empty | Sheet |
| `scores.crew.crewmen`, `passengers` | number | 0 | Sheet |
| `scores.crew.positions` | list of `{ position, character }`, both text | `[]` | Sheet. `character` is an actor's UUID. |
| `scores.handling.label` | text | `""` | Sheet: `++`, `+`, nothing, `-` or `--` |
| `scores.handling.boons`, `banes` | number | 0 | Calculated from the label |
| `scores.move.value`, `scores.size.value` | number | 0 | Sheet |
| `scores.space.value` | number | 0 | Calculated |
| `scores.space.max` | number | 0 | Sheet |
| `cost` | number | 0 | Sheet |
| `availability` | text | `""` | Sheet |

`modifiers.scores` has `move`, `defense`, `health`, `armor` and `encumbrance`. `modifiers.other` has `attack` and `defense`. Vehicles have no `modifiers.stats`.

### Stashes

| Field | Kind | Default | Written by |
|---|---|---|---|
| `type` | text | `Stash` | Sheet: `Stash` or `Merchant`. **Was not in `template.json`.** |
| `wealth.money` | number | 0 | Sheet, and Split Money |
| `wealth.total` | number | 0 | Calculated |
| `encumbrance.value` | number | 0 | Calculated |
| `encumbrance.max` | number | 0 | Sheet |
| `notes` | formatted | `""` | Sheet |

## Items

Every type has `description` (formatted, `""`).

| Field | Types | Kind | Default | Written by |
|---|---|---|---|---|
| `group` | skill, trait, item, action | text | `General Skills`, `General Traits`, `""`, `Actions` | Sheet |
| `ranked` | skill, trait, consequence | yes/no | yes for skills, otherwise no | Trait sheet |
| `rank` | skill, trait, origin, consequence | number | 0 for skills, otherwise 1 | Sheet, actor sheet, and `consequences.js` |
| `free_ranks` | skill, trait, consequence | number | 0 | Skill sheet |
| `specialized`, `specialization` | skill, trait, consequence | yes/no, text | no, `""` | Sheet, and `consequences.js` |
| `default` | skill | text | `""` | Sheet: the name of a stat |
| `cost` | trait, origin, item | number | 0 | Sheet |
| `requirements` | trait, origin, path | text | `""` | Sheet. **The default was an empty list**, but it is always written as a sentence. |
| `stats`, `skills`, `traits`, `equipment` | origin, path | text | `""` | Sheet |
| `type` | ambition | text | `""` | Sheet |
| `actions` | skill, trait, item | list of data | `[]` | Sheet. Each entry is a whole action item. See "Actions" below. |

### Physical items (`item`)

| Field | Kind | Default | Written by |
|---|---|---|---|
| `container_id` | ID, or `null` | `null` | Dragging into or out of a container. **Was called `parent`.** |
| `quantity` | number | 1 | Sheets. Can have decimals. |
| `uses` | number, or empty | empty | Sheets |
| `properties` | list | `[]` | Sheet, as text with commas. **Many saved items have text instead.** |
| `carried` | yes/no | yes | Sheets |
| `equipped`, `load` | yes/no | no | Sheets |
| `tl` | number | 0 | Sheet |
| `availability` | text | `common` | Sheet |

**Calculated and never saved:** `container`, `armor`, `bulky`, `parry`, `powered`, `hands`, `unit_encumbrance`, `container_encumbrance`, `encumbrance`, `unit_loads` and `loads`.

### Actions

| Field | Kind | Default | Written by |
|---|---|---|---|
| `stat` | text | `strength` | Sheet |
| `skill` | text | `""` | Sheet |
| `tn` | text | `""` | Sheet. A number, or `Defense` or `Willpower`. |
| `modifiers`, `properties` | list | `[]` | Sheet. **Some saved actions have text instead.** |
| `attack_option` | yes/no | no | Sheet |
| `action_effects` | list of data | `[]` | Sheet |

Each entry in `action_effects` can have `name`, `test`, `type`, `target`, `when`, `value` (text, since it may be a formula), `damage_type`, `subject`, `message` and `properties`.

Actions inside another item, and the effects of an action, are plain data. An action's fields are only checked when it is opened or used, since a temporary item is made from it then.

## What was left out

Only these are dropped from saved documents:

| Field | Types | Why |
|---|---|---|
| `full_name` | every item but actions and ambitions | Always calculated. It is still there to read. |
| `ambitions`, `skills`, `traits`, `consequences`, `equipment` | actors | Always empty. The items of an actor are documents of their own. |
| `type`, `attacks` | skills in our compendium | `General` and an empty list, left from an early version. Nothing reads them. |
| `parent` | physical items | Moved to `container_id` |

## Why `parent` was renamed

In a data model, `parent` always means the document that the data belongs to, and Foundry ignores a field with that name. `migrateData()` moves the old value, so nothing has to be done to older worlds. Macros that read `system.parent` need to use `system.container_id`.

## Calculated values

- `document.toObject()` only has the fields of the model. Sheets get the calculated ones from a copy that `SagaMachineSheet` makes of `system`.
- `getRollData()` has to copy `system` before adding to it, because it is the actor's own data.
