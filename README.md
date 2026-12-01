# health: a self-hosted food and bloodwork dashboard you build by feeding it photos

A small personal health app for one person on their own server. Photograph a
nutrition label or get a lab report back, hand it to a Claude chat, and the chat
reads it, looks up anything missing (USDA FoodData Central, the maker's site),
and files it: the food goes into your library with the source of every value,
and the lab results go onto each marker's history. The dashboard then tracks
what you eat against targets you set, and how your bloodwork changes over time.

It tracks and shows the lab's own reference ranges. It doesn't diagnose; each
marker carries general, sourced background on the test, not a reading of the result.

## What you can feed it

| Send it | It files the document and updates |
|---|---|
| Photo of a nutrition label | a saved food: name, brand, serving, every nutrient on the label (per serving), each value tagged with the photo it came from |
| A food with no label (produce, a restaurant dish) | a saved food with values from USDA FoodData Central (by FDC id) or a web page (by URL) |
| Lab report, PDF or photo | one result per test: value as printed, unit, the report's own reference range and flag, each under a canonical marker so the same test from different labs lines up |
| "I had two slices of that bread for lunch" | the food log |

Every document gets a catalog row recording what it changed, and the file itself
is stored and backed up. Every change goes in an activity log.

## What it shows

On wider screens the sidebar folds down to an icon rail (remembered per device); on a phone the
pages are a bottom tab bar. Pages rise in and charts draw in, unless the system asks for reduced motion.

- **Check-in (home):** what's waiting on you and where things stand: open care
  to-dos, anything outside range on the latest lab draw, the latest baseline
  week's daily averages against your targets, and your supplement routine.
- **Food**, with three sub-pages in a collapsible side-nav section (tabs on a phone). **Weekly plan:** baseline weeks. Instead of logging every day, log a week of what you
  eat now and then (easy when you meal prep), picking recipe portions for one day
  or every day of the week, and see that week's daily averages
  against targets you set (calories about 2,400, protein at least 150 g, sodium
  at most 2,300 mg, whatever you choose), each day's totals, and every past
  baseline week to compare. **Recipes:** your cookbook. Each recipe keeps its
  ingredients, method and notes (shown as lists, one per line), and has a food for one portion, so a week of
  meal prep logs in a tap. Link a recipe's ingredients to saved foods and each
  portion's nutrition is worked out from them. A day's page shows what you ate by meal, editable in
  place, with one-tap re-logging. **Saved foods:** the library of single foods
  logged by the serving (bars, fruit, snacks; recipe portions stay under Recipes); each
  food's page shows every value with its source (label photo, USDA, web page or
  typed in) and when it was logged.
- **Labs:** every marker grouped by panel (filter to those outside range; a section map beside the panels on wide screens lights the one in view and counts what is outside range in each, and a jump menu does the same on a phone), charted over time against the range
  printed on each result's own report (labs differ, so the band can shift from
  draw to draw); results outside it are flagged, with the related markers that are also outside
  theirs. Each marker's page has general background on the test (what it
  measures, how much is inherited, what it's read with, published cutoffs, with
  sources), the full table and the names labs print for it.
- **Supplements**, in two sub-pages. **Routine:** your own sections (start with the times of
  day; rename, recolor, reorder, add or delete them), each with its products' dose, how often,
  directions and whether it's taken or not started; add a product to a section from the bank, move it
  to another, or take it out (it stays in the bank). **Bank:** every product on file, each
  practitioner's recommendations as written (their pick, dose and link, and what you take in its
  place), who recommended each, where you buy it, and which routine section it's in; add new ones
  here. Stopped ones stay in a list below.
- **About me:** what Claude reads first: your own words (what to call you,
  about you, goals, health history, care team, care preferences), care to-dos
  (to do, waiting on someone, done, with due dates) and short memories Claude
  saved from your chats. Edit or delete any of it here.
- **Documents:** upload from your phone's camera or file picker (several at once).
  Anything not yet read shows "Not filed yet" until Claude files it. Download any file, or all of
  them in one zip (named by date and source, with the catalog as a spreadsheet).
- **Backlog:** ideas for making the dashboard better, added on the page or by
  Claude through the connector; tick them off as they ship.
- **Log:** every change, the nightly backups and a "back up now" button, and
  the Claude access keys (create, see when each was last used, revoke).

## How it's built

- **Backend** (`backend/`): Node + TypeScript + Express, with SQLite through
  `better-sqlite3` and numbered migrations in `backend/migrations/`. It serves
  JSON at `/api/*` and the built PWA at `/`. Every write appends to the activity
  log and emits a `changed` event on `/api/events` (SSE), which open pages listen to.
- **PWA** (`web/`): vanilla TypeScript + Vite, built on
  [`@brainbot/web-toolkit`](https://github.com/slaguardia/brainbot/tree/master/web-toolkit)
  (design tokens, app shell, service worker). Charts are hand-rolled SVG, with
  no chart or UI framework.
- **Storage:** `/data/health.db` and `/data/files/<sha256><ext>`. Stored files
  are content-addressed, so the same photo uploaded twice is stored once.
- **Backups:** each night (after `BACKUP_HOUR`) it writes a consistent snapshot
  to `BACKUP_DIR/health-YYYY-MM-DD.db` using SQLite's online backup API, copies
  stored files to `BACKUP_DIR/files/`, and keeps the newest `BACKUP_KEEP` (30).
- **Auth:** none in the app, by design. It's meant to sit behind an auth edge
  (here, Caddy `forward_auth` to oauth2-proxy with Google sign-in and an email
  allowlist). `/api/me` echoes the edge's `X-Auth-Request-Email`.
  **Don't expose it to the internet without that.**
- **No outbound fetching.** The server never looks anything up on the web; the
  chat does its own lookups and records the source.

## Data model

| Table | Holds |
|---|---|
| `nutrients` | key, name, unit (`kcal` `g` `mg` `mcg`). Seeded with the US label set; more are added as labels list them |
| `foods` | name, brand, serving size as printed, grams per serving, servings per container, barcode, archived |
| `food_sources` | where values came from: `label` (a document), `usda` (an FDC id), `web` (a URL) or `manual` |
| `food_nutrients` | per-serving amount of each nutrient, with the source behind it |
| `food_log` | date, optional meal (`breakfast` `lunch` `dinner` `snack`), food, servings |
| `targets` | nutrient, amount, `at_least` / `at_most` / `about` |
| `recipes` | name, kind, summary, portions per batch, prep and cook time, source link, ingredients, method and notes as written, the food for one portion, archived |
| `recipe_items` | an ingredient linked to a saved food and how many of its servings go into the batch; a portion's values are worked out from these |
| `markers` | a canonical test (slug, name, panel, the unit it's charted in) |
| `marker_aliases` | the names labs print for a marker |
| `routine_sections` | the routine's sections, the owner's own: name, order, color |
| `supplements` | the bank: product, brand, dose as written, its routine section (none = bank only), how often, directions, purpose, who recommended it, where it's bought, product link, the plan's product and link when another is taken, `taking` / `planned` / `stopped` with start and stop dates |
| `profile` | the About me sections, in the owner's words: `name`, `about`, `goals`, `history`, `care_team`, `preferences` |
| `care_todos` | title, details, due date, `open` / `waiting` / `done`, added from the dashboard or by Claude |
| `memories` | one-sentence facts or preferences saved from chats, editable and deletable on the dashboard |
| `lab_results` | date drawn, lab, marker, name as printed, value (number and as printed), unit, the report's range (numbers and as printed), the lab's flag, source document. One per marker, date and lab |
| `documents` | dates, type, from (lab or brand), description, what it was applied to, notes, stored file |
| `activity` | timestamped one-line summary of every change |

A day's intake is computed from each food's current values, so correcting a food
corrects its past days too. "Out of range" means outside that result's own
printed range, or flagged by the lab; there are no ranges of the app's own.

## API

Everything the UI does goes through these, so an agent can do the same.

```
GET    /api/overview[?date=]             today's totals vs targets, 7-day average, recent foods, latest draw, unfiled count
GET    /api/day/:date                    entries with what each contributed, totals, progress per target
GET    /api/trends?days=30[&end=]        daily totals for logged days, averages, targets
GET    /api/weeks                        every week with food logged (Monday start): days logged, daily averages; targets
GET    /api/recipes | GET /api/recipes/:id   the cookbook; one recipe with linked ingredients, batch total, one portion
POST   /api/recipes                      {name, kind?, summary?, portions?, prep_time?, cook_time?, url?, ingredients?, method?, notes?} (adds its portion food)
PATCH  /api/recipes/:id | DELETE (only if never logged)
POST   /api/recipes/:id/items            {food_id, servings (in the whole batch), note?}; PATCH | DELETE /api/recipe-items/:id
GET    /api/weeks/:start                 one week: each day's totals (null if not logged), average, progress per target
GET    /api/nutrients | POST {key, name, unit}
GET    /api/foods[?archived=1] | GET /api/foods/:id
POST   /api/foods                        {name, brand?, serving_size?, serving_grams?, …, nutrients: {key: amount}, source: {kind, document_id? | fdc_id? | url?, note?}}
PATCH  /api/foods/:id                    same fields; nutrients given are set from that source (null removes one)
DELETE /api/foods/:id                    only a food never logged (otherwise archive it)
POST   /api/log                          {date?, meal?, food_id, servings, notes?} | PATCH /api/log/:id | DELETE /api/log/:id
GET    /api/targets | PUT /api/targets/:nutrient {amount, direction} | DELETE /api/targets/:nutrient
GET    /api/markers | GET /api/markers/:id (history) | GET /api/draws
POST   /api/markers                      {id, name, panel?, unit?, aliases?} | PATCH /api/markers/:id | POST /api/markers/:id/aliases {alias}
PUT    /api/labs                         {drawn_on, lab?, document_id?, results: [{marker_id | name_on_report, value?, value_text?, unit?, ref_low?, ref_high?, ref_text?, flag?}]}
PATCH  /api/labs/:id | DELETE /api/labs/:id
GET    /api/documents | POST {…metadata} | PATCH /:id | DELETE /:id
PUT    /api/documents/:id/file           raw body, Content-Type + X-Filename headers
GET    /api/documents/:id/file           ?download=1 saves it instead of opening it
GET    /api/documents/export             every stored file + catalog.csv, as a zip
GET    /api/profile                      About me sections, care to-dos, memories
PUT    /api/profile/:section             {value} (empty clears it)
POST   /api/todos {title, details?, due_on?, status?} | PATCH /api/todos/:id | DELETE /api/todos/:id
POST   /api/memories {text} | PATCH /api/memories/:id | DELETE /api/memories/:id
GET    /api/backups | POST /api/backups
GET    /api/backlog   | POST {title, details?} | PATCH /:id {title?, details?, status?} | DELETE /:id
GET    /api/keys      | POST {label} → {key} (shown once) | DELETE /:id
GET    /api/activity | /api/events (SSE) | /api/me | /healthz
```

## Talking to it from a Claude chat

`/mcp` is an [MCP](https://modelcontextprotocol.io) server, so a Claude chat can
read the record and make small edits. Create a key on the Log page, then either
add `https://<host>/mcp/<key>` as a custom connector in claude.ai, or run
`claude mcp add --transport http health https://<host>/mcp --header "Authorization: Bearer <key>"`
for Claude Code.

Tools: `get_overview`, `get_day`, `get_nutrition_trends`, `list_baseline_weeks`, `get_baseline_week`, `list_recipes`, `get_recipe`, `list_nutrients`,
`list_foods`, `get_food`, `list_markers`, `get_lab_history`, `list_lab_draws`,
`get_recent_changes` to read; `log_food`, `update_log_entry`, `add_food`,
`update_food`, `add_nutrient`, `set_target`, `add_marker`, `add_marker_alias`,
`record_lab_results`, `add_recipe`, `update_recipe`, `link_recipe_ingredient`,
`update_recipe_ingredient` to edit; `list_documents`, `catalog_document`,
`mark_document_filed` to file a document the chat was shown; `get_about_me`,
`update_about_me`, `add_care_todo`, `update_care_todo`, `add_memory`,
`update_memory` for About me; `list_backlog`, `add_backlog_item` for the backlog.
The filing rules are in the connector's own instructions, so a claude.ai chat
follows them without a skill.

The instructions tell every chat to read About me first and act as the owner's
health guide within what they've written there: steer toward the kind of care
they want, keep their care to-dos current, and save a memory only for a lasting
fact they shared (never lab values, document contents, date of birth, address or
ID numbers). About me sections change only with the owner's OK.

The safety model:

- Nothing deletes.
- Stored files never leave through the connector. A claude.ai chat can't pass an
  uploaded file to a tool, so you upload the original on the Documents page and
  show the same file in the chat, which fills in that "Not filed yet" entry.
- Only entries not filed yet can be changed.
- Every edit lands in the Log marked "(via Claude)". The tag rides on an
  `x-via: claude` header that only counts on the connector's own calls from
  localhost.

The edge lets `/mcp` through without its own login (claude.ai calls it from
Anthropic's servers), so the key is the only lock there. Only a SHA-256 of each
key is stored (`DATA_DIR/access-keys.json`); revoking one cuts it off on the next
request. The backlog lives in `DATA_DIR/backlog.json`.

`scripts/health` calls the API from the host over the Docker network:

```bash
scripts/health GET /api/overview
scripts/health POST /api/log '{"food_id":3,"servings":1.5,"meal":"lunch"}'
scripts/health POST /api/documents '{"type":"Lab report","issuer":"Example Lab","doc_date":"2026-10-14"}'
scripts/health upload 12 ~/report.pdf
```

## Running it

```bash
# backend (dev): data/ and backups/ land next to it. Needs Node 22.
cd backend && npm install && npm run dev            # :8790

# PWA: built into web/dist (committed; the image bakes it in)
scripts/build-web.sh                                # needs Docker; expects ../brainbot next to this repo

# image
docker build -f backend/Dockerfile -t health .
docker run -v health-data:/data -v "$PWD/backups:/backups" -e TZ=America/New_York health
```

Environment variables: `PORT` (8790), `DATA_DIR`, `BACKUP_DIR`, `BACKUP_HOUR`
(4), `BACKUP_KEEP` (30), `TZ` (used for "today" and backup times).

Your data never goes in the repo. `data/`, `backups/`, `*.db` and `seed*.json`
are all gitignored.

## Working on it with Claude Code

[`CLAUDE.md`](CLAUDE.md) tells an agent how to file a document, how to change
the dashboard, and how to ship a change.

## License

MIT
