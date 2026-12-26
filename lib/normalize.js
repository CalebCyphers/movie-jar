// Normalize + validate incoming movie payloads from the browser.
// Keeps the API tolerant: unknown fields dropped, categories de-duped,
// status coerced to the allowed set, year coerced to a number or null.

const STATUSES = ['want', 'watching', 'watched'];

function normalize(body = {}, { partial = false } = {}) {
	const out = {};

	if (body.title !== undefined) {
		out.title = String(body.title).trim();
	} else if (!partial) {
		out.title = '';
	}

	if (body.year !== undefined) {
		const y = body.year;
		out.year = (y === '' || y === null || y === undefined) ? null : Number(y);
		if (out.year !== null && Number.isNaN(out.year)) out.year = null;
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
