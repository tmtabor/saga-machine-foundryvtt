import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The root of this repository */
export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** The Foundry application folder: the one that contains main.js */
export const FOUNDRY_APP = path.resolve(process.env.FOUNDRY_APP
    || path.join(os.homedir(), 'Downloads/Foundry Virtual Tabletop.app/Contents/Resources/app'));

/** The license to copy. This is the only file read from the normal Foundry data folder. */
export const FOUNDRY_LICENSE = path.resolve(process.env.FOUNDRY_LICENSE
    || path.join(os.homedir(), 'Library/Application Support/FoundryVTT/Config/license.json'));

/** The parts of the repository that Foundry needs */
const SYSTEM_FILES = ['dist', 'images', 'lang', 'packs', 'styles', 'templates', 'system.json', 'template.json',
    'LICENSE.txt'];

const GUARD = path.join(REPO, 'tests/support/guard.cjs');
const START_TIMEOUT = 60_000;
const STOP_TIMEOUT = 10_000;

/** Every server started by this process that has not been stopped yet */
const running = new Set();

// The last resort if the process exits without stopping its servers
process.on('exit', () => {
    for (const server of running) {
        server.child?.kill('SIGKILL');
        remove_folder(server.data_folder);
    }
});

// Outside of Playwright, which handles these itself, turn a signal into a normal exit so that the above runs
export function exit_on_signals() {
    for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]])
        process.once(signal, () => process.exit(code));
}

/**
 * The version of the Foundry application being tested
 *
 * @return {{generation: number, build: number, version: string}}
 */
export function foundry_version() {
    const file = path.join(FOUNDRY_APP, 'package.json');
    if (!fs.existsSync(path.join(FOUNDRY_APP, 'main.js')) || !fs.existsSync(file))
        throw new Error(`Foundry was not found at ${FOUNDRY_APP}. Set FOUNDRY_APP to the folder that contains main.js.`);
    const { generation, build } = JSON.parse(fs.readFileSync(file, 'utf8')).release;
    return { generation, build, version: `${generation}.${build}` };
}

/**
 * Start a separate Foundry server, with its own temporary data folder, that only this machine can reach
 *
 * @param {object} [options]
 * @param {string} [options.system]   The built system to test. Defaults to this repository.
 * @param {string} [options.world]    A world folder to copy. Defaults to a new, empty world.
 * @param {boolean} [options.setup]   Stay on Foundry's setup screen instead of opening the world
 * @param {string} [options.save_to]  A new folder to copy the world to once the server has stopped
 * @return {Promise<{url: string, data_folder: string, world_folder: string, log: function(): string,
 *     stop: function(): Promise<void>}>}
 */
export async function start_foundry({ system = REPO, world = null, setup = false, save_to = null } = {}) {
    const { generation } = foundry_version();
    if (!fs.existsSync(FOUNDRY_LICENSE))
        throw new Error('No Foundry license was found. Set FOUNDRY_LICENSE to the location of your license.json.');

    const server = { data_folder: fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'saga-machine-test-')) };
    running.add(server);
    const stop = () => stop_server(server);

    try {
        const world_id = create_data_folder(server.data_folder, { system, world, generation });
        if (save_to) server.save = () =>
            fs.cpSync(path.join(server.data_folder, 'Data/worlds', world_id), save_to, { recursive: true });
        const port = await free_port();
        const url = `http://127.0.0.1:${port}`;

        let log = '';
        let exited = null;
        server.child = spawn(process.execPath, ['--require', GUARD, path.join(FOUNDRY_APP, 'main.js'),
            `--dataPath=${server.data_folder}`, `--port=${port}`, ...(setup ? [] : [`--world=${world_id}`]),
            '--noupnp', '--noupdate', '--noipdiscovery', '--nobackups'], {
            cwd: FOUNDRY_APP,
            env: { ...process.env, SAGA_TEST_DATA: server.data_folder, FORCE_COLOR: '0' },
            stdio: ['pipe', 'pipe', 'pipe'],
            detached: true      // So that Ctrl+C reaches the test runner only, which then stops the server in order
        });
        server.child.on('error', e => exited = e.message);
        server.child.on('exit', (code, signal) => exited ??= `exit code ${code ?? signal}`);
        for (const stream of [server.child.stdout, server.child.stderr])
            stream.on('data', data => log += data);

        await wait_until_ready(`${url}/${setup ? 'setup' : 'join'}`, () => log, () => exited);
        return { url, data_folder: server.data_folder, world_folder: path.join(server.data_folder, 'Data/worlds', world_id),
            log: () => log, stop };
    }
    catch (e) {
        await stop();
        throw e;
    }
}

/**
 * Fill in a new Foundry data folder
 *
 * @param {string} folder
 * @param {{system: string, world: string|null, generation: number}} options
 * @return {string} - The ID of the world
 */
function create_data_folder(folder, { system, world, generation }) {
    // The license, readable by this user only
    fs.mkdirSync(path.join(folder, 'Config'));
    fs.copyFileSync(FOUNDRY_LICENSE, path.join(folder, 'Config/license.json'));
    fs.chmodSync(path.join(folder, 'Config/license.json'), 0o600);
    // Without this file Foundry would copy the options from the normal data folder
    fs.writeFileSync(path.join(folder, 'Config/options.json'), JSON.stringify({
        dataPath: folder, language: 'en.core', upnp: false, telemetry: false, updateChannel: 'stable' }));

    // The system. Always a copy, because Foundry writes to the files in packs/.
    const system_folder = path.join(folder, 'Data/systems/saga-machine');
    fs.mkdirSync(system_folder, { recursive: true });
    for (const file of SYSTEM_FILES)
        fs.cpSync(path.join(system, file), path.join(system_folder, file), { recursive: true, dereference: true });

    // Let versions of Foundry newer than the system allows load it, in this copy only
    const manifest_file = path.join(system_folder, 'system.json');
    const manifest = JSON.parse(fs.readFileSync(manifest_file, 'utf8'));
    if (parseInt(manifest.compatibility.maximum) < generation) {
        manifest.compatibility.maximum = String(generation);
        fs.writeFileSync(manifest_file, JSON.stringify(manifest, null, 4));
    }

    // The world
    const id = 'test-world';
    const world_folder = path.join(folder, 'Data/worlds', id);
    if (world) fs.cpSync(world, world_folder, { recursive: true });
    else fs.mkdirSync(world_folder, { recursive: true });
    const world_file = path.join(world_folder, 'world.json');
    const world_data = world ? JSON.parse(fs.readFileSync(world_file, 'utf8')) : {
        title: 'Test World', system: 'saga-machine', systemVersion: manifest.version, coreVersion: String(generation),
        compatibility: { minimum: '14', verified: String(generation) } };
    fs.writeFileSync(world_file, JSON.stringify({ ...world_data, id }, null, 4));
    return id;
}

/**
 * Wait until the server is running, and the page can be opened
 *
 * @param {string} url - The page
 * @param {function(): string} log
 * @param {function(): string|null} exited
 */
async function wait_until_ready(url, log, exited) {
    const deadline = Date.now() + START_TIMEOUT;
    while (Date.now() < deadline) {
        if (/Software license (requires|verification failed)|Invalid license key/.test(log()))
            throw new Error('Foundry refused the license copied from FOUNDRY_LICENSE. Open this version of Foundry normally, '
                + 'accept the license agreement, then run the tests again.');
        if (exited()) throw new Error(`Foundry stopped while starting (${exited()}).\n${log()}`);

        const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) }).catch(() => null);
        if (response?.status === 200) return;
        // Listening, but showing some other page
        if (response) throw new Error(`Foundry did not open ${new URL(url).pathname}.\n${log()}`);
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(`Foundry did not start within ${START_TIMEOUT / 1000} seconds.\n${log()}`);
}

/**
 * Stop a server and delete its data folder. Does nothing if it has already been stopped.
 *
 * @param {{child: ChildProcess|undefined, data_folder: string}} server
 */
async function stop_server(server) {
    if (!running.has(server)) return;
    const { child } = server;
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
        const exited = new Promise(resolve => child.once('exit', resolve));
        const timer = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT);
        child.kill('SIGTERM');
        await exited;
        clearTimeout(timer);
        server.save?.();
    }
    remove_folder(server.data_folder);
    running.delete(server);
}

function remove_folder(folder) {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

/**
 * Find a port on this machine that is not in use
 *
 * @return {Promise<number>}
 */
function free_port() {
    return new Promise((resolve, reject) => {
        const probe = net.createServer();
        probe.once('error', reject);
        probe.listen(0, '127.0.0.1', () => {
            const { port } = probe.address();
            probe.close(() => resolve(port));
        });
    });
}
