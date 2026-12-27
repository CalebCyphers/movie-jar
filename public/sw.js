// Minimal service worker — makes the app installable and shell-cached.
// API calls always go to the network; static assets are cache-first.

const CACHE = 'movie-jar-v1';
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

	e.respondWith(
		caches.match(e.request).then(cached => cached || fetch(e.request).then(res => {
			const copy = res.clone();
			caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
			return res;
		}).catch(() => caches.match('/')))
	);
});
