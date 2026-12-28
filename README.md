# Driro

Appointment booking, live queue and lab reports for a multi-branch healthcare and diagnostic center.

> Work in progress. The database is ready; the API and frontend come next.
> All people and medical data in this project are fictional.

## Stack

React, Express, PostgreSQL (with Prisma) and a REST API.

## Run the database locally

You need Node.js 20 or newer. PostgreSQL comes with the dev dependencies.

```bash
cd backend
npm install
cp .env.example .env
npm run db:start
npm run db:migrate
npm run db:seed
```

Stop it with `npm run db:stop`. Your data is kept.

## Run the tests

```bash
cd backend
npm test
```

The tests start their own temporary database, so they never touch your local data.
