const $ = (id) => document.getElementById(id);
const reader = $('reader');
const NAMES = { morning: 'เช้า', evening: 'บ่าย' };
let items = [];
let index = 0;

/* ---------- หน้าอ่าน ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function arabicBlock(item) {
  const box = el('div', 'arabic');
  box.lang = 'ar';
  box.dir = 'rtl';
  if (item.text) {
    box.append(el('p', '', item.text));
    return box;
  }
  const digits = (n) => n.toLocaleString('ar-EG', { useGrouping: false });
  for (const surah of item.surahs) {
    const p = el('p', 'surah');
    p.append(el('span', 'basmala', surah.basmala));
    p.append(surah.ayat.map((ayah, i) => `${ayah} \u06DD${digits(i + 1)}`).join(' '));
    box.append(p);
  }
  return box;
}

function link(href, text) {
  const a = el('a', '', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

function card(item, i, total) {
  const section = el('section', 'dhikr');
  section.setAttribute('aria-label', `บทที่ ${i + 1} จาก ${total}`);

  const count = el('div', 'count');
  const star = el('span', item.count.length > 3 ? 'star long' : 'star');
  star.append(el('span', '', item.count));
  count.append(star, el('span', '', item.unit));

  const meta = el('div', 'meta');
  if (item.note) meta.append(el('p', 'note', item.note));
  const grade = el('p');
  grade.append(...item.grade.split(' · ').map((g) => el('span', '', g)));
  meta.append(el('p', '', `บันทึกโดย ${item.source}`), grade);
  const refs = el('p');
  refs.append(link(item.ref, 'แหล่งอ้างอิง'));
  if (item.ref2) refs.append(link(item.ref2, 'แหล่งอ้างอิง 2'));
  meta.append(refs);

  section.append(arabicBlock(item), count, meta);
  return section;
}

// ใช้ตัวอักษรใหญ่ที่สุดที่ยังอยู่ใน 1 จอ ถ้าเล็กสุดแล้วยังไม่พอ ให้เลื่อนอ่านภายในบทได้
function fit() {
  const max = Math.min(48, Math.max(32, Math.round(reader.clientWidth / 11)));
  for (const section of reader.querySelectorAll('.dhikr')) {
    let size = max;
    section.style.setProperty('--size', `${size}px`);
    while (section.offsetHeight > reader.clientHeight && size > 22) {
      size -= 2;
      section.style.setProperty('--size', `${size}px`);
    }
  }
}

function showPosition() {
  const total = reader.children.length;
  $('position').textContent = `${index + 1} / ${total}`;
  $('prev').disabled = index === 0;
  $('next').disabled = index === total - 1;
}

function scrollToY(top, smooth = true) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  reader.scrollTo({ top, behavior: smooth && !calm ? 'smooth' : 'instant' });
}

function goTo(i, smooth = true) {
  const target = reader.children[i];
  if (target) scrollToY(target.offsetTop, smooth);
}

// ไปบทถัดไป/ก่อนหน้า แต่ถ้าบทยาวเกินจอและยังอ่านไม่สุด ให้เลื่อนภายในบทก่อน
function step(direction) {
  const { offsetTop: top, offsetHeight: height } = reader.children[index];
  const view = reader.clientHeight;
  const bottom = top + height - view;
  const y = reader.scrollTop;
  if (direction > 0 && y < bottom - 4) return scrollToY(Math.min(bottom, y + view * 0.6));
  if (direction < 0 && y > top + 4) return scrollToY(Math.max(top, y - view * 0.6));
  goTo(index + direction);
}

function showSession(session) {
  document.documentElement.dataset.session = session;
  document.title = `Azkar ${NAMES[session]}`;
  for (const b of document.querySelectorAll('[data-session][aria-pressed]')) {
    b.setAttribute('aria-pressed', String(b.dataset.session === session));
  }
  const list = items.filter((item) => item.when.includes(session));
  reader.replaceChildren(...list.map((item, i) => card(item, i, list.length)));
  index = 0;
  fit();
  goTo(0, false);
  showPosition();
  history.replaceState(null, '', `?s=${session}`);
}

reader.addEventListener('scroll', () => {
  const middle = reader.scrollTop + reader.clientHeight / 2;
  const now = [...reader.children].findLastIndex((s) => s.offsetTop <= middle);
  if (now >= 0 && now !== index) {
    index = now;
    showPosition();
  }
}, { passive: true });

let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { const keep = index; fit(); goTo(keep, false); }, 150);
});

$('next').addEventListener('click', () => step(1));
$('prev').addEventListener('click', () => step(-1));
document.querySelector('.tabs').addEventListener('click', (e) => {
  if (e.target.dataset.session) showSession(e.target.dataset.session);
});
addEventListener('keydown', (e) => {
  if ($('reminder').open || e.altKey || e.ctrlKey || e.metaKey) return;
  const direction = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
  if (!direction) return;
  e.preventDefault();
  step(direction);
});

/* ---------- แจ้งเตือน ---------- */

const STORE = 'azkar-reminder';
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function loadReminder() {
  try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; }
}
function storeReminder(value) {
  try {
    if (value) localStorage.setItem(STORE, JSON.stringify(value));
    else localStorage.removeItem(STORE);
  } catch { /* เบราว์เซอร์ไม่ให้เก็บ: การแจ้งเตือนยังทำงาน แต่หน้าตั้งค่าจะไม่จำเวลา */ }
}

async function api(method, path, body) {
  const res = await fetch(path, {
    method, body: body && JSON.stringify(body), headers: body && { 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}

async function subscribe({ morning, evening }) {
  const { key } = await api('GET', '/api/key');
  const registration = await navigator.serviceWorker.ready;
  const options = {
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)),
  };
  let sub = await registration.pushManager.getSubscription();
  const oldKey = sub?.options.applicationServerKey;
  if (oldKey && String(new Uint8Array(oldKey)) !== String(options.applicationServerKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await registration.pushManager.subscribe(options);
  const { endpoint, keys } = sub.toJSON();
  await api('PUT', '/api/reminder', {
    endpoint, p256dh: keys.p256dh, auth: keys.auth, morning, evening,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}

async function unsubscribe() {
  const registration = await navigator.serviceWorker.ready;
  const sub = await registration.pushManager.getSubscription();
  if (!sub) return;
  await api('DELETE', '/api/reminder', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}

function status(text, error = false) {
  $('reminder-status').textContent = text;
  $('reminder-status').classList.toggle('error', error);
}

function describe(r) {
  const parts = Object.keys(NAMES).filter((s) => r?.[s]).map((s) => `${NAMES[s]} ${r[s]} น.`);
  return parts.length ? `เปิดแจ้งเตือนแล้ว: ${parts.join(' และ ')}` : 'ยังไม่ได้เปิดแจ้งเตือน';
}

function syncTimeInputs() {
  for (const s of Object.keys(NAMES)) $(`${s}-time`).disabled = !$(`${s}-on`).checked;
}

function showReminder() {
  const saved = loadReminder();
  if (saved) {
    for (const s of Object.keys(NAMES)) {
      $(`${s}-on`).checked = Boolean(saved[s]);
      if (saved[s]) $(`${s}-time`).value = saved[s];
    }
  }
  syncTimeInputs();
  $('save-reminder').disabled = !canPush;
  if (canPush) status(describe(saved));
  else if (isApple) status('บน iPhone/iPad ให้กดแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม” จากนั้นเปิดแอปจากหน้าจอโฮมเพื่อตั้งแจ้งเตือน', true);
  else status('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน ลองเปิดด้วย Chrome หรือ Edge', true);
  $('reminder').showModal();
}

async function saveReminder(e) {
  e.preventDefault();
  const pick = (s) => ($(`${s}-on`).checked ? $(`${s}-time`).value : null);
  const next = { morning: pick('morning'), evening: pick('evening') };
  if (next.morning === '' || next.evening === '') return status('กรุณาเลือกเวลา', true);

  $('save-reminder').disabled = true;
  try {
    if (!next.morning && !next.evening) {
      await unsubscribe();
      storeReminder(null);
      status('ปิดแจ้งเตือนแล้ว');
    } else {
      status('กำลังบันทึก…');
      if (await Notification.requestPermission() !== 'granted') {
        return status('ยังไม่ได้รับอนุญาต ให้เปิดสิทธิ์แจ้งเตือนของเว็บนี้ในการตั้งค่าเบราว์เซอร์', true);
      }
      await subscribe(next);
      storeReminder(next);
      status(describe(next));
    }
    markBell();
  } catch (err) {
    console.error(err);
    status('บันทึกไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', true);
  } finally {
    $('save-reminder').disabled = false;
  }
}

function markBell() {
  const on = Boolean(loadReminder());
  $('open-reminder').classList.toggle('on', on);
  $('open-reminder').setAttribute('aria-label', on ? 'ตั้งเวลาแจ้งเตือน (เปิดอยู่)' : 'ตั้งเวลาแจ้งเตือน');
}

$('open-reminder').addEventListener('click', showReminder);
$('close-reminder').addEventListener('click', () => $('reminder').close());
$('reminder-form').addEventListener('submit', saveReminder);
$('reminder-form').addEventListener('change', syncTimeInputs);

/* ---------- เริ่มทำงาน ---------- */

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(console.error);
}
markBell();

try {
  const res = await fetch('/data/azkar.json');
  if (!res.ok) throw new Error(res.status);
  ({ items } = await res.json());
  const asked = new URLSearchParams(location.search).get('s');
  const start = NAMES[asked] ? asked : new Date().getHours() < 12 ? 'morning' : 'evening';
  showSession(start);
  document.fonts.ready.then(() => { const keep = index; fit(); goTo(keep, false); });
} catch (err) {
  console.error(err);
  reader.replaceChildren(el('p', 'failed', 'โหลดเนื้อหาไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วเปิดใหม่อีกครั้ง'));
}

// ต่ออายุการแจ้งเตือนทุกครั้งที่เปิดแอป เผื่อเบราว์เซอร์เปลี่ยนที่อยู่ส่งหรือผู้ใช้เปลี่ยนโซนเวลา
const saved = loadReminder();
if (canPush && saved && Notification.permission === 'granted') subscribe(saved).catch(console.error);
