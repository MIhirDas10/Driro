// Times are always shown for Dhaka, wherever the visitor is.
const timeZone = 'Asia/Dhaka';
const formatter = (options) => new Intl.DateTimeFormat('en-US', { timeZone, ...options });

const time = formatter({ hour: 'numeric', minute: '2-digit' });
const longDate = formatter({ weekday: 'long', day: 'numeric', month: 'long' });
const weekday = formatter({ weekday: 'short' });
const dayNumber = formatter({ day: 'numeric' });
const month = formatter({ month: 'short' });

export const formatTime = (value) => time.format(new Date(value));
export const formatDate = (value) => longDate.format(new Date(value));
export const formatRange = (start, end) =>
  new Date(end) - new Date(start) >= 24 * 3_600_000
    ? 'Open all day'
    : `${formatTime(start)} to ${formatTime(end)}`;

// YYYY-MM-DD in Dhaka (UTC+6 all year).
export const dhakaDate = (value = new Date(), addDays = 0) =>
  new Date(+new Date(value) + (6 + addDays * 24) * 3_600_000).toISOString().slice(0, 10);

export function dayParts(date) {
  const noon = new Date(`${date}T12:00:00+06:00`);
  return {
    weekday: date === dhakaDate() ? 'Today' : weekday.format(noon),
    day: dayNumber.format(noon),
    month: month.format(noon),
    full: longDate.format(noon),
  };
}

export const serial = (number) => String(number).padStart(2, '0');
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const ROLE_NAMES = {
  PATIENT: 'Patient',
  RECEPTIONIST: 'Reception',
  DOCTOR: 'Doctor',
  LAB_TECHNICIAN: 'Laboratory',
  ADMIN: 'Admin',
};
