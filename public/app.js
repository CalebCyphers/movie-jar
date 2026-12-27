// The Movie Jar — frontend. No framework, no build step.

const KEY = (() => {
	const fromUrl = new URLSearchParams(location.search).get('k');
	if (fromUrl) {
		// Persist so an installed PWA (which launches without ?k=) still works.
		try { localStorage.setItem('moviejar_key', fromUrl); } catch {}
		return fromUrl;
	}
	try { return localStorage.getItem('moviejar_key') || ''; } catch { return ''; }
})();
const STATUS_LABEL = { want: 'Want', watching: 'Watching', watched: 'Watched' };

// Cute placeholder phrases shown while a roll is in flight. One is picked at
// random per roll, so they read as variety rather than a fixed loading label.
const ROLL_PHRASES = [
	'Shaking the jar a bunch\u2026',
	'Reaching in\u2026',
	'Rummaging around\u2026',
	'Digging to the bottom\u2026',
	'Fishing one out\u2026',
	'Pulling you a ticket\u2026',
	'Tipping the jar\u2026',
	'Warming the popcorn\u2026',
	'Dimming the lights\u2026',
	'Queueing up the projector\u2026',
	'Threading the reel\u2026',
	'Flipping a coin\u2026',
	'Letting the jar decide\u2026',
	'Consulting the movie gods\u2026',
	'Fluffing the cushions\u2026',
	'Picking a winner\u2026',
	'Rolling the credits\u2026',
];

function randomRollPhrase() {
	return ROLL_PHRASES[Math.floor(Math.random() * ROLL_PHRASES.length)];
}

const state = { movies: [], categories: [], pool: 'unearthed', lastPickId: null };

const $ = sel => document.querySelector(sel);

function api(path, opts = {}) {
	const url = new URL(path, location.origin);
	if (KEY) url.searchParams.set('k', KEY);
	return fetch(url, {
		headers: { 'Content-Type': 'application/json' },
		...opts,
	}).then(async r => {
		const body = await r.json().catch(() => ({}));
		if (!r.ok) throw new Error(body.error || `request failed (${r.status})`);
		return body;
	});
}

async function load() {
	const [{ movies }, { categories }] = await Promise.all([
		api('/api/movies'),
		api('/api/categories'),
	]);
	state.movies = movies;
	state.categories = categories;
	render();
}

function render() {
	renderRollScope();
	renderCategoryOptions();
	renderList();
	const n = state.movies.length;
	$('#tab-count').textContent = n ? `(${n})` : '';
	updatePoolPreview();
}

// How many movies the current roll settings would draw from.
// A sequence guard drops stale responses so a fast toggle can't show the
// count for a previous selection.
let poolPreviewSeq = 0;
async function updatePoolPreview() {
	const el = $('#pool-preview');
	if (!el) return;
	const seq = ++poolPreviewSeq;
	const scopeVal = $('#roll-scope').value;
	const scope = scopeVal === 'all' ? 'all' : 'category';
	const category = scopeVal === 'all' ? null : scopeVal.slice(4);
	const pool = state.pool;
	try {
		const params = new URLSearchParams({ scope, pool });
		if (category) params.set('category', category);
		const { count } = await api(`/api/pool?${params.toString()}`);
		if (seq !== poolPreviewSeq) return; // a newer request superseded this one
		if (count === 0) {
			el.className = 'pool-preview empty';
			el.textContent = 'Nothing in that pool yet.';
		} else {
			el.className = 'pool-preview';
			el.textContent = '';
			const n = document.createElement('span');
			n.className = 'n';
			n.textContent = String(count);
			el.append(n, ` ${count === 1 ? 'movie' : 'movies'} in the pool`);
		}
	} catch {
		el.textContent = '';
	}
}

function renderRollScope() {
	const sel = $('#roll-scope');
	const current = sel.value;
	sel.innerHTML = '<option value="all">All movies</option>';
	for (const c of state.categories) {
		const opt = document.createElement('option');
		opt.value = `cat:${c}`;
		opt.textContent = `Category: ${c}`;
		sel.appendChild(opt);
	}
	if ([...sel.options].some(o => o.value === current)) sel.value = current;
}

function renderCategoryOptions() {
	const filter = $('#filter-cat');
	const current = filter.value;
	filter.innerHTML = '<option value="">Any category</option>';
	for (const c of state.categories) {
		const o = document.createElement('option');
		o.value = c; o.textContent = c;
		filter.appendChild(o);
	}
	if ([...filter.options].some(o => o.value === current)) filter.value = current;

	const dl = $('#cat-suggest');
	dl.innerHTML = '';
	for (const c of state.categories) {
		const o = document.createElement('option');
		o.value = c;
		dl.appendChild(o);
	}

	const chips = $('#cat-chips');
	chips.innerHTML = '';
	for (const c of state.categories) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = 'chip';
		b.textContent = `+ ${c}`;
		b.addEventListener('click', () => {
			const input = $('#add-cats');
			const existing = input.value.split(',').map(s => s.trim()).filter(Boolean);
			if (!existing.includes(c)) existing.push(c);
			input.value = existing.join(', ');
			input.focus();
		});
		chips.appendChild(b);
	}
}

function renderList() {
	const q = $('#search').value.trim().toLowerCase();
	const fs = $('#filter-status').value;
	const fc = $('#filter-cat').value;

	const list = $('#list');
	list.innerHTML = '';

	const shown = state.movies.filter(m => {
		if (q && !m.title.toLowerCase().includes(q)) return false;
		if (fs && m.status !== fs) return false;
		if (fc && !(m.categories || []).includes(fc)) return false;
		return true;
	});

	const ordered = sortMovies(shown, $('#sort').value);

	if (ordered.length === 0) {
		const li = document.createElement('li');
		li.className = 'empty-note';
		const jar = document.createElement('img');
		jar.className = 'jar-mini';
		jar.alt = '';
		jar.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 124"><rect x="30" y="2" width="40" height="9" rx="4.5" fill="#e7a878"/><rect x="31" y="22" width="38" height="14" rx="4" fill="#f4efe6"/><path d="M22 34 h56 a10 10 0 0 1 10 10 v60 a16 16 0 0 1 -16 16 h-44 a16 16 0 0 1 -16 -16 v-60 a10 10 0 0 1 10 -10 z" fill="#fbfdff" stroke="#e6dacb" stroke-width="3"/></svg>'
		);
		const msg = document.createElement('span');
		msg.textContent = state.movies.length ? 'No movies match those filters.' : 'Nothing in the jar yet. Add a movie above.';
		li.append(jar, msg);
		list.appendChild(li);
		return;
	}

	for (const m of ordered) list.appendChild(renderItem(m));
}

function sortMovies(list, mode) {
	const s = list.slice();
	const rank = { watching: 0, want: 1, watched: 2 };
	switch (mode) {
		case 'added-asc':
			return s.sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')));
		case 'title-asc':
			return s.sort((a, b) => a.title.localeCompare(b.title));
		case 'title-desc':
			return s.sort((a, b) => b.title.localeCompare(a.title));
		case 'status':
			return s.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.title.localeCompare(b.title));
		case 'added-desc':
		default:
			return s.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
	}
}

function renderItem(m) {
	const li = document.createElement('li');
	li.className = 'item';

	const row1 = document.createElement('div');
	row1.className = 'row1';

	const title = document.createElement('div');
	title.className = 'title';
	title.textContent = m.title;
	if (m.year) {
		const yr = document.createElement('span');
		yr.className = 'yr';
		yr.textContent = ` (${m.year})`;
		title.appendChild(yr);
	}
	row1.appendChild(title);

	// Only show a status chip when it carries information: "Watching" or
	// "Watched". "Want" is the default, so it stays hidden.
	if (m.status !== 'want') {
		const status = document.createElement('button');
		status.className = `status ${m.status}`;
		status.textContent = STATUS_LABEL[m.status] || m.status;
		status.title = 'Click to cycle status';
		status.addEventListener('click', () => cycleStatus(m));
		row1.appendChild(status);
	}

	const actions = document.createElement('div');
	actions.className = 'actions';
	const edit = document.createElement('button');
	edit.className = 'icon-btn';
	edit.textContent = 'Edit';
	edit.addEventListener('click', () => editItem(li, m));
	const del = document.createElement('button');
	del.className = 'icon-btn danger';
	del.textContent = 'Delete';
	del.addEventListener('click', () => removeMovie(m));
	actions.append(edit, del);
	row1.appendChild(actions);

	li.appendChild(row1);

	if ((m.categories || []).length) {
		const cats = document.createElement('div');
		cats.className = 'cats';
		for (const c of m.categories) {
			const s = document.createElement('span');
			s.className = 'cat';
			s.textContent = c;
			cats.appendChild(s);
		}
		li.appendChild(cats);
	}

	return li;
}

function nextStatus(s) {
	return s === 'want' ? 'watching' : s === 'watching' ? 'watched' : 'want';
}

async function cycleStatus(m) {
	try {
		await api(`/api/movies/${m.id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus(m.status) }) });
		await load();
	} catch (e) { flash(e.message); }
}

function editItem(li, m) {
	li.classList.add('editing');
	li.innerHTML = '';

	const title = document.createElement('input');
	title.value = m.title;
	const year = document.createElement('input');
	year.value = m.year ?? '';
	year.placeholder = 'Year';
	year.setAttribute('inputmode', 'numeric');
	const status = document.createElement('select');
	for (const s of ['want', 'watching', 'watched']) {
		const o = document.createElement('option');
		o.value = s; o.textContent = STATUS_LABEL[s];
		if (s === m.status) o.selected = true;
		status.appendChild(o);
	}
	const cats = document.createElement('input');
	cats.value = (m.categories || []).join(', ');
	cats.placeholder = 'Categories';
	cats.setAttribute('list', 'cat-suggest');

	const row1 = document.createElement('div');
	row1.className = 'edit-row two';
	row1.append(title, year);
	const row2 = document.createElement('div');
	row2.className = 'edit-row three';
	row2.append(status, cats);

	const save = document.createElement('button');
	save.className = 'primary';
	save.textContent = 'Save';
	const cancel = document.createElement('button');
	cancel.className = 'icon-btn';
	cancel.textContent = 'Cancel';
	const row3 = document.createElement('div');
	row3.className = 'edit-row two';
	row3.append(save, cancel);

	li.append(row1, row2, row3);

	cancel.addEventListener('click', () => load());
	save.addEventListener('click', async () => {
		try {
			await api(`/api/movies/${m.id}`, {
				method: 'PATCH',
				body: JSON.stringify({
					title: title.value,
					year: year.value,
					status: status.value,
					categories: cats.value,
				}),
			});
			await load();
		} catch (e) { flash(e.message); }
	});
}

async function removeMovie(m) {
	if (!confirm(`Remove "${m.title}" from the jar?`)) return;
	try {
		await api(`/api/movies/${m.id}`, { method: 'DELETE' });
		await load();
	} catch (e) { flash(e.message); }
}

function wiggleJar() {
	const jar = $('#jarLogo');
	if (!jar) return;
	jar.classList.remove('wiggle');
	// Force a style flush so the animation restarts. The jar is an SVG element,
	// and SVG elements have no offsetWidth, so the usual `void el.offsetWidth`
	// is a no-op here and the remove/add collapses into "no change" (the
	// animation plays once, then never again). getBoundingClientRect() forces
	// layout for SVG too.
	void jar.getBoundingClientRect();
	jar.classList.add('wiggle');
}

async function doRoll() {
	const scopeVal = $('#roll-scope').value;
	const scope = scopeVal === 'all' ? 'all' : 'category';
	const category = scopeVal === 'all' ? null : scopeVal.slice(4);
	const out = $('#roll-result');
	out.innerHTML = '';
	const rolling = document.createElement('div');
	rolling.className = 'empty';
	rolling.textContent = randomRollPhrase();
	out.appendChild(rolling);
	wiggleJar();
	try {
		const res = await api('/api/roll', {
			method: 'POST',
			body: JSON.stringify({ scope, category, pool: state.pool, exclude: state.lastPickId }),
		});
		if (res.empty) {
			out.innerHTML = '<div class="empty">Nothing to draw from that pool. Loosen the filters or add a movie.</div>';
			return;
		}
		const m = res.movie;
		state.lastPickId = m.id;

		const lead = document.createElement('div');
		lead.className = 'lead';
		lead.textContent = 'Tonight you could watch';

		const ticket = document.createElement('div');
		ticket.className = 'ticket';

		const big = document.createElement('div');
		big.className = 'big';
		big.textContent = m.year ? `${m.title} (${m.year})` : m.title;

		const meta = document.createElement('div');
		meta.className = 'meta';
		// "Want" is the default status, so leave it off the ticket.
		const bits = [];
		if (m.status !== 'want') bits.push(STATUS_LABEL[m.status] || m.status);
		if ((m.categories || []).length) bits.push(m.categories.join(' · '));
		bits.push(`${res.count} in the pool`);
		meta.textContent = bits.join('  ·  ');

		ticket.append(big, meta);

		if (m.status !== 'watched') {
			const actions = document.createElement('div');
			actions.className = 'ticket-actions';
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'mark-btn';
			btn.textContent = 'Mark watched';
			btn.addEventListener('click', async () => {
				try {
					await api(`/api/movies/${m.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'watched' }) });
					const done = document.createElement('span');
					done.className = 'marked';
					done.textContent = 'Watched \u2713';
					btn.replaceWith(done);
					// Keep the ticket's status bit honest after the change.
					const newBits = ['Watched'];
					if ((m.categories || []).length) newBits.push(m.categories.join(' · '));
					newBits.push(`${res.count} in the pool`);
					meta.textContent = newBits.join('  ·  ');
					await load();
				} catch (e) { flash(e.message); }
			});
			actions.appendChild(btn);
			ticket.appendChild(actions);
		}

		out.innerHTML = '';
		out.appendChild(lead);
		out.appendChild(ticket);
	} catch (e) {
		out.innerHTML = '';
		const box = document.createElement('div');
		box.className = 'empty';
		box.textContent = e.message;
		out.appendChild(box);
	}
}

function flash(msg) {
	const toast = $('#toast');
	if (!toast) return;
	toast.textContent = msg;
	toast.classList.add('show', 'error');
	clearTimeout(flash._t);
	flash._t = setTimeout(() => toast.classList.remove('show', 'error'), 4500);
}

function toast(msg) {
	const el = $('#toast');
	if (!el) return;
	el.textContent = msg;
	el.classList.add('show');
	el.classList.remove('error');
	clearTimeout(toast._t);
	toast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

// --- wiring ---

$('#roll-btn').addEventListener('click', doRoll);

$('#roll-pool').addEventListener('click', e => {
	const b = e.target.closest('button[data-pool]');
	if (!b) return;
	state.pool = b.dataset.pool;
	for (const btn of $('#roll-pool').querySelectorAll('button')) {
		btn.classList.toggle('active', btn === b);
	}
});

$('#add-form').addEventListener('submit', async e => {
	e.preventDefault();
	try {
		await api('/api/movies', {
			method: 'POST',
			body: JSON.stringify({
				title: $('#add-title').value,
				year: $('#add-year').value,
				status: $('#add-status').value,
				categories: $('#add-cats').value,
			}),
		});
		e.target.reset();
		await load();
	} catch (err) { flash(err.message); }
});

for (const id of ['#search', '#filter-status', '#filter-cat', '#sort']) {
	$(id).addEventListener('input', renderList);
}

// --- tabs ---

function selectTab(name) {
	const valid = ['pull', 'add', 'list'];
	if (!valid.includes(name)) name = 'pull'; // never leave every panel hidden
	for (const t of document.querySelectorAll('.tab')) {
		const on = t.dataset.tab === name;
		t.classList.toggle('active', on);
		t.setAttribute('aria-selected', on ? 'true' : 'false');
	}
	for (const p of document.querySelectorAll('.tab-panel')) {
		p.classList.toggle('active', p.dataset.panel === name);
	}
	try { localStorage.setItem('moviejar_tab', name); } catch {}
}

document.querySelector('.tabs').addEventListener('click', e => {
	const t = e.target.closest('.tab');
	if (t) selectTab(t.dataset.tab);
});

try {
	const saved = localStorage.getItem('moviejar_tab');
	if (saved) selectTab(saved);
} catch {}

// Roll controls also refresh the pool preview.
$('#roll-scope').addEventListener('change', updatePoolPreview);
$('#roll-pool').addEventListener('click', () => updatePoolPreview());

// --- export / import ---

$('#export-btn').addEventListener('click', async () => {
	try {
		const { movies } = await api('/api/movies');
		const clean = movies.map(m => ({
			title: m.title,
			year: m.year ?? null,
			status: m.status,
			categories: m.categories || [],
		}));
		const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `movie-jar-${new Date().toISOString().slice(0, 10)}.json`;
		a.click();
		URL.revokeObjectURL(url);
		toast(`Exported ${clean.length} movies`);
	} catch (e) { flash(e.message); }
});

$('#import-btn').addEventListener('click', () => $('#import-file').click());

$('#import-file').addEventListener('change', async e => {
	const file = e.target.files?.[0];
	if (!file) return;
	try {
		const text = await file.text();
		const parsed = JSON.parse(text);
		const movies = Array.isArray(parsed) ? parsed : (parsed.movies || []);
		if (!Array.isArray(movies) || movies.length === 0) throw new Error('No movies found in that file');
		const { added, skipped } = await api('/api/import', {
			method: 'POST',
			body: JSON.stringify({ movies }),
		});
		await load();
		toast(`Imported ${added} new${skipped ? `, skipped ${skipped}` : ''}`);
	} catch (err) { flash(err.message); }
	e.target.value = '';
});

// --- pwa ---

if ('serviceWorker' in navigator) {
	window.addEventListener('load', () => {
		navigator.serviceWorker.register('/sw.js').catch(() => {});
	});
}

load().catch(e => flash(e.message));
