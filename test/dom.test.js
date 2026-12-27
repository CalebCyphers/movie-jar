// DOM-level regression tests. These load the real index.html + app.js in
// jsdom against an in-process server, so they catch wiring bugs (missing
// nodes, innerHTML injection, blank-panel states) that unit tests miss.
//
// Skipped automatically if jsdom isn't installed (it's a devDependency).

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

let JSDOM, VirtualConsole;
try {
	({ JSDOM, VirtualConsole } = require('jsdom'));
} catch {
	test('dom tests (skipped: jsdom not installed)', { skip: true }, () => {});
}

const PUB = path.join(__dirname, '..', 'public');

function makeDom(base, { savedTab } = {}) {
	const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
	const appJs = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
	const errors = [];
	const vc = new VirtualConsole();
	vc.on('jsdomError', e => errors.push(String(e && e.message)));

	const dom = new JSDOM(html, {
		url: base + '/?k=TESTKEY',
		runScripts: 'outside-only',
		pretendToBeVisual: true,
		virtualConsole: vc,
	});
	const { window } = dom;
	if (savedTab !== undefined) {
		try { window.localStorage.setItem('moviejar_tab', savedTab); } catch {}
	}
	window.fetch = (url, opts) => fetch(new URL(url, base).toString(), opts).then(async r => ({
		ok: r.ok, status: r.status, json: () => r.json(),
	}));
	window.confirm = () => true;
	window.URL.createObjectURL = () => 'blob:stub';
	window.URL.revokeObjectURL = () => {};
	window.eval(appJs);
	return { window, errors };
}

const tick = (ms = 80) => new Promise(r => setTimeout(r, ms));
const click = (win, el) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));

if (JSDOM) {
	let server, base;

	test.before(async () => {
		process.env.PB_URL = '';
		delete process.env.ACCESS_KEY;
		const { app } = require('../server');
		server = app.listen(0);
		await new Promise(r => server.once('listening', r));
		base = `http://127.0.0.1:${server.address().port}`;
	});

	test.after(() => server && server.close());

	test('tabs exist and start on the pull panel', async () => {
		const { window, errors } = makeDom(base);
		await tick(200);
		const tabs = [...window.document.querySelectorAll('.tab')].map(t => t.dataset.tab);
		assert.deepStrictEqual(tabs, ['pull', 'add', 'list']);
		assert.strictEqual(window.document.querySelector('.tab-panel.active').dataset.panel, 'pull');
		assert.strictEqual(errors.length, 0);
	});

	test('a roll shows the lead-in line above the ticket', async () => {
		const { window } = makeDom(base);
		await tick(200);
		click(window, window.document.querySelector('#roll-btn'));
		await tick(250);
		const lead = window.document.querySelector('.result .lead');
		assert.ok(lead, 'expected a .lead node above the ticket');
		assert.match(lead.textContent, /Tonight you could watch/);
		assert.ok(window.document.querySelector('.ticket'));
		// lead must come before the ticket in the DOM
		const result = window.document.querySelector('#roll-result');
		assert.strictEqual(result.firstElementChild.className, 'lead');
	});

	test('an invalid saved tab never blanks every panel', async () => {
		const { window } = makeDom(base, { savedTab: 'nonsense-value' });
		await tick(200);
		const active = [...window.document.querySelectorAll('.tab-panel.active')];
		assert.strictEqual(active.length, 1, 'exactly one panel should be visible');
		assert.strictEqual(active[0].dataset.panel, 'pull');
	});

	test('a server error message is rendered as text, not HTML', async () => {
		const { window } = makeDom(base);
		// Swap in a failing fetch that returns an HTML payload.
		window.fetch = () => Promise.resolve({
			ok: false, status: 400,
			json: () => Promise.resolve({ error: '<img src=x onerror=alert(1)>' }),
		});
		click(window, window.document.querySelector('#roll-btn'));
		await tick(200);
		const html = window.document.querySelector('#roll-result').innerHTML;
		assert.ok(!/<img/i.test(html), 'error message must not inject HTML');
		assert.ok(!window.document.querySelector('#roll-result img'), 'no injected img node');
	});

	test('marking watched updates the ticket status text', async () => {
		const { window } = makeDom(base);
		await tick(200);
		// Force a non-watched pick by rolling until one isn't watched.
		let meta = null;
		for (let i = 0; i < 10; i++) {
			click(window, window.document.querySelector('#roll-btn'));
			await tick(180);
			const btn = window.document.querySelector('.mark-btn');
			if (btn) {
				click(window, btn);
				await tick(250);
				meta = window.document.querySelector('.ticket .meta')?.textContent || '';
				break;
			}
		}
		if (meta !== null) {
			assert.match(meta, /Watched/);
		}
	});

	test('switching tabs shows the chosen panel', async () => {
		const { window } = makeDom(base);
		await tick(200);
		const listTab = [...window.document.querySelectorAll('.tab')].find(t => t.dataset.tab === 'list');
		click(window, listTab);
		await tick(60);
		assert.strictEqual(window.document.querySelector('.tab-panel.active').dataset.panel, 'list');
	});

	test('the jar wiggle flushes layout so it can replay', async () => {
		// The jar is an SVG element; SVG elements have no offsetWidth, so the
		// usual restart trick is a no-op and the animation only plays once.
		// A roll must run a real layout flush (getBoundingClientRect).
		const { window } = makeDom(base);
		await tick(200);
		const jar = window.document.querySelector('#jarLogo');
		assert.ok(jar, 'jar logo present');
		let flushes = 0;
		jar.getBoundingClientRect = () => {
			flushes++;
			return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0 };
		};
		click(window, window.document.querySelector('#roll-btn'));
		await tick(250);
		assert.ok(jar.classList.contains('wiggle'), 'wiggle class applied after a roll');
		assert.ok(flushes > 0, 'a layout flush ran so the animation can restart');
	});

	test('the list hides the default "Want" status chip', async () => {
		// Create the two movies explicitly so the test doesn't depend on the
		// shared in-memory store's current state.
		const { window } = makeDom(base);
		await tick(200);
		const $ = s => window.document.querySelector(s);
		const add = async (title, status) => {
			$('#add-title').value = title;
			$('#add-status').value = status;
			$('#add-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
			await tick(300);
		};
		await add('Chip Watching', 'watching');
		await add('Chip Want', 'want');

		const items = [...window.document.querySelectorAll('#list .item')];
		const watching = items.find(li => li.querySelector('.title')?.textContent.includes('Chip Watching'));
		const want = items.find(li => li.querySelector('.title')?.textContent.includes('Chip Want'));
		assert.ok(watching && want, 'both movies are listed');
		assert.ok(watching.querySelector('.status'), 'a chip renders for "watching"');
		assert.match(watching.querySelector('.status').className, /watching/);
		assert.strictEqual(want.querySelector('.status'), null, 'no chip for default "want"');
	});

	test('a new movie (default status) shows no chip until it is not "want"', async () => {
		const { window } = makeDom(base);
		await tick(200);
		const $ = s => window.document.querySelector(s);
		$('#add-title').value = 'Chipless Test';
		$('#add-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
		await tick(300);
		const item = [...window.document.querySelectorAll('#list .item')]
			.find(li => li.querySelector('.title')?.textContent.includes('Chipless Test'));
		assert.ok(item, 'the new movie is listed');
		assert.strictEqual(item.querySelector('.status'), null, 'no chip for a default-status movie');
	});

	test('a roll shows a random cute phrase, never the old "Rolling" label', async () => {
		const { window } = makeDom(base);
		await tick(200);
		// Hang the roll request so the in-flight placeholder stays on screen.
		window.fetch = () => new Promise(() => {});
		click(window, window.document.querySelector('#roll-btn'));
		await tick(60);
		const text = window.document.querySelector('#roll-result .empty')?.textContent || '';
		assert.ok(text.endsWith('\u2026'), `placeholder should end in an ellipsis, got: ${text}`);
		assert.notStrictEqual(text, 'Rolling\u2026', 'the old fixed label is gone');
	});
}
