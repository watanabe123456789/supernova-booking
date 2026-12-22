'use strict';
/**
 * 予約フロントエンド。
 * - バックエンドは GAS Webアプリ（config.js の API_URL）。
 * - このファイルは公開リポジトリに置く前提のため、秘密情報は一切含めない。
 *   API_URL は公開用の実行URLであり、管理キーではない。
 * - キャンセルは予約ごとのトークンでのみ行う（トークンは完了メール内にのみ記載）。
 */

const API_URL = window.BOOKING_CONFIG.API_URL;
const state = { menu: null, slots: [], date: null, slot: null };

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

/* ---------- 日時選択 ---------- */

async function selectMenu(menu) {
  state.menu = menu;
  state.date = null;
  state.slot = null;
  $('#slot-title').textContent = menu.label;
  $('#date-list').innerHTML = '';
  $('#time-list').innerHTML = '';
  $('#slot-empty').classList.add('hidden');
  $('#slot-loading').classList.remove('hidden');
  showStep('step-slot');

  const today = new Date();
  const fmt = (dt) => dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  const from = fmt(today);
  const to = fmt(new Date(today.getTime() + 60 * 86400000));
  const data = await apiGet({ action: 'availability', menuId: menu.id, from, to });
  $('#slot-loading').classList.add('hidden');
  if (!data.ok) { $('#fatal-error').classList.remove('hidden'); return; }
  state.slots = data.slots;

  const byDate = new Map();
  for (const s of data.slots) {
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }
  let anyAvailableDate = false;
  for (const [date, slots] of byDate) {
    const has = slots.some((s) => s.available);
    const btn = document.createElement('button');
    btn.className = 'date-btn';
    btn.textContent = formatDateLabel(date);
    btn.disabled = !has;
    if (has) {
      anyAvailableDate = true;
      btn.addEventListener('click', () => selectDate(date, btn));
    }
    $('#date-list').appendChild(btn);
  }
  if (!anyAvailableDate) $('#slot-empty').classList.remove('hidden');
}

function selectDate(date, btnEl) {
  state.date = date;
  state.slot = null;
  document.querySelectorAll('.date-btn').forEach((b) => b.classList.remove('selected'));
  btnEl.classList.add('selected');
  const list = $('#time-list');
  list.innerHTML = '';
  for (const s of state.slots.filter((x) => x.date === date)) {
    const b = document.createElement('button');
    b.className = 'time-btn';
    b.textContent = s.time + '〜' + s.endTime;
    b.disabled = !s.available;
    if (s.available) b.addEventListener('click', () => selectSlot(s));
    list.appendChild(b);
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
    showStep('step-done');
  } catch (e) {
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
