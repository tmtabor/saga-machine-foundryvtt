/**
 * Active effects on traits, armor and consequences, and the scores they give
 *
 * The rules and the stat blocks these numbers come from are in plans/BUG_FIXES.md
 */
import { test, expect } from '../support/fixtures.mjs';
import { armor, close_window, create_actor, create_items, enter, field, get, item_row, open_sheet, open_tab, trait, update,
    window_titled } from '../support/world.mjs';

const toughness = rank => trait('Toughness', { 'scores.health': 'percent=50*@rank' }, { rank });
const villain = trait('Villain', { 'scores.health': 'percent=100' });
const unstoppable = trait('Unstoppable', { 'scores.health': 'percent=100' });
const fleet_of_foot = rank => trait('Fleet of Foot', { 'scores.move': 'name=Fleet of Foot&modifier=1*@rank' }, { rank });
const crippled = trait('Crippled', { 'scores.move': 'modifier=-2' });
const iron_hide = trait('Iron Hide', { 'scores.armor': 'natural=2' });
const armored_mobility = trait('Armored Mobility', { 'other.bulky': 'modifier=-1*@rank' }, { rank: 2 });

/** Create a character and open its sheet */
async function character(gm, data) {
    const alice = await create_actor(gm, { name: 'Alice', ...data });
    return { alice, sheet: await open_sheet(gm, alice) };
}

test('changing the rank of a trait changes the score', async ({ gm }) => {
    const { sheet } = await character(gm, { items: [fleet_of_foot(1)] });
    await expect(field(sheet, 'Move')).toHaveValue('6');
    await item_row(sheet, 'Fleet of Foot 1').locator('.item-edit').click();
    await enter(window_titled(gm, 'Fleet of Foot').locator('[name="system.rank"]'), 3);
    await expect(field(sheet, 'Move')).toHaveValue('8');
});

test('changing a stat changes an effect that uses it', async ({ gm }) => {
    const { sheet } = await character(gm, { items: [trait('Stubborn', { 'scores.health': 'modifier=-1+@det' })] });
    await expect(field(sheet, 'Health')).toHaveValue('14');     // 5 + 5 + (5 - 1)
    await enter(field(sheet, 'Det'), 8);
    await expect(field(sheet, 'Health')).toHaveValue('17');
});

test.describe('Health of characters in the books', () => {
    const size = modifier => trait('Size', { 'scores.health': modifier });
    for (const [name, strength, endurance, items, health] of [
        ['Hans of the Modin', 4, 4, [size('modifier=-1'), toughness(1), villain], 20],
        ['Nudoon Hardak', 7, 6, [toughness(1), villain], 38],
        ['Nudoon Hardak, with the traits in the other order', 7, 6, [villain, toughness(1)], 38],
        ['Baron Kaluhn', 6, 6, [toughness(1), villain], 36],
        ['Krensch Deeb', 8, 8, [toughness(2), villain], 64],
        ['Supreme Priestess Itoe', 12, 12, [toughness(3), villain], 120],
        ['Corpse glom', 12, 11, [size('percent=100'), villain], 92],
        ['Charlie', 14, 14, [size('percent=100'), unstoppable], 112]
    ])
        test(name, async ({ gm }) => {
            const { sheet } = await character(gm, { stats: { strength, endurance }, items });
            await expect(field(sheet, 'Health')).toHaveValue(String(health));
        });
});

test('Frail is a flat -4 Health, before doubling', async ({ gm }) => {
    const { sheet } = await character(gm, { items: [trait('Frail', { 'scores.health': 'modifier=-4' }), villain] });
    await expect(field(sheet, 'Health')).toHaveValue('12');
});

test.describe('Move', () => {
    /** Prone, as it is in the system's own compendium */
    const prone = gm => gm.evaluate(async () => {
        const pack = game.packs.get('saga-machine.consequences');
        return (await pack.getDocument(pack.index.getName('Prone')._id)).toObject();
    });

    test('is halved by Prone, after adding other modifiers', async ({ gm }) => {
        const { alice, sheet } = await character(gm, { items: [fleet_of_foot(2)] });
        await expect(field(sheet, 'Move')).toHaveValue('7');
        await create_items(gm, alice, await prone(gm));
        await expect(field(sheet, 'Move')).toHaveValue('3');
        await open_tab(sheet, 'Combat');
        await item_row(sheet, 'Prone').locator('.item-delete').click();
        await expect(field(sheet, 'Move')).toHaveValue('7');
    });

    test('is never less than 1', async ({ gm }) => {
        const { sheet } = await character(gm, { stats: { speed: 2, endurance: 2, determination: 2 }, items: [crippled] });
        await expect(field(sheet, 'Move')).toHaveValue('1');
    });
});

test.describe('armor', () => {
    test('Iron Hide only counts while unarmored', async ({ gm }) => {
        const { sheet } = await character(gm, { items: [iron_hide, armor('Vest', 'Armor 1')] });
        await expect(field(sheet, 'Arm')).toHaveValue('1');
        await open_tab(sheet, 'Inventory');
        await item_row(sheet, 'Vest').locator('.item-equip').click();
        await expect(field(sheet, 'Arm')).toHaveValue('2');
        await item_row(sheet, 'Vest').locator('.item-equip').click();
        await expect(field(sheet, 'Arm')).toHaveValue('1');
    });

    /** The modifiers listed when testing a stat */
    async function modifiers(gm, sheet, label) {
        await sheet.locator('label').getByText(label, { exact: true }).click();
        const dialog = window_titled(gm, 'Make Test');
        await expect(dialog.locator('tags').first()).toBeVisible();
        const tags = await dialog.locator('tag').evaluateAll(tags => tags.map(t => t.getAttribute('value')));
        await close_window(dialog);
        return tags;
    }

    test('Bulky lowers Move, and gives a bane to Speed', async ({ gm }) => {
        const { sheet } = await character(gm, { items: [armor('Plate', 'Armor 5', 'Bulky 3')] });
        await expect(field(sheet, 'Move')).toHaveValue('2');
        expect(await modifiers(gm, sheet, 'Spd')).toContain('Bulky ⊖');
        expect(await modifiers(gm, sheet, 'Str')).not.toContain('Bulky ⊖');
    });

    test('Bulky never lowers Move below 1', async ({ gm }) => {
        const { sheet } = await character(gm, { items: [armor('Plate', 'Armor 5', 'Bulky 9')] });
        await expect(field(sheet, 'Move')).toHaveValue('1');
    });

    test('Armored Mobility ignores up to two ranks of Bulky', async ({ gm }) => {
        const { alice, sheet } = await character(gm, { items: [armored_mobility, armor('Plate', 'Armor 5', 'Bulky 2')] });
        await expect(field(sheet, 'Move')).toHaveValue('5');
        expect(await modifiers(gm, sheet, 'Spd')).not.toContain('Bulky ⊖');
        const plate = await gm.evaluate(uuid => fromUuidSync(uuid).items.getName('Plate').uuid, alice);
        await update(gm, plate, { 'system.properties': ['Armor 5', 'Bulky 3'] });
        await expect(field(sheet, 'Move')).toHaveValue('4');
        expect(await modifiers(gm, sheet, 'Spd')).toContain('Bulky ⊖');
        // And never makes anyone faster than they would be without armor
        await update(gm, plate, { 'system.properties': ['Armor 5', 'Bulky 1'] });
        await expect(field(sheet, 'Move')).toHaveValue('5');
    });
});

test.describe('Luck', () => {
    const starting = sheet => sheet.locator('.score-secondary').filter({ hasText: 'Starting' });

    test('Lucky and Unlucky change starting Luck, without changing what is saved', async ({ gm }) => {
        const lucky = trait('Lucky', { 'scores.luck': 'modifier=1*@rank' }, { rank: 3 });
        const { alice, sheet } = await character(gm, { items: [lucky] });
        await expect(starting(sheet)).toHaveText('Starting 8');
        await create_items(gm, alice, trait('Unlucky', { 'scores.luck': 'modifier=-1' }));
        await expect(starting(sheet)).toHaveText('Starting 7');
        expect(await get(gm, alice, 'system.scores.luck.max', true)).toBe(5);
    });

    test('Lucky applies in custom mode too', async ({ gm }) => {
        const lucky = trait('Lucky', { 'scores.luck': 'modifier=1*@rank' }, { rank: 2 });
        const { sheet } = await character(gm, { items: [lucky], system: { scores: { luck: { custom: true, max: 3 } } } });
        await expect(starting(sheet)).toHaveText('Starting 5');
    });
});
