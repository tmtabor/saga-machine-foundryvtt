# Multiple Action Mechanics Plan

Make the action mechanic configurable, so that a world can resolve tests with dice or cards, using the rules of *Saga Machine Unified*, *Shadows Over Sol 2e* or *Age of Ambition*.

Each ticket below can be handed to a separate agent, along with everything above the "Tickets" heading.

## Status

**Tickets 1-12 are done**, on the branch `multi-mechanic-support`, for 0.9.0: worlds can use SoS 2e cards. Still to do from ticket 12 is checking `sos2e`, which waits until 0.9.0 is nearly released. Tickets 13-18 (Age of Ambition) have not been started.

What differs from the plan below:

- **Which pool a stack belongs to** is a flag on the stack, not on the actor or in a hidden setting. Otherwise a copy of a character would share its cards.
- **Every draw goes through the discard pile**, even into a hand. Foundry lets two people mark the same card as drawn, but refuses to put it in one stack twice. Which cards are left is worked out from what is in the hand and discard pile.
- **New pools are dealt a hand at once**, so nobody has to wait for Start Session.
- **`UnifiedMechanic`** has what `DiceMechanic` and `CardMechanic` share. Rolls are no longer saved in chat cards, only draws.
- **Push Your Luck keeps the test's target.** Before, the new card forgot it.
- **All of the work is on one branch**, so `dist/` is committed with each change, as AGENTS.md says. The notes under "Context" are from before the test suite and data models.

## Goals, in priority order

| Priority | Setting ID | Mechanic | Source |
|---|---|---|---|
| Existing | `dice` | Unified / SoS 2e dice. The default. Must keep working as it does today. | SoS 2e pp. 99-103 |
| 1 | `cards` | Unified / SoS 2e cards | SoS 2e pp. 104-106, "Playing With Cards" |
| 2 | `aoa-dice` | Age of Ambition dice, **with the GM's Toolkit variant** | AoA core pp. 313-314, "Appendix: Dice", as changed by *Game Master's Toolkit* p. 12, "Actions" |
| 3 | `aoa-cards` | Age of Ambition cards, **with the GM's Toolkit variant** | AoA core pp. 152-156, as changed by *Game Master's Toolkit* p. 12, "Actions" |

Page numbers are the printed ones. The rules needed are summarized below, so the books are only needed to settle doubts.

**Out of scope:** other AoA subsystems (damage arrays, HP, the Attack score, skill costs). See "Later work".

## Rules reference

"Luck" is called "Edge" in SoS. A character's **Luck score** is `system.scores.luck.max`. The Luck they have left to spend is `system.scores.luck.value`.

### Summary

| | `dice` | `cards` | `aoa-dice` | `aoa-cards` |
|---|---|---|---|---|
| Randomizer | d10 | Card | d10s plus one d4 "flush die" | Card |
| J / Q / K | n/a | 4 / 5 / 6 | n/a | Luck score |
| Skill | Adds rank | Adds rank | Boons or banes | Boons or banes |
| Unskilled | Half the stat, rounded down | Same as `dice` | One bane, full stat | One bane, full stat |
| Boons and banes | Cancel | Cancel | Cancel (Toolkit variant) | Cancel (Toolkit variant) |
| Combination | Pair: same rank, add two | Pair: same rank, add two | Flush: d4 shows 4, add two d10s | Flush: same suit, add all of them |
| Critical failure | Total at or below half TN, or two 1s with a bane | Same as `dice`, or a joker is used | d4 shows 1 and the chosen d10 is a 1 | A joker is used |
| After a critical failure | Not automated today | Draw up to the Luck score; if already there, draw one | Reset Luck to the Luck score | Discard hand, draw a new one equal to the Luck score |
| Push Your Luck | Spend 1, reroll with an extra boon | Replace a card on the table with one from hand, then check stress | Spend 1, reroll with an extra boon | Replace a card on the table with one from hand |
| Other use of Luck | None | None | Lucky Break: change one die to the Luck score | None |
| Stress | If the `stress` setting is on | If the `stress` setting is on | Not used | Not used |

For every mechanic: total = stat + randomizer + modifiers (+ skill rank where it adds). The test succeeds if total >= TN, and critically succeeds if total >= 2 x TN.

### Rules shared by both card mechanics

- A deck has 54 cards: A-10 (ace is worth 1), J, Q, K in four suits, and two jokers.
- Each character has a hand of cards, starting at their Luck score. The GM has one hand for all NPCs, starting at the number of players present.
- With *n* net boons or banes, flip *n* + 1 cards. Boons use the best result, banes the lowest card.
- A joker drawn into a hand is replaced by another card. Jokers never stay in a hand or in the discard pile. Whenever one turns up, the discard pile is shuffled back into the deck.
- A joker that boons allow the player to avoid is not "used", so it causes no critical failure.
- Hands may grow beyond the Luck score.

### Details for each mechanic

**`cards`**
- Pairs need matching **ranks**, not values: a 4 and a J are both worth 4 but are not a pair.
- Pairs only count with net boons.
- With `stress` on, the last card flipped represents a Stress boon. If its value is at or below the character's Stressed value, they panic. After pushing your luck, flip one more card only to check for panic. It does not affect the total.
- A Stressed consequence can be removed by discarding any card from hand.

**`aoa-dice`**
- With *n* net boons or banes, roll *n* + 1 d10s, plus the d4. Net boons use the best result, net banes the lowest d10.
- A flush needs net boons and a 4 on the d4. Add the two highest d10s.
- Push Your Luck rerolls everything, including the d4, with one more boon. This matches `dice`. The appendix instead adds a die to those already rolled; do **not** implement that, because it is unclear which dice remain when the new boon cancels a bane.
- Lucky Break is as printed: it changes one d10 to the Luck score without a reroll.
- The d4 also gives a suit if one is needed: 1 clubs, 2 diamonds, 3 hearts, 4 spades.

**Both AoA mechanics**
- The Toolkit variant replaces the core book's "boons and banes do not cancel out" and "banes discard first". The Toolkit only describes cards, but Thorin has decided that it applies to dice too.
- At most three boons and three banes apply to a test. Apply this limit after adding the skill's boons and banes, and before cancelling.
- Skill ranks: 0 or none is unskilled (one bane), 1 is proficient (no change), 2 is expert (one boon), 3 is master (two boons). Treat higher ranks as 3.
- A test with no skill at all gets no skill boon or bane.
- Half the TN has no special meaning. Two 1s have no special meaning.

**`aoa-cards`**
- A card played from hand replaces a card on the table (Toolkit variant). Do **not** implement the core book's "play a card as a boon".
- A flush adds every card of one suit, and only counts with net boons. Jokers have no suit.

### Worked examples (use these as unit tests)

| # | Mechanic | Setup | Result |
|---|---|---|---|
| 1 | `dice` | One boon, rolls 8, 8 | Pair, 16 |
| 2 | `dice` | Three boons, rolls 6, 6, 6, 9 | Pair, 12 |
| 3 | `dice` | Dex 5, Stealth 3, TN 10, rolls 2 | Total 10, success |
| 4 | `dice` | Spd 7, unskilled, TN 10, rolls 9 | Total 12, success |
| 5 | `dice` | TN 12, total 6 | Critical failure |
| 6 | `cards` | Int 5, Academics 4, TN 12, one bane, 2♠ 10♣ | Total 11, failure |
| 7 | `cards` | Chr 5, Medicine 3, TN 10, two boons, 5♥ Q♠ Q♦ | Pair of queens, total 18 |
| 8 | `cards` | Spd 5, Stealth 2, 3♠ replaced by 10♠; stress flip 2♥ with Stressed 2 | Total 17, panic |
| 9 | `aoa-dice` | Per 7, expert, rolls 6, 6, d4 = 4 | Flush, total 19 |
| 10 | `aoa-dice` | Str 5, unskilled, rolls 1, 5, d4 = 1 | Uses the 1, critical failure |
| 11 | `aoa-dice` | Expert, rolls 3, 5, Lucky Break on the 3, Luck score 5 | 5, 5 (uses 5) |
| 12 | `aoa-cards` | One boon, 10♠ 6♠ | Flush, 16 |
| 13 | `aoa-cards` | Expert with one bane | They cancel: flip one card |
| 14 | `aoa-cards` | Expert with two banes, 4♣ 9♦; 10♦ replaces the 4♣ | One bane, uses the 9♦ |
| 15 | `aoa-dice` | Expert with one bane | They cancel: roll one d10 and the d4, no flush possible |

## Design

### Decisions

1. **One class per mechanic, and `Test` stays the front door.** Callers in combat, sheets, macros and damage keep using `Test`, `actor.test()` and `test_dialog()`.
2. **Rules are pure functions.** Choosing results, finding pairs or flushes and calculating the outcome use plain data and no Foundry globals. They run under `node --test`.
3. **Results are plain records.** Nothing outside `DiceMechanic` or `AoaDiceMechanic` reads a Foundry `Roll`.
4. **Cards are Foundry `Cards` documents**, for saving, syncing and permissions.
5. **One world setting, `mechanic`**, with its default passed to `init_saga_machine()`. `sos2e` keeps dice by default.
6. **Every chat card saves its mechanic ID**, so old cards keep their own rules after the setting changes. Cards with no ID are `dice`.
7. **The best result is chosen automatically.** Letting players choose a worse one can come later.

### Files

```
modules/game/mechanics/
  index.js            registry: get_mechanic(id), active_mechanic(), MECHANIC_CHOICES
  mechanic.js         ActionMechanic base class
  dice.js             DiceMechanic
  cards.js            CardMechanic
  aoa-dice.js         AoaDiceMechanic
  aoa-cards.js        AoaCardMechanic (extends CardMechanic)
  rules/unified.js    pure rules: dice and cards
  rules/aoa.js        pure rules: aoa-dice and aoa-cards
  rules/deck.js       pure card data: ranks, suits, values, the 54-card list
modules/game/card-pool.js   decks, hands and discard piles
tests/*.test.mjs
```

Files in `rules/` may only import each other. Use explicit `.js` extensions, which Node requires.

### Data shapes

A **draw** is one die or card:

```js
{
    kind: 'die',        // 'die', 'flush-die' or 'card'
    rank: '10',         // 'A', '2'...'10', 'J', 'Q', 'K', 'joker'; for dice, the number as a string
    suit: null,         // 'clubs', 'diamonds', 'hearts', 'spades' or null
    value: 10,          // the number used; jokers are 0
    label: '10',        // for display, e.g. 'Q♠'
    stress: false,      // represents a Stress boon
    discarded: false    // not used in the final result
}
```

A **resolution** is what the rules make of the draws:

```js
{ draws, randomizer: 16, combo: 'Pairs!', joker: false }   // combo: 'Pairs!', 'Flush!' or null
```

`resolve` returns new draws with `discarded` set. It does not change its input.

### Mechanic interface

```js
class ActionMechanic {
    static id;                                  // 'dice', 'cards', ...
    static label;                               // shown in the setting
    async draw(test) {}                         // -> draws
    resolve(test, draws) {}                     // -> resolution
    skill_effect(test, stat, rank) {}           // -> { stat, skill, boons, banes }
    outcome(test) {}                            // -> { success, critical, margin }
    luck_options() {}                           // -> [{ id, name, icon, run(test, message) }]
    async after_test(test) {}                   // e.g. note a used joker
    formula(test) {}                            // text for the chat card
    draws_html(test) {}                         // the individual dice or cards
    rolls(test) {}                              // Rolls for the ChatMessage; [] for cards
}
```

`Test.evaluate()` runs: `skill_effect`, `draw`, `resolve`, total, stress check, TN lookup, `outcome`, `after_test`.

`skill_effect` boons and banes are kept apart from `test.boons` and `test.banes`. Otherwise they would be added again when a saved test is evaluated a second time.

### Card pools

- A **pool** is a deck, a hand and a discard pile, each a `Cards` document (types `deck`, `hand`, `pile`).
- Each character owned by a player has a pool. Its stack IDs are flags on the actor. For an unlinked token, use the world actor.
- Everyone else uses the **GM pool**, whose stack IDs are in a hidden world setting.
- Pool stacks have the same owners as the character. Nobody else gets any permission, so hands stay private.
- Creating stacks needs a permission that players may lack, so the active GM's client creates them.
- `luck.value` is a copy of the hand's size, so token bars and existing checks keep working. The hand is the real source.

### Used jokers wait before the hand is refreshed

Pushing your luck happens after the flip and may replace a joker. So:

1. The discard pile is reshuffled at once whenever a joker turns up.
2. If a joker is **used**, the test's ID is saved as `pending_joker` on the pool's hand, and the chat card gets a **Refresh Hand** button.
3. Replacing that joker by pushing your luck clears the flag.
4. The hand refreshes when the button is clicked, or just before the pool's next flip, whichever is first.

The flag is on the hand rather than the message, because players cannot update messages that the GM's client created.

## Context

### Repos and build

- Work in `tmtabor/saga-machine-foundryvtt`. Branch from `main`.
- `tmtabor/sos2e-foundryvtt` includes this repo as the submodule `saga-machine/` and calls `init_saga_machine({...})` with its own defaults. The system ID is then `sos2e`.
- `dist/` is committed and is what Foundry loads. Build with `npm run build` (Parcel). **Do not commit `dist/` on ticket branches.** The minified bundle will conflict.
- The manifest supports Foundry v14 only. API docs: https://foundryvtt.com/api/v14/
- There are no automated tests yet. Ticket 1 adds them.
- Do not change version numbers.

### Current code

- `modules/game/tests.js`
  - `Test` does everything: `roll_syntax`, `make_pairs`, `calc_total`, `check_stress`, `double_ones`, `calc_margin`, `evaluate`, `flavor`, `dice_html`, `content`, `to_chat`, `to_json`, `from_json`.
  - `this.results` is a Foundry `Roll`. Most of those methods read `this.results.dice[0].results` directly.
  - `test_dialog()` gathers input, then calls `evaluate()`, `apply_effects()` and `to_chat()`.
  - The whole test is saved as JSON in a hidden `.test-json` input on the chat card. `to_json` only keeps simple values, plus special cases.
- `modules/system/chat.js`: `add_push_luck` rebuilds the test from that JSON, adds a boon, evaluates it again, takes one Luck and posts a **new** card. `add_edit_test` lets the GM edit results.
- `modules/actor/actor.js`: `actor.test()` runs a test without the dialog. `CharacterHelper.stress()` gives the Stressed value.
- `modules/game/damage.js`: `apply_defense()` uses `test.randomizer` to set the Defense and Willpower TNs.
- `modules/game/combat.js`: `start_of_round()` runs on the GM's client and makes a Defense test, with no TN, for every character.
- `modules/system/config.js` and `modules/init.js`: settings and hooks.
- `templates/partials/character-sidebar.html`: the editable Luck score.
- `styles/framework.css` is shared by both themes (`unified.css`, `sos.css`).

### Foundry behavior to rely on

- **Settings** are always registered under `saga-machine`. Read them with `system_setting()`.
- **Flags** must use `flag_scope()`. A hard-coded `saga-machine` scope breaks under `sos2e`.
- **Asset paths** must use `saga_machine_path()`.
- **Dealing from a deck** puts a copy in the hand and marks the original as drawn. `Cards#recall()` on a **pile** returns only its cards. On a **deck** it takes back everything, hands included, so never use it to reshuffle mid-session.
- **Cards methods** post chat messages by default. Pass `chatNotification: false` where it is accepted.
- **Verify in v14 before relying on it:** which permissions `draw`, `pass` and `recall` need on each stack, and whether core ships usable poker faces.

## Tickets

| # | Ticket | Needs |
|---|---|---|
| 1 | Test runner and pure Unified rules | - |
| 2 | Fix critical failure at exactly half the TN | 1 |
| 3 | Extract `DiceMechanic` | 1, 2 |
| 4 | The `mechanic` setting and Luck options | 3 |
| 5 | Card data and `cards` rules | 1 |
| 6 | Card pools | 5 |
| 7 | `CardMechanic` | 4, 6 |
| 8 | Jokers and refreshing hands | 7 |
| 9 | Session start and Luck sync | 6 |
| 10 | Hand on the character sheet | 9 |
| 11 | Push Your Luck with cards | 8, 9 |
| 12 | Release check for `cards` | 5-11 |
| 13 | AoA skill rules and `aoa-dice` rules | 1 |
| 14 | `AoaDiceMechanic` | 4, 13 |
| 15 | AoA dice Luck: push, Lucky Break, reset | 14 |
| 16 | `aoa-cards` rules | 5, 13 |
| 17 | `AoaCardMechanic` | 11, 16 |
| 18 | Release check for AoA | 15, 17 |

### Phase 0: Foundations

#### 1. Test runner and pure Unified rules

1. Add `"test": "node --test"` to `package.json`. Node's own runner is enough; add no dependencies.
2. Create `rules/unified.js`, copying today's behavior from `Test`:
   - `net_boons(boons, banes)`
   - `resolve_unified(draws, net)`: best, lowest or pair
   - `skill_adds(stat, rank, has_skill)`: adds rank, or halves the stat if unskilled
   - `outcome_unified({ total, tn, net, draws, joker })`: success, critical and margin
3. Two 1s with a bane are a critical failure even if the total succeeds. In that case the margin is 0, as now.
4. With no TN, success, critical and margin are `null`, as now.
5. Do not change `tests.js` yet.

**Done when:** `npm test` passes with examples 1-4, plus tests for banes, two 1s and no TN. The build still works.

#### 2. Fix critical failure at exactly half the TN

The rules say "at or below half the target number". `Test.calc_margin()` uses `this.total < this.tn / 2`, so exactly half is missed.

1. Change it to `<=` there and in `outcome_unified`.
2. Keep this as its own commit, because it changes play for existing users.

**Done when:** example 5 passes, and in Foundry a total of 6 against TN 12 shows "Critical Failure!".

#### 3. Extract `DiceMechanic`

A refactor with no visible change.

1. Add `mechanic.js`, `dice.js` and `index.js`.
2. Give `Test` a `mechanic` property holding the ID, defaulting to `dice`, and a `draws` array. Move dice code into `DiceMechanic`, using the rules from ticket 1.
3. Keep `total`, `randomizer`, `stat_value`, `skill_value`, `success`, `critical`, `margin`, `stressed`, `panic` and `use_pair`, since other code or saved cards use them.
4. Stress dice: mark the last `stress_boons` draws with `stress: true`, matching today's `slice(-stress_boons)`. If boons and banes cancel so that fewer dice remain, all remaining dice may be stress dice.
5. Keep a real `Roll` for the chat message, so dice sounds and animation modules still work. For a pair, core's total must still be the pair's total.
6. `to_json` and `from_json` save `mechanic` and `draws`. For old cards without them, build draws from `results._terms`.
7. Move "Pairs!" to a general `combo` tag.

**Done when:**

- Nothing outside the dice mechanic reads `results.dice`.
- Tests from the dialog, a macro, a sheet and the start of a round look the same as before, including boons, banes, pairs, stress, panic and whispers.
- Push Your Luck and Edit Results work on new cards **and** on cards created before this change.
- Dodge, Parry, Resist and vehicle tests still work.

#### 4. The `mechanic` setting and Luck options

1. Add `mechanic_config` to `config.js`: world scope, String, `requiresReload: true`, choices from the registry. Only registered mechanics appear.
2. Add `mechanic = 'dice'` to the `init_saga_machine()` options and register it.
3. New tests use `active_mechanic()`. Tests loaded from chat use their own ID.
4. Replace the fixed Push Your Luck code with the mechanic's `luck_options()`. Menu entries are built once for the whole log, so register every mechanic's options and show each only if it applies to that message's mechanic.
5. Move the shared ownership and "enough Luck" checks to one place. Today's messages say "Luck"; use the `luck_label` setting.

**Done when:** the setting appears in both `saga-machine` and `sos2e`, defaults to dice, and pushing your luck is unchanged.

### Phase 1: SoS 2e cards (first priority)

#### 5. Card data and `cards` rules

1. In `rules/deck.js`: the 54 cards, labels such as `Q♠`, and `card_value(rank, { face_values })`.
2. In `rules/unified.js`, handle jokers:
   - Value 0, and never part of a pair.
   - With net banes a joker is the lowest card, so it is used.
   - With net boons it is used only if every card is a joker.
   - A used joker is always a critical failure: `success` is false, and the margin is 0 if the total would have succeeded. With no TN, `critical` is true and `success` is false.
3. Pairs compare `rank`.

**Done when:** examples 6-8 pass (without the UI), plus tests for a 4 with a J, jokers with boons, banes and neither, and two jokers.

#### 6. Card pools

Build `card-pool.js` with no UI:

1. `pool_for(actor)` finds the pool. See "Card pools" above for the rules.
2. `create_pool(actor)` and `create_gm_pool()` make and shuffle the stacks. Put them in a folder. Run for all player characters on `ready` when a card mechanic is active, and when ownership changes. Only `game.users.activeGM` does this. Repair a pool if a stack was deleted.
3. `flip(n)` moves cards from the deck to the discard pile and returns draws. If the deck runs out, reshuffle the discard pile and continue.
4. `draw_to_hand(n)` replaces jokers. `discard(card_ids)`. `reshuffle()` returns the discard pile to the deck and shuffles it, leaving hands alone.
5. `flip` and `draw_to_hand` reshuffle after any joker.
6. Queue operations on each pool with `run_in_order()` from `utils.js`. That only covers one client, so if the GM and a player use one deck at once and a draw fails, retry once.
7. Card faces: use core's artwork if it is suitable. Otherwise use simple text faces. Core's preset decks may lack jokers, so build the card list from `rules/deck.js`.

**Done when**, checked from the console with a GM and a player client:

- A player can flip, draw and discard with their own pool, and cannot see another player's hand.
- The cards in a pool always total 54, with no duplicates, after 200 flips and draws.
- Reloading keeps every stack. Nothing is created in worlds using dice.

#### 7. `CardMechanic`

1. Flip through the actor's pool, then resolve with the `cards` rules. Vehicle tests already use a crew member's actor.
2. Chat card: show cards instead of dice, with red suits in red and unused cards faded. `rolls()` returns `[]`. Put shared styles in `framework.css`.
3. Stress: the last flipped card or cards represent Stress boons, as for dice.
4. A joker used as a stress card counts as 0, so it causes panic if the character has any Stress.
5. Show "Critical Failure!" even with no TN, which happens on Defense tests.
6. Register the mechanic in the setting as "Cards (Unified / SoS 2e)".
7. Hide Push Your Luck on these cards until ticket 11.

**Done when:**

- Tests work from the dialog, macros, sheets, tokens and the start of a round, for PCs and NPCs.
- PCs flip from their own decks at the start of a round, and NPCs from the GM's.
- Whispered tests stay private. Edit Results works. Damage can be dragged from the card.

#### 8. Jokers and refreshing hands

Implement "Used jokers wait before the hand is refreshed".

1. Give each test an ID and save it in its JSON.
2. `after_test` saves `pending_joker` if a joker was used.
3. Add the Refresh Hand button in `render_chat_message`, for owners only and only while the flag matches.
4. The `cards` refresh: draw up to the Luck score, or draw one if already there. The GM's hand uses the number of players present as its limit. Make this a method that `aoa-cards` can override.

**Done when:** the hand refreshes once only, by button or on the next flip. It works when the GM's client made the player's test. An avoided joker reshuffles the deck but does not refresh the hand.

#### 9. Session start and Luck sync

1. Add a GM-only **Start Session** button to the Cards sidebar, shown for card mechanics. After a confirmation:
   - Return all cards in every pool to their decks and shuffle.
   - Deal each character their Luck score.
   - Deal the GM a hand. Ask for the number of players present, prefilled with the active non-GM users.
   - Clear any `pending_joker`.
2. When a hand's contents change, the client that made the change updates `luck.value`. The GM pool has no actor, so skip it.
3. For card mechanics, make the sidebar's current Luck value read-only. The Luck score stays editable.

**Done when:** Luck matches the hand size after dealing, drawing, discarding and reloading, on every client. Token bars show it. Worlds using dice are unaffected.

#### 10. Hand on the character sheet

1. For card mechanics, show the hand on the PC sheet, to owners only.
2. Buttons: **Draw** (for weaknesses and rewards), **Discard**, and with the `stress` setting on, **Reduce Stress**, which discards a chosen card and lowers Stressed by one rank, deleting it at 0.
3. Give the GM a button in the Cards sidebar to open the GM hand. Core's hand sheet is fine for this.
4. Announce draws and discards in chat by count. Do not reveal cards that were drawn.

**Done when:** all buttons work for a player without GM help, in both themes, and the sheet updates when the hand changes.

#### 11. Push Your Luck with cards

1. Choosing Push Your Luck opens a dialog showing the flipped cards and the hand. The user picks one of each, and sees the new total before confirming.
2. Any flipped card may be replaced, including one that is not currently used, because that can make a pair.
3. Replace it, discard the played card, then resolve again **without** flipping new cards. Boons and banes stay the same.
4. If `stress` is on, flip one more card to check for panic only. Show it separately on the chat card.
5. Replacing a used joker clears `pending_joker`. If the hand has already been refreshed for that joker, it can no longer be replaced.
6. Apply effects again and post a new card, as the dice version does.
7. For NPCs the GM plays from the GM hand.
8. Build the dialog so `aoa-cards` can use it without the stress step.

**Done when:** example 8 works in Foundry. A replacement can make a pair. A pushed Defense test updates the TNs. Players can push tests that the GM's client made for them, and cannot push without cards.

#### 12. Release check for `cards`

1. Run a full session with a GM and two players: start, tests, pushes, jokers, two combat rounds, stress, damage and a reload.
2. Repeat the main checks in `sos2e` with `mechanic: 'cards'`, looking for flag scope and asset path mistakes.
3. Switch an existing world from dice to cards and back. Old chat cards must still work.
4. Update the README, merge, build and commit `dist/`.

### Phase 2: Age of Ambition dice (second priority)

#### 13. AoA skill rules and `aoa-dice` rules

In `rules/aoa.js`:

1. `skill_boons(rank, has_skill)`: see "Both AoA mechanics". Shared with `aoa-cards`.
2. `aoa_net_boons(boons, banes)`: limits each to three, then cancels them. Takes totals that already include the skill's. Shared with `aoa-cards`.
3. `resolve_aoa_dice(draws, net)`: with net boons, a flush or the best die. With net banes, the lowest die. The flush die is a draw with `kind: 'flush-die'` and never adds to the total.
4. `outcome_aoa(...)`: critical success at 2 x TN. Critical failure only from the mechanic's own rule, always a failure, and with margin 0 if the total would have succeeded.

**Done when:** examples 9-11 and 15 pass, plus tests for the limit of three, no flush without net boons, and a flush with three or more d10s.

#### 14. `AoaDiceMechanic`

1. Roll the d10s and the d4 as one `Roll`, such as `3d10 + 1d4`, so both are animated. Work out the total from the draws, not from the `Roll`.
2. Use the skill rules. Do not add the rank or halve the stat. Show the skill's effect as a tag, such as "Stealth ⊕".
3. Style the flush die differently, and show a "Flush!" tag when it applies.
4. Ignore the `stress` setting.
5. Register the mechanic as "Dice (Age of Ambition)".

**Done when:** examples 9 and 10 can be reproduced in Foundry by fixing the dice results. The start of a round, macros and Edit Results work. Evaluating a saved test again does not add the skill's boons twice.

#### 15. AoA dice Luck: push, Lucky Break, reset

1. **Push Your Luck:** spend 1 Luck, add a boon and evaluate again, exactly as `DiceMechanic` does but without Stress. Share that code. If the test already has three boons, the reroll is allowed but the extra boon has no effect.
2. **Lucky Break:** spend 1 Luck and pick a die to change to the Luck score. Any d10 may be picked, but not the d4.
3. **Critical failure:** show a **Reset Luck** button that sets `luck.value` to the Luck score. Use the same waiting approach as ticket 8, but keep the flag on the actor, so a push can still undo the critical failure first.
4. Lucky Break must not roll any dice. It changes a draw, resolves again and posts a new card.

**Done when:** example 11 works in Foundry. Both options can be used on one test. Luck cannot go below 0, and a reset happens once.

### Phase 3: Age of Ambition cards (third priority)

#### 16. `aoa-cards` rules

1. Face cards are worth the Luck score of the character making the test: `actor.system.scores.luck.max`, including for NPCs.
2. `resolve_aoa_cards(draws, net)`: with net boons, the better of the highest card and the best flush. With net banes, the lowest card.
3. Use `aoa_net_boons` from ticket 13 to limit and cancel boons and banes.
4. Reuse the joker rules from ticket 5 and `outcome_aoa` from ticket 13.

**Done when:** examples 12-14 pass, plus tests for a flush of three cards, two suits competing, a flush including a face card, and a joker beside a flush.

#### 17. `AoaCardMechanic`

1. Extend `CardMechanic`, replacing the card values, skill rules, resolution, outcome and hand refresh.
2. Refresh: discard the whole hand, reshuffle, then draw the Luck score. The GM draws the number of players present.
3. Pushing your luck uses the ticket 11 dialog without the stress flip.
4. A card's value depends on who plays it. Work it out when the card is flipped or played, and save it in the draw.
5. Hide Reduce Stress on the sheet.
6. Register the mechanic as "Cards (Age of Ambition)".

**Done when:** examples 12-14 can be reproduced in Foundry. Replacing a card can make a flush. A used joker replaces the whole hand. The `cards` mechanic still works as before.

#### 18. Release check for AoA

Repeat ticket 12 for `aoa-dice` and `aoa-cards`, then check all four mechanics once in one world by switching the setting.

## Order and handoff

- One branch per ticket. Tickets 1-4 go in order.
- After ticket 1, the pure rules tickets (5, 13) can run alongside the refactor. Tickets 7 and 9 can run in parallel after their dependencies.
- Tickets 13-15 do not depend on cards, so they could start after ticket 4 if a second agent is free.
- Tickets 3, 7 and 14 all touch chat rendering. Merge ticket 3 before starting the others.

## Questions for Thorin

Agents should use the default unless this section has been updated.

| # | Question | Default |
|---|---|---|
| 1 | Can Push Your Luck replace a joker and avoid the critical failure? | **Decided: yes.** Both card rules allow replacing any card on the table. |
| 2 | In `cards`, are two aces with a bane a critical failure, like two 1s on dice? | **Decided: yes** |
| 3 | Does the Toolkit variant (boons and banes cancel) also apply to `aoa-dice`? | **Decided: yes**, and Push Your Luck is a reroll with an extra boon. |
| 4 | In both AoA mechanics, does the limit of three boons and three banes apply before they cancel? | Yes |
| 5 | Can a push in `aoa-dice` go beyond three boons? | No. The reroll is allowed, but the boons stay at three. |
| 6 | Are AoA skill ranks entered as 1, 2 and 3 for proficient, expert and master? | Yes |

## Later work

Not part of this plan, but useful to know about:

- **AoA damage.** Weapons use arrays such as `8/7/6/5/4`, indexed by the value of the card or die used. `Effect.base_damage()` would read that as 87654, and also adds the margin, which AoA does not. Until this is done, AoA attacks need damage worked out by hand.
- **AoA scores.** Attack ((Dex + Int) / 2) and HP (Str + End) do not exist yet. Skill costs also differ.
- **Toolkit options** such as Static Defense (NPC Defense TN = Defense + Luck) and Median Damage.
- **Unified dice.** Regaining Luck after a critical failure, a shared GM pool of Luck, and keeping the better result after a push are in the rules but not automated.
- **Repeated effects.** `apply_effects()` saves the extra hits from the Auto property with the test, so pushing your luck keeps the old number of hits even if the margin changes.
- **Quotes in saved tests.** `Test.content()` puts JSON inside a single-quoted attribute, so an apostrophe in a skill or consequence name could break the card.
