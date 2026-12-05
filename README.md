# Purchase and Price List Management System

## Requirements

- Node.js 22 or later
- PostgreSQL 15 or later with permission to create the `pg_trgm` extension

## Setup

1. Create a PostgreSQL database named `client_system`.
2. Copy `.env.example` to `server/.env` and set the database connection, a random session secret of at least 32 characters, and the initial admin credentials.
3. Install the frontend and server dependencies with `npm install` in the project root and `npm install` in `server`.
4. Run `npm run db:migrate` from `server`.
5. Run `npm run db:seed` from `server` to create the first admin from the environment values.

## Run

Start the API with `npm run dev` from `server`. Start the web app with `npm run dev` from the project root. The Vite development server proxies `/api` to port 3001.

## Checks

- Frontend build: `npm run build` from the project root
- Frontend lint: `npm run lint` from the project root
- Server build: `npm run build` from `server`
- Server tests: `npm test` from `server`

The HTTP workflow test uses a PostgreSQL database when `TEST_DATABASE_URL` is set; the unit tests run without it.
