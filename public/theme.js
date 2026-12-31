// โหมดมืด/สว่าง: โหลดก่อนแสดงหน้า เพื่อไม่ให้จอกะพริบ
(() => {
  const STORE = 'azkar-theme';
  const COLORS = { light: '#f8faf9', dark: '#0e1a26' };
  const system = matchMedia('(prefers-color-scheme: dark)');
  let chosen = null;
  try { chosen = localStorage.getItem(STORE); } catch { /* เบราว์เซอร์ไม่ให้เก็บค่า */ }
  if (!COLORS[chosen]) chosen = null;

  const current = () => chosen ?? (system.matches ? 'dark' : 'light');

  function apply() {
    const theme = current();
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = COLORS[theme];
    document.getElementById('theme')?.setAttribute('aria-label', theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด');
  }

  apply();
  system.addEventListener('change', apply); // ใช้ตามเครื่องจนกว่าผู้ใช้จะเลือกเอง
  addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme').addEventListener('click', () => {
      chosen = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(STORE, chosen); } catch { /* ใช้ได้เฉพาะครั้งนี้ */ }
      apply();
    });
  });
})();
