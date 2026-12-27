const test = require('node:test');
const assert = require('node:assert');
const { normalize, validate } = require('../lib/normalize');

test('trims the title', () => {
	assert.strictEqual(normalize({ title: '  Heat  ' }).title, 'Heat');
});

test('defaults status to "want"', () => {
	assert.strictEqual(normalize({ title: 'X' }).status, 'want');
});

test('rejects an unknown status, falling back to "want"', () => {
	assert.strictEqual(normalize({ title: 'X', status: 'nope' }).status, 'want');
});

test('keeps a valid status', () => {
	assert.strictEqual(normalize({ title: 'X', status: 'watched' }).status, 'watched');
});

test('splits comma-string categories and de-dupes', () => {
	const d = normalize({ title: 'X', categories: 'Cozy, Sci-Fi, Cozy' });
	assert.deepStrictEqual(d.categories, ['Cozy', 'Sci-Fi']);
});

test('accepts array categories and trims blanks', () => {
	const d = normalize({ title: 'X', categories: [' Cozy ', '', 'Sci-Fi'] });
	assert.deepStrictEqual(d.categories, ['Cozy', 'Sci-Fi']);
});

test('coerces year to number or null', () => {
	assert.strictEqual(normalize({ title: 'X', year: '1999' }).year, 1999);
	assert.strictEqual(normalize({ title: 'X', year: '' }).year, null);
	assert.strictEqual(normalize({ title: 'X', year: 'abc' }).year, null);
});

test('rejects absurd years', () => {
	assert.strictEqual(normalize({ title: 'X', year: 1200 }).year, null);
	assert.strictEqual(normalize({ title: 'X', year: 99999 }).year, null);
	assert.strictEqual(normalize({ title: 'X', year: -5 }).year, null);
});

test('caps the title length', () => {
	const d = normalize({ title: 'x'.repeat(10000) });
	assert.strictEqual(d.title.length, 200);
});

test('collapses whitespace in the title', () => {
	assert.strictEqual(normalize({ title: '  The   Thing  ' }).title, 'The Thing');
});

test('partial normalize only includes provided fields', () => {
	const d = normalize({ status: 'watched' }, { partial: true });
	assert.deepStrictEqual(d, { status: 'watched' });
});

test('validate throws 400 on an empty title', () => {
	assert.throws(() => validate({ title: '' }), /title is required/);
});
