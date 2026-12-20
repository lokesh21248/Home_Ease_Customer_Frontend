const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/api/requestTransport.ts'), 'utf8');
const transport = {};
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('exports', js)(transport);
const { gatewayUrls, fetchWithTimeout, RequestTimeout } = transport;

test('one gateway override updates REST and socket defaults', () => {
  const base = 'https://example.org/api/v1';
  assert.deepEqual(gatewayUrls('  ' + base + '// '), {
    base, dispatch: base, tracking: base, socket: 'wss://example.org/ws',
  });
});

test('dedicated endpoints retain precedence', () => {
  const urls = gatewayUrls('http://localhost/api/v1', 'https://d', 'https://t', 'wss://s/ws');
  assert.equal(urls.dispatch, 'https://d');
  assert.equal(urls.tracking, 'https://t');
  assert.equal(urls.socket, 'wss://s/ws');
});

function block(t) {
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((_, reject) => {
    signal.throwIfAborted();
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
}

test('elapsed deadline is distinguished from a caller cancellation', async t => {
  block(t);
  await assert.rejects(fetchWithTimeout('test', {}, 5), RequestTimeout);
});

test('cancelling before or during a request keeps AbortError', async t => {
  block(t);
  const c = new AbortController();
  const pending = fetchWithTimeout('test', { signal: c.signal });
  c.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(fetchWithTimeout('test', { signal: c.signal }), { name: 'AbortError' });
});

test('HTTP errors and transport failures remain distinct', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  assert.equal((await fetchWithTimeout('test', {})).status, 503);
  globalThis.fetch.mock.mockImplementation(async () => { throw new TypeError('offline'); });
  await assert.rejects(fetchWithTimeout('test', {}), /offline/);
});

test('concurrent checks share a request per PIN and a later check reads fresh data', async () => {
  let calls = 0;
  const check = transport.sharePendingReads(async pin => ({ pin, id: ++calls }));
  const first = check('500078');
  assert.equal(first, check('500078'));
  assert.equal((await check('500010')).pin, '500010');
  assert.equal((await first).id, 1);
  assert.equal((await check('500078')).id, 3);
});

test('a failed availability check does not block a retry', async () => {
  let attempts = 0;
  const check = transport.sharePendingReads(async () => {
    if (++attempts === 1) throw new Error('offline');
    return true;
  });
  await assert.rejects(check('500078'), /offline/);
  assert.equal(await check('500078'), true);
});

test('separate Railway GPS host still defaults socket to Core for booking topics', () => {
  const urls = gatewayUrls('https://core.example.org/api/v1', undefined, 'https://tracking.example.org/api/v1');
  assert.equal(urls.tracking, 'https://tracking.example.org/api/v1');
  assert.equal(urls.socket, 'wss://core.example.org/ws');
});
test('booking snapshot and booking route explicitly use Core REST', () => {
  const client = fs.readFileSync(require.resolve('../src/api/client.ts'), 'utf8');
  const snapshot = client.slice(client.indexOf('getTrackingSnapshot:'), client.indexOf('getBookingRoute:'));
  const route = client.slice(client.indexOf('getBookingRoute:'), client.indexOf('updateLocation:', client.indexOf('getBookingRoute:')));
  assert.match(snapshot, /\$\{BASE_URL\.replace/);
  assert.doesNotMatch(snapshot, /TRACKING_BASE_URL/);
  assert.match(route, /\$\{BASE_URL\}\/tracking\//);
});
