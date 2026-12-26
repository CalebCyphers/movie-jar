// Store selector. Uses PocketBase when PB_URL is configured; otherwise falls
// back to an in-memory store so the app can run locally with no database.

const usePb = !!process.env.PB_URL;

if (!usePb) {
	console.warn('[store] PB_URL not set — using in-memory store (dev only, data is not persisted).');
}

module.exports = usePb ? require('./pb_store') : require('./mem_store');
