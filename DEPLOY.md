# Deploying

The application is an Express API plus a React app, backed by PostgreSQL. Two
supported targets:

- **[Vercel](#vercel)** — the API runs as a serverless function. Keeps the
  `*.vercel.app` URL you already have.
- **[Render](#render)** — the API runs as an ordinary long-running process,
  which is the shape the app was originally written for. See
  [`render.yaml`](render.yaml).

Either way the database is **Neon**, because neither host can reach a
PostgreSQL server running on your laptop.

---

## 1. Create the Neon database

1. Sign up at <https://neon.tech> and create a project. Pick the region closest
   to your users (`ap-southeast-1` for India).
2. The dashboard shows a **Pooled / Direct** toggle on the connection string.
   Copy both:

   | Which | Used for | Host looks like |
   |---|---|---|
   | **Direct** | Loading the schema (DDL) | `ep-xxx.ap-southeast-1.aws.neon.tech` |
   | **Pooled** | The running app | `ep-xxx-pooler.ap-southeast-1.aws.neon.tech` |

The role in those strings (usually `neondb_owner`) **owns** the tables. The
application must never connect as it — PostgreSQL exempts a table's owner from
its own row-level security, so connecting as the owner would silently switch off
every access rule in `01_schema.sql`. The schema creates a second, unprivileged
role, `eims_app`, and that is the only one the deployment gets.

## 2. Load the schema and demo data

Run this **from your own machine**, once. Choose a strong password for
`eims_app` and put it in `DATABASE_URL`; `npm run migrate` reads it from there
and sets it on the role.

In `backend/.env`:

```
# Owner role, DIRECT endpoint. Schema loading only — never deployed anywhere.
ADMIN_DATABASE_URL=postgresql://neondb_owner:PASSWORD@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require

# Application role. Same host, eims_app user, password of your choosing.
DATABASE_URL=postgresql://eims_app:YOUR_APP_PASSWORD@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
```

Then:

```bash
cd backend && npm run setup
```

That runs `migrate` (creates `eims_app`, applies the schema, sets its password)
and `seed` (demo accounts and hardware). Skip `seed` for an empty system — the
schema already loads the reference data.

Confirm the privilege split actually took. `current_user` must be `eims_app`
and the row count must be **0**, because no identity has been set:

```bash
cd backend && node -e "import('./src/connection.js').then(async m=>{const pg=(await import('pg')).default;const c=new pg.Client(m.appConnection());await c.connect();console.log(await c.query('select current_user').then(r=>r.rows[0]));console.log('rows without identity:',(await c.query('select count(*)::int n from employees')).rows[0].n);await c.end()})"
```

If that count is not 0, the app is connecting as an owner and RLS is off. Stop
and fix it before deploying.

---

## Vercel

Vercel has no long-running process, so Express is exported as a serverless
function instead of listening on a port:

- [`api/[...path].js`](api/[...path].js) — catch-all route exporting the app.
  It must be a catch-all: a single `api/index.js` behind a rewrite would deliver
  every request as `/api`, and all the nested routes would 404.
- [`vercel.json`](vercel.json) — builds the frontend, serves `frontend/dist`,
  and sends non-API paths to `index.html` so client-side routing works.
- [`package.json`](package.json) at the repo root — Vercel installs the
  function's dependencies from the nearest manifest to `api/`.

### Set the environment variables

Vercel Dashboard → your project → **Settings → Environment Variables**. Add
these for **Production** (and Preview, if you use it):

| Variable | Value |
|---|---|
| `DATABASE_URL` | The **pooled** string with the `eims_app` user — note `-pooler` in the host |
| `JWT_SECRET` | 96 hex characters: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `DEFAULT_PASSWORD` | Password for accounts created via the app's Reset Password action |
| `SESSION_HOURS` | `12` |

**Do not put `ADMIN_DATABASE_URL` here.** It is the owner credential and would
bypass every access rule; the deployment has no use for it.

Two things are handled automatically: Vercel sets `NODE_ENV=production`, which
makes the session cookie `Secure`, and `db.js` detects the `VERCEL` variable and
drops the connection pool to one per instance, so concurrent invocations don't
exhaust Neon's connection limit.

### Deploy

Push to GitHub; Vercel redeploys on push. Then check the API is actually there:

```bash
curl https://<your-project>.vercel.app/api/health
```

Expected: `{"status":"ok","database":"connected"}`.

If you get `{"status":"degraded"}`, `DATABASE_URL` is wrong or Neon is
unreachable. If you get an HTML or plain-text 404, the function isn't deployed —
check that `api/[...path].js` kept its square brackets through the push, since
some tools mangle them.

---

## Render

Render runs the app as written, with no serverless adaptation.

1. Push to GitHub.
2. Render Dashboard → **New** → **Blueprint** → select the repository. It reads
   [`render.yaml`](render.yaml).
3. Set `DATABASE_URL` (pooled) and `DEFAULT_PASSWORD`. `JWT_SECRET` is
   generated for you; `NODE_ENV=production` is already in the blueprint.

Express serves the API and the built frontend from one origin, exactly as it
does locally.

---

## Sign in

Demo accounts use the `DEFAULT_PASSWORD` that was set when you ran `seed`
(`drdo@1234` unless you changed it):

- `admin@company.com` — Administrator
- `itcoordinator1@company.com` — Group IT Coordinator, AI group
- `employee@company.com` — Employee

**Change the administrator password immediately on a public deployment.** These
accounts are published in this repository, so anyone who finds the URL can read
them.

---

## Notes

- **Free tiers sleep.** Neon suspends an idle database and Render idles a free
  service, so the first request after a quiet spell can take ~30 seconds. Both
  wake automatically.
- **Use pooled for the app, direct for migrations.** Each request runs in one
  transaction that sets its identity with `set_config(..., true)` —
  transaction-scoped, so a transaction-mode pooler is safe and identity cannot
  leak between requests. DDL still wants the direct endpoint.
- **Re-running migrate is safe.** It drops and recreates policies rather than
  failing the second time.
- **The frontend needs no environment variables.** `src/api/client.js` calls a
  relative `/api`; there is no key in the browser at all.
- **Plain-HTTP intranet instead?** Do not set `NODE_ENV=production` — a `Secure`
  cookie is never sent over HTTP, so nobody could stay signed in.
