// The roll. Pure function so it is trivially testable.
//
// scope: 'all'      -> every movie is in play
//        'category' -> only movies carrying the given category
// pool:  'unearthed' -> only movies not yet watched (status !== 'watched')
//        'all'       -> every status
//
// Draws WITH replacement: a pick does not leave the pool.

function roll(movies, { scope = 'all', category = null, pool = 'all' } = {}) {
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

	if (candidates.length === 0) {
		return { empty: true, count: 0 };
	}

	const movie = candidates[Math.floor(Math.random() * candidates.length)];
	return { movie, count: candidates.length };
}

module.exports = { roll };
