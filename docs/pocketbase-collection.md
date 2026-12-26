# Setting up the `movie_jar_movies` collection

The Movie Jar talks to the **existing** PocketBase instance the Rhune bot uses:
`https://the-crucible-database.fly.dev`. You only need to add one collection.

## Steps (PocketBase admin UI)

1. Open the admin UI: `https://the-crucible-database.fly.dev/_/`
2. **New collection** → name it **`movie_jar_movies`** (base type, not auth/view).
3. Add the fields:

   | Field name | Type | Options |
   | --- | --- | --- |
   | `title` | Text | Required |
   | `year` | Number | (optional) |
   | `status` | Select | Values (one per line): `want`, `watching`, `watched`; single select; default `want` |
   | `categories` | JSON | (optional) — stores an array of strings |

   Leave the auto fields (`id`, `created`, `updated`) as they are.

4. **API rules** — lock the collection down. The app authenticates as admin, so
   set every rule (List / View / Create / Update / Delete) to the admin-only
   default. In PocketBase v0.17 the admin-only default is a rule that is not
   matched by non-admins; the simplest reliable setting is to leave the rules
   **empty/null** so only admins pass. (If your PB version shows a lock icon per
   rule, use "Admin only".)

5. Save.

That's it — no migration files, matching how the bot's schema is managed
(hand-applied on the hosted instance).

## Notes

- The app reads the collection name from `PB_COLLECTION` (defaults to
  `movie_jar_movies`), so if you name it something else, set that env var.
- The Rhune bot's collections are all prefixed `rhune_`, so `movie_jar_movies`
  won't collide.
- If you ever want a category to persist with **zero** movies attached, we'd add
  a second `movie_jar_categories` collection. Not needed for the MVP: the
  quick-pick list is derived from the categories already on movies.
