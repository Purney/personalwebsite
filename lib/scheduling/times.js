export const minute = 60000;
export const hour = 60 * minute;
export const day = 24 * hour;
export const duration = 30 * minute;
export const dailyLimit = 4;

// London is on GMT at midnight on New Year's Day.
const changeover = Date.UTC(2027, 0, 1);

export function bookingPolicy(now) {
  // The original window excludes its endpoint. The new window includes exactly seven days.
  const horizon = now < changeover ? 28 * day - 1 : 7 * day;

  return { interval: duration, close: 19, buffer: 0, horizon };
}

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

  const { interval, close, buffer, horizon } = bookingPolicy(now);
  const first = Math.ceil((now + day) / interval) * interval;

  // London office hours always fall on the same UTC day, including BST.
  for (let time = first; time <= now + horizon; time += interval) {
    const parts = london.formatToParts(time);
    const weekday = parts.find((part) => part.type === 'weekday').value;
    const localHour = Number(parts.find((part) => part.type === 'hour').value);

    if (weekday === 'Sat' || weekday === 'Sun' || localHour < 9 || localHour >= close) {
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
