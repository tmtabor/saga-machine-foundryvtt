# Trait Effect Bug Fixes Plan

Fix the parts of `saga-machine-foundryvtt` that stop active effects on traits from working correctly. The new `saga-machine-core` module (see [SM_CORE.md](SM_CORE.md)) depends on these fixes.

Each ticket below can be handed to a separate agent, along with everything above the "Tickets" heading.

## Summary of the problems

| # | Problem | Evidence |
|---|---|---|
| A | `@rank` and stat variables in item effects are never resolved in Foundry v14, so a rank 2 trait acts like rank 1 | Read from the v14.367 source. Not yet seen in a running world |
| B | Any other modifier cancels halving. Move 6 with Prone and Fleet of Foot gives 7 instead of 3 | Reproduced by running `modifiers.js` |
| C | Separate multipliers are added together instead of multiplied. Size +2 with Unstoppable gives ×3 Health instead of ×4, so Charlie from *The Genesis Door* would have 84 instead of 112 | Read from the code |
| D | Move can drop below 1 from Bulky or Crippled | Read from the code |
| E | `system.modifiers.scores.luck` exists, but nothing reads it | Read from the code |
| F | Nothing supports "Armor 2 when unarmored" (Iron Hide) or "ignore 2 ranks of Bulky" (Armored Mobility) | Read from the code |
| G | Tests cannot find the rank of a specialized skill whose name has more than one word, such as `Alternate Form (Wolf)` | Read from the code |

## Rules reference

From the *Saga Machine Unified* packet:

- Always round down.
- **Toughness:** +50% of normal Health per rank, up to 3 ranks.
- **Frail:** -4 Health, applied like any other flat modifier. **Lucky:** +1 Luck per rank, up to 5. **Unlucky:** -1 Luck.
- **Fleet of Foot:** +1 Move per rank. **Crippled:** -2 Move (min 1). **Prone:** halves Move.
- **Bulky X:** a bane on Athletics and Speed tests, and -X Move (min 1).
- **Iron Hide:** "When unarmored, you may treat your skin as having Armor 2." It gives nothing while any armor is worn, even Armor 1.
- **Armored Mobility:** ignore up to two ranks of your armor's Bulky property.

### Order of modifiers

The books never state an order, but their stat blocks show one:

1. Add all flat modifiers, including Size ±1 and Frail, to the base.
2. Apply Toughness. Its ranks add together (+50% each), then multiply. Round down.
3. Apply each doubling, tripling or halving separately. They multiply together. Round down.

| Character | Str + End | Modifiers | Printed Health |
|---|---|---|---|
| Hans of the Modin (*What Lies Beneath*) | 8 | Size -1, Toughness, Villain (×2) | 20 |
| Nudoon Hardak (*What Lies Beneath*) | 13 | Toughness, Villain | 38 |
| Baron Kaluhn (*Strange Bedfellows*) | 12 | Toughness, Villain | 36 |
| Krensch Deeb (*Strange Bedfellows*) | 16 | Toughness 2, Villain | 64 |
| Supreme Priestess Itoe (*What Lies Beneath*) | 24 | Toughness 3, Villain | 120 |
| Corpse glom (*Tainted Gold*) | 23 | Size +2, Villain | 92 |
| Charlie (*The Genesis Door*) | 28 | Size +2, Unstoppable | 112 |

No character found in the books checked has both Toughness and Size ±2 or more. Multiplying them is inferred from the rows above.

## Context

### Repos and build

- Work in `tmtabor/saga-machine-foundryvtt`. Branch from `main`, once the open `consequence-lookup` branch has been merged.
- `tmtabor/sos2e-foundryvtt` includes this repo as the submodule `saga-machine/`. Its `template.json` is a symlink to ours, and its system ID is `sos2e`.
- `dist/` is committed and is what Foundry loads. Build with `npm run build` (Parcel). **Do not commit `dist/` on ticket branches.** Ticket 7 rebuilds it.
- The manifest supports Foundry v14 only. API docs: https://foundryvtt.com/api/v14/
- Do not change version numbers and do not publish a release. 0.8.0 is being held for more features.

### How effects work

An effect change adds a string to one of the actor's modifier lists:

- **Key:** `system.modifiers.stats.<stat>`, `system.modifiers.scores.<score>`, or `system.modifiers.other.attack` / `other.defense`. All are arrays declared in `template.json`.
- **Value:** URL-style parameters, such as `name=Fleet of Foot&modifier=1*@rank`. Existing parameters: `name`, `description`, `boons`, `banes`, `modifier`, `divide`, `percent`, `stress_boons`.
- **Type:** `add`.

### Current code

- `modules/game/modifiers.js`: `ModifierSet.parse()` turns those strings into objects. `ModifierSet.total_modifiers()` adds them up.
- `modules/actor/actor.js`:
  - `calculate_score()` computes `floor((base + modifier) * percent / divide)`.
  - `modifiers()` collects the relevant strings, then adds automatic ones such as Bulky and Fatigue.
  - `armor_properties()` and `armor_value()` read equipped armor. `CharacterHelper.calculate_scores()` sets every derived score.
- `modules/game/consequences.js`: `evaluate_formula()`, `evaluate_effect_variables()` and `sync_effects()`.
- `modules/system/hooks.js`: `pre_create_active_effect`, `create_active_effect`, `update_active_effect` and `delete_active_effect`.
- `modules/actor/actor-sheet.js`: `adjust_score()` changes starting Luck when "Starting N" is clicked.

### Foundry v14 behavior to rely on

- Effects on an actor's items apply **directly** to the actor. They are no longer copied onto it.
- Core replaces `@name` in change values using `effect.getReplacementData(rollData)`. It substitutes text but does **not** do arithmetic: `50*@rank` becomes `50*2`.
- Core calls `ActiveEffect.applyChange()` on its own class, so **overriding that static method in a subclass has no effect**. Overriding the instance method `getReplacementData()` does work.
- Core's pattern for names includes `-` and `.`, so `@det-1` is read as one name. Write `-1+@det` instead.

### Must not change

These existing effects must give the same results after every ticket:

| Source | Key | Value |
|---|---|---|
| Prone | `scores.move` | `divide=2` |
| Swift (`sos2e-core`) | `scores.move` | `percent=100` |
| Unstoppable (`sos2e-core`) | `scores.health` | `percent=100` |
| Size (`sos2e-core`) | `scores.health`, `scores.move`, `scores.defense`, `other.attack` | `modifier=±N`, `percent=100` or `divide=2` |

Fixing problems B and C will correctly change scores that combine halving with another modifier, or that have two multipliers. Those, and the minimum Move from problem D, are the only expected differences.

## Tickets

| # | Ticket | Needs |
|---|---|---|
| 1 | Test runner | - |
| 2 | Score math: halving, separate multipliers and minimum Move | 1 |
| 3 | Resolve variables in item effects | 2 |
| 4 | Luck modifiers | 2 |
| 5 | Unarmored armor and reduced Bulky | 2 |
| 6 | Multi-word specialized skills | 1 |
| 7 | Release check | 2-6 |

Tickets 2-5 all edit `actor.js`. Merge them one at a time.

#### 1. Test runner

1. Add `"test": "node --test"` to `package.json`. Add no dependencies. If ticket 1 of `MULTI_MECHANIC_SUPPORT.md` has already done this, skip to step 2.
2. Create `tests/modifiers.test.mjs`. `modifiers.js` can be imported in Node if a minimal global is set first: `globalThis.game = { settings: { get: () => false }, system: { id: 'saga-machine' } }`.
3. Cover today's correct behavior: parsing, boons, banes, modifiers, percent, and `divide=2` alone.

Node warns that `package.json` has no `"type"`. That is harmless. Do not add `"type": "module"` unless the Parcel build is shown to still work.

**Done when:** `npm test` passes and `npm run build` still works.

#### 2. Score math: halving, separate multipliers and minimum Move

Problems B, C and D.

1. In `total_modifiers()`, `divide *= m.divide || 0` makes the total 0 whenever any modifier has no `divide`. Treat a missing `divide` as 1.
2. Treat each modifier's `percent` as its own multiplier, and multiply them together instead of adding them. A ranked trait is one modifier, so Toughness 2 (`percent=50*@rank`) is still ×2.
3. Move the formula out of `calculate_score()` into a pure function that can be tested. Follow "Order of modifiers": add the flat modifiers, apply multipliers that are not whole numbers (Toughness), then whole ones, then divide. Round down after each step, and use whole-number math to avoid floating-point errors.
4. For characters, calculated Move is never below 1. Scores in custom mode are left alone.

**Done when** these pass as unit tests:

| Base | Modifiers | Result |
|---|---|---|
| 6 | `divide=2` | 3 |
| 6 | `divide=2`, `modifier=1` | 3 |
| 6 | `divide=2`, `modifier=-2` (Fatigue in Bulky 2 armor) | 2 |
| 16 | `percent=50` | 24 |
| 8 | `modifier=-1`, `percent=50`, `percent=100` | 20 |
| 13 | `percent=50`, `percent=100` (in either order) | 38 |
| 24 | `percent=150`, `percent=100` | 120 |
| 28 | `percent=100`, `percent=100` | 112 |
| 16 | `percent=100`, `modifier=-4` | 24 |
| 2 (Move) | `modifier=-2` | 1 |

#### 3. Resolve variables in item effects

Problem A. **First reproduce it** in a v14 world: give a character a rank 2 trait with the effect `system.modifiers.scores.move`, `name=Test&modifier=1*@rank`. Move should rise by 2. If it already does, stop and report back.

1. Add a `SagaMachineActiveEffect` class extending `ActiveEffect`, and set `CONFIG.ActiveEffect.documentClass` in `init.js`.
2. Override `getReplacementData(baseData)`. Return a **new** object with the base data plus the short stat names (`str`, `dex`, `spd`, `end`, `int`, `per`, `chr`, `det`) and, if the parent is an item, `rank`.
3. Do the arithmetic in `ModifierSet.parse()` for the numeric parameters, so `50*2` gives 100. Today `parseInt` silently turns it into 50.
   - Accept only numbers, spaces, parentheses and `+ - * /`. Treat anything else as 0 and log a warning. Do not use `Function()` or `eval` on compendium text, as `evaluate_formula()` does now.
   - `URLSearchParams` reads `+` as a space, so encode it first, as `evaluate_formula()` does.
4. Remove the old copying code: `sync_effects()`, `evaluate_effect_variables()`, `evaluate_formula()`, and the hook code that calls them. It is not just unused: turning an item's effect **off** makes `modifiesActor` false, which runs `sync_effects()` and can copy the item's other effects onto the actor, counting them twice.
5. Keep the hook code that handles statuses applied from the token UI.

**Done when:**

- Unit tests cover `50*2`, `-2*3`, `(1+2)*2`, a plain `1`, and rejected input.
- In Foundry, changing the trait's rank or the actor's stat updates the score at once.
- Turning effects off and on, and deleting the trait, leaves no effects behind on the actor.
- Prone, Dazed, Hindered, Hidden and Fixation still work when added from the token UI and by dragging.

#### 4. Luck modifiers

Problem E. `scores.luck.max` is starting Luck. It is typed in rather than calculated.

1. For characters, set the prepared `luck.max` to the saved value plus modifiers from `system.modifiers.scores.luck`, with a minimum of 0. Do this even in custom mode: Luck's box is always unlocked, and nothing on the sheet shows that its custom mode is on. Use the function from ticket 2.
2. `adjust_score()` must read the saved value (`actor._source`), or each click would save the bonus permanently. It is also used for other secondary scores, so check those still work.
3. `CharacterHelper.luck_cost()` must also use the saved value. Otherwise, with the `luck_exp` setting on, Lucky would be paid for twice.
4. Current Luck (`luck.value`) is not changed automatically.

**Done when:** Lucky 2 on a character with starting Luck 5 shows "Starting 7". Clicking it shows 8, and removing the trait then shows 6. Experience spent only counts the trait's cost. `sos2e` characters without Luck effects are unchanged.

#### 5. Unarmored armor and reduced Bulky

Problem F.

1. Add a `natural` modifier parameter, for example `name=Iron Hide&natural=2` on `system.modifiers.scores.armor`. If the character has no armor equipped, the highest `natural` value is the base Armor. If any armor is equipped, it is ignored, even if that armor is worse. "Armor" means an equipped item in the `Armors` group.
2. Add `"bulky": []` to `modifiers.other` for characters in `template.json`. In `armor_properties()`, add its modifiers to Bulky, with a minimum of 0. Armored Mobility will use `modifier=-2`.
3. The Bulky bane and the Move penalty both read that value, so both should follow. A Bulky of 0 gives no bane.

**Done when:** Iron Hide gives Armor 2 unarmored and Armor 1 in a leather jacket. Armored Mobility in Bulky 3 armor gives -1 Move and still has the bane. In Bulky 2 armor there is no penalty and no bane. Damage taken uses the new Armor value.

#### 6. Multi-word specialized skills

Problem G. `Test.lookup_skill()` in `tests.js` finds the name with `this.skill.split(' ')[0]`, so `Alternate Form (Wolf)` looks for a skill called `Alternate` and the character counts as unskilled.

1. Take everything before the final `(...)` as the skill name.
2. Put the parsing in a small pure function with tests.

**Done when:** tests cover `Melee`, `Trade (Chef)`, `Alternate Form (Wolf)` and `Vehicles (Space Craft)`, and an `Alternate Form (Wolf)` test in Foundry uses the skill's rank.

#### 7. Release check

1. Run `npm test`. In a v14 `saga-machine` world, check each problem A-G.
2. Merge, run `npm run build` and commit `dist/`.
3. In `sos2e-foundryvtt`, point the submodule at the new commit, rebuild and commit `dist/`.
4. In a `sos2e` world with `sos2e-core`, compare foes that have Size, Swift or Unstoppable before and after. See "Must not change".
5. Do not bump versions or publish.

**Done when:** both systems load without console errors, and any changed foe scores are listed and explained by problem B, C or D.

## Out of scope

- Lasting Perseverance. Its example adds Determination after Toughness's doubling, unlike every other flat modifier, so it needs its own solution later. `SM_CORE.md` still expects a `bonus` parameter for it and Frail.
- AP. The system does not track it, so traits such as Lightning Speed and Slow stay as text.
- Calculating Lifestyle from Status, Wealthy or Poor.
- Optional boons in the test dialog. Situational traits use actions instead.
- The Ballistic and Reflect armor properties, which the code does not use yet.
