// The roll. Pure functions so they are trivially testable.
//
// scope: 'all'      -> every movie is in play
//        'category' -> only movies carrying the given category
// pool:  'unearthed' -> only movies not yet watched (status !== 'watched')
//        'all'       -> every status
//
// Draws WITH replacement: a pick does not leave the pool. An optional
// `exclude` id is skipped for the draw (so a roll never repeats the last
// pick) as long as the pool has more than one candidate.

function poolFor(movies, { scope = 'all', category = null, pool = 'all' } = {}) {
	let candidates = Array.isArray(movies) ? movies.slice() : [];

	if (scope === 'category') {
		if (!category) {
			const e = new Error('category is required when scope is "category"');
			e.status = 400;
			throw e;
		}
		candidates = candidates.filter(m => (m.categories || []).includes(category));
	}

	if (pool === 'unearthed') {
		candidates = candidates.filter(m => m.status !== 'watched');
	}

	return candidates;
}

function roll(movies, { scope = 'all', category = null, pool = 'all', exclude = null } = {}) {
	const full = poolFor(movies, { scope, category, pool });

	if (full.length === 0) {
		return { empty: true, count: 0 };
	}

	let draw = full;
	if (exclude && full.length > 1) {
		const filtered = full.filter(m => m.id !== exclude);
		if (filtered.length) draw = filtered;
	}

	const movie = draw[Math.floor(Math.random() * draw.length)];
	return { movie, count: full.length };
}

module.exports = { roll, poolFor };
