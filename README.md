# Saga Machine Unified (FoundryVTT)

![Supported Foundry VTT versions](https://img.shields.io/badge/FoundryVTT%20Compatibility-V14-orange)
![Latest Release](https://img.shields.io/github/v/release/tmtabor/saga-machine-foundryvtt?label=Latest%20Version)

<a href="https://www.tabcreations.com/saga-machine/" target="_BLANK"><img src="https://www.tabcreations.com/media/uploads/tab/saga-machine-logo.png" alt="Saga Machine Logo" width="400"/></a>

This game system supports and enhances the play experience of [Saga Machine Unified](https://www.tabcreations.com/saga-machine/) in [Foundry Virtual Tabletop](http://foundryvtt.com/).

## Installation Instructions

Once Saga Machine Unified for Foundry Virtual Tabletop reaches its 1.0 release you will be able to install it by navigating to the **Install System** dialog on the Setup menu and installing it from there. However, until its 1.0 release, you must do a manual install.

### Install the Latest Release From Github

Open Foundry and go to Game Systems -> Install System. In the Manifest URL field at the bottom of the dialog, insert the following: `https://github.com/tmtabor/saga-machine-foundryvtt/releases/download/latest/system.json`

Alternatively, You may do this by downloading a zip archive from the [Releases Page](https://github.com/tmtabor/saga-machine-foundryvtt/releases).

### Install the Latest Development Code

If you wish to manually install the latest development code, clone this repository into the `Data/systems/saga-machine` folder using the following command: `git clone https://github.com/tmtabor/saga-machine-foundryvtt.git`. 

## Current State

Saga Machine Unified for Foundry Virtual Tabletop is currently in a "beta" state of development. The code is mostly feature complete, but merits further testing and some user interface improvements before its 1.0 release. We plan to move from Beta to 1.0 once we are satisfied with the code's stability and feature set.

**Version 0.5.0**: Beta 1. Increasingly robust feature set, but with some user interface improvements necessary.

**Version 0.4.0**: Refactoring, code cleanup and hardening ahead of its first Beta release. Foundry 12 compatibility.

**Version 0.3.0**: Mostly feature complete, albeit without extensive compendia. Foundry 11 compatibility.

## Development

Changes need to be made to the source code and then transpiled to a minified state using parcel. A run target has been added to make this easier.

> npm run build

## Testing

Everything runs on your own computer. There are three groups of tests:

| Command | Needs Foundry | Checks |
|---|---|---|
| `npm test` | No | Rules and math. Takes a second. |
| `npm run test:foundry` | Yes | That Foundry still has everything the system relies on, and gives no new deprecation warnings |
| `npm run test:e2e` | Yes | That everything works for GMs and players, in a real browser |
| `npm run test:all` | Yes | All three. Takes about 13 minutes. |

While working on a change, run `npm test` and the browser tests for that area. Run `npm run test:all` before merging into `main`, and whenever a new version of Foundry is released.

### Setup

1. Install [Node.js](https://nodejs.org/), then run `npm install`.
2. Run `npx playwright install chromium` to download the browser used for the tests.
3. Have the Node.js or desktop version of Foundry on your computer, with your license already accepted.
4. Tell the tests where it is, if it isn't in the default location:

| Variable | Meaning | Default |
|---|---|---|
| `FOUNDRY_APP` | The Foundry application folder: the one that contains `main.js` | `~/Downloads/Foundry Virtual Tabletop.app/Contents/Resources/app` |
| `FOUNDRY_LICENSE` | The `license.json` to use | `~/Library/Application Support/FoundryVTT/Config/license.json` |

The tests start their own copy of Foundry with a temporary data folder, which only your computer can reach, and delete it afterward. Your license is copied there. Nothing else in your normal Foundry data is read or changed, and you can leave Foundry open.

### Running some of the tests

```
npm run test:e2e -- damage                     # Only tests/e2e/damage.spec.mjs
npm run test:e2e -- damage -g "Pierce"         # Only the tests with this in their name
npm run test:e2e -- damage --headed            # Watch the browser
npm run test:e2e -- damage --repeat-each=3     # Check that they pass every time
```

Foundry loads `dist/`, not `modules/`, so the browser tests stop with a message if you haven't run `npm run build` since your last change.

When a test fails, `test-results/` has a screenshot, the server's log and a trace of everything that happened. Open the trace with `npx playwright show-trace <path to trace.zip>`.

### Testing another version of Foundry

Keep each version in its own folder, and choose one with `FOUNDRY_APP`:

```
FOUNDRY_APP=~/foundry-15/resources/app npm run test:all
```

Run the tests with the old version first, where they should all pass. Whatever then fails with the new version is caused by Foundry. Look at failures from `test:foundry` first, since they often explain the others. Versions newer than `system.json` allows still work, as the limit is raised in the temporary copy.

### Adding a test

- Rules that are only math go in `tests/*.test.mjs`. Use `tests/support/stand-ins.mjs` to load modules that expect Foundry.
- Everything else goes in the file for its area in `tests/e2e/`. Helpers for creating characters, setting dice, opening sheets and so on are in `tests/support/world.mjs` and `tests/support/combat.mjs`.
- Every bug fix should have a test that fails without the fix. Break a new test's feature on purpose to be sure that the test notices.
- Get the expected values from the rules, not from what the code returns.
- Do what a user would. Setting up may be done with code, but click, type and drag for whatever is being tested.
- Don't wait for a length of time. Wait for the change itself, or use `settle()` before checking that something did *not* happen.
- Any error in the browser's console fails the test. If the test causes one on purpose, list it with `test.use({ allowed_errors: [/message/] })`.

`tests/fixtures/old-world` is a small world saved by version 0.6.0, for checking that older worlds still open. It was made by `tests/support/make-old-world.mjs`.

### Deprecation warnings

`tests/foundry/deprecations.json` lists every warning Foundry gives about features it will remove. A warning that isn't on the list fails the test that caused it. Either fix its cause, or add an entry:

| Field | Meaning |
|---|---|
| `warning` | How the warning begins |
| `removed_in` | The version of Foundry that will remove the feature |
| `source` | `browser` if it is in the browser's console, or `package` if Foundry lists it as a problem with the system |
| `used_by` | Which part of the system causes it |

`npm run test:foundry` also reports any entry that no longer happens, so that it can be deleted.

## Notable Features

- Test margin and damage calculation that takes into account size, weapons, armor and traits.
- Inventory management with support for dragging and dropping items into containers, as well as the calculation of total encumbrance.
- Ability to edit and recalculate test results!
- Resolve tests with dice, or with cards as in Shadows Over Sol 2e. Choose with the Action Mechanic setting.
- Easily track Defense, Willpower, fast turns and slow turns in combat.
- Automated consequences! Just drag and drop onto the character sheet!
- Stat, skill and attack modifiers from traits and items.
- Support for stores, stashes, vehicles and mounts.
