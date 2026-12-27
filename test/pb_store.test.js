// Regression test: the server-side PocketBase SDK has auto-cancellation ON by
// default, which aborts an in-flight request whenever a second request with the
// same key starts. Our /api/movies and /api/categories endpoints both call
// store.list() concurrently (the frontend fires them together on load, and
// again after adding a movie), so one of them was being auto-aborted and the
// message surfaced to the player as
//   "The request was aborted (most likely autocancelled; ...)"
// Disabling auto-cancellation on the shared server-side client fixes it.

const test = require('node:test');
const assert = require('node:assert');

process.env.PB_URL = 'http://pb.test';
process.env.PB_ADMIN_EMAIL = 'admin@example.test';
process.env.PB_ADMIN_PASSWORD = 'secret';
process.env.PB_COLLECTION = 'movie_jar_movies';

const realFetch = global.fetch;
const stats = { aborts: 0, maxInFlight: 0, inFlight: 0 };

global.fetch = (url, opts = {}) => {
	const u = String(url);
	stats.inFlight++;
	stats.maxInFlight = Math.max(stats.maxInFlight, stats.inFlight);
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			stats.inFlight--;
			const authPayload = { token: 'test-token', admin: { id: 'admin1' } };
			const listPayload = {
				page: 1, perPage: 30, totalItems: 1,
				items: [{ id: 'rec1', title: 'A', year: 2000, status: 'want', categories: [], created: '2026-01-01 00:00:00Z' }],
			};
			const payload = u.includes('auth-with-password') ? authPayload : listPayload;
			resolve({
				ok: true, status: 200, url: u,
				json: async () => payload,
				text: async () => JSON.stringify(payload),
			});
		}, 40);
		const onAbort = () => {
			clearTimeout(timer);
			stats.inFlight--;
			stats.aborts++;
			const err = new Error('Aborted');
			err.name = 'AbortError';
			reject(err);
		};
		if (opts.signal) {
			if (opts.signal.aborted) return onAbort();
			opts.signal.addEventListener('abort', onAbort);
		}
	});
};

const store = require('../lib/pb_store');

test('concurrent list() calls do not auto-cancel each other', async () => {
	const [a, b] = await Promise.all([store.list(), store.list()]);
	assert.strictEqual(a.length, 1);
	assert.strictEqual(b.length, 1);
	assert.strictEqual(stats.aborts, 0, 'no PocketBase request should be auto-cancelled');
});

test('list() maps records to the movie shape', async () => {
	const [m] = await store.list();
	assert.deepStrictEqual(m, {
		id: 'rec1', title: 'A', year: 2000, status: 'want', categories: [], created: '2026-01-01 00:00:00Z',
	});
});

test.after(() => { global.fetch = realFetch; });
