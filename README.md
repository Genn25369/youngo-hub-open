# YOUNGO Hub

YOUNGO Hub is the member app for YOUNGO, the children and youth constituency of
the UNFCCC. Members use it to find meetings, join working groups, follow
submissions, take the membership course and reach the right people.

This is a cleaned copy of the code. The live Hub is at
[www.youngohub.org](https://www.youngohub.org).

## What was changed for this copy

- The earlier commit history is not included.
- Names and email addresses in the data files were replaced with examples.
- Group invites, meeting links and document links lead to example addresses.
- Working group logos, photos and PDFs were replaced with plain placeholders.
- Server details, internal notes and an unused prototype were left out.

Because of this, some links and pictures do not work here. That is expected.

## Licence

YOUNGO has not chosen a licence yet. Until it does, no permission to reuse or
redistribute this code is given. YOUNGO's name and logos are not covered by any
future code licence.

## Run it on your computer

You need Node.js 20.19, 22.13, or 24 and later.

```bash
npm install
npm run dev-all
```

Open <http://localhost:5173>. No database is needed: without `DATABASE_URL` the
app uses the example data in `data/`.

## Check a change

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Tests that need PostgreSQL are skipped unless `TEST_DATABASE_URL` names a local
test database.

## How it is put together

| Folder | What it holds |
| --- | --- |
| `src/` | React pages and components |
| `server/` | Express API, access rules and background jobs |
| `shared/` | Code used by both |
| `migrations/` | PostgreSQL schema, applied in filename order |
| `data/` | Example content |
| `tests/` | Unit, API and browser tests |
| `mcp-content/`, `mcp-youngo/` | Services that let approved agents use the Hub |

## Feedback ticket tools

Staff agents work feedback tickets with these tools in `mcp-content/`:
`list_feedback_tickets`, `get_feedback_ticket`, `add_feedback_note`,
`reply_to_feedback_reporter`, `request_feedback_clarification`,
`set_feedback_status` and `close_feedback_ticket`.
