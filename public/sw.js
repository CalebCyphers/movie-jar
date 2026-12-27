// Service worker — makes the app installable and keeps the shell fresh.
// Strategy: network-first for the app shell (so updates land), and
// stale-while-revalidate for static assets. API calls are network-only.

const CACHE = 'movie-jar-v3';
const ASSETS = [
	'/',
	'/styles.css',
	'/app.js',
	'/manifest.webmanifest',
	'/icon-192.png',
	'/icon-512.png',
	'/apple-touch-icon.png',
];

self.addEventListener('install', e => {
	e.waitUntil(
		caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', e => {
	e.waitUntil(
		caches.keys()
			.then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', e => {
	const url = new URL(e.request.url);
	if (e.request.method !== 'GET') return;
	if (url.pathname.startsWith('/api/')) return; // API is network-only
	if (url.origin !== location.origin) return;

	// Navigations: network-first so a fresh deploy is picked up; fall back
	// to the cached shell when offline.
	if (e.request.mode === 'navigate') {
		e.respondWith(
			fetch(e.request).then(res => {
				const copy = res.clone();
				caches.open(CACHE).then(c => c.put('/', copy)).catch(() => {});
				return res;
			}).catch(() => caches.match('/'))
		);
		return;
	}

	// Assets: stale-while-revalidate.
	e.respondWith(
		caches.match(e.request).then(cached => {
			const network = fetch(e.request).then(res => {
				if (res && res.ok) {
					const copy = res.clone();
					caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
				}
				return res;
			}).catch(() => cached);
			return cached || network;
		})
	);
});
