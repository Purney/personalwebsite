export const minute = 60000;
export const hour = 60 * minute;
export const day = 24 * hour;
export const duration = 30 * minute;
export const buffer = 15 * minute;
export const horizon = 28 * day;
export const dailyLimit = 4;

const london = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});

export function availableTimes(now, busy = [], reserved = [], movingFrom = null) {
  const counts = new Map();
  const taken = new Set(reserved);

  for (const time of reserved) {
    if (time !== movingFrom) {
      const date = Math.floor(time / day);
      counts.set(date, (counts.get(date) || 0) + 1);
    }
  }

  const slots = [];

  // London office hours always fall on the same UTC day, including BST.
  for (let time = Math.ceil((now + day) / hour) * hour; time < now + horizon; time += hour) {
    const parts = london.formatToParts(time);
    const weekday = parts.find((part) => part.type === 'weekday').value;
    const localHour = Number(parts.find((part) => part.type === 'hour').value);

    if (weekday === 'Sat' || weekday === 'Sun' || localHour < 9 || localHour > 16) {
      continue;
    }

    if (taken.has(time) || counts.get(Math.floor(time / day)) >= dailyLimit) {
      continue;
    }

    if (!busy.some(([start, end]) => start < time + duration + buffer && end > time - buffer)) {
      slots.push(time);
    }
  }

  return slots;
}

export function displayTime(time, timeZone) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone,
  }).format(time);
}
