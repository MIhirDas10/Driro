// The explanation of every endpoint. Paths, roles and request formats are read
// from the routes themselves, so only what code cannot say is written here.
import { z } from 'zod';
import * as models from './models.js';

const list = (name, model) => z.strictObject({ [name]: z.array(model) });
const one = (name, model) => z.strictObject({ [name]: model });

const appointment = one('appointment', models.appointment);
const labOrder = one('labOrder', models.labOrder);
const patient = one('patient', models.patient);
const staffQueue = one('queue', models.staffQueue);
const user = one('user', models.user);

const PERSON = {
  fullName: 'Rahim Uddin',
  phone: '01700000000',
  dateOfBirth: '1992-04-18',
  gender: 'MALE',
};
const CHANGED = 'CHANGED_BY_SOMEONE_ELSE: the version sent is no longer the latest one.';

export const operations = {
  'GET /api/health': {
    tag: 'System',
    summary: 'Check that the API and its database are working',
    responses: { 200: z.strictObject({ status: z.literal('ok') }) },
  },

  'POST /api/auth/login': {
    tag: 'Login',
    summary: 'Log in',
    description:
      'Sets an httpOnly session cookie that lasts 12 hours. The browser then sends it by itself, so every other request on this page works after logging in here.',
    example: { email: 'patient1@clinic.test', password: 'see the README' },
    responses: { 200: user },
    errors: {
      401: 'WRONG_LOGIN: the same answer for an unknown email and a wrong password.',
      429: 'TOO_MANY_ATTEMPTS: ten failed attempts for one account within 15 minutes.',
    },
  },
  'POST /api/auth/register': {
    tag: 'Login',
    summary: 'Create a patient account and log in',
    description: 'Always creates a patient. Staff accounts cannot be created here.',
    example: { ...PERSON, email: 'rahim@clinic.test', password: 'at least 10 characters' },
    responses: { 201: user },
    errors: {
      409: 'CANNOT_REGISTER: the email or the person is already known.',
      429: 'TOO_MANY_ATTEMPTS',
    },
  },
  'POST /api/auth/logout': {
    tag: 'Login',
    summary: 'Log out',
    description: 'Deletes the login on the server, so a copied cookie stops working as well.',
    responses: { 204: null },
  },
  'GET /api/auth/me': {
    tag: 'Login',
    summary: 'Who is logged in',
    responses: { 200: user },
  },

  'GET /api/branches': {
    tag: 'Doctors and free slots',
    summary: 'List the branches',
    responses: { 200: list('branches', models.branchDetails) },
  },
  'GET /api/sessions': {
    tag: 'Doctors and free slots',
    summary: 'Find doctor sessions that can be booked',
    description:
      'Without a date, returns the next 14 days. A date means that calendar day in Dhaka.',
    responses: { 200: list('sessions', models.session) },
  },
  'GET /api/sessions/{id}': {
    tag: 'Doctors and free slots',
    summary: 'One session with its free slots',
    description: 'Shows only which slots are free, never who booked the others.',
    responses: { 200: one('session', models.sessionWithSlots) },
  },

  'GET /api/appointments': {
    tag: 'Appointments',
    summary: 'List appointments',
    description:
      'Patients get their own, doctors those in their sessions and reception those of their branch.',
    responses: { 200: list('appointments', models.appointment) },
  },
  'POST /api/appointments': {
    tag: 'Appointments',
    summary: 'Book a slot',
    description:
      'A unique index in the database decides who gets a slot when several people ask at once. Sending the same request again returns the first booking with 200. `patientId` is for reception. `rescheduledFromId` replaces a visit the clinic had to cancel.',
    responses: { 201: appointment, 200: appointment },
    errors: {
      409: 'SLOT_TAKEN (with the slots still free in `details`), ALREADY_BOOKED, TIME_CONFLICT, SLOT_PASSED, SESSION_CLOSED, TOO_MANY_BOOKINGS or ALREADY_RESCHEDULED.',
    },
  },
  'GET /api/appointments/{id}/new-times': {
    tag: 'Doctor cancellation',
    summary: 'New times for a visit the clinic cancelled',
    description:
      'The same doctor first, then the same speciality. Each patient is offered the free slot closest to their old serial, so people from one cancelled session do not all compete for the same slot.',
    responses: { 200: list('offers', models.offer) },
  },
  'POST /api/appointments/{id}/cancel': {
    tag: 'Appointments',
    summary: 'Cancel one appointment',
    description: 'Reception must give a reason, which the patient sees.',
    example: { reason: 'The patient asked by phone' },
    responses: { 200: appointment },
    errors: { 409: `CANNOT_CANCEL: the visit has started or is over. ${CHANGED}` },
  },
  'POST /api/appointments/{id}/check-in': {
    tag: 'Live queue',
    summary: 'Mark a patient as arrived',
    description:
      'Someone who was called while away can be checked in again and keeps their serial.',
    responses: { 200: staffQueue },
    errors: { 409: 'NOT_TODAY, SESSION_CLOSED or CANNOT_CHECK_IN.' },
  },

  'GET /api/queue': {
    tag: 'Live queue',
    summary: 'Sessions of one day with their queue numbers',
    responses: { 200: list('sessions', models.daySession) },
  },
  'GET /api/queue/{id}': {
    tag: 'Live queue',
    summary: 'The queue of one session',
    description:
      'Staff get the full list. A patient gets only numbers, their own place and an estimated time.',
    responses: { 200: one('queue', z.union([models.staffQueue, models.patientQueue])) },
  },
  'GET /api/queue/{id}/events': {
    tag: 'Live queue',
    summary: 'Live updates for one queue',
    description:
      'A stream of server-sent events that stays open, so it does not finish on this page. A `queue` event means that something changed and the screen should load the queue again. It carries no patient data. A `ping` arrives every 15 seconds.',
    responses: { 200: 'text/event-stream' },
  },
  'POST /api/queue/{id}/call-next': {
    tag: 'Live queue',
    summary: 'Finish the current visit and call the next patient',
    description:
      'Send the id of the patient who is with the doctor on screen, or null for nobody. If the queue has already moved on, nothing changes and `moved` is false, so a double click never skips a patient.',
    example: { currentAppointmentId: null, outcome: 'COMPLETED' },
    responses: { 200: z.strictObject({ moved: z.boolean(), queue: models.staffQueue }) },
    errors: { 409: 'NOT_TODAY or SESSION_CLOSED.' },
  },
  'POST /api/queue/{id}/finish': {
    tag: 'Live queue',
    summary: 'Finish the session',
    description: 'Patients who never arrived are marked as missed.',
    responses: { 200: staffQueue },
    errors: { 409: 'PATIENTS_WAITING, NOT_TODAY or SESSION_CLOSED.' },
  },

  'POST /api/sessions/{id}/cancel': {
    tag: 'Doctor cancellation',
    summary: 'Cancel a whole session',
    description:
      'Cancels every open booking and notifies every patient with an account, all in one transaction. `toCallCount` is the number of walk-in patients who need a phone call.',
    example: { reason: 'The doctor is unwell' },
    responses: { 200: one('session', models.cancelledSession) },
    errors: { 409: 'SESSION_CLOSED: the session has already ended.' },
  },
  'GET /api/follow-ups': {
    tag: 'Doctor cancellation',
    summary: 'Patients who still need a new time',
    description: 'Patients without an account come first, because only a call will reach them.',
    responses: { 200: list('followUps', models.followUp) },
  },
  'POST /api/follow-ups/{id}/close': {
    tag: 'Doctor cancellation',
    summary: 'Close a follow-up without a new time',
    description: 'The id is the one of the cancelled appointment.',
    example: { note: 'Called. Will come back next month.' },
    responses: { 204: null },
  },

  'GET /api/lab-orders': {
    tag: 'Lab reports',
    summary: 'List lab orders',
    description:
      'Unfinished orders first, oldest at the top. `result` is null for patients until the report is released, and always null for reception and admin.',
    responses: { 200: list('labOrders', models.labOrder) },
  },
  'GET /api/lab-orders/{id}': {
    tag: 'Lab reports',
    summary: 'One lab order',
    responses: { 200: labOrder },
  },
  'POST /api/lab-orders': {
    tag: 'Lab reports',
    summary: 'Order a test for a visit',
    description: 'Ordering the same test twice for one visit returns the first order with 200.',
    responses: { 201: labOrder, 200: labOrder },
    errors: { 409: 'NOT_SEEN_YET: the visit has not started.' },
  },
  'POST /api/lab-orders/{id}/collect': {
    tag: 'Lab reports',
    summary: 'Step 1: the sample was collected',
    description: 'Every step sends the `version` that was on screen.',
    responses: { 200: labOrder },
    errors: { 409: CHANGED },
  },
  'POST /api/lab-orders/{id}/start': {
    tag: 'Lab reports',
    summary: 'Step 2: testing has started',
    responses: { 200: labOrder },
    errors: { 409: CHANGED },
  },
  'POST /api/lab-orders/{id}/submit': {
    tag: 'Lab reports',
    summary: 'Step 3: send the result for approval',
    example: { version: 3, result: 'Haemoglobin 13.5 g/dL' },
    responses: { 200: labOrder },
    errors: { 409: CHANGED },
  },
  'POST /api/lab-orders/{id}/return': {
    tag: 'Lab reports',
    summary: 'Send a result back to the laboratory',
    example: { version: 4, reason: 'Please check the unit' },
    responses: { 200: labOrder },
    errors: { 409: CHANGED },
  },
  'POST /api/lab-orders/{id}/release': {
    tag: 'Lab reports',
    summary: 'Step 4: approve the result and release it to the patient',
    description:
      'Only for the doctor who ordered the test. Approves exactly the version that was read. A released report can never be changed.',
    responses: { 200: labOrder },
    errors: { 409: CHANGED },
  },

  'GET /api/patients': {
    tag: 'Patients',
    summary: 'Search patients',
    description: 'By name, start of the phone number or patient number. Returns up to 20.',
    responses: { 200: list('patients', models.patient) },
  },
  'POST /api/patients': {
    tag: 'Patients',
    summary: 'Register a walk-in patient',
    example: PERSON,
    responses: { 201: patient },
    errors: { 409: 'PATIENT_EXISTS: registered before, possibly at another branch.' },
  },
  'GET /api/patients/{id}': {
    tag: 'Patients',
    summary: 'One patient',
    description: 'When staff open a record, this is written to the audit log.',
    responses: { 200: patient },
  },

  'GET /api/notifications': {
    tag: 'Notifications',
    summary: 'The newest 50 messages',
    responses: {
      200: z.strictObject({
        notifications: z.array(models.notification),
        unreadCount: z.number().int(),
      }),
    },
  },
  'POST /api/notifications/read': {
    tag: 'Notifications',
    summary: 'Mark messages as read',
    description: 'Send the ids that were on screen, so a newer message stays unread.',
    responses: { 204: null },
  },
};
