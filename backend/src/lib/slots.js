// A session is cut into equal slots. The slot number is also the patient's serial.

const MINUTE = 60_000;
export const BOOKABLE_STATUSES = ['OPEN', 'RUNNING'];

export const countSlots = ({ startsAt, endsAt, slotMinutes }) =>
  Math.floor((endsAt - startsAt) / (slotMinutes * MINUTE));

export function slotTimes({ startsAt, slotMinutes }, slotNumber) {
  const start = new Date(+startsAt + (slotNumber - 1) * slotMinutes * MINUTE);
  return { startsAt: start, endsAt: new Date(+start + slotMinutes * MINUTE) };
}

export const overlaps = (a, b) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

// Slots that nobody holds and that have not started yet.
export function freeSlots(session, takenNumbers, now = new Date()) {
  if (!BOOKABLE_STATUSES.includes(session.status)) return [];
  const taken = new Set(takenNumbers);
  const free = [];
  for (let slotNumber = 1; slotNumber <= countSlots(session); slotNumber += 1) {
    const times = slotTimes(session, slotNumber);
    if (!taken.has(slotNumber) && times.startsAt > now) free.push({ slotNumber, ...times });
  }
  return free;
}

// Today's date in Dhaka, or the Dhaka date of the given moment.
export const dhakaDate = (moment = new Date()) =>
  new Date(+moment + 6 * 60 * MINUTE).toISOString().slice(0, 10);

// For messages, such as "29 Dec 2026, 10:15".
export const dhakaTime = (date) =>
  date.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' });

// The start and end of a calendar day in Dhaka (UTC+6 all year).
export function dhakaDay(date) {
  const start = new Date(`${date}T00:00:00+06:00`);
  return { start, end: new Date(+start + 24 * 60 * MINUTE) };
}
