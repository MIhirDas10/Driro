# দৃঢ় | Driro

Appointment booking, live queue and lab reports for a multi-branch healthcare and diagnostic center.

All people and medical data in this project are fictional.

**Live app:** https://driro.vercel.app, with one-click demo accounts on the login page. **API documentation:** https://driro.vercel.app/api/docs

The API runs on a free server that sleeps when nobody uses it, so the first visit can take up to a minute.

## Features

- **Free slots:** anyone can check a doctor's availability before travelling.
- **Safe booking:** a database constraint guarantees that a slot has at most one active booking, even when many patients request it at once. Repeated requests return the first booking.
- **Live queue:** patients see the serial being served, how many people are ahead and an estimated time. Screens update without refreshing and recover after a lost connection.
- **Doctor cancellation:** cancelling a session cancels its bookings and notifies every patient in one transaction. Each patient is offered the free slot closest to their old serial, and reception keeps a list of everyone still without a new time, starting with walk-ins who need a phone call.
- **Role-based access:** five roles, checked on the server. Staff are limited to their own branch where it matters.
- **Lab workflow:** a test moves from sample to testing to approval, and no step can be skipped. The doctor approves exactly the version they read, or sends it back with a reason. The database refuses to change a released report.
- **Private results:** patients see a result only after approval. Reception and admin follow progress but never see results.
- **Accountability:** changes are written to an append-only audit log in the same transaction.

## Stack

| Part | Technology |
|---|---|
| Website | React, Vite, TanStack Query |
| API | Node.js, Express, Zod |
| Database | PostgreSQL, Prisma |
| API docs | OpenAPI 3.1, Swagger UI |
| Tests | Vitest, Supertest |

## Getting started

You need Node.js 20 or newer. A local PostgreSQL server is installed with the development dependencies.

Start the API:

```bash
cd backend
npm install
cp .env.example .env
npm run db:start
npm run db:migrate
npm run db:seed
npm run dev
```

Then start the website in a second terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173. The login page has one-click demo accounts.

Stop the database with `npm run db:stop`. The data is kept.

## Demo accounts

All accounts share the password set by `SEED_PASSWORD` in `backend/.env.example`.

| Role | Email | Access |
|---|---|---|
| Admin | `admin@clinic.test` | All branches, without medical results |
| Receptionist | `reception.dhanmondi@clinic.test` | All patients; appointments and lab progress of their branch |
| Doctor | `doctor.nahar@clinic.test` | Their own sessions, patients and lab orders. On duty all day, so the queue can be tried at any hour |
| Doctor | `doctor.rahman@clinic.test` | The same for another doctor, with bookings for the day after the demo data was added |
| Lab technician | `lab.dhanmondi@clinic.test` | Lab orders and results of their branch |
| Patient | `patient1@clinic.test` | Their own record, appointments and released results |

The rules are defined in [`backend/src/lib/access.js`](backend/src/lib/access.js).

### Try the live queue

1. Log in as the patient and book today's next slot with Dr. Shirin Nahar.
2. In a private window, log in as reception and check the patient in.
3. In another browser, log in as Dr. Shirin Nahar and call the next patient.

The patient's screen updates by itself.

### Try a doctor cancellation

1. Log in as the patient and book any session at Dhanmondi.
2. Log in as reception, open that session's queue and choose **Cancel session**.
3. The patient sees a notification and can move to a new time in one click. Reception sees who still needs one under **Follow-ups**.

### Try the lab workflow

1. Log in as Dr. Shirin Nahar and open **Lab orders**. One result is waiting for approval. Tests can also be ordered from the queue once a visit has started.
2. Log in as the lab technician to collect a sample, start testing and enter a result.
3. Back as the doctor, approve the result or send it back with a reason.
4. The patient gets a notification and finds the result under **My reports**.

## API documentation

With the project running, open http://localhost:5173/api/docs. Every endpoint can be tried on that page after logging in there. Postman can import http://localhost:5173/api/openapi.json.

Paths, roles and input rules are read from the running code, and a test compares the documented answers with the real ones.

## Database

[docs/database.md](docs/database.md) has the entity relationship diagram, the rules enforced by the database and the reasons behind the design.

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
    docs/       API documentation
    lib/        Access, slot and queue rules, audit log and shared helpers
    middleware/ Login, validation and error handling
    modules/    One folder per feature, with its routes and service
  tests/        Database, access, booking, queue, cancellation, lab and documentation tests
docs/           Database diagram and rules
frontend/
  src/
    components/ Shared interface parts
    lib/        API client, login state, live queue and formatting
    pages/      One file per screen
```
