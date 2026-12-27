// Normalize + validate incoming movie payloads from the browser.
// Keeps the API tolerant: unknown fields dropped, categories de-duped,
// status coerced to the allowed set, year coerced to a number or null.

const STATUSES = ['want', 'watching', 'watched'];
const MAX_TITLE = 200;
const MIN_YEAR = 1888; // first film ever shot
const MAX_YEAR = 2200;

function cleanTitle(v) {
	return String(v).replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
}

function cleanYear(y) {
	if (y === '' || y === null || y === undefined) return null;
	const n = Number(y);
	if (!Number.isFinite(n)) return null;
	const yr = Math.trunc(n);
	if (yr < MIN_YEAR || yr > MAX_YEAR) return null;
	return yr;
}

function normalize(body = {}, { partial = false } = {}) {
	const out = {};

	if (body.title !== undefined) {
		out.title = cleanTitle(body.title);
	} else if (!partial) {
		out.title = '';
	}

	if (body.year !== undefined) {
		out.year = cleanYear(body.year);
	}

	if (body.status !== undefined) {
		out.status = STATUSES.includes(body.status) ? body.status : 'want';
	} else if (!partial) {
		out.status = 'want';
	}

	if (body.categories !== undefined) {
		const arr = Array.isArray(body.categories)
			? body.categories
			: String(body.categories).split(',');
		out.categories = [...new Set(
			arr.map(c => String(c).trim()).filter(Boolean)
		)];
	} else if (!partial) {
		out.categories = [];
	}

	return out;
}

function validate(data) {
	if (!data.title) {
		const e = new Error('title is required');
		e.status = 400;
		throw e;
	}
	return data;
}

module.exports = { normalize, validate, STATUSES };
