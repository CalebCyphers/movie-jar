// PocketBase-backed store for The Movie Jar.
//
// Mirrors the hardened connection pattern used by the Rhune bot
// (Rhune/lib/pb.js): a single shared admin-authenticated client, lazy connect,
// re-auth on token expiry, and bounded retry for transient server errors.
//
// Requires env: PB_URL, PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD.
// Collection name: PB_COLLECTION (default: movie_jar_movies).

const PocketBase = require('pocketbase/cjs');

const COLLECTION = process.env.PB_COLLECTION || 'movie_jar_movies';

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);
const DEFAULT_ATTEMPTS = 4;
const BASE_DELAY_MS = 250;
const MAX_ADMIN_REAUTH = 2;

let client = null;

function trimSlash(url) {
	return String(url || '').replace(/\/+$/, '');
}

function sleep(ms) {
	return new Promise(resolve => setTimeout(resolve, ms));
}

function statusOf(err) {
	return err?.status ?? err?.data?.status ?? err?.response?.status ?? null;
}

function isAdminRejected(err) {
	if (statusOf(err) !== 403) return false;
	const raw = [
		err?.message,
		err?.data?.message,
		err?.response?.message,
		String(err?.data || ''),
	].filter(Boolean).join(' ').toLowerCase();
	return raw.includes('only admins can perform this action')
		|| raw.includes('admin authorization token')
		|| raw.includes('requires valid admin');
}

async function adminAuthWithPassword({ baseUrl, email, password }) {
	const url = `${trimSlash(baseUrl)}/api/admins/auth-with-password`;
	const res = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ identity: email, password }),
	});
	const text = await res.text();
	let data;
	try { data = JSON.parse(text); }
	catch { data = { raw: text }; }
	if (!res.ok) {
		const err = new Error(data?.message || `Admin auth failed (${res.status})`);
		err.status = res.status;
		err.data = data;
		throw err;
	}
	return data;
}

async function forceReauth() {
	const baseUrl = process.env.PB_URL;
	if (!baseUrl) throw new Error('PB_URL is required');
	if (!client) {
		client = new PocketBase(baseUrl);
		// Server-side we serve many concurrent requests from one shared client.
		// The SDK's auto-cancellation keys requests by method+path, so two
		// simultaneous reads (e.g. /api/movies + /api/categories, both calling
		// store.list()) would abort each other and surface a bogus
		// "request was aborted (most likely autocancelled)" error. Turn it off.
		client.autoCancellation(false);
	}

	const email = process.env.PB_ADMIN_EMAIL;
	const password = process.env.PB_ADMIN_PASSWORD;
	if (!email || !password) {
		throw new Error('PocketBase admin auth required: set PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD.');
	}

	const authData = await adminAuthWithPassword({ baseUrl, email, password });
	if (authData?.token) client.authStore.save(authData.token, authData.admin || null);
	return client;
}

async function getPb() {
	if (client && client.authStore?.token) return client;
	return forceReauth();
}

async function runPb(fn, { attempts = DEFAULT_ATTEMPTS } = {}) {
	let lastErr;
	let adminReauths = 0;
	for (let i = 0; i < attempts; i++) {
		try {
			const pb = await getPb();
			return await fn(pb);
		}
		catch (err) {
			lastErr = err;
			const status = statusOf(err);

			if (status === 401) { await forceReauth(); continue; }

			if (isAdminRejected(err) && adminReauths < MAX_ADMIN_REAUTH) {
				adminReauths += 1;
				try { await forceReauth(); } catch { throw err; }
				continue;
			}

			if (RETRYABLE_STATUS.has(status) && i < attempts - 1) {
				await sleep(BASE_DELAY_MS * (2 ** i));
				continue;
			}

			throw err;
		}
	}
	throw lastErr;
}

function toMovie(rec) {
	return {
		id: rec.id,
		title: rec.title || '',
		year: rec.year ?? null,
		status: rec.status || 'want',
		categories: Array.isArray(rec.categories) ? rec.categories : [],
		created: rec.created || null,
	};
}

module.exports = {
	async list() {
		const recs = await runPb(pb => pb.collection(COLLECTION).getFullList({ sort: '-created' }));
		return recs.map(toMovie);
	},

	async create(data) {
		const rec = await runPb(pb => pb.collection(COLLECTION).create(data));
		return toMovie(rec);
	},

	async update(id, data) {
		const rec = await runPb(pb => pb.collection(COLLECTION).update(id, data));
		return toMovie(rec);
	},

	async remove(id) {
		await runPb(pb => pb.collection(COLLECTION).delete(id));
	},
};
