# The Movie Jar

A tiny shared movie list for two people. Track what you want to watch, what
you've watched, and what you're in the middle of. Tag movies with categories.
Then roll a random movie — from a category or from everything, and from either
only the unwatched ("unearthed") pile or the whole jar.

- **Two people, one shared link.** No accounts, no logins.
- **Statuses:** want / watching / watched.
- **Categories:** free text, with the ones already in use offered as quick-picks.
- **Roll:** scope (a category, or all movies) × pool (unearthed, or all). Draws
  with replacement — a pick can come back up.
- **Purely a picker.** No ratings, no notes.

## How it's built

- **Node + Express** serves the API and the static frontend (`public/`). No
  framework, no build step.
- **PocketBase** is the datastore — the *same* instance the Rhune bot uses
  (`the-crucible-database.fly.dev`), in a dedicated collection
  (`movie_jar_movies`). The server holds the PB admin credentials and proxies
  every read/write; the browser never talks to PocketBase directly.
- **Fly.io** hosts the app.

If `PB_URL` is not set, the server falls back to an **in-memory store** so you
can run and test locally with no database.

## Run locally

```bash
npm install
npm start          # http://localhost:8080
```

With no `.env`, it uses the in-memory store (data resets on restart). To point
at PocketBase, copy `.env.example` to `.env` and fill it in.

## Test

```bash
npm test
```

## The PocketBase collection

One collection, `movie_jar_movies`:

| Field | Type | Notes |
| --- | --- | --- |
| `title` | text | required |
| `year` | number | optional |
| `status` | select | `want` / `watching` / `watched` |
| `categories` | json | array of free-text strings |

Set the collection's API rules so only admins can read/write (the app always
authenticates as admin, and the browser never reaches PB directly).

## Deploy (Fly)

```bash
fly apps create movie-jar
fly secrets set -a movie-jar \
  PB_URL=https://the-crucible-database.fly.dev \
  PB_ADMIN_EMAIL=... \
  PB_ADMIN_PASSWORD=... \
  ACCESS_KEY=<a long random string>
fly deploy
```

Then share `https://movie-jar.fly.dev/?k=<ACCESS_KEY>`. The `?k=` is the shared
secret; keep the bare URL private.

## API

All routes are JSON. If `ACCESS_KEY` is set, append `?k=<key>` (or send an
`x-access-key` header).

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | liveness |
| GET | `/api/movies` | list all |
| POST | `/api/movies` | create `{ title, year?, status?, categories? }` |
| PATCH | `/api/movies/:id` | partial update |
| DELETE | `/api/movies/:id` | remove |
| GET | `/api/categories` | distinct categories in use |
| POST | `/api/roll` | `{ scope: 'all'\|'category', category?, pool: 'all'\|'unearthed' }` |
