/**
 * Loaded into the Foundry process before Foundry itself (node --require), by server.mjs
 *
 * 1. Limits the server to this machine. Foundry has no setting for this: it always listens on every network interface.
 * 2. Stops the server and deletes its data folder if the process that started it goes away without cleaning up.
 */
const fs = require('node:fs');
const net = require('node:net');

const LOOPBACK = '127.0.0.1';
const data_folder = process.env.SAGA_TEST_DATA;

// Foundry calls listen(port, callback) or listen(port, host, callback). Replace any host with the loopback address.
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (port, ...args) {
    if (typeof port !== 'number') throw new Error('The test server may only listen on a port');
    const callback = args.find(arg => typeof arg === 'function');
    return listen.call(this, { port, host: LOOPBACK }, callback);
};

// The parent holds the other end of stdin, and never writes to it. It closes when the parent exits, however that happens.
process.stdin.on('end', () => {
    process.once('exit', () => fs.rmSync(data_folder, { recursive: true, force: true, maxRetries: 5 }));
    process.exit(0);
});
process.stdin.on('error', () => process.exit(0));
process.stdin.resume();
