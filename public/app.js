// The Movie Jar — frontend. No framework, no build step.

const KEY = new URLSearchParams(location.search).get('k') || '';
const STATUS_LABEL = { want: 'Want', watching: 'Watching', watched: 'Watched' };

const state = { movies: [], categories: [], pool: 'unearthed' };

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
	$('#count').textContent = state.movies.length ? `(${state.movies.length})` : '';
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

	if (shown.length === 0) {
		const li = document.createElement('li');
		li.className = 'empty-note';
		li.textContent = state.movies.length ? 'No movies match those filters.' : 'Nothing in the jar yet. Add a movie above.';
		list.appendChild(li);
		return;
	}

	for (const m of shown) list.appendChild(renderItem(m));
}

function renderItem(m) {
	const li = document.createElement('li');
	li.className = 'item';

	const grow = document.createElement('div');
	grow.className = 'grow';

	const title = document.createElement('div');
	title.className = 'title';
	title.textContent = m.title;
	if (m.year) {
		const yr = document.createElement('span');
		yr.className = 'yr';
		yr.textContent = ` (${m.year})`;
		title.appendChild(yr);
	}
	grow.appendChild(title);

	if ((m.categories || []).length) {
		const cats = document.createElement('div');
		cats.className = 'cats';
		for (const c of m.categories) {
			const s = document.createElement('span');
			s.className = 'cat';
			s.textContent = c;
			cats.appendChild(s);
		}
		grow.appendChild(cats);
	}
	li.appendChild(grow);

	const status = document.createElement('button');
	status.className = `status ${m.status}`;
	status.textContent = STATUS_LABEL[m.status] || m.status;
	status.title = 'Click to cycle status';
	status.addEventListener('click', () => cycleStatus(m));
	li.appendChild(status);

	const edit = document.createElement('button');
	edit.className = 'icon-btn';
	edit.textContent = 'Edit';
	edit.addEventListener('click', () => editItem(li, m));
	li.appendChild(edit);

	const del = document.createElement('button');
	del.className = 'icon-btn danger';
	del.textContent = 'Delete';
	del.addEventListener('click', () => removeMovie(m));
	li.appendChild(del);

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
	row1.className = 'edit-row';
	row1.append(title, year);
	const row2 = document.createElement('div');
	row2.className = 'edit-row';
	row2.append(status, cats);

	const save = document.createElement('button');
	save.className = 'primary';
	save.textContent = 'Save';
	const cancel = document.createElement('button');
	cancel.className = 'icon-btn';
	cancel.textContent = 'Cancel';
	const row3 = document.createElement('div');
	row3.className = 'edit-row';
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

async function doRoll() {
	const scopeVal = $('#roll-scope').value;
	const scope = scopeVal === 'all' ? 'all' : 'category';
	const category = scopeVal === 'all' ? null : scopeVal.slice(4);
	const out = $('#roll-result');
	out.innerHTML = '<div class="empty">Rolling&hellip;</div>';
	try {
		const res = await api('/api/roll', {
			method: 'POST',
			body: JSON.stringify({ scope, category, pool: state.pool }),
		});
		if (res.empty) {
			out.innerHTML = '<div class="empty">Nothing to draw from that pool. Loosen the filters or add a movie.</div>';
			return;
		}
		const m = res.movie;
		const card = document.createElement('div');
		card.className = 'card';
		const big = document.createElement('div');
		big.className = 'big';
		big.textContent = m.year ? `${m.title} (${m.year})` : m.title;
		const meta = document.createElement('div');
		meta.className = 'meta';
		const bits = [STATUS_LABEL[m.status] || m.status];
		if ((m.categories || []).length) bits.push(m.categories.join(' · '));
		bits.push(`${res.count} in the pool`);
		meta.textContent = bits.join('  —  ');
		card.append(big, meta);
		out.innerHTML = '';
		out.appendChild(card);
	} catch (e) {
		out.innerHTML = `<div class="empty">${e.message}</div>`;
	}
}

function flash(msg) {
	const line = $('#status-line');
	line.textContent = msg;
	setTimeout(() => { if (line.textContent === msg) line.textContent = ''; }, 4000);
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

for (const id of ['#search', '#filter-status', '#filter-cat']) {
	$(id).addEventListener('input', renderList);
}

load().catch(e => flash(e.message));
