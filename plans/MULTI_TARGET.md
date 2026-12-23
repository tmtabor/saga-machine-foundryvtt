# Attacks against several foes

New branch `multi-target`, from `main`, for 0.8.0. Not pushed or merged until you ask. On approval, this is saved as `plans/MULTI_TARGET.md`.

## What will change
- One roll is compared with every targeted foe's own Defense or Willpower. Each gets its own margin, critical, damage and effects.
- Each foe gets Target, Result, Damage and any effect lines, with a divider between foes. A card with one target looks the same as now.
- **Area attacks** (Blast, Cone or Grenade) deal base damage minus the margin on a miss, never below 0. A critical miss never causes a Grave Wound. Following the Stun rule, a miss that still deals damage also stuns.
- **Auto:** extra hits are worked out per foe, and only on a hit. Ammo is listed once.
- **Apply Damage** goes to every foe on the card that you own, ignoring selected tokens. You get a warning naming any you don't own. Cards that name no target still use the selected tokens.
- **Drag and drop:** a targeted foe's sheet takes its own damage. Any other sheet first shows a prompt with the TN, result and damage worked out from that character's score. If nothing would be dealt, it says so.
- **Push Your Luck** keeps the same foes and TNs. On `main` it currently loses the target.
- **Edit Results** has a section for each foe: success, critical, margin and effects.
- Consequences are still added by hand. No half damage toggle.

## Steps, one commit each
1. **Results per foe** (`modules/game/tests.js`, `damage.js`). Move the margin and damage math into functions that take one foe. The test keeps a list of foes, and its old single-target fields still describe the first, for macros and callbacks.
2. **Area attacks**, using step 1.
3. **Chat card.** One block per foe, marked with who it belongs to. Save the list in the card. Read older cards as having one foe or none.
4. **Apply Damage and drag and drop** (`modules/system/chat.js`). Read each foe's results from the saved test instead of the whole card's text, so one foe's critical can't count for another.
5. **Push Your Luck and Edit Results** for several foes.

Each step includes its tests, `CHANGELOG.md` and a rebuilt `dist/`.

## Details to get right
- Tokens that share one actor count as one foe. Unlinked tokens, such as three Goons, are separate, and their base actor's sheet counts as "not targeted".
- A foe without the score (a stash, or a vehicle against Willpower) or with no TN yet gets a line saying so, and no damage.
- A deleted foe keeps its name on the card and is skipped with a warning.
- The new prompt uses `DialogV2`.

## Testing
- **Without Foundry:** margins, criticals, Feeble, Auto and area misses, using the book's grenade example (total 9 against 11 and 6 deals 6 and 11).
- **In a browser:** three foes with a hit, a miss and a critical; applying as GM and as player; dropping on targeted and other sheets; pushing; editing; old cards.
- Each new test is proven by breaking the feature. Then `npm run test:all`, and a look at the cards in both themes in Chrome.

## Later cost
The cards branch rewrote the same code, so merging this into it will mean redoing parts of steps 1, 3, 4 and 5 there.
