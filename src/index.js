import { DurableObject } from 'cloudflare:workers';
import { b64u, createVapidKeys, sendPush } from './webpush.js';
import { isTime, isTimeZone, nextOccurrence } from './schedule.js';

const SUBJECT = 'https://github.com/Wahedroh/AzkarWahed';
const MINUTE = 60_000;
const BATCH = 40;              // แผนฟรีของ Cloudflare จำกัด 50 คำขอออกต่อรอบ
const LATE_LIMIT = 120 * MINUTE; // ช้าเกินนี้ให้ข้ามไปรอบถัดไป
const MAX_TRIES = 3;

const MESSAGES = {
  morning: { title: 'Azkar เช้า', body: 'ถึงเวลาอ่าน Azkar เช้า', url: '/?s=morning' },
  evening: { title: 'Azkar บ่าย', body: 'ถึงเวลาอ่าน Azkar บ่าย', url: '/?s=evening' },
};

// รับเฉพาะบริการ push ของเบราว์เซอร์จริง กันการใช้ Worker ยิงไปเว็บอื่น
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

function isPushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

function hasBytes(value, length) {
  try {
    return typeof value === 'string' && value.length < 200 && b64u.decode(value).length === length;
  } catch {
    return false;
  }
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

async function readBody(request) {
  const text = await request.text();
  if (text.length > 5000) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export default {
  async fetch(request, env) {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    const reminders = env.REMINDERS.get(env.REMINDERS.idFromName('main'));

    if (route === 'GET /api/key') return json({ key: await reminders.publicKey() });

    if (route === 'PUT /api/reminder') {
      const b = await readBody(request);
      const times = [b?.morning, b?.evening];
      const valid = b && isPushEndpoint(b.endpoint) && hasBytes(b.p256dh, 65) && hasBytes(b.auth, 16)
        && isTimeZone(b.tz) && times.every((t) => t === null || isTime(t)) && times.some(Boolean);
      if (!valid) return json({ error: 'invalid' }, 400);
      await reminders.save({
        endpoint: b.endpoint, p256dh: b.p256dh, auth: b.auth, tz: b.tz, morning: b.morning, evening: b.evening,
      });
      return json({ ok: true });
    }

    if (route === 'DELETE /api/reminder') {
      const b = await readBody(request);
      if (!isPushEndpoint(b?.endpoint)) return json({ error: 'invalid' }, 400);
      await reminders.remove(b.endpoint);
      return json({ ok: true });
    }

    return new Response('Not found', { status: 404 });
  },
};

export class Reminders extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS subs (
        endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
        tz TEXT NOT NULL, morning TEXT, evening TEXT
      );
      CREATE TABLE IF NOT EXISTS jobs (
        endpoint TEXT NOT NULL, session TEXT NOT NULL,
        due INTEGER NOT NULL, run_at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (endpoint, session)
      );
      CREATE INDEX IF NOT EXISTS jobs_run_at ON jobs (run_at);
    `);
  }

  // สร้างกุญแจครั้งแรกครั้งเดียว แล้วเก็บไว้ในที่เก็บข้อมูลของ Cloudflare (ไม่อยู่ใน GitHub)
  vapid() {
    this.vapidPromise ??= this.ctx.blockConcurrencyWhile(async () => {
      let keys = await this.ctx.storage.get('vapid');
      if (!keys) {
        keys = await createVapidKeys();
        await this.ctx.storage.put('vapid', keys);
      }
      return keys;
    });
    return this.vapidPromise;
  }

  async publicKey() {
    return (await this.vapid()).publicKey;
  }

  async save(sub) {
    this.sql.exec(
      'INSERT OR REPLACE INTO subs (endpoint, p256dh, auth, tz, morning, evening) VALUES (?, ?, ?, ?, ?, ?)',
      sub.endpoint, sub.p256dh, sub.auth, sub.tz, sub.morning, sub.evening,
    );
    this.sql.exec('DELETE FROM jobs WHERE endpoint = ?', sub.endpoint);
    for (const session of ['morning', 'evening']) {
      if (sub[session]) this.schedule(sub, session, Date.now());
    }
    await this.setNextAlarm();
  }

  async remove(endpoint) {
    this.forget(endpoint);
    await this.setNextAlarm();
  }

  forget(endpoint) {
    this.sql.exec('DELETE FROM subs WHERE endpoint = ?', endpoint);
    this.sql.exec('DELETE FROM jobs WHERE endpoint = ?', endpoint);
  }

  schedule(sub, session, now) {
    const at = nextOccurrence(sub[session], sub.tz, now);
    this.sql.exec(
      'INSERT OR REPLACE INTO jobs (endpoint, session, due, run_at, tries) VALUES (?, ?, ?, ?, 0)',
      sub.endpoint, session, at, at,
    );
  }

  async setNextAlarm() {
    const next = this.sql.exec('SELECT MIN(run_at) AS at FROM jobs').one().at;
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(next, Date.now()));
  }

  async alarm() {
    const now = Date.now();
    const vapid = await this.vapid();
    const jobs = this.sql.exec(
      `SELECT jobs.session, jobs.due, jobs.tries, subs.* FROM jobs JOIN subs USING (endpoint)
       WHERE run_at <= ? ORDER BY run_at LIMIT ?`, now, BATCH,
    ).toArray();

    // เลื่อนไปรอบถัดไปก่อนส่ง เพื่อไม่ให้ส่งซ้ำถ้าระบบเริ่มรอบนี้ใหม่
    for (const job of jobs) this.schedule(job, job.session, now);

    await Promise.all(jobs.filter((job) => now - job.due < LATE_LIMIT).map((job) => this.deliver(job, vapid)));
    await this.setNextAlarm();
  }

  async deliver(job, vapid) {
    let status = 0;
    try {
      const res = await sendPush(job, MESSAGES[job.session], vapid, { subject: SUBJECT, ttl: 3 * 3600, topic: job.session });
      status = res.status;
      await res.body?.cancel();
    } catch (err) {
      console.error('push failed', String(err));
    }
    if (status === 404 || status === 410) {
      this.forget(job.endpoint); // ผู้ใช้ลบแอปหรือปิดการแจ้งเตือนแล้ว
    } else if ((status === 0 || status === 429 || status >= 500) && job.tries + 1 < MAX_TRIES) {
      this.sql.exec(
        'UPDATE jobs SET due = ?, run_at = ?, tries = ? WHERE endpoint = ? AND session = ?',
        job.due, Date.now() + MINUTE, job.tries + 1, job.endpoint, job.session,
      );
    } else if (status >= 400) {
      console.error('push rejected', status);
    }
  }
}
