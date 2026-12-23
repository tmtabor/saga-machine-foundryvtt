# Changelog

Notable changes to Saga Machine Unified for players, GMs and developers, newest first. Tests, plans and small internal changes are left out.

Versions are kept the same as those of [Shadows Over Sol 2e](https://github.com/tmtabor/sos2e-foundryvtt), which includes this system. Some numbers were therefore only released there.

## 0.9.0 (unreleased)

### Added
- Links and inline rolls work in the descriptions of items and the notes of actors.
- **Play with cards instead of dice.** Choose "Cards (Unified / SoS 2e)" for the new Action Mechanic setting. Dice are still the default.
  - Every player's character has a deck, a discard pile and a hand, which is shown on the character sheet. The GM has a hand for all NPCs. Luck is the number of cards in hand.
  - Push Your Luck plays a card from your hand in place of one on the table, and shows the new total before you decide.
  - Using a joker is a critical failure. A button on its chat card then refreshes your hand.
  - GMs have Start Session and Open GM Hand buttons in the Cards tab of the sidebar.
  - With Stress on, discard a card on the character sheet to lower Stressed.

### Changed
- The sheets of actors and items, and every dialog, use Foundry's newer kind of window, which has a new title bar. Its menu has options that used to be buttons, such as Sheet and Prototype Token. Foundry v16 will stop supporting the older kind.
- The system defines its fields with data models instead of `template.json`, which Foundry v16 will stop supporting. Older worlds are converted as they load.
- For macros and modules: the ID of an item's container is now `system.container_id` instead of `system.parent`. Foundry no longer saves fields that the system doesn't define. `plans/DATA_MODELS.md` lists them all.

### Fixed
- A total of exactly half the target number is now a critical failure, as in the rules. Before, it had to be less than half.
- Pushing your luck on an attack keeps its target, so the new card says Hit or Miss instead of Success or Failure.
- Removing all of a card's effects with Edit Results now removes them.
- Numbers that were saved as text in older worlds no longer cause wrong scores, such as a Strength of 7 and an Endurance of 6 making a Health of 76.

## 0.8.0 (unreleased)

**Requires Foundry v14.** Foundry v13 and earlier are no longer supported.

### Added
- Mark a combatant's turn as complete in the combat tracker.
- GMs can drag combatants to reorder them within their part of the round.
- Modifiers to starting Luck, natural armor, and modifiers to Bulky, all through active effects.
- A test suite that checks the system against a real copy of Foundry. See "Testing" in the [README](README.md).

### Changed
- The defenses card groups PCs and NPCs in separate boxes, and only GMs can see it.
- Only GMs can change the combat round.
- Consequences are looked for on the actor, then in the world, then in the compendiums. Blank ones are no longer added to the world.
- Applying damage to a stash skips it with a warning, instead of causing an error.
- An action's modifiers and properties are saved when you leave the box, so you can type several in a row. Closing the sheet keeps one that you were still typing.
- Edit Results is only offered on test cards.

### Fixed

**Combat**
- Turns were skipped at the start of combat, and when switching between fast and slow.
- New rounds failed when a combatant had no actor.

**Damage and consequences**
- Consequences could be deleted right after they were added.
- Dying didn't add up when several hits landed at once.
- Hindered could be added more than once for the same encumbrance.
- Healing a wound to 0 asked which wound to remove.
- With several browser tabs open, each tab responded to the same change.
- Apply Damage and sharing out a stash's money failed when the canvas was disabled.

**Scores and traits**
- Halving and doubling are now applied after flat modifiers, and separate doublings multiply together.
- Move is never less than 1.
- Variables and math didn't work in effects on items.
- The rank wasn't found for specialized skills with more than one word in their name.

**Items and compendiums**
- Items couldn't be reliably dragged in and out of containers.
- Images were missing for Stunned and Fixation, and for compendium entries when used in Shadows Over Sol.
- An action's modifiers and properties could be saved as text instead of a list.

## 0.6.0 (2026-05-20)

Not released separately.

### Added
- Support for Foundry v13, and first support for v14.
- A Shadows Over Sol theme and compendiums.
- Settings to rename Luck, money, origins and paths.
- Stress, and the Stressed consequence.
- Track the uses of an item, and roll attacks from the Inventory tab.
- Attacks with unequipped weapons are listed on the Combat tab, unless the weapon is in a container.
- The Str X property.
- Other systems can include Saga Machine, and choose their own settings.

### Changed
- Obstacles and legs up are highlighted for chases.

### Fixed
- Bulky wasn't applied automatically.
- The round number was off by one.
- Players couldn't use Apply Damage without selecting a token.
- Several modifiers that divide a score were combined incorrectly.

## 0.5.0 (2024-10-18)

The first beta release.

### Added
- Support for Foundry v12.
- An action item type, which replaces attacks tied to items.
- Attack options: actions that use the damage and properties of the character's equipped weapon.
- Attacks, damage and crew positions on vehicle sheets.
- Blank origins and paths can be added directly to character and vehicle sheets.
- Stash and vehicle actors, NPC sheets, and limited sheets for actors that a player can't fully see.
- Containers, and dragging items between actors.
- Active effects that modify scores and tests, with variables such as `@rank`.
- Standard consequences in the token status menu, and a compendium of them.
- Fast and slow turns, and automatic Defense tests each round.
- Push Your Luck and Edit Results, by right-clicking a chat card.
- The Pierce, Stun, Feeble, Ignores, Bulky, Powered and Auto properties.

### Changed
- Weaknesses are now traits.

## 0.3.0 (2023-08-17)

Alpha release, with the first support for the Saga Machine Unified rules.

## 0.1.0 (2023-04-06)

Test release.
