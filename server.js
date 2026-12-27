require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const store = require('./lib/store');
const { normalize, validate, STATUSES } = require('./lib/normalize');
const { roll, poolFor } = require('./lib/roll');

const app = express();
app.use(express.json({ limit: '256kb' }));

// --- Access gate -----------------------------------------------------------
// The shared link is the secret. If ACCESS_KEY is set, every /api call must
// carry it via ?k=, the x-access-key header, or the mj_key cookie (set on the
// first keyed visit). The cookie is what keeps an installed home-screen app
// working: iOS launches it from the manifest start_url (no query string) and
// gives it separate storage from the browser, so a URL-only key never reaches
// the installed app.
const ACCESS_KEY = process.env.ACCESS_KEY || '';
const COOKIE_NAME = 'mj_key';

function readCookie(req, name) {
	const raw = req.headers.cookie || '';
	for (const part of raw.split(';')) {
		const i = part.indexOf('=');
		if (i < 0) continue;
		if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
	}
	return '';
}

function gate(req, res, next) {
	if (!ACCESS_KEY) return next(); // no key configured (local dev) -> open
	const k = req.query.k || req.get('x-access-key') || readCookie(req, COOKIE_NAME) || '';
	if (k !== ACCESS_KEY) return res.status(401).json({ error: 'unauthorized' });
	next();
}

// Remember the key as a cookie whenever a keyed request arrives, so later
// requests (and the installed app) work without the key in the URL.
app.use((req, res, next) => {
	if (ACCESS_KEY && req.query.k === ACCESS_KEY) {
		res.append('Set-Cookie',
			`${COOKIE_NAME}=${encodeURIComponent(ACCESS_KEY)}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`);
	}
	next();
});

// --- Shell + manifest ------------------------------------------------------
// Serve the shell with the access key baked into the manifest link, and the
// manifest with the key carried into start_url. iOS uses start_url when you
// add to the Home Screen and drops the page's query string, so without this an
// installed app launches with no key and every request is unauthorized.

const SHELL_PATH = path.join(__dirname, 'public', 'index.html');
const MANIFEST_PATH = path.join(__dirname, 'public', 'manifest.webmanifest');

app.get('/', (req, res) => {
	let html = fs.readFileSync(SHELL_PATH, 'utf8');
	const k = typeof req.query.k === 'string' ? req.query.k : '';
	if (k) {
		html = html.replace('href="/manifest.webmanifest"', `href="/manifest.webmanifest?k=${encodeURIComponent(k)}"`);
	}
	res.type('html').send(html);
});

app.get('/manifest.webmanifest', (req, res) => {
	const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
	const k = typeof req.query.k === 'string' ? req.query.k : '';
	manifest.start_url = k ? `/?k=${encodeURIComponent(k)}` : '/';
	res.type('application/manifest+json').send(JSON.stringify(manifest));
});

app.use(express.static(path.join(__dirname, 'public')));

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
