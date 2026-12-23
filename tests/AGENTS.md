# Guide to the tests for AI agents

Read the main [AGENTS.md](../AGENTS.md) first. It has the commands and the rules for every change. "Testing" in the [README](../README.md) covers setup and Foundry versions.

## Where things are

- `*.test.mjs`: rules and math, without Foundry. `support/stand-ins.mjs` has the few pieces of Foundry these need, and makes characters, vehicles and items.
- `foundry/`: what the system needs from Foundry. When a new Foundry version breaks something, look here first. `deprecations.json` lists the known warnings.
- `e2e/`: features, in a real browser. One file per area, named after it.
- `support/world.mjs`: creating things, dice, sheets, chat and waiting. `support/combat.mjs`: combat. `support/cards.mjs`: decks and hands.
- `support/fixtures.mjs`: the `gm` and `player` pages, `login` for other users, `second_tab()` and `reload()`.
- `support/server.mjs`: starts Foundry with a temporary data folder.
- `fixtures/old-world`: a world saved by version 0.6.0. Don't edit it. Tests open a copy.
- `fixtures/fields-0.8.json`: the last `template.json`, with every field that worlds had before data models. Don't edit it.

Use the existing helpers before writing new ones.

## Which kind to write

Use `*.test.mjs` if the rule is only math. Anything that depends on how Foundry behaves goes in `e2e/`, since a pretend Foundry would keep passing after the real one changed.

## Writing tests

- **Expected values come from the printed rules**, never from what the code returns.
- **Real clicks** for the action being tested. Code may do the setup.
- **No fixed delays and no retries.** Wait for the change itself. A test that only sometimes passes is a bug.
- **Use `settle()` before checking that something did *not* happen.** Pass it every page involved.
- **Set the dice** with `set_dice()`, then check `expect_all_dice_rolled()`. Set the cards with `set_deck()` and `set_hand()`, after `use_cards()`. Set wound descriptions with `set_random()`.
- **Sheets redraw after every change.** Wait for one change to be saved before making the next. `edit_fields()` does this.
- **Each test makes its own data**, and passes alone and in any order. The world is emptied after each one.
- **Any unexpected console error fails the test.** If a test causes one on purpose, use `test.use({ allowed_errors: [/message/] })`.
- **The canvas is off by default**, to save time. Tests that use tokens need `test.use({ canvas: true })`.
- **Select by label or a stable attribute**, not by window classes, which change with Foundry.

## Things that cause confusing failures

- An item can only be put in a container after it is created. The system clears `system.container_id` on new items.
- Foundry may create several documents in a different order from the one given. `create_items()` returns them in the right order.
- Foundry's older windows ignore their header buttons for the first half second. Use `close_window()`.
- `npx playwright test <words>` matches the whole path, including the folders above the repo.
- To run several at once, give each its own `--output` folder. Otherwise they delete each other's results.
