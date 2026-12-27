// Access-gate + PWA-launch tests. Runs with ACCESS_KEY set (separate process
// from the other suites, so the env change is isolated).
//
// Covers the home-screen bug: iOS launches an installed app from the manifest
// start_url and drops the page query string, so a URL-only key never reaches
// it. We bake the key into the manifest link + start_url, and also set a
// cookie on the first keyed visit.

process.env.PB_URL = '';
process.env.ACCESS_KEY = 'secret-key-123';

const test = require('node:test');
const assert = require('node:assert');
const { app } = require('../server');

let server;
let base;

test.before(async () => {
	server = app.listen(0);
	await new Promise(r => server.once('listening', r));
	base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

test('API without a key is unauthorized', async () => {
	const r = await fetch(base + '/api/movies');
	assert.strictEqual(r.status, 401);
	assert.deepStrictEqual(await r.json(), { error: 'unauthorized' });
});

test('API with the key in the query is allowed', async () => {
	const r = await fetch(base + '/api/movies?k=secret-key-123');
	assert.strictEqual(r.status, 200);
});

test('a wrong key is still unauthorized', async () => {
	const r = await fetch(base + '/api/movies?k=nope');
	assert.strictEqual(r.status, 401);
});

test('a keyed request sets the cookie, and the cookie alone authorizes', async () => {
	const r = await fetch(base + '/api/movies?k=secret-key-123');
	const setCookie = r.headers.get('set-cookie') || '';
	assert.match(setCookie, /mj_key=/);
	const cookie = setCookie.split(';')[0];

	const r2 = await fetch(base + '/api/movies', { headers: { Cookie: cookie } });
	assert.strictEqual(r2.status, 200, 'the cookie alone should authorize');
});

test('the shell carries the key into the manifest link', async () => {
	const html = await (await fetch(base + '/?k=secret-key-123')).text();
	assert.match(html, /manifest\.webmanifest\?k=secret-key-123/);
});

test('the manifest start_url carries the key when present', async () => {
	const m = await (await fetch(base + '/manifest.webmanifest?k=secret-key-123')).json();
	assert.match(m.start_url, /k=secret-key-123/);
});

test('the manifest start_url is plain when there is no key', async () => {
	const m = await (await fetch(base + '/manifest.webmanifest')).json();
	assert.strictEqual(m.start_url, '/');
});

test('the shell without a key leaves the manifest link untouched', async () => {
	const html = await (await fetch(base + '/')).text();
	assert.match(html, /href="\/manifest\.webmanifest"/);
	assert.ok(!html.includes('manifest.webmanifest?k='));
});
