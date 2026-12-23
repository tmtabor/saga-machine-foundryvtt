import fs from 'node:fs';

/**
 * The deprecation warnings that are already known about
 *
 * warning: how the warning begins
 * removed_in: the version of Foundry that removes it
 * source: "browser" if logged to the browser's console, or "package" if listed in Foundry's warnings about the system
 * used_by: where it comes from
 *
 * @type {{warning: string, removed_in: number, source: string, used_by: string}[]}
 */
export const KNOWN_DEPRECATIONS = JSON.parse(
    fs.readFileSync(new URL('../foundry/deprecations.json', import.meta.url), 'utf8'));

/** Is this console message a warning that something will be removed from Foundry? */
export const is_deprecation = message => /Deprecated since Version/.test(message);

/** Find the entry for a warning, if it is known about */
export const known_deprecation = message =>
    KNOWN_DEPRECATIONS.find(d => message.replace(/^(Error|Warning): /, '').startsWith(d.warning));
