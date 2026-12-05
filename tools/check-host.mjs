// Dev check: drives the compiled native host over the real native-messaging
// protocol (4-byte LE length + JSON) and asserts start / status / stop / test.
//
//   ARAL_SINGBOX=/path/to/sing-box node tools/check-host.mjs [path-to-host]
//
// The test config points at a closed local port, so `test` must fail quickly
// with a clear error instead of hanging.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';

const require = createRequire(import.meta.url);
const parser = require('../extension/common/parser.js');
const singbox = require('../extension/common/singbox.js');

const hostPath = process.argv[2] || '/tmp/aral-vpn-host';
if (!existsSync(hostPath)) {
  console.error(`host binary not found: ${hostPath} (build it first)`);
  process.exit(1);
}

const LOCAL_PORT = 2499;
const link = 'vless://11111111-2222-3333-4444-555555555555@127.0.0.1:9?security=none&type=tcp#probe';
const parsed = parser.parseLink(link);
const liveConfig = singbox.buildConfig(parsed.outbound, {
  port: LOCAL_PORT,
  apiPort: 2500,
  secret: 'test'
});
const testConfig = singbox.buildTestConfig(parsed.outbound);

const child = spawn(hostPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
let buffer = Buffer.alloc(0);
const queue = [];

child.stdout.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 4) {
    const length = buffer.readUInt32LE(0);
    if (buffer.length < 4 + length) break;
    const payload = JSON.parse(buffer.subarray(4, 4 + length).toString('utf8'));
    buffer = buffer.subarray(4 + length);
    const next = queue.shift();
    if (next) next(payload);
  }
});

child.stderr.on('data', (chunk) => process.stderr.write(chunk));

function call(message, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${message.action}`)), timeoutMs);
    queue.push((payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
    const body = Buffer.from(JSON.stringify(message), 'utf8');
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length, 0);
    child.stdin.write(Buffer.concat([header, body]));
  });
}

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

try {
  const status = await call({ action: 'status' });
  check('status responds', status.ok === true, `core=${status.core_version || 'missing'}`);

  const started = await call({ action: 'start', config: liveConfig }, 30000);
  check('start brings the core up', started.ok === true && started.port === LOCAL_PORT, started.error || `port ${started.port}`);

  const running = await call({ action: 'status' });
  check('status reports running', running.status === 'running');

  const stopped = await call({ action: 'stop' });
  check('stop returns', stopped.ok === true && stopped.status === 'stopped');

  const afterStop = await call({ action: 'status' });
  check('status reports stopped', afterStop.status === 'stopped');

  const probe = await call({ action: 'test', config: testConfig }, 35000);
  check(
    'test fails cleanly for a dead server',
    probe.ok === false && typeof probe.error === 'string' && probe.error.length > 0,
    probe.error
  );

  const unknown = await call({ action: 'nope' });
  check('unknown action rejected', unknown.ok === false && /ناشناخته/.test(unknown.error));
} catch (err) {
  check('harness completed', false, err.message);
} finally {
  child.stdin.end();
  child.kill();
}

const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} host check(s) failed` : 'all host checks passed');
process.exit(failed ? 1 : 0);
