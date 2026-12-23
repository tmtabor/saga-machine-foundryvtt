/**
 * Everything in the compendiums that come with the system
 */
import { test, expect } from '../support/fixtures.mjs';
import manifest from '../../system.json' with { type: 'json' };

/** Compendiums that do not have anything in them yet */
const EMPTY = ['bestiary'];

for (const { name } of manifest.packs)
    test(`${name}: every entry opens, and has its images`, async ({ gm }) => {
        test.setTimeout(300_000);
        const { count, problems } = await gm.evaluate(async name => {
            const documents = await game.packs.get(`saga-machine.${name}`).getDocuments();
            const problems = [];
            const loaded = new Map();       // Whether each image exists
            const exists = src => {
                if (!loaded.has(src)) loaded.set(src, fetch(foundry.utils.getRoute(src), { method: 'HEAD' })
                    .then(r => r.ok && /^(image|video)/.test(r.headers.get('content-type'))));
                return loaded.get(src);
            };

            for (const document of documents) {
                // Every image in its data, including those of what is inside it, and in its descriptions
                const images = new Set();
                const search = value => {
                    if (typeof value === 'string')
                        for (const [, src] of value.matchAll(/<img[^>]+src="([^"]+)"/g)) images.add(src);
                    else if (value && typeof value === 'object')
                        for (const [key, inner] of Object.entries(value)) {
                            if (key === 'img' && inner) images.add(inner);
                            else search(inner);
                        }
                };
                search(document.toObject());
                for (const src of images)
                    if (!await exists(src)) problems.push(`${document.name}: missing image ${src}`);

                try {
                    const { sheet } = document;
                    const v2 = sheet instanceof foundry.applications.api.ApplicationV2;
                    await (v2 ? sheet.render({ force: true }) : sheet._render(true));     // An older window's render() does not wait
                    const element = v2 ? sheet.element : sheet.element[0];
                    if (!element?.isConnected || !element.querySelector('.window-content')?.innerText.trim() &&
                        !element.querySelector('.window-content input')) problems.push(`${document.name}: did not open`);
                    await sheet.close({ animate: false });
                } catch (error) {
                    problems.push(`${document.name}: ${error.message}`);
                }
            }
            return { count: documents.length, problems };
        }, name);
        expect(problems).toEqual([]);
        if (!EMPTY.includes(name)) expect(count, 'The compendium should not be empty').toBeGreaterThan(0);
    });
