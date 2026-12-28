# Database

PostgreSQL, 10 tables. The schema is in [`schema.prisma`](../backend/prisma/schema.prisma). Rules that Prisma cannot express are in the [migrations](../backend/prisma/migrations).

## Diagram

```mermaid
erDiagram
  branches |o--o{ users : "employs"
  users ||--o{ login_sessions : "logs in"
  users |o--o| patients : "is"
  users ||--o| doctors : "is"
  doctors ||--o{ doctor_sessions : "holds"
  branches ||--o{ doctor_sessions : "hosts"
  doctor_sessions ||--o{ appointments : "has"
  patients ||--o{ appointments : "books"
  appointments |o--o| appointments : "replaced by"
  patients ||--o{ lab_orders : "is tested"
  branches ||--o{ lab_orders : "runs"
  doctors ||--o{ lab_orders : "orders"
  appointments |o--o{ lab_orders : "leads to"
  users |o--o{ lab_orders : "enters result"
  users |o--o{ lab_orders : "approves"
  users ||--o{ notifications : "receives"
  users |o--o{ audit_logs : "acts"

  branches {
    uuid id PK
    text code UK
    text name
    text address
    text phone
    timestamptz created_at
  }
  users {
    uuid id PK
    text email UK
    text password_hash
    text full_name
    role role
    uuid branch_id FK "required for reception and lab staff"
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }
  login_sessions {
    uuid id PK
    uuid user_id FK
    text token_hash UK "never the token itself"
    timestamptz expires_at
    timestamptz created_at
  }
  patients {
    uuid id PK
    text patient_number UK
    uuid user_id FK, UK "empty for walk-ins"
    text full_name
    text phone
    date date_of_birth
    gender gender
    timestamptz created_at
    timestamptz updated_at
  }
  doctors {
    uuid id PK
    uuid user_id FK, UK
    text speciality
    text qualifications
    text photo_url
  }
  doctor_sessions {
    uuid id PK
    uuid doctor_id FK
    uuid branch_id FK
    timestamptz starts_at
    timestamptz ends_at
    int slot_minutes
    session_status status
    text cancel_reason
    int version
    timestamptz created_at
    timestamptz updated_at
  }
  appointments {
    uuid id PK
    uuid session_id FK
    uuid patient_id FK
    int slot_number "also the serial"
    appointment_status status
    uuid rescheduled_from_id FK, UK "the visit it replaces"
    timestamptz checked_in_at
    timestamptz called_at
    timestamptz completed_at
    timestamptz displaced_at "the clinic cancelled the session"
    timestamptz settled_at "has a new time, or closed"
    int version
    timestamptz created_at
    timestamptz updated_at
  }
  lab_orders {
    uuid id PK
    uuid patient_id FK
    uuid branch_id FK
    uuid ordered_by_doctor_id FK
    uuid appointment_id FK
    text test_name
    lab_order_status status
    text result "hidden until released"
    uuid result_entered_by_id FK
    text return_reason
    uuid approved_by_id FK
    timestamptz released_at
    int version
    timestamptz created_at
    timestamptz updated_at
  }
  notifications {
    uuid id PK
    uuid user_id FK
    notification_type type
    text title
    text body
    timestamptz read_at
    timestamptz created_at
  }
  audit_logs {
    uuid id PK
    uuid actor_id FK "empty for the system"
    text action
    text entity_type
    uuid entity_id
    jsonb before
    jsonb after
    text reason
    timestamptz created_at
  }
```

The audit log points to any record through `entity_type` and `entity_id`, so those two have no foreign key.

## Rules the database enforces

The API checks these as well, to give a helpful message. The database has the last word, so a bug or two requests at the same moment cannot break them.

| Rule | How |
|---|---|
| A slot has at most one active booking | Partial unique index on `session_id, slot_number`, ignoring cancelled ones |
| A patient holds one slot per session | Partial unique index on `session_id, patient_id`, ignoring cancelled ones |
| A doctor is never in two places at once | Exclusion constraint on the doctor and the time range |
| Only one patient is with the doctor | Partial unique index on `session_id` for visits in progress |
| A cancelled session has a reason | Check constraint |
| A cancelled visit is replaced at most once | Unique `rescheduled_from_id` |
| A result exists before it can be approved | Check constraint |
| Nobody approves a result they entered | Check constraint |
| A released report never changes | Trigger |
| The same test is ordered once per visit | Unique index on `appointment_id, lower(test_name)` |
| The same person is registered once for all branches | Unique index on phone, date of birth and name |
| History is never edited or deleted | Trigger on `audit_logs` |

## Design choices

- **Slots are not stored.** A session has a start, an end and a slot length, and a booking stores a slot number. Free slots are calculated, so they can never disagree with the bookings. The slot number is also the patient's serial.
- **One patient record for all branches.** Walk-in patients have a record without a user account.
- **Cancelled bookings stay.** The slot opens for someone else, and the history remains.
- **`version` columns** detect that a record changed after it was shown on a screen.
- **No accidental deletes.** Foreign keys refuse to delete a record that others depend on. Only logins are removed with their user.

## Life of a booking

```mermaid
stateDiagram-v2
  [*] --> BOOKED
  BOOKED --> CHECKED_IN: reception checks in
  CHECKED_IN --> IN_CONSULTATION: doctor calls next
  IN_CONSULTATION --> COMPLETED: visit finished
  IN_CONSULTATION --> NO_SHOW: called but absent
  BOOKED --> NO_SHOW: session finished
  NO_SHOW --> CHECKED_IN: comes back, keeps the serial
  BOOKED --> CANCELLED
  CHECKED_IN --> CANCELLED
  IN_CONSULTATION --> CANCELLED: whole session cancelled
  COMPLETED --> [*]
  CANCELLED --> [*]
```

## Life of a lab report

```mermaid
stateDiagram-v2
  [*] --> ORDERED: doctor orders
  ORDERED --> SAMPLE_COLLECTED: laboratory
  SAMPLE_COLLECTED --> TESTING: laboratory
  TESTING --> AWAITING_APPROVAL: laboratory enters the result
  AWAITING_APPROVAL --> TESTING: doctor sends it back
  AWAITING_APPROVAL --> RELEASED: doctor approves
  RELEASED --> [*]
```
