'use strict';
/**
 * 予約フロントエンド。
 * - バックエンドは GAS Webアプリ（config.js の API_URL）。
 * - このファイルは公開リポジトリに置く前提のため、秘密情報は一切含めない。
 *   API_URL は公開用の実行URLであり、管理キーではない。
 * - キャンセルは予約ごとのトークンでのみ行う（トークンは完了メール内にのみ記載）。
 */

const API_URL = window.BOOKING_CONFIG.API_URL;
const state = {
  menu: null, slots: [], byDate: new Map(), date: null, slot: null,
  rangeFrom: null, rangeTo: null, viewYear: null, viewMonth: null
};

const $ = (sel) => document.querySelector(sel);

async function apiGet(params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(API_URL + '?' + qs, { method: 'GET' });
  return res.json();
}

async function apiPost(body) {
  // Content-Type を text/plain にしてプリフライトを避ける（GAS の doPost で受ける）
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  });
  return res.json();
}

function showStep(id) {
  document.querySelectorAll('.step').forEach((s) => s.classList.add('hidden'));
  $('#' + id).classList.remove('hidden');
  window.scrollTo(0, 0);
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
function formatDateLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return m + '月' + d + '日（' + wd + '）';
}
function formatSlotLabel(slot) {
  return formatDateLabel(slot.date) + ' ' + slot.time + '〜' + slot.endTime;
}

/* ---------- メニュー ---------- */

function menuGroup(menu) {
  if (menu.kind === 'personal' && !menu.trial) return 'personal';
  if (menu.kind === 'personal' && menu.trial) return 'trial-personal';
  if (menu.kind === 'class' && !menu.trial) return 'class';
  return 'trial-class';
}

async function loadMenus() {
  const data = await apiGet({ action: 'menus' });
  if (!data.ok) throw new Error('menus failed');
  for (const menu of data.menus) {
    const list = document.querySelector('.menu-list[data-group="' + menuGroup(menu) + '"]');
    if (!list) continue;
    const btn = document.createElement('button');
    btn.className = 'menu-btn';
    btn.textContent = menu.label + (menu.price ? '（' + menu.price.toLocaleString() + '円）' : '');
    btn.addEventListener('click', () => selectMenu(menu));
    list.appendChild(btn);
  }
}

/* ---------- 日時選択（カレンダー形式） ---------- */

function dateStr(y, m, d) {
  return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

async function selectMenu(menu) {
  state.menu = menu;
  state.date = null;
  state.slot = null;
  $('#slot-title').textContent = menu.label;
  $('#time-list').innerHTML = '';
  $('#time-title').textContent = '日付を選んでください';
  $('#time-empty').classList.add('hidden');
  $('#slot-empty').classList.add('hidden');
  $('#calendar').classList.add('hidden');
  $('#time-panel').classList.add('hidden');
  $('#slot-loading').classList.remove('hidden');
  showStep('step-slot');

  const today = new Date();
  const fmt = (dt) => dateStr(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  const from = fmt(today);
  const to = fmt(new Date(today.getTime() + 60 * 86400000));
  state.rangeFrom = from;
  state.rangeTo = to;
  const data = await apiGet({ action: 'availability', menuId: menu.id, from, to });
  $('#slot-loading').classList.add('hidden');
  if (!data.ok) { $('#fatal-error').classList.remove('hidden'); return; }
  state.slots = data.slots;

  state.byDate = new Map();
  for (const s of data.slots) {
    if (!state.byDate.has(s.date)) state.byDate.set(s.date, []);
    state.byDate.get(s.date).push(s);
  }
  $('#calendar').classList.remove('hidden');
  $('#time-panel').classList.remove('hidden');

  // 開いた月は「最初に予約できる日」のある月にし、その日を自動で選んで時間まで表示する
  const firstAvailable = data.slots.find((s) => s.available);
  state.viewYear = today.getFullYear();
  state.viewMonth = today.getMonth() + 1;
  if (firstAvailable) {
    const parts = firstAvailable.date.split('-').map(Number);
    state.viewYear = parts[0];
    state.viewMonth = parts[1];
  }
  renderCalendar();
  if (firstAvailable) {
    selectDate(firstAvailable.date, false);
  } else {
    $('#slot-empty').classList.remove('hidden');
  }
}

function shiftMonth(delta) {
  let y = state.viewYear;
  let m = state.viewMonth + delta;
  if (m < 1) { m = 12; y -= 1; }
  if (m > 12) { m = 1; y += 1; }
  state.viewYear = y;
  state.viewMonth = m;
  renderCalendar();
}

function renderCalendar() {
  const y = state.viewYear;
  const m = state.viewMonth;
  $('#cal-title').textContent = y + '年' + m + '月';

  const curKey = y + '-' + String(m).padStart(2, '0');
  $('#cal-prev').disabled = curKey <= state.rangeFrom.slice(0, 7);
  $('#cal-next').disabled = curKey >= state.rangeTo.slice(0, 7);

  const grid = $('#cal-grid');
  grid.innerHTML = '';
  const firstDow = new Date(y, m - 1, 1).getDay();
  const daysInMonth = new Date(y, m, 0).getDate();

  for (let i = 0; i < firstDow; i++) {
    const blank = document.createElement('div');
    blank.className = 'cal-cell blank';
    grid.appendChild(blank);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = dateStr(y, m, d);
    const inRange = ds >= state.rangeFrom && ds <= state.rangeTo;
    const slots = state.byDate.get(ds) || [];
    const anyAvailable = slots.some((s) => s.available);

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cal-cell';
    const num = document.createElement('span');
    num.className = 'cal-day';
    num.textContent = d;
    cell.appendChild(num);
    const mark = document.createElement('span');
    mark.className = 'cal-mark';
    if (inRange) {
      mark.textContent = anyAvailable ? '○' : '×';
      mark.classList.add(anyAvailable ? 'ok' : 'ng');
    }
    cell.appendChild(mark);

    if (ds === state.rangeFrom) cell.classList.add('today');
    if (ds === state.date) cell.classList.add('selected');
    if (!inRange || !anyAvailable) {
      cell.disabled = true;
      cell.classList.add('disabled');
    } else {
      cell.addEventListener('click', () => selectDate(ds, true));
    }
    grid.appendChild(cell);
  }
}

function selectDate(date, scroll) {
  state.date = date;
  state.slot = null;
  renderCalendar();
  $('#time-title').textContent = formatDateLabel(date);
  const list = $('#time-list');
  list.innerHTML = '';
  const slots = state.slots.filter((x) => x.date === date);
  let anyAvailable = false;
  for (const s of slots) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'time-btn';
    b.textContent = s.time + '〜' + s.endTime;
    b.disabled = !s.available;
    if (s.available) {
      anyAvailable = true;
      b.addEventListener('click', () => selectSlot(s));
    }
    list.appendChild(b);
  }
  $('#time-empty').classList.toggle('hidden', anyAvailable || slots.length === 0);
  if (scroll) {
    // 選んだ日の時間が画面内に見えるよう、時間パネルの見出しまで最小限スクロールする
    $('#time-title').scrollIntoView({ block: 'nearest' });
  }
}

function selectSlot(slot) {
  state.slot = slot;
  $('#form-summary').textContent = state.menu.label + '｜' + formatSlotLabel(slot);
  showStep('step-form');
}

/* ---------- 予約送信 ---------- */

async function submitBooking(ev) {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  const btn = $('#submit-btn');
  const err = $('#form-error');
  btn.disabled = true;
  err.classList.add('hidden');
  $('#submit-overlay').classList.remove('hidden');
  try {
    const data = await apiPost({
      action: 'book',
      menuId: state.menu.id,
      date: state.slot.date,
      time: state.slot.time,
      name: fd.get('name'),
      email: fd.get('email'),
      phone: fd.get('phone') || '',
      note: fd.get('note') || ''
    });
    if (!data.ok) {
      $('#submit-overlay').classList.add('hidden');
      err.textContent = data.error === 'NOT_AVAILABLE'
        ? '申し訳ありません。この枠はご予約いただけなくなりました。別の日時をお選びください。'
        : '入力内容をご確認ください。';
      err.classList.remove('hidden');
      btn.disabled = false;
      return;
    }
    $('#done-summary').textContent =
      data.booking.menuLabel + '｜' +
      formatDateLabel(data.booking.date) + ' ' + data.booking.startTime + '〜' + data.booking.endTime;
    $('#submit-overlay').classList.add('hidden');
    btn.disabled = false;
    showStep('step-done');
  } catch (e) {
    $('#submit-overlay').classList.add('hidden');
    err.textContent = '送信に失敗しました。時間をおいて再度お試しください。';
    err.classList.remove('hidden');
    btn.disabled = false;
  }
}

/* ---------- キャンセル ---------- */

async function initCancel(token) {
  showStep('step-cancel');
  const data = await apiGet({ action: 'cancelInfo', token });
  $('#cancel-loading').classList.add('hidden');
  if (!data.ok) {
    $('#cancel-loading').textContent = '予約が見つかりませんでした。メールのリンクをご確認ください。';
    $('#cancel-loading').classList.remove('hidden');
    return;
  }
  $('#cancel-body').classList.remove('hidden');
  const b = data.booking;
  $('#cancel-summary').textContent =
    b.menuLabel + '｜' + formatDateLabel(b.date) + ' ' + b.startTime + '〜' + b.endTime;
  if (!data.cancellable) {
    $('#cancel-done-note').classList.remove('hidden');
    $('#cancel-btn').classList.add('hidden');
    return;
  }
  if (data.late) $('#cancel-late-note').classList.remove('hidden');
  $('#cancel-btn').addEventListener('click', async () => {
    $('#cancel-btn').disabled = true;
    const res = await apiPost({ action: 'cancel', token });
    const note = $('#cancel-result');
    note.classList.remove('hidden');
    if (res.ok) {
      note.textContent = res.late
        ? 'キャンセルを受け付けました（1回分消化の扱いとなります）。確認メールをお送りしました。'
        : 'キャンセルを受け付けました。確認メールをお送りしました。';
      $('#cancel-btn').classList.add('hidden');
    } else {
      note.textContent = 'キャンセルに失敗しました。時間をおいて再度お試しください。';
      $('#cancel-btn').disabled = false;
    }
  });
}

/* ---------- 初期化 ---------- */

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('[data-back]').forEach((b) => {
    b.addEventListener('click', () => showStep(b.dataset.back === 'menu' ? 'step-menu' : 'step-slot'));
  });
  $('#cal-prev').addEventListener('click', () => shiftMonth(-1));
  $('#cal-next').addEventListener('click', () => shiftMonth(1));
  $('#book-form').addEventListener('submit', submitBooking);

  const token = new URLSearchParams(location.search).get('token');
  if (token) {
    initCancel(token).catch(() => { $('#fatal-error').classList.remove('hidden'); });
    return;
  }
  try {
    await loadMenus();
    showStep('step-menu');
  } catch (e) {
    $('#fatal-error').classList.remove('hidden');
  }
});
