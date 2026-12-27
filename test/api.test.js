// End-to-end API test against the in-memory store (no PocketBase needed).
process.env.PB_URL = '';
delete process.env.ACCESS_KEY;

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

const j = (path, opts) => fetch(base + path, {
	headers: { 'Content-Type': 'application/json' },
	...opts,
});

test('health is ok', async () => {
	const r = await j('/api/health');
	assert.strictEqual(r.status, 200);
});

test('seeded movies are listed', async () => {
	const { movies } = await (await j('/api/movies')).json();
	assert.ok(movies.length >= 4);
	assert.ok(movies.every(m => typeof m.title === 'string'));
});

test('create -> appears in list -> delete -> gone', async () => {
	const created = await (await j('/api/movies', {
		method: 'POST',
		body: JSON.stringify({ title: 'The Thing', year: 1982, status: 'want', categories: 'Horror, Sci-Fi' }),
	})).json();
	assert.strictEqual(created.movie.title, 'The Thing');
	assert.deepStrictEqual(created.movie.categories, ['Horror', 'Sci-Fi']);

	let { movies } = await (await j('/api/movies')).json();
	assert.ok(movies.some(m => m.id === created.movie.id));

	await j(`/api/movies/${created.movie.id}`, { method: 'DELETE' });
	({ movies } = await (await j('/api/movies')).json());
	assert.ok(!movies.some(m => m.id === created.movie.id));
});

test('create without a title is rejected', async () => {
	const r = await j('/api/movies', { method: 'POST', body: JSON.stringify({ title: '  ' }) });
	assert.strictEqual(r.status, 400);
});

test('patch updates status', async () => {
	const { movies } = await (await j('/api/movies')).json();
	const target = movies[0];
	const r = await (await j(`/api/movies/${target.id}`, {
		method: 'PATCH',
		body: JSON.stringify({ status: 'watched' }),
	})).json();
	assert.strictEqual(r.movie.status, 'watched');
});

test('categories endpoint returns distinct sorted values', async () => {
	const { categories } = await (await j('/api/categories')).json();
	assert.deepStrictEqual(categories, [...categories].sort((a, b) => a.localeCompare(b)));
});

test('roll returns a movie', async () => {
	const r = await (await j('/api/roll', { method: 'POST', body: JSON.stringify({ scope: 'all', pool: 'all' }) })).json();
	assert.ok(r.movie || r.empty);
});

test('roll with a bad scope is rejected', async () => {
	const r = await j('/api/roll', { method: 'POST', body: JSON.stringify({ scope: 'sideways' }) });
	assert.strictEqual(r.status, 400);
});

test('pool preview reports a count', async () => {
	const r = await (await j('/api/pool?scope=all&pool=all')).json();
	assert.ok(typeof r.count === 'number');
	assert.ok(r.count >= 4);
});

test('roll excludes the given id', async () => {
	const { movies } = await (await j('/api/movies')).json();
	const exclude = movies[0].id;
	for (let i = 0; i < 40; i++) {
		const r = await (await j('/api/roll', { method: 'POST', body: JSON.stringify({ scope: 'all', pool: 'all', exclude }) })).json();
		if (!r.empty) assert.notStrictEqual(r.movie.id, exclude);
	}
});

test('import adds new movies and skips duplicates', async () => {
	const payload = { movies: [
		{ title: 'Import One', year: 2001, categories: 'Cozy' },
		{ title: 'Import Two', year: 2002, categories: ['Cozy', 'Test'] },
	] };
	const first = await (await j('/api/import', { method: 'POST', body: JSON.stringify(payload) })).json();
	assert.strictEqual(first.added, 2);

	const second = await (await j('/api/import', { method: 'POST', body: JSON.stringify(payload) })).json();
	assert.strictEqual(second.added, 0);
	assert.strictEqual(second.skipped, 2);
});

test('import accepts bare string titles', async () => {
	const r = await (await j('/api/import', {
		method: 'POST',
		body: JSON.stringify({ movies: ['Bare String Movie', '', null, 42] }),
	})).json();
	assert.strictEqual(r.added, 1);
	assert.ok(r.skipped >= 1);
});

test('malformed JSON returns clean JSON, not an HTML stack page', async () => {
	const r = await fetch(base + '/api/movies', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: 'null',
	});
	assert.ok(r.status >= 400 && r.status < 500);
	assert.match(r.headers.get('content-type') || '', /application\/json/);
	const body = await r.json();
	assert.ok(typeof body.error === 'string');
	assert.ok(!/at JSON.parse|node_modules/.test(JSON.stringify(body)));
});

test('pool rejects a bad scope', async () => {
	const r = await j('/api/pool?scope=sideways');
	assert.strictEqual(r.status, 400);
});

test('pool rejects a bad pool value', async () => {
	const r = await j('/api/pool?scope=all&pool=garbage');
	assert.strictEqual(r.status, 400);
});

test('a very long title is capped, not rejected', async () => {
	const r = await (await j('/api/movies', {
		method: 'POST',
		body: JSON.stringify({ title: 'y'.repeat(5000) }),
	})).json();
	assert.strictEqual(r.movie.title.length, 200);
});
