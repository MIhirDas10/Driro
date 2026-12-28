# Driro

Appointment booking, live queue and lab reports for a multi-branch healthcare and diagnostic center.

All people and medical data in this project are fictional.

## Features

- **Free slots:** anyone can check a doctor's availability before travelling.
- **Safe booking:** a database constraint guarantees that a slot has at most one active booking, even when many patients request it at once. Repeated requests return the first booking.
- **Live queue:** patients see the serial being served, how many people are ahead and an estimated time. Screens update without refreshing and recover after a lost connection.
- **Role-based access:** five roles, checked on the server. Staff are limited to their own branch where it matters.
- **Private results:** patients see a lab result only after it has been approved and released.
- **Accountability:** changes are written to an append-only audit log in the same transaction.

## Stack

| Part | Technology |
|---|---|
| API | Node.js, Express, Zod |
| Database | PostgreSQL, Prisma |
| Tests | Vitest, Supertest |

## Getting started

You need Node.js 20 or newer. A local PostgreSQL server is installed with the development dependencies.

```bash
cd backend
npm install
cp .env.example .env
npm run db:start
npm run db:migrate
npm run db:seed
npm run dev
```

The API runs on http://localhost:4000. Open `/api/health` to check it.

Stop the database with `npm run db:stop`. The data is kept.

## Demo accounts

All accounts share the password set by `SEED_PASSWORD` in `backend/.env.example`.

| Role | Email | Access |
|---|---|---|
| Admin | `admin@clinic.test` | All branches, without medical results |
| Receptionist | `reception.dhanmondi@clinic.test` | All patients; appointments and lab progress of their branch |
| Doctor | `doctor.rahman@clinic.test` | Their own patients and the tests they ordered |
| Lab technician | `lab.dhanmondi@clinic.test` | Lab orders of their branch |
| Patient | `patient1@clinic.test` | Their own record, appointments and released results |

The rules are defined in [`backend/src/lib/access.js`](backend/src/lib/access.js).

## Tests

```bash
cd backend
npm test
npm run lint
npm run format:check
```

The tests start their own temporary database, so local data is never touched.

## Project structure

```text
backend/
  prisma/       Schema, migrations and demo data
  scripts/      Local PostgreSQL server
  src/
    lib/        Access, slot and queue rules, audit log and shared helpers
    middleware/ Login, validation and error handling
    modules/    One folder per feature, with its routes and service
  tests/        Database, access, booking and queue tests
```
