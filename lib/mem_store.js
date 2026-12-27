// In-memory store — development / test fallback when PB_URL is not set.
// Not for production: the list is lost on restart.

let seq = 0;
const rows = [];

function seed() {
	const now = Date.now();
	const seeds = [
		{ title: 'Spirited Away', year: 2001, status: 'watched', categories: ['Animation', 'Cozy'] },
		{ title: 'The Grand Budapest Hotel', year: 2014, status: 'want', categories: ['Comedy', 'Cozy'] },
		{ title: 'Arrival', year: 2016, status: 'want', categories: ['Sci-Fi', 'Thinky'] },
		{ title: 'Paddington 2', year: 2017, status: 'watching', categories: ['Cozy', 'Comedy'] },
	];
	for (const s of seeds) {
		rows.push({ id: `mem_${++seq}`, created: now - seq * 1000, ...s });
	}
}
seed();

function toMovie(r) {
	return { id: r.id, title: r.title, year: r.year ?? null, status: r.status || 'want', categories: r.categories || [], created: r.created || null };
}

module.exports = {
	async list() {
		return [...rows].sort((a, b) => b.created - a.created).map(toMovie);
	},
	async create(data) {
		const row = { id: `mem_${++seq}`, created: Date.now(), ...data };
		rows.push(row);
		return toMovie(row);
	},
	async update(id, data) {
		const row = rows.find(r => r.id === id);
		if (!row) { const e = new Error('not found'); e.status = 404; throw e; }
		Object.assign(row, data);
		return toMovie(row);
	},
	async remove(id) {
		const i = rows.findIndex(r => r.id === id);
		if (i === -1) { const e = new Error('not found'); e.status = 404; throw e; }
		rows.splice(i, 1);
	},
};
