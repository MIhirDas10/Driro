// Pure queue rules: no database access, so they are easy to read and test.

import { slotTimes } from './slots.js';

const MINUTE = 60_000;
const MIN_SAMPLES = 3; // fewer finished visits than this say little about the doctor's pace
const MIN_MINUTES = 2;
const MAX_MINUTES = 60;

// Average length of the visits finished so far, or the planned length early on.
export function minutesPerPatient(session, appointments) {
  const lengths = appointments
    .filter((item) => item.status === 'COMPLETED' && item.calledAt && item.completedAt)
    .map((item) => (item.completedAt - item.calledAt) / MINUTE);
  if (lengths.length < MIN_SAMPLES) return session.slotMinutes;
  const average = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, average));
}

// Everyone who will be seen before this patient. Someone who has not arrived
// counts only until the queue moves past their serial.
export function patientsAhead(appointments, mine) {
  const lastCalled = Math.max(
    0,
    ...appointments.filter((item) => item.calledAt).map((item) => item.slotNumber),
  );
  return appointments.filter((item) => {
    if (item.id === mine.id) return false;
    if (item.status === 'IN_CONSULTATION') return true;
    if (item.slotNumber > mine.slotNumber) return false;
    return (
      item.status === 'CHECKED_IN' || (item.status === 'BOOKED' && item.slotNumber > lastCalled)
    );
  });
}

// When this patient can expect to be called. Someone who has not arrived is not
// told to come before their own slot, even if the queue is short.
export function estimateCallTime(session, appointments, mine, now = new Date()) {
  const perPatient = minutesPerPatient(session, appointments);
  const minutes = patientsAhead(appointments, mine).reduce((total, item) => {
    const spent = item.status === 'IN_CONSULTATION' ? (now - item.calledAt) / MINUTE : 0;
    return total + Math.max(0, perPatient - spent);
  }, 0);
  const expected = Math.max(+now, +session.startsAt) + minutes * MINUTE;
  if (mine.status !== 'BOOKED') return new Date(expected);
  return new Date(Math.max(expected, +slotTimes(session, mine.slotNumber).startsAt));
}
