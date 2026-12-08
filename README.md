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

## Hosting handoff (Render + Neon)

Deploy the React frontend and Express API together as **one Render Web Service**. The Express app serves the built frontend and the `/api` routes from the same address. This keeps the login session cookie first-party, including in Safari on iPad. The Render service can use its repository-root install and lockfile so both npm workspaces build together.

1. Use a **new, empty production database** (for example a Neon project) owned by the client or her business. Do not copy your local database or local `.env` to the host.
2. Point `DATABASE_URL` in your private `backend/.env` at that database and run `npm run db:migrate`, then `npm run db:seed` once to create the client's admin account. Do not run the demo-data seed command.
3. In Render, create or configure one **Web Service** for this repository on branch `main`. Leave **Root Directory** blank so npm can see the root workspace manifest and lockfile.
4. Set the Render commands:
   - **Build:** `npm ci --include=dev && npm run build`
   - **Start:** `npm run start --workspace backend`
   - **Health Check Path:** `/api/health`
5. Set private environment variables on the Web Service: `NODE_ENV=production`, `DATABASE_URL`, `SESSION_SECRET` (32+ random characters), and `WEB_ORIGIN` set to the same Render URL used to open the app. Leave `VITE_API_BASE_URL` unset on this combined service so the frontend uses its own `/api` path. Set `COOKIE_CROSS_SITE=false` (or remove it) so the session cookie uses `SameSite=Lax`; HTTPS is enabled in production.
6. After deployment, open the Render service URL and test login, the required first-login password change, product entry, purchase entry, and staff cost restrictions. Give the client the app URL and temporary admin credentials privately. Keep a database backup and confirm you can restore it.

The app has no email recovery or self-service password reset. If the client loses the admin password, an owner/operator with private access to the API environment can set a new `ADMIN_PASSWORD` there and run `npm run db:reset-admin-password` against the same database. This forces a password change the next time the admin signs in. Send the temporary password privately and remove it from the host environment or replace it with a fresh random value after use. Hosting account recovery codes should be stored by the client in a password manager; they are not an alternate app password.

### Updating an existing client installation

The admin receipt correction feature requires migration `007_purchase_corrections`. Back up the client database, then run `npm run db:migrate` with `DATABASE_URL` pointing to that database **before deploying the new code**. Do not run `db:seed` or `db:prepare-handoff` for an update. The health check returns 503 until migration 007 is applied. After deployment, verify an admin can correct a test receipt and view its history, while staff can view the corrected receipt but cannot edit it or read cost history.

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
