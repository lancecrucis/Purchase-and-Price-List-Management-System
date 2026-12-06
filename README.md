# Purchase and Price List Management System

This app has a React frontend and an Express/PostgreSQL API. Use a fresh production database for the client handoff so she can enter her own products and purchases. Do not copy your local database or local `.env` to the host.

## Requirements

- Node.js 22 or later
- PostgreSQL 15 or later with permission to create `pg_trgm`
- A long-running Node.js host for the API and a PostgreSQL database
- A static host for the frontend (it can also be served by a web host)

## Local setup

1. Create a PostgreSQL database.
2. Copy `backend/.env.example` to `backend/.env`. Set `DATABASE_URL`, a random `SESSION_SECRET` with at least 32 characters, `WEB_ORIGIN`, and the admin username, full name, and password. Use a unique password of at least 6 characters.
3. Run `npm install` at the project root.
4. Run `npm run db:migrate` and then `npm run db:seed`.
5. Run `npm run dev`.

`db:seed` creates or updates the configured admin account and password and requires a password change at first sign-in. Keep the temporary password in a password manager and share it with the client privately. She must choose a new password before using the system. She can then create separate staff accounts; staff accounts cannot view cost amounts or encoded cost codes.

## Hosting handoff (Vercel + Neon)

The app deploys as **two Vercel projects** from one repository: `backend` (Express API) and `frontend` (Vite/React). Set each project's **Root Directory** to `backend` and `frontend` respectively. Because they use different hostnames, set `COOKIE_CROSS_SITE=true` on the backend so the browser accepts the session cookie, set `WEB_ORIGIN` to the exact frontend URL, and set `VITE_API_BASE_URL` on the frontend to the backend URL. Browsers may block cross-site cookies depending on privacy settings; a custom domain with both on the same site is more reliable.

1. Create a **new, empty production database** (for example a Neon project) owned by the client or her business. Never use the local development database for the hosted site. Use the database's **pooled** connection string for serverless hosting.
2. Push this repository to GitHub. Do not commit `.env` files, passwords, or database URLs.
3. Point `DATABASE_URL` at the new database and run `npm run db:migrate`, then `npm run db:seed` once to create the client's admin account. Do not run the demo-data seed command.
4. In Vercel, import this repository **twice** as two projects:
   - **Backend project:** Root Directory = `backend`. The `backend/vercel.json` sets the Express framework and entrypoint `src/index.ts`.
   - **Frontend project:** Root Directory = `frontend`. Vite is auto-detected; builds with `npm run build` to `dist`.
5. Set private environment variables (Production + Preview), then redeploy both projects:
   - **Backend:** `NODE_ENV=production`, `DATABASE_URL` (pooled), `SESSION_SECRET` (32+ chars), `WEB_ORIGIN` (exact frontend URL, `https://…`), `COOKIE_CROSS_SITE=true`, `ADMIN_USERNAME`, `ADMIN_FULL_NAME`, `ADMIN_PASSWORD`.
   - **Frontend:** `VITE_API_BASE_URL` (backend project URL, `https://…`, no trailing slash).
6. Test the deployed login, password change, product entry, purchase entry, and staff cost restrictions. Give the client the site address and temporary admin credentials privately. Keep a database backup and confirm you can restore it.

The app has no email recovery or self-service password reset. If the client loses the admin password, an owner/operator with private access to the API environment can set a new `ADMIN_PASSWORD` there and run `npm run db:reset-admin-password` against the same database. This forces a password change the next time the admin signs in. Send the temporary password privately and remove it from the host environment or replace it with a fresh random value after use. Hosting account recovery codes should be stored by the client in a password manager; they are not an alternate app password.

### Clearing a database for a fresh handoff

Prefer creating a new empty production database. If you intentionally need to clear sample data from a database that already has exactly one active admin and no active staff, first point `DATABASE_URL` at that database, set `EXPECTED_DATABASE_NAME` to its exact name, and set `CONFIRM_FRESH_DATABASE=YES`. Then run:

```sh
npm run db:prepare-handoff
```

This removes purchase records, products, cost codes, and categories, and restarts purchase reference numbering. It preserves user accounts and schema. It refuses to run without the confirmation flag, if the database name does not match, if there is not exactly one active admin, or if any active staff accounts exist. It is destructive; take a backup first. Do not run it against a database containing information the client wants to keep.

## Admin password reset

For recovery, set `ADMIN_USERNAME` and a new `ADMIN_PASSWORD` of at least 6 characters in the backend's private environment settings, then run:

```sh
npm run db:reset-admin-password
```

The command only updates the matching active admin account. Keep the database connection and hosting account secure; someone with those privileges could reset access.

## Scripts

- `npm run dev`: run API and frontend locally
- `npm run build`: build all workspaces
- `npm run db:migrate`: apply schema migrations
- `npm run db:seed`: create or update the configured admin account
- `npm run db:reset-admin-password`: reset the configured admin password
- `npm run db:prepare-handoff`: guarded cleanup of sample catalog/purchases (see above)
- `npm run db:seed-realistic`: add grocery sample data for development only; do not use for client handoff
- `npm run lint`: lint frontend
- `npm test --workspace backend`: run backend tests
