/* Pwæntal control SDK — <script src=".../pwaental.js" data-app="アプリ名" data-phone="090..."></script> */
(() => {
if (window.Pwaental) return;
const tag = document.currentScript?.dataset || {};
const APP = tag.app || document.title || 'このアプリ';
const MATECHA = 'https://cdn.jsdelivr.net/gh/Matecha-Expressive/matecha-purejs@a4d152f97c3a683f4ed526acf7b0298829a91c07/matecha-4.0.0-all.js';
const KEY = 'pwaental:v1', DAYS = ['日','月','火','水','木','金','土'];
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
let S = load(), lock = null, panel = false, enteredFs = false, fails = 0, waitUntil = 0;

/* ---- メディア停止 ---- */
const played = new Set(), contexts = new Set(), frames = new Map();
const mp = HTMLMediaElement.prototype, play = mp.play;
mp.play = function () { if (lock) return Promise.reject(new DOMException('locked', 'NotAllowedError')); played.add(this); return play.call(this); };
document.addEventListener('play', e => { if (lock) e.target.pause?.(); }, true);
const AC = window.AudioContext;
if (AC) window.AudioContext = class extends AC {
  constructor(...a) { super(...a); contexts.add(this); if (lock) this.suspend(); }
  resume() { return lock ? Promise.resolve() : super.resume(); }
};
function stopMedia(root = document) {
  played.forEach(m => m.pause()); contexts.forEach(c => c.state === 'running' && c.suspend());
  window.speechSynthesis?.cancel();
  root.querySelectorAll('*').forEach(el => {
    if (el instanceof HTMLMediaElement) el.pause();
    if (el.shadowRoot && el !== host) stopMedia(el.shadowRoot);
    if (el instanceof HTMLIFrameElement && el.src && !el.src.startsWith('about:')) {
      try { if (el.contentDocument) return stopMedia(el.contentDocument); } catch {}
      frames.set(el, el.src); el.src = 'about:blank';   // 別オリジンは一時的に外す
    }
  });
}

/* ---- ルート(Shadow DOM。ホストページに md-* を登録しないのでMWCと競合しない) ---- */
const host = document.createElement('pwaental-root');
const sr = host.attachShadow({ mode: 'open' });
const icon = d => `<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="${d}"/></svg>`;
sr.innerHTML = `<style>
dialog{border:0;padding:0;margin:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;overflow:hidden;font-family:system-ui,sans-serif}
iframe{border:0;width:100%;height:100%;display:block}
#lock{color:#e8eaed;background:#202124;text-align:center}
#lock[open]{display:flex;flex-direction:column;align-items:center;justify-content:space-between}
#lock.bed{color:#fff;background:linear-gradient(#0a35a8,#1473e6)}
main{margin-top:22vh;padding:0 24px;position:relative}
h1{font-weight:400;font-size:36px;margin:24px 0 12px}
.big{font-size:96px;line-height:1}
.star{position:absolute;background:none;border:0;color:inherit;opacity:.6;font-size:28px;padding:16px;cursor:pointer}
nav{display:flex;gap:28px;align-items:center;padding:0 16px calc(32px + env(safe-area-inset-bottom))}
button.p,a.p{display:flex;align-items:center;justify-content:center;gap:8px;min-width:56px;height:56px;border:0;border-radius:28px;background:#3c4043;color:#8ab4f8;font:inherit;cursor:pointer;padding:0 16px}
form{display:flex;flex-direction:column;gap:12px;align-items:center;padding:0 24px 32px}
form[hidden]{display:none}
input{font-size:28px;width:7em;text-align:center;letter-spacing:.3em;border-radius:16px;border:0;padding:12px}
</style>
<dialog id="lock" aria-label="利用制限中"></dialog><dialog id="panel" aria-label="ペアレンタル設定"></dialog>`;
const L = sr.getElementById('lock'), P = sr.getElementById('panel');
const showModal = HTMLDialogElement.prototype.showModal;
const mount = () => host.isConnected || document.documentElement.append(host);
/* 後から開いた最前面要素より上に出し直す */
function raise() { if (!lock || !L.open) return; L.close(); showModal.call(L); }
HTMLDialogElement.prototype.showModal = function () { showModal.call(this); if (this !== L) raise(); };
const showPopover = HTMLElement.prototype.showPopover;
if (showPopover) HTMLElement.prototype.showPopover = function (...a) { showPopover.apply(this, a); raise(); };
document.addEventListener('toggle', e => { if (e.newState === 'open' && e.target !== host) raise(); }, true);
document.addEventListener('fullscreenchange', () => { if (lock && document.fullscreenElement) document.exitFullscreen(); });
L.addEventListener('cancel', e => e.preventDefault());
L.addEventListener('close', () => { if (lock && !L.open) showModal.call(L); });

/* ---- 時間判定 ---- */
const today = () => new Date().toDateString();
const hm = s => +s.slice(0, 2) * 60 + +s.slice(3);
function inBed() {
  const d = new Date(), t = d.getHours() * 60 + d.getMinutes(), a = hm(S.bedStart), b = hm(S.bedEnd);
  return a <= b ? t >= a && t < b : t >= a || t < b;
}
function bedEndTime() { const d = new Date(); d.setHours(0, hm(S.bedEnd), 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1); return +d; }
const limit = () => S.weekly ? S.days[new Date().getDay()] : null;
function status() {
  if (!S) return null;
  if (S.date !== today()) Object.assign(S, { date: today(), used: 0, bonus: 0 });
  if (S.bed && inBed() && Date.now() > (S.bedPass || 0)) return 'bed';
  return limit() != null && S.used >= limit() * 60000 + S.bonus ? 'break' : null;
}
function check() {
  mount();
  const next = status();
  if (next === lock) { if (lock) stopMedia(); return; }
  lock = next;
  if (lock) {
    closePanel(); if (document.fullscreenElement) document.exitFullscreen();
    renderLock(); if (!L.open) showModal.call(L); stopMedia();
  } else {
    L.close(); frames.forEach((src, f) => f.src = src); frames.clear();
    contexts.forEach(c => c.resume());
  }
  window.dispatchEvent(new CustomEvent(lock ? 'pwaental:lock' : 'pwaental:unlock', { detail: { reason: lock } }));
}
/* 表示中の時間だけ加算。lastは全タブ共有なので二重加算しない */
setInterval(() => {
  S = load() || S;
  if (S) {
    status();
    const now = Date.now();
    if (document.visibilityState === 'visible' && !lock && !panel) {
      S.used += Math.min(Math.max(now - (S.last || now), 0), 1500); S.last = now; save();
    }
  }
  check();
}, 1000);
document.addEventListener('visibilitychange', () => { if (S && !document.hidden) { S = load() || S; S.last = Date.now(); save(); } check(); });

function pinOk(v) {
  if (Date.now() < waitUntil) return false;
  if (v === S.pin) { fails = 0; return true; }
  if (++fails >= 5) { waitUntil = Date.now() + 30000; fails = 0; }
  return false;
}
function renderLock() {
  const bed = lock === 'bed';
  L.className = bed ? 'bed' : '';
  L.innerHTML = `<main>
    ${bed ? '<button class="star" style="left:0;top:-48px" aria-label="保護者ロック解除">★</button>' : ''}
    <div class="big">${bed ? '☾' : '🔒'}</div><h1>${bed ? 'おやすみ時間' : '休憩の時間'}</h1><p></p></main>
    <form hidden><input type="password" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="保護者パスワード" placeholder="••••">
    <div style="display:flex;gap:8px">${(bed ? [0] : [15, 30, 60]).map(m => `<button class="p" value="${m}">${m ? `+${m}分` : '解除する'}</button>`).join('')}</div><span role="alert"></span></form>
    <nav>${bed ? '' : `${tag.phone ? `<a class="p" href="tel:${encodeURIComponent(tag.phone)}" aria-label="電話">${icon('M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2 5.600 1v4.3C10.500 20.500 3.500 13.500 3.500 3h4.3l1 5.600z')}</a>` : ''}
    <button class="p" data-open>⏱ 延長をリクエスト</button><button class="p" data-open aria-label="保護者解除">${icon('M4 16 14 6l6 6-8 8H8zM3 21h18v1H3z')}</button>`}</nav>`;
  L.querySelector('p').textContent = bed ? `${S.bedEnd} になったら利用を再開できます` : `${APP}の利用時間上限は過ぎています`;
  const form = L.querySelector('form'), input = L.querySelector('input');
  L.querySelectorAll('.star,[data-open]').forEach(b => b.onclick = () => { form.hidden = false; input.focus(); });
  form.onsubmit = e => {
    e.preventDefault();
    if (!pinOk(input.value)) { form.querySelector('[role=alert]').textContent = Date.now() < waitUntil ? '30秒待ってください' : 'パスワードが違います'; input.value = ''; return; }
    if (bed) S.bedPass = bedEndTime();
    else S.bonus = S.used - limit() * 60000 + Number(e.submitter?.value || 15) * 60000;
    save(); check();
  };
}

/* ---- セットアップ / 設定(MateChaはiframe内だけで読み込む) ---- */
let frame, D, draft;
async function openPanel(view) {
  if (lock || panel) return;
  panel = true; mount();
  draft = S ? structuredClone(S) : { name: '', age: 9, pin: '', mins: 120, bed: true, bedStart: '21:00', bedEnd: '06:00', weekly: true, days: [], used: 0, bonus: 0 };
  frame = document.createElement('iframe'); frame.allow = 'fullscreen';
  frame.srcdoc = `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script type="module" src="${MATECHA}"><\/script><style>
body{margin:0;min-height:100vh;background:var(--md-sys-color-surface);color:var(--md-sys-color-on-surface);font-family:system-ui,sans-serif}
.page{max-width:560px;margin:auto;min-height:100vh;box-sizing:border-box;padding:24px 20px;display:flex;flex-direction:column;gap:16px}
h1{font-weight:400;font-size:30px;line-height:1.4;margin:0}h2{font-weight:400;font-size:20px;text-align:center;margin:0}
.grow{flex:1;display:flex;align-items:center;justify-content:center}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
input[type=time]{font:inherit;background:transparent;color:inherit;border:0}
</style><body><p style="padding:24px">読み込み中…</p>`;
  P.replaceChildren(frame); showModal.call(P);
  const f = frame;
  f.onload = async () => {
    const w = f.contentWindow; D = f.contentDocument;
    const timer = setTimeout(() => { D.body.innerHTML = '<p style="padding:24px">読み込めませんでした。通信を確認してください。</p><button style="margin:24px">閉じる</button>'; D.querySelector('button').onclick = closePanel; }, 10000);
    await Promise.all(['md-filled-button', 'md-switch', 'md-list-item', 'md-time-picker', 'md-bottom-sheet'].map(n => w.customElements.whenDefined(n)));
    clearTimeout(timer);
    w.MateCha?.setSeed('#0b57d0');
    w.MateCha?.setDark(view === 'setup' ? false : 'auto');   // 画面全体を同じ配色に
    view === 'setup' ? step(1) : auth();
  };
}
function closePanel() {
  if (!panel) return;
  panel = false; P.close(); P.replaceChildren();
  screen.orientation?.unlock?.();
  if (enteredFs && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  enteredFs = false;
}
P.addEventListener('cancel', e => { e.preventDefault(); closePanel(); });
const $ = s => D.querySelector(s), $$ = s => D.querySelectorAll(s);
const page = html => { D.body.innerHTML = `<div class="page">${html}</div>`; };

function step(n) {
  const body = [
    ['名前を設定しましょう', '<md-filled-text-field id="name" label="お子さまの名前"></md-filled-text-field>'],
    ['年齢を設定しましょう', '<div class="row" style="justify-content:center"><md-outlined-button id="minus">−</md-outlined-button><strong id="age" style="font-size:28px;min-width:4em;text-align:center"></strong><md-outlined-button id="plus">＋</md-outlined-button></div>'],
    ['デフォルトの時間を設定しましょう', `<div class="row" style="justify-content:center">${[60, 120, 180, 240, 0].map(m => `<md-filter-chip data-m="${m}" label="${m ? m / 60 + '時間' : '制限なし'}"></md-filter-chip>`).join('')}</div>
      <md-switch-bar id="bed" label="おやすみ時間ロック (${draft.bedStart}〜${draft.bedEnd})"></md-switch-bar>
      <md-filled-text-field id="pin" type="password" inputmode="numeric" maxlength="4" label="保護者パスワード(数字4桁)"></md-filled-text-field>`]
  ][n - 1];
  page(`<div><md-text-button id="quit">やめる</md-text-button></div><div style="font-size:48px">🌏</div><h1>Pwæntal controlで<br>Webにも安心を</h1>
    <div class="grow"><md-icon style="--md-icon-size:120px;color:var(--md-sys-color-primary)">family_restroom</md-icon></div>
    <h2>${body[0]}</h2>${body[1]}<span id="err" role="alert" style="color:var(--md-sys-color-error);text-align:center"></span>
    <md-filled-button id="next" size="m">${n < 3 ? '次に進む' : 'はじめる'}</md-filled-button>`);
  $('#quit').onclick = closePanel;
  if (n === 1) $('#name').value = draft.name;
  if (n === 2) {
    const age = d => { draft.age = Math.min(17, Math.max(3, draft.age + d)); $('#age').textContent = draft.age + '歳'; };
    age(0); $('#minus').onclick = () => age(-1); $('#plus').onclick = () => age(1);
  }
  if (n === 3) {
    const mark = () => $$('md-filter-chip').forEach(c => c.selected = +c.dataset.m === draft.mins);
    mark(); $$('md-filter-chip').forEach(c => c.onclick = () => { draft.mins = +c.dataset.m; setTimeout(mark); });
    $('#bed').selected = draft.bed;
  }
  $('#next').onclick = () => {
    if (n === 1) draft.name = $('#name').value.trim();
    if (n < 3) return step(n + 1);
    const pin = $('#pin').value;
    if (!/^\d{4}$/.test(pin)) return $('#err').textContent = '数字4桁で入力してください';
    Object.assign(draft, { pin, bed: $('#bed').selected, days: Array(7).fill(draft.mins || null), date: today() });
    S = draft; save(); closePanel(); check();
  };
}
function auth() {
  page(`<h2 style="margin-top:20vh">保護者パスワード</h2><md-filled-text-field id="pin" type="password" inputmode="numeric" maxlength="4" label="数字4桁"></md-filled-text-field>
    <span id="err" role="alert"></span><md-filled-button id="ok">開く</md-filled-button><md-text-button id="quit">戻る</md-text-button>`);
  $('#quit').onclick = closePanel;
  $('#ok').onclick = () => pinOk($('#pin').value) ? settings() : ($('#err').textContent = Date.now() < waitUntil ? '30秒待ってください' : 'パスワードが違います');
}
const fmt = m => m == null ? '制限なし' : `${Math.floor(m / 60)}時間${m % 60 ? m % 60 + '分' : ''}`;
function commit() { Object.assign(S, { weekly: draft.weekly, days: draft.days, bed: draft.bed, bedStart: draft.bedStart, bedEnd: draft.bedEnd, bedPass: 0 }); save(); }
function settings() {
  const time = (id, label) => `<md-list-item><div slot="headline">${label}</div><input slot="end" type="time" id="${id}" value="${draft[id]}"></md-list-item>`;
  page(`<div class="row" style="justify-content:space-between"><md-text-button id="quit">← 戻る</md-text-button><md-text-button id="save">保存</md-text-button></div>
    <h1>1日の利用時間の上限</h1><span>今日の利用: ${fmt(Math.floor(S.used / 60000))}</span>
    <md-switch-bar id="weekly" label="1週間のスケジュール"></md-switch-bar>
    <md-list>${DAYS.map((d, i) => `<md-list-item type="button" data-d="${i}"><div slot="headline">${d}曜日</div><div slot="supporting-text">${fmt(draft.weekly ? draft.days[i] : null)}</div></md-list-item>`).join('')}</md-list>
    <md-switch-bar id="bed" label="おやすみ時間"></md-switch-bar><md-list>${time('bedStart', '開始')}${time('bedEnd', '終了')}</md-list>
    <md-text-button id="remove">ペアレンタルコントロールを解除</md-text-button>
    <md-bottom-sheet><div style="padding:0 24px 24px;text-align:center"><h2 id="day"></h2><md-switch-bar id="on" label="利用時間の上限はオン"></md-switch-bar>
    <md-time-picker inline mode="wheel" format="24"></md-time-picker><div>時間 : 分</div>
    <div class="row" style="justify-content:space-between"><md-outlined-button id="all">すべての曜日に適用</md-outlined-button><md-filled-button id="done">完了</md-filled-button></div></div></md-bottom-sheet>`);
  $('#weekly').selected = draft.weekly; $('#bed').selected = draft.bed;
  $('#weekly').addEventListener('change', () => { draft.weekly = $('#weekly').selected; settings(); });
  let day = 0;
  $$('[data-d]').forEach(el => el.onclick = () => {
    day = +el.dataset.d; const m = draft.days[day] ?? 180;
    $('#day').textContent = DAYS[day] + '曜日'; $('#on').selected = draft.days[day] != null;
    $('md-time-picker').value = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    $('md-bottom-sheet').show();
  });
  const apply = list => { const v = $('#on').selected ? hm($('md-time-picker').value) : null; list.forEach(i => draft.days[i] = v); draft.weekly = true; settings(); };
  $('#done').onclick = () => apply([day]); $('#all').onclick = () => apply([0, 1, 2, 3, 4, 5, 6]);
  $('#quit').onclick = closePanel;
  $('#save').onclick = () => { Object.assign(draft, { bed: $('#bed').selected, bedStart: $('#bedStart').value || draft.bedStart, bedEnd: $('#bedEnd').value || draft.bedEnd }); commit(); closePanel(); check(); };
  $('#remove').onclick = e => {
    if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'もう一度押すと解除します'; return; }
    localStorage.removeItem(KEY); S = null; closePanel(); check();
  };
}

/* ---- 公開API: ボタンを置くだけ ---- */
function setup() {
  if (S) return settings_();
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => { if (!panel) return document.exitFullscreen(); enteredFs = true; return screen.orientation?.lock?.('portrait'); }).catch(() => {});
  openPanel('setup');
}
const settings_ = () => S ? openPanel('settings') : setup();
document.addEventListener('click', e => {
  const b = e.composedPath().find(n => n.dataset?.pwaental);
  if (b) b.dataset.pwaental === 'setup' ? setup() : settings_();
});
window.Pwaental = { setup, settings: settings_, get locked() { return lock; } };
mount(); check();
})();
