require('dotenv').config();

const path = require('path');
const express = require('express');
const store = require('./lib/store');
const { normalize, validate, STATUSES } = require('./lib/normalize');
const { roll } = require('./lib/roll');

const app = express();
app.use(express.json());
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
	const { scope = 'all', category = null, pool = 'all' } = req.body || {};
	if (!['all', 'category'].includes(scope)) {
		const e = new Error('scope must be "all" or "category"'); e.status = 400; throw e;
	}
	if (!['all', 'unearthed'].includes(pool)) {
		const e = new Error('pool must be "all" or "unearthed"'); e.status = 400; throw e;
	}
	const result = roll(await store.list(), { scope, category, pool });
	res.json(result);
}));

// --- Boot ------------------------------------------------------------------

const PORT = process.env.PORT || 8080;
if (require.main === module) {
	app.listen(PORT, () => console.log(`[movie-jar] listening on :${PORT}`));
}

module.exports = { app, STATUSES };
