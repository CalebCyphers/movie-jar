require('dotenv').config();

const path = require('path');
const express = require('express');
const store = require('./lib/store');
const { normalize, validate, STATUSES } = require('./lib/normalize');
const { roll, poolFor } = require('./lib/roll');

const app = express();
app.use(express.json({ limit: '256kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- Access gate -----------------------------------------------------------
// The shared link is the secret. If ACCESS_KEY is set, every /api call must
// carry ?k=<ACCESS_KEY>. No accounts, no sessions. Set ACCESS_KEY in prod.
const ACCESS_KEY = process.env.ACCESS_KEY || '';

function gate(req, res, next) {
	if (!ACCESS_KEY) return next(); // no key configured (local dev) -> open
	const k = req.query.k || req.get('x-access-key') || '';
	if (k !== ACCESS_KEY) return res.status(401).json({ error: 'unauthorized' });
	next();
}

function wrap(fn) {
	return (req, res) => Promise.resolve(fn(req, res)).catch(err => {
		const status = err?.status || 500;
		if (status >= 500) console.error('[api]', err);
		res.status(status).json({ error: err?.message || 'server error' });
	});
}

// --- API -------------------------------------------------------------------

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/movies', gate, wrap(async (req, res) => {
	res.json({ movies: await store.list() });
}));

app.get('/api/categories', gate, wrap(async (req, res) => {
	const movies = await store.list();
	const set = new Set();
	for (const m of movies) for (const c of m.categories || []) set.add(c);
	res.json({ categories: [...set].sort((a, b) => a.localeCompare(b)) });
}));

// Pool preview: how many movies a given roll would draw from.
app.get('/api/pool', gate, wrap(async (req, res) => {
	const { scope = 'all', category = null, pool = 'all' } = req.query;
	if (!['all', 'category'].includes(scope)) {
		const e = new Error('scope must be "all" or "category"'); e.status = 400; throw e;
	}
	if (!['all', 'unearthed'].includes(pool)) {
		const e = new Error('pool must be "all" or "unearthed"'); e.status = 400; throw e;
	}
	const candidates = poolFor(await store.list(), { scope, category, pool });
	res.json({ count: candidates.length });
}));

app.post('/api/movies', gate, wrap(async (req, res) => {
	const data = validate(normalize(req.body));
	res.status(201).json({ movie: await store.create(data) });
}));

app.patch('/api/movies/:id', gate, wrap(async (req, res) => {
	const data = normalize(req.body, { partial: true });
	if (data.title !== undefined && !data.title) {
		const e = new Error('title cannot be empty'); e.status = 400; throw e;
	}
	res.json({ movie: await store.update(req.params.id, data) });
}));

app.delete('/api/movies/:id', gate, wrap(async (req, res) => {
	await store.remove(req.params.id);
	res.json({ ok: true });
}));

app.post('/api/roll', gate, wrap(async (req, res) => {
	const { scope = 'all', category = null, pool = 'all', exclude = null } = req.body || {};
	if (!['all', 'category'].includes(scope)) {
		const e = new Error('scope must be "all" or "category"'); e.status = 400; throw e;
	}
	if (!['all', 'unearthed'].includes(pool)) {
		const e = new Error('pool must be "all" or "unearthed"'); e.status = 400; throw e;
	}
	const result = roll(await store.list(), { scope, category, pool, exclude });
	res.json(result);
}));

// Import a list of movies. Skips entries whose title+year already exist.
app.post('/api/import', gate, wrap(async (req, res) => {
	const items = Array.isArray(req.body) ? req.body : (req.body?.movies || []);
	if (!Array.isArray(items)) {
		const e = new Error('expected an array of movies'); e.status = 400; throw e;
	}
	const existing = await store.list();
	const seen = new Set(existing.map(m => `${(m.title || '').toLowerCase()}|${m.year || ''}`));
	let added = 0, skipped = 0;
	for (const raw of items) {
		// Accept bare strings as titles, or objects.
		const item = (typeof raw === 'string') ? { title: raw } : raw;
		if (!item || typeof item !== 'object') { skipped++; continue; }
		const data = normalize(item);
		if (!data.title) { skipped++; continue; }
		const key = `${data.title.toLowerCase()}|${data.year || ''}`;
		if (seen.has(key)) { skipped++; continue; }
		await store.create(data);
		seen.add(key);
		added++;
	}
	res.json({ added, skipped });
}));

// --- Errors ----------------------------------------------------------------
// Any error not handled by a route (e.g. malformed JSON from body-parser)
// returns clean JSON instead of Express's default HTML stack page.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
	const status = err?.status || err?.statusCode || 500;
	const message = status >= 500 ? 'server error' : (err?.message || 'bad request');
	if (status >= 500) console.error('[api]', err);
	res.status(status).json({ error: message });
});

// --- Boot ------------------------------------------------------------------

const PORT = process.env.PORT || 8080;
if (require.main === module) {
	app.listen(PORT, () => console.log(`[movie-jar] listening on :${PORT}`));
}

module.exports = { app, STATUSES };
