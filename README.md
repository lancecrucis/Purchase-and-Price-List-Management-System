# Purchase and Price List Management System

## Requirements

- Node.js 22 or later
- PostgreSQL 15 or later with permission to create the `pg_trgm` extension

## Setup

1. Create a PostgreSQL database named `client_system`.
2. Copy `backend/.env.example` to `backend/.env` and set the database connection, a random session secret of at least 32 characters, and the initial admin credentials.
3. Run `npm install` once from the project root to install both workspaces.
4. Run `npm run db:migrate` from the project root to create the schema from `database/migrations`.
5. Run `npm run db:seed` from the project root to create the first admin from the environment values.

## Run

Start both the API and web app with `npm run dev` from the project root. The API listens on port 3001, and Vite proxies `/api` requests to it. To run either service separately, use `npm run dev --workspace backend` or `npm run dev --workspace frontend`.

If the configured admin password changes, update `ADMIN_PASSWORD` in `backend/.env` and run `npm run db:reset-admin-password` from the project root. `npm run db:seed` only creates the initial account and does not overwrite an existing password.

## Checks

- Frontend and backend builds: `npm run build` from the project root
- Frontend lint: `npm run lint` from the project root
- Backend tests: `npm test --workspace backend`

The HTTP workflow test uses a PostgreSQL database when `TEST_DATABASE_URL` is set; the unit tests run without it.
