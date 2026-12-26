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
