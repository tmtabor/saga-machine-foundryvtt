import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { REPO } from './server.mjs';

/**
 * Check that dist/ was built from the current code, since that is what Foundry loads
 *
 * Builds a copy in a temporary folder, so dist/ is never changed. The same code always gives the same files.
 */
export async function check_build() {
    const folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'saga-machine-build-'));
    try {
        fs.copyFileSync(path.join(REPO, 'package.json'), path.join(folder, 'package.json'));
        fs.cpSync(path.join(REPO, 'modules'), path.join(folder, 'modules'), { recursive: true });
        fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(folder, 'node_modules'));
        try { await promisify(execFile)('npm', ['run', 'build'], { cwd: folder }); }
        catch (e) { throw new Error(`The system could not be built.\n${e.stdout}\n${e.stderr}`); }

        const built = files(path.join(folder, 'dist'));
        const current = files(path.join(REPO, 'dist'));
        const changed = [...new Set([...built.keys(), ...current.keys()])]
            .filter(file => !built.get(file)?.equals(current.get(file) ?? Buffer.alloc(0)));
        if (changed.length)
            throw new Error(`dist/ is out of date (${changed.join(', ')}): run \`npm run build\`, then run the tests again.`);
    }
    finally { fs.rmSync(folder, { recursive: true, force: true }); }
}

/**
 * Read every file in a folder
 *
 * @param {string} folder
 * @return {Map<string, Buffer>}
 */
function files(folder) {
    if (!fs.existsSync(folder)) return new Map();
    return new Map(fs.readdirSync(folder).filter(f => f !== '.DS_Store').map(f => [f, fs.readFileSync(path.join(folder, f))]));
}
