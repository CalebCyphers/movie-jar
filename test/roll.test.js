const test = require('node:test');
const assert = require('node:assert');
const { roll, poolFor } = require('../lib/roll');

const MOVIES = [
	{ id: '1', title: 'A', status: 'want', categories: ['Cozy'] },
	{ id: '2', title: 'B', status: 'watched', categories: ['Cozy', 'Sci-Fi'] },
	{ id: '3', title: 'C', status: 'watching', categories: ['Sci-Fi'] },
];

test('scope=all, pool=all draws from everything', () => {
	const seen = new Set();
	for (let i = 0; i < 200; i++) seen.add(roll(MOVIES, { scope: 'all', pool: 'all' }).movie.id);
	assert.deepStrictEqual([...seen].sort(), ['1', '2', '3']);
});

test('pool=unearthed excludes watched movies', () => {
	const seen = new Set();
	for (let i = 0; i < 200; i++) seen.add(roll(MOVIES, { scope: 'all', pool: 'unearthed' }).movie.id);
	assert.deepStrictEqual([...seen].sort(), ['1', '3']);
});

test('scope=category filters by category', () => {
	const seen = new Set();
	for (let i = 0; i < 200; i++) seen.add(roll(MOVIES, { scope: 'category', category: 'Sci-Fi', pool: 'all' }).movie.id);
	assert.deepStrictEqual([...seen].sort(), ['2', '3']);
});

test('category + unearthed combine', () => {
	for (let i = 0; i < 100; i++) {
		assert.strictEqual(roll(MOVIES, { scope: 'category', category: 'Sci-Fi', pool: 'unearthed' }).movie.id, '3');
	}
});

test('empty pool returns { empty: true }', () => {
	const r = roll(MOVIES, { scope: 'category', category: 'Nope', pool: 'all' });
	assert.strictEqual(r.empty, true);
	assert.strictEqual(r.count, 0);
});

test('category scope without a category throws 400', () => {
	assert.throws(() => roll(MOVIES, { scope: 'category' }), /category is required/);
});

test('draws with replacement: same movie can repeat', () => {
	const single = [{ id: 'x', title: 'Only', status: 'want', categories: [] }];
	for (let i = 0; i < 20; i++) {
		assert.strictEqual(roll(single, { scope: 'all', pool: 'all' }).movie.id, 'x');
	}
});

test('reports the pool size', () => {
	const r = roll(MOVIES, { scope: 'all', pool: 'unearthed' });
	assert.strictEqual(r.count, 2);
});

test('exclude skips the last pick when the pool has more than one', () => {
	for (let i = 0; i < 100; i++) {
		const r = roll(MOVIES, { scope: 'all', pool: 'all', exclude: '1' });
		assert.notStrictEqual(r.movie.id, '1');
		assert.strictEqual(r.count, 3); // count still reflects the full pool
	}
});

test('exclude is ignored when it would empty the pool', () => {
	const single = [{ id: 'x', title: 'Only', status: 'want', categories: [] }];
	const r = roll(single, { scope: 'all', pool: 'all', exclude: 'x' });
	assert.strictEqual(r.movie.id, 'x');
});

test('poolFor returns the candidate list', () => {
	assert.strictEqual(poolFor(MOVIES, { scope: 'all', pool: 'all' }).length, 3);
	assert.strictEqual(poolFor(MOVIES, { scope: 'category', category: 'Sci-Fi', pool: 'unearthed' }).length, 1);
});
