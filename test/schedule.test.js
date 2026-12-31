import test from 'node:test';
import assert from 'node:assert/strict';
import { isTime, isTimeZone, nextOccurrence } from '../src/schedule.js';

const at = (time, tz, now) => new Date(nextOccurrence(time, tz, Date.parse(now))).toISOString();

test('เวลาไทย: ยังไม่ถึงเวลาใช้วันนี้ เลยแล้วใช้พรุ่งนี้', () => {
  assert.equal(at('05:30', 'Asia/Bangkok', '2026-12-31T20:00:00Z'), '2026-12-31T22:30:00.000Z');
  assert.equal(at('16:00', 'Asia/Bangkok', '2026-12-31T09:00:00Z'), '2027-01-01T09:00:00.000Z');
  assert.equal(at('16:00', 'Asia/Bangkok', '2026-12-31T08:59:59Z'), '2026-12-31T09:00:00.000Z');
});

test('ข้ามวันเปลี่ยนเวลาออมแสงได้ถูกต้อง', () => {
  assert.equal(at('05:30', 'Europe/London', '2026-03-28T12:00:00Z'), '2026-03-29T04:30:00.000Z');
  assert.equal(at('05:30', 'Europe/London', '2026-10-24T12:00:00Z'), '2026-10-25T05:30:00.000Z');
});

test('ตรวจรูปแบบเวลาและโซนเวลา', () => {
  assert.ok(isTime('00:00') && isTime('23:59'));
  assert.ok(!isTime('24:00') && !isTime('5:30') && !isTime(null));
  assert.ok(isTimeZone('Asia/Bangkok') && !isTimeZone('Mars/Base') && !isTimeZone(undefined));
});
