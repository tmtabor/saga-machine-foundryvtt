# Saga Machine Core Module Plan

Create `saga-machine-core`, a private Foundry module holding the character options from the *Saga Machine Unified* packet. It mirrors `sos2e-core` but depends on the `saga-machine` system rather than `sos2e`.

Each ticket below can be handed to a separate agent, along with everything above the "Tickets" heading.

## Scope

| Pack | Label | Contents | Entries |
|---|---|---|---|
| `sm-skills-general` | General Skills | Academics to Vehicles | 20 |
| `sm-skills-restricted` | Restricted Skills | 7 stances, 11 opening moves, 45 maneuvers | 63 |
| `sm-powers` | Powers | Air Ball to Wounding | 93 |
| `sm-traits-general` | General Traits | Acclimated to Weapon Master | 72 |
| `sm-traits-weaknesses` | Weaknesses | Absent-Minded to Wanted | 57 |
| `sm-traits-creature` | Creature Traits | Actions to Wall-Walker, with one Size entry per step | 28 |
| `sm-consequences` | Consequences | Bleeding to Wound | 15 |
| `sm-gear` | Gear | Weapons, armor and general equipment, all tech levels | Count in tickets 11-12 |

All packs are type `Item`.

**Out of scope for now:** foes, vehicles, roll tables, the card deck, a rules journal, and anything else that is not a character option.

**Origins and paths are left out on purpose.** The packet's Athleticism Genemod, Halfling and Entertainer are examples for designing your own, not options to use as they are.

### Decisions

1. General Skills and Consequences are included even though the system also ships them, just as `sos2e-core` does.
2. Situational boons and banes become **actions** on the trait, not permanent effects. A permanent effect would change every test of that stat.
3. Content is written as JSON and compiled into packs. The JSON is the source of truth.
4. The module has its own version number, starting at 0.1.0. It is not part of the `saga-machine` / `sos2e` version lockstep.
5. Frail's -4 Health applies after percentages, as Lasting Perseverance does.
6. Iron Hide gives nothing while any armor is worn, even Armor 1.
7. Do not publish or release anything without being asked.

## Context

### Sources

- **Rules text:** `Saga Machine Unified Packet - Internal.md`. Ticket 1 copies it to `reference/unified-packet.md` in the new repo. **It is the only source for rules text, except for creature traits.** Do not copy other wording from `sos2e-core`, which is specific to that setting.
- **Creature traits:** the packet has none, so use the `sos2e-traits-creature` pack in `sos2e-core`. See ticket 8.
- **Structure:** `tmtabor/sos2e-core` (private), for the manifest, import dialog and data format.
- **Build scripts:** `tmtabor/sos2e-ready-made-heroes` (private), for `scripts/build.mjs` and `scripts/verify.mjs`.
- **System:** `tmtabor/saga-machine-foundryvtt`. `modules/system/data-models.js` defines every item field, and `plans/DATA_MODELS.md` explains them.

To read an existing pack, extract a **copy** of it with `extractPack` from `@foundryvtt/foundryvtt-cli`. Opening a pack changes its files, and packs open in Foundry are locked.

### Cleaning up the packet's text

The packet was exported to Markdown and needs care:

- Remove escapes (`5\.`, `\+1`, `\-2`), stray list numbers before headings (`9. ### Descriptions`), trailing spaces and zero-width characters.
- Convert to HTML: `<p>`, `<strong>`, `<em>`, `<ul>`, `<table>`. Keep `⊕`, `⊖` and `¤`.
- Remove references to unknown pages, such as "(see page XXX)". Reword the sentence if it needs one.
- A `\*` after a skill name means it is specialized. It is not part of the name.
- Some test lines use a shortened or old name, such as `Chr/Bombard` for Bombard Thoughts, `Chr/Speak With Tongues` for Tongues, and `Spd/Duck and Weave` for Duck & Weave. **An action's `skill` must match the item's name**, or tests count as unskilled. Use the heading's name.
- Do not fix rules problems silently. Record them in `reference/packet-issues.md` for Thorin.

### Data format

Common to all items:

- `img`: use system images with the path `systems/saga-machine/images/...`. Defaults are in `images/defaults/<type>.svg`. Skill icons are in `images/skills/`, where three have older names: `investigate.svg`, `persuade.svg` and `socialize.svg`. Consequence icons are in `images/consequences/<name>.svg`.
- `system.description`: HTML.

| Type | Fields to set |
|---|---|
| `skill` | `group`, `default` (full stat name, such as `dexterity`), `specialized`, `specialization` (blank), `ranked: true`, `rank: 0`, `actions` |
| `trait` | `group` (`General Traits`, `Weaknesses` or `Creature Traits`), `cost` (per rank), `ranked`, `rank: 1`, `specialized`, `specialization`, `requirements` (a string), `actions` |
| `consequence` | `ranked`, `rank: 1`, `specialized` |
| `item` | `group`, `cost`, `availability` (lowercase), `tl`, `properties` (a comma-separated string), `actions` |

Skill groups must be exactly `General Skills`, `Stances`, `Opening Moves`, `Maneuvers` or `Powers`. The system checks these names.

**Actions** are stored in full inside the item:

```json
{
  "name": "Baton", "type": "action", "img": "...",
  "system": {
    "group": "Attacks", "stat": "strength", "skill": "Melee", "tn": "Defense",
    "modifiers": [], "properties": ["Close", "Parry 3"], "attack_option": false,
    "action_effects": [{ "test": null, "type": "damage", "target": "target", "when": "success",
                         "message": "", "value": "4", "damage_type": "sm" }],
    "description": "..."
  }
}
```

- `tn` is `"Defense"`, `"Willpower"`, a number as a string, or blank.
- `modifiers` entries look like `"Diehard ⊕"`.
- Use group `Attacks` for attacks, `Powers` for powers and `Actions` for everything else.

**Active effects** add a string to one of the actor's modifier lists:

```json
{ "name": "Fleet of Foot", "transfer": true, "disabled": false,
  "system": { "changes": [
    { "key": "system.modifiers.scores.move", "type": "add", "value": "name=Fleet of Foot&modifier=1*@rank" }
  ] } }
```

- Keys: `system.modifiers.stats.<stat>`, `system.modifiers.scores.<score>`, `system.modifiers.other.attack`, `other.defense`, and `other.bulky` (new).
- Values: `modifier` (before percentages), `percent`, `bonus` (after percentages, new), `divide`, `natural` (Armor when unarmored, new), `boons`, `banes`.
- Variables: `@rank`, and `@str`, `@dex`, `@spd`, `@end`, `@int`, `@per`, `@chr`, `@det`.
- The new values and working variables come from [BUG_FIXES.md](BUG_FIXES.md).

### Trait classification

Thorin has approved these groups. Creature traits are covered in ticket 8.

**Always on: active effects (15).** Build these in ticket 6.

| Trait | Key (after `system.modifiers.`) | Value |
|---|---|---|
| Armored Mobility | `other.bulky` | `modifier=-2` |
| Combat Reflexes (ranked) | `scores.defense` | `modifier=1*@rank` |
| Fleet of Foot (ranked) | `scores.move` | `modifier=1*@rank` |
| Iron Hide | `scores.armor` | `natural=2` |
| Lasting Perseverance | `scores.health` | `bonus=@det` |
| Lucky (ranked) | `scores.luck` | `modifier=1*@rank` |
| Strong Back | `scores.encumbrance` | `percent=100` |
| Toughness (ranked) | `scores.health` | `percent=50*@rank` |
| Unfazeable (ranked) | `scores.willpower` | `modifier=1*@rank` |
| Bad Back | `scores.encumbrance` | `modifier=-2` |
| Bad Reaction Time | `scores.defense` | `modifier=-2` |
| Crippled | `scores.move` | `modifier=-2` |
| Frail | `scores.health` | `bonus=-4` |
| Impulsive | `scores.willpower` | `modifier=-2` |
| Unlucky | `scores.luck` | `modifier=-1` |

Every value also starts with `name=<Trait>&`.

**Situational: an action with the modifier built in (27).** Build these in ticket 7.

| Trait | Suggested test | Modifier |
|---|---|---|
| Acclimated | Endurance | ⊕ |
| Acute Sense | Perception/Awareness | ⊕ |
| Animal Affinity | Charisma/Animals | ⊕ |
| Attractive | Charisma/Persuasion | ⊕ |
| Contortionist | Dexterity/Athletics | ⊕ |
| Diehard | Endurance, blank TN | ⊕ |
| Direction Sense | Perception/Survival | ⊕ |
| Fashion Sense | Charisma/Socializing | ⊕ |
| Honeyed Tongue | Charisma/Persuasion vs. Willpower | - |
| Iron Stomach | Endurance | ⊕ |
| Robust | Endurance | ⊕ |
| Way With Words | Charisma/Persuasion vs. Willpower | - |
| Absent-Minded | Perception/Awareness | ⊖ |
| Bad Eyesight | Perception/Awareness | ⊖ |
| Cowardice | Determination | ⊖ |
| Dyslexia | Intelligence | ⊖ |
| Fat | Dexterity/Athletics | ⊖ |
| Hard of Hearing | Perception/Awareness | ⊖ |
| Honesty | Charisma/Deception | ⊖ |
| Lecherous | Determination | ⊖ |
| Limp | Speed/Athletics | ⊖ |
| Numb | Perception | ⊖ |
| Scrawny | Strength/Athletics | ⊖ |
| Stigmatized | Charisma/Socializing | ⊖ |
| Stutter | Charisma/Persuasion | ⊖ |
| Susceptible | Endurance | ⊖ |
| Ugly | Charisma/Persuasion | ⊖ |

The packet rarely names the exact stat and skill for these, so the tests are suggestions. Players can change them in the test dialog.

**Text only (87).** Everything else: 51 general traits and 36 weaknesses. They spend Luck, affect AP or Lifestyle, depend on a critical failure, or are story-based. Some look automatable but are not:

- **Weapon Master and Specialty** depend on a weapon or skill chosen by the player. Add a line to the description saying to put the ⊕ on that weapon's action.
- **Status** depends on the scene.
- **Lightning Speed and Slow** change AP, which the system does not track.
- **Heightened Defense** only applies on slow turns, and Defense is rolled automatically.

## Tickets

| # | Ticket | Needs |
|---|---|---|
| 1 | Create the repo and manifest | - |
| 2 | Build and verify scripts | 1 |
| 3 | General Skills | 2 |
| 4 | Consequences | 2 |
| 5 | Trait and Weakness text | 2 |
| 6 | Always-on trait effects | 5, BUG_FIXES 2-5 |
| 7 | Situational trait actions | 5 |
| 8 | Creature traits | 2, BUG_FIXES 2-3 |
| 9 | Stances, Opening Moves and Maneuvers | 2 |
| 10 | Powers | 2, BUG_FIXES 6 |
| 11 | Weapons and armor | 2 |
| 12 | General equipment | 2 |
| 13 | Import dialog | 1 |
| 14 | Final check | All, BUG_FIXES 7 |

Tickets 3-5 and 8-12 can run in parallel. Each owns its own source files.

#### 1. Create the repo and manifest

1. Create the **private** repo `tmtabor/saga-machine-core`, checked out next to the other Foundry repos.
2. Write `module.json`, based on `sos2e-core`:
   - ID `saga-machine-core`, title `Saga Machine Core`, version `0.1.0`, and Foundry compatibility of 14 for minimum, verified and maximum.
   - `relationships.systems`: `saga-machine`, minimum `0.8.0`.
   - The eight packs above, with `"system": "saga-machine"` and ownership `PLAYER: OBSERVER`, `ASSISTANT: OWNER`. For Creature Traits, leave out `PLAYER`, as `sos2e-core` does, so only the GM sees it.
   - Leave out `protected`, `manifest` and `download` until Thorin decides how it will be distributed.
3. Copy the packet to `reference/unified-packet.md`, and create an empty `reference/packet-issues.md`. Ask Thorin for the packet if you do not have it.
4. Add a README, and a `.gitignore` covering `node_modules/`, `.DS_Store`, and `LOCK`, `LOG` and `LOG.old` inside packs.

**Done when:** the repo is confirmed private, and Foundry v14 lists the module in a `saga-machine` world.

#### 2. Build and verify scripts

1. Add `package.json` with `@foundryvtt/foundryvtt-cli` and the scripts `build` and `verify`.
2. Source layout: `src/<pack>/*.json`, each file an array of items. Every item has a unique `key` and an optional `folder`. Authors write only the fields that matter, and Foundry fills in the defaults from the system's data models.
3. `build.mjs` creates folders and compiles every pack in the manifest. An empty pack must still build.
4. IDs are 16 characters hashed from the module ID, pack and `key`, as in `sos2e-ready-made-heroes`. Items, effects, actions and folders all need one. **They must stay the same between builds**, so worlds and links do not break.
5. `verify.mjs` extracts the packs to a temporary folder and fails if:
   - An entry count differs from the expected one, which each content ticket adds.
   - A name repeats within a pack.
   - Text contains `XXX`, a stray backslash or a zero-width character.
   - An effect's key is not in the system's `modules/system/data-models.js`, or it uses an unknown value or variable.
   - A power or restricted skill action has a `skill` that differs from the item's name.
   - An image does not exist in the system or the module.
6. For `verify.mjs`, get the list of fields from a running Foundry, or copy it from `plans/DATA_MODELS.md`. The system no longer has a `template.json`.

**Done when:** one sample item with a folder, an action and an effect builds, verifies and opens in Foundry. Building twice gives identical IDs. Each verify rule has been seen to fail on bad input.

#### 3. General Skills

1. Enter all 20 skills from the packet's "General Skill List", with text and example specializations.
2. Specialized: Academics, Language, Trade and Vehicles.
3. Take default stats, and their exceptions, from "Default Stats" and each skill's entry. Compare them with the system's `skills` pack and report any differences.

**Done when:** verify expects and finds 20, and a skill dragged to a character can be rolled.

#### 4. Consequences

1. Start from the system's `consequences` pack, which already has working effects. Replace the text with the packet's, from its "Consequences" chapter.
2. Keep the effects on Dazed, Fixation, Hidden, Hindered and Prone. In Fixation's effect, change the label "Fixated" to "Fixation".
3. Keep the exact names. The system looks consequences up by name, and **prefers modules over its own packs**, so these copies are the ones characters will get.
4. Leave out Stressed, which belongs to the optional Stress rules.

**Done when:** verify finds 15. In Foundry, adding each consequence from the token UI gives the module's version with the right image and effects.

#### 5. Trait and Weakness text

1. Enter 72 general traits and 57 weaknesses, with text, cost and requirements. Leave out effects and actions, which come in tickets 6 and 7.
2. `ranked: true` for traits that can be bought more than once at the same thing: Combat Reflexes, Fleet of Foot, Independent Income, Lucky, Status, Toughness and Unfazeable. Keep the limits in the description, such as "a second time at Speed 7".
3. `specialized: true` where each purchase names something, such as Contact, Acute Sense or Weapon Master. Do the same for weaknesses with a subject, such as Enemy or Phobia.
4. Keep the "Special" line in the description. Reduced costs, such as Linguist's, are not automated, so enter the full cost.
5. Esoteric Background has no fixed cost. Use 0 and explain why in the text. Weaknesses cost 0.

**Done when:** verify finds 72 and 57. Thorin has the list of traits marked ranked or specialized.

#### 6. Always-on trait effects

1. Add an effect to each of the 15 traits in the "Always on" table.
2. In a v14 world with the bug fixes, add, re-rank, turn off and remove each trait.

**Done when** all 15 change the right score by the right amount and leave nothing behind, and this character gives **41 Health**: Strength 9, Endurance 7, Determination 9, Toughness 2 and Lasting Perseverance.

#### 7. Situational trait actions

1. Add one action to each of the 27 traits in the "Situational" table. Name it after the trait, and say in its description when it applies.
2. Use group `Actions` and a blank `tn` unless a target is listed.
3. Honeyed Tongue: note the Luck cost. The Desire consequence is applied by hand.

**Done when:** each action appears on the character sheet and opens the test dialog with the right stat, skill and modifier. Other tests are unaffected.

#### 8. Creature traits

1. Copy the 22 entries and their text from `sos2e-traits-creature`, with group `Creature Traits` and cost 0. Remove any wording specific to *Shadows Over Sol*, and change image paths to `systems/saga-machine/images/...`.
2. **Size:** replace the single entry with seven, named `Size -3` to `Size +4` (there is no Size 0). Health and Encumbrance change from adding to multiplying at Size ±2, so one ranked effect cannot cover them all. Set `ranked: false`, and use these effects:

   | Size | `other.attack` and `scores.defense` | `scores.move` | `scores.health` and `scores.encumbrance` |
   |---|---|---|---|
   | -3 | `modifier=3` | `modifier=-3` | `divide=3` |
   | -2 | `modifier=2` | `modifier=-2` | `divide=2` |
   | -1 | `modifier=1` | `modifier=-1` | `modifier=-1` |
   | +1 | `modifier=-1` | `modifier=1` | `modifier=1` |
   | +2 | `modifier=-2` | `modifier=2` | `percent=100` |
   | +3 | `modifier=-3` | `modifier=3` | `percent=200` |
   | +4 | `modifier=-4` | `modifier=4` | `percent=300` |

   Size also changes weapon damage. That has no modifier, so it stays as text. The old entry left out Encumbrance, so this is an addition.
3. **Other effects:** keep Swift (`scores.move`, `percent=100`), Unstoppable (`scores.health`, `percent=100`) and Untouchable (`other.defense`, `boons=1`). Add Swarm's Health, which uses Determination instead of Strength: `scores.health`, `modifier=-1*@str+@det`.
4. **Attack:** keep its nine natural attack actions, from Bite (Blunt) to Whip. Check each against the table in its description.
5. **Situational actions**, built as in ticket 7. These tests are suggestions:

   | Trait | Test | Modifier |
   |---|---|---|
   | Aquatic | Strength/Athletics (swim) | ⊕⊕ |
   | Semi-Aquatic | Strength/Athletics (swim) | ⊕⊕ |
   | Scent | Perception/Awareness | ⊕⊕ |
   | Wall-Walker | Strength/Athletics (climb) | ⊕⊕ |

6. The rest are text only: Actions, Burrow, Flight, Frenzy, Immunity, Indomitable, Infravision, Machine, Mindless, Overwhelm, Resistance and Vulnerability. Actions is ranked. Immunity, Resistance and Vulnerability are specialized.

**Done when:** verify finds 28. In Foundry, each Size changes the scores as in the table, Swarm uses Determination for Health, and every natural attack can be rolled. Players cannot see the pack.

#### 9. Stances, Opening Moves and Maneuvers

1. Enter 7 stances, 11 opening moves and 45 maneuvers, in three folders, with the matching `group`.
2. Convert each "Test" line:
   - `Str/Brace (melee) or Dex/Brace (ranged) vs. Defense` becomes two actions, "Brace (Melee)" and "Brace (Ranged)".
   - `Chr/Coordinate-12` becomes one action with `tn` `"12"`.
   - A test with no target, such as `Str/Bodyguard`, has a blank `tn`.
   - `None` has no action.
3. Damage depends on the weapon used, so do not enter a damage value. Say so in the action's description.
4. Bolstered costs and gains stay as text.
5. `default` is the first stat listed. For skills with no test, use the most fitting stat and list them for Thorin.

**Done when:** verify finds 63, and a melee, a ranged, a fixed-TN and a no-target skill have each been rolled in Foundry.

#### 10. Powers

This can be split between two agents: Air Ball to Leap (46) and Levitate to Wounding (47), in separate source files.

1. Enter 93 powers with group `Powers`. Keep Test, Invocation and Maintenance at the top of the description.
2. Add an invocation action to each, with group `Powers` and the property `Power`. That property stops the system checking for a Strength requirement.
3. For "vs. Willpower or TN 10", use `Willpower` and mention the alternative. For "Varies" or "See text", use the TN given, or leave it blank.
4. If the power then makes its own attack, such as Air Ball, add a second action with its damage.
5. Alternate Form is specialized.
6. Record typos and test names that differ from the heading in `packet-issues.md`.

**Done when:** verify finds 93. Air Ball, Alternate Form, Fireball, Cure Malady and Influence Mind have each been rolled in Foundry.

#### 11. Weapons and armor

1. Enter every row of the Melee Weapons, Ranged Weapons and Armor tables, for low, high and future tech. Use the folders `Weapons` and `Armors`, with the same `group` names.
2. **Melee:** strength/Melee vs. Defense. Put the parry value in `properties` as `Parry N`.
3. **Ranged:** dexterity/Projectiles vs. Defense. Range, reload and shots become properties, such as `Range Per ×2`, `Reload 2` and `Shots 6`. `Cone 9` stays as written.
4. Weapon properties go on both the item and its action. Damage types are the packet's short forms, such as `sm`, `cut`, `pi`, `burn`, `tox` and `fat`.
5. **Armor:** add `Armor N` to the properties, since the system reads it from there. Ballistic and Reflect are text only for now.
6. Blast sizes and special grenade effects come from the item descriptions.
7. Write down the row counts and add them to verify.

**Done when:** counts match the tables. A dagger, greatsword, bow, shotgun and grenade can be used to attack, and wearing plate armor gives Armor 8 and Bulky 3.

#### 12. General equipment

1. Enter every row of the Animals, Apparel, Computing & Software, Containers, Medical, Food & Accommodations, Implants and Miscellania tables, with their descriptions. Spell the last one "Miscellanea", as the system does.
2. Use one folder per table, with the same `group` name.
3. For Containers, put the capacity in the properties as `Container N`. The system uses it to let items be stored inside.
4. For Animals, keep the amount carried in the description.
5. Leave out the Vehicles section.
6. Write down the row counts and add them to verify.

**Done when:** counts match the tables, and an item can be dragged into a container on a character.

#### 13. Import dialog

1. Adapt `scripts/import-dialog.js` from `sos2e-core`. Change the module ID and check the wording.
2. It uses the older `Dialog` class. Replace it with `DialogV2`.
3. Importing twice must not create duplicates.

**Done when:** a GM sees the dialog once, "Don't show this again" works, players never see it, and importing keeps the folders.

#### 14. Final check

1. Build from a clean checkout and run verify.
2. In a new v14 `saga-machine` world, import everything. There must be no console errors or missing images.
3. Build one full character using only this module: stats, skills, a power, a maneuver, ranked traits, a weakness, armor and a weapon. Compare every score with the rules by hand.
4. Spot-check 10 random entries from each large pack against the packet.
5. Hand `packet-issues.md` to Thorin. Do not publish.

**Done when:** the character's scores match, and any remaining differences are listed.
