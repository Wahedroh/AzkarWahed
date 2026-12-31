// คำนวณเวลาแจ้งเตือนครั้งถัดไป ตามเวลาท้องถิ่นของเครื่องผู้ใช้

function localParts(ms, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms);
  return Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
}

function offsetAt(ms, tz) {
  const p = localParts(ms, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

export function isTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return typeof tz === 'string' && tz.length > 0;
  } catch {
    return false;
  }
}

export const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** คืนค่าเวลา (epoch ms) ของ HH:MM ครั้งถัดไปหลัง now ในโซนเวลา tz */
export function nextOccurrence(time, tz, now) {
  const [h, m] = time.split(':').map(Number);
  const today = localParts(now, tz);
  for (let add = 0; ; add++) {
    const wall = Date.UTC(today.year, today.month - 1, today.day + add, h, m);
    let at = wall - offsetAt(wall, tz);
    at = wall - offsetAt(at, tz);
    if (at > now) return at;
  }
}
