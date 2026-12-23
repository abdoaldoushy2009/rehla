/* three.js is loaded after the first screen is on the glass, not before */
let THREE = null;

/* ============ constants ============ */
const RAD = Math.PI/180, DEG = 180/Math.PI, R = 1;
const HOME0 = {lat:27.1809, lon:31.1837, label:'Assiut, Egypt'};
const CRUISE = 850, TAXI = 30, BASE_REACH = 1600, STEP = 400, MIN_DIST = 400;
/* countries this app never offers: filtered out of C at the source, so the globe,
   the country list, reach, the daily challenge pool and the random pick all follow */
const EXCLUDED = new Set(['ISR', 'IL']);
const STORE = 'rehla.v1';

/* ============ state ============ */
const SUBJECTS = ['Math','English','Physics','Chemistry','Biology','Arabic','History','CS','Other'];

const SUBJECT_COLORS = {
  'Math':'#0a84ff', 'Physics':'#7d5cff', 'Chemistry':'#ff375f', 'Biology':'#30d158',
  'English':'#ff9f0a', 'Arabic':'#ffd60a', 'History':'#bf5af2', 'Geography':'#64d2ff',
  'CS':'#5ac8fa', 'Other':'#8e8e93'
};
const subjColor = n => SUBJECT_COLORS[n] || '#0a84ff';
const fresh = () => ({home:{...HOME0}, landed:{}, reach:BASE_REACH, flights:0, sessions:[], partial:{}, subject:'General', habits:[],
                      daily:null, active:null, streak:0, lastDay:null, bestStreak:0, profile:{name:'',desc:''}, hope:[], exam:false, crew:null, start:null, goal:0, listMax:0, listen:false, theme:null, water:{}, sleep:{}, playerPos:null});
let S = (()=>{ try{ const r = localStorage.getItem(STORE); return r ? Object.assign(fresh(), JSON.parse(r)) : fresh(); }catch(e){ return fresh(); } })();
if (S.home && Math.abs(S.home.lat - HOME0.lat) < 0.01 && Math.abs(S.home.lon - HOME0.lon) < 0.01) S.home = {...HOME0};
/* The account is the source of truth: the device keeps a cache so the app
   opens instantly and works offline, and every change is written to
   users/<uid> a moment later. Nothing here is local-only. */
let SYNC_UID = null, PUSH_T = null, PUSHING = false, PUSH_AGAIN = false;
/* what anyone may see about an account: a level, the longest single study time,
   the best streak, and who they studied with. Never progress details, never email. */
function publicCard(){
  const hours = totalMs() / 3600000;
  let bestMs = 0;
  for (const x of S.sessions || []) bestMs = Math.max(bestMs, x.ms || 0);
  const st = streakInfo();
  const withWhom = crewList().filter(m => m.id !== 'me').map(m => m.name).slice(0, 8);
  return {
    level: 1 + Math.floor(hours / 5),
    hours: Math.round(hours * 10) / 10,
    bestMs: Math.round(bestMs),
    bestStreak: st.best || 0,
    withWhom
  };
}

/* ---- the share card: the journey drawn as a picture ----
   Drawn here rather than screenshotted so it exports clean at any size. */
let SHARE_URL = '';
let SHARE_PICK = 'li-post';
/* the platform decides the canvas size, never the other way round */
const SHARE_SIZES = {
  'li-post':   { w: 1200, h: 1200, label: 'LinkedIn post' },
  'li-story':  { w: 1080, h: 1920, label: 'LinkedIn story' },
  'wa':        { w: 1080, h: 1080, label: 'WhatsApp' },
  'ig-post':   { w: 1080, h: 1350, label: 'Instagram post' },
  'ig-story':  { w: 1080, h: 1920, label: 'Instagram story' }
};
function shareFacts(){
  const c = publicCard();
  const landed = Object.keys(S.landed || {}).length;
  const flights = S.flights || 0;
  return { hours: c.hours, level: c.level, bestStreak: c.bestStreak, landed, flights,
           reach: Math.round(S.reach || 0) };
}
/* ============ habits ============
   He adds his own habits; nothing is preset except Study, which ticks itself
   from the session timer because the flights already record the days. */
const HAB_COLORS = ['#2f7cff', '#22a06b', '#e0483c', '#b06a00', '#8b5cf6', '#0a8f9c'];
let HAB_PICK = HAB_COLORS[0];
/* the icons he can put on a habit: solid one-piece marks, no outlines, so they
   still read at 16px on a card */
const HAB_ICONS = {
  drop:  'M12 3.2c3.4 4.2 5.9 7.2 5.9 10A5.9 5.9 0 0 1 6.1 13.2c0-2.8 2.5-5.8 5.9-10z',
  book:  'M4 4h6.6a3 3 0 0 1 3 3v13a3.4 3.4 0 0 0-3-1.6H4V4zm16 0h-6.6a3 3 0 0 0-3 3v13a3.4 3.4 0 0 1 3-1.6H20V4z',
  gym:   'M3 9h2.2v6H3V9zm3.6-2h2.2v10H6.6V7zm8.2 0h2.2v10h-2.2V7zM19 9h2v6h-2V9zM9 10.9h6v2.2H9v-2.2z',
  moon:  'M14.2 3a9.2 9.2 0 1 0 6.9 15.2A9.6 9.6 0 0 1 14.2 3z',
  pen:   'M3 17.4 14.5 5.9l3.6 3.6L6.6 21H3v-3.6zM15.9 4.5 17.4 3l3.6 3.6-1.5 1.5-3.6-3.6z',
  bolt:  'M13.4 2 4 14.2h5.7L8.7 22l9.3-12.4h-5.6L13.4 2z',
  heart: 'M12 21.2S3.4 16.1 3.4 10.7A4.9 4.9 0 0 1 12 7.1a4.9 4.9 0 0 1 8.6 3.6c0 5.4-8.6 10.5-8.6 10.5z',
  cup:   'M3.6 4.6h12.2v7.2a5 5 0 0 1-5 5H8.6a5 5 0 0 1-5-5V4.6zm13 1.2h2.2a2.4 2.4 0 0 1 0 4.8h-2.2V5.8zM3.6 19.2h12.2v2H3.6v-2z'
};
function habIconSVG(k){
  const d = HAB_ICONS[k];
  return d ? `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>` : '';
}
/* the habit editor sheet: menu, form, or the one delete question */
let HAB_EDIT = null;
function habList(){ return Array.isArray(S.habits) ? S.habits : []; }
function studyDaySet(){
  const set = {};
  for (const x of (S.sessions || [])){
    if ((x.ms || 0) < 60000) continue;
    set[dayKey(new Date(x.t))] = 1;
  }
  return set;
}
function habitRows(){
  const rows = [{ id: '__study', name: 'Study', color: '#0aa3a3', icon: '', auto: true, days: studyDaySet() }];
  for (const h of habList()) rows.push({ id: h.id, name: h.name, color: h.color || HAB_COLORS[0], icon: h.icon || '', days: h.days || {}, since: h.since || '' });
  return rows;
}
/* Classes read from his own calendar, today and the next few days. They are shown
   as cards beside his habits but they are not habits: nothing is ticked, nothing
   is editable, and they carry only a title and a start time. */
function classRows(){
  const list = Array.isArray(S.classes) ? S.classes : [];
  const ticks = S.classTicks || {};
  return list.slice(0, 6).map((c, i) => {
    const days = {};
    /* the days the calendar says it meets */
    for (const k of (c.days || [])) days[k] = 1;
    /* plus the days he ticked himself: his own attendance, never sent back */
    const mine = ticks[c.id] || {};
    for (const k of Object.keys(mine)) if (mine[k]) days[k] = 1;
    return { id: 'cal:' + c.id, name: c.title, color: CLASS_COLORS[i % CLASS_COLORS.length],
             icon: '', days, cls: true, when: c.next || 0, calDays: c.days || [] };
  });
}
const CLASS_COLORS = ['#7b5cff', '#c2410c', '#0f766e', '#a21caf', '#1d4ed8', '#b45309'];
/* Today's classes only. The calendar already says which days each class falls
   on and when it starts, so the board reads that instead of inventing an order:
   one header for today, then today's classes in start-time order. Nothing from
   tomorrow or the rest of the window is shown. */
function classDays(){
  const list = Array.isArray(S.classes) ? S.classes : [];
  if (!list.length) return [];
  const ticks = S.classTicks || {};
  const base = new Date(); base.setHours(0, 0, 0, 0);
  const out = [];
  for (let i = 0; i < 1; i++){
    const d = new Date(base); d.setDate(base.getDate() + i);
    const k = dayKey(d);
    const items = [];
    list.forEach((c, idx) => {
      const slots = (Array.isArray(c.slots) ? c.slots : []).filter(x => x && x.d === k);
      const ticked = !!(ticks[c.id] && ticks[c.id][k]);
      if (!slots.length && !(c.days || []).includes(k) && !ticked) return;
      const t = slots.length ? Math.min(...slots.map(x => x.t)) : 0;
      items.push({ id: 'cal:' + c.id, name: c.title, color: CLASS_COLORS[idx % CLASS_COLORS.length],
                   icon: '', /* the days are his attendance, not the calendar's schedule:
                                a class is not attended until he says so */
                   days: ticked ? { [k]: 1 } : {}, att: ticked,
                   cls: true, when: t || c.next || 0, calDays: c.days || [], start: t,
                   /* the start time, so the day's order is visible and not just true */
                   src: t ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '' });
    });
    if (!items.length) continue;
    items.sort((x, y) => (x.start || 0) - (y.start || 0) || String(x.name).localeCompare(String(y.name)));
    out.push({ key: k, d, label: 'Today', items });
  }
  return out;
}
function classDayHTML(){
  const days = classDays();
  if (!days.length){
    /* the calendar is read and has classes, but none of them meet today: say so
       in one quiet line rather than leaving him wondering if the read broke */
    return (S.calendarOn && Array.isArray(S.classes) && S.classes.length)
      ? `<div class="sec" style="display:flex;align-items:baseline;gap:8px">Today</div>
    <div class="sub" style="font-size:12px;opacity:.6;padding:2px 2px 4px">No classes today</div>` : '';
  }
  return days.map(g => `<div class="sec" style="display:flex;align-items:baseline;gap:8px">${g.label}</div>
    <div class="hbcards">${g.items.map(r => habCardHTML(r, g.key)).join('')}</div>`).join('');
}
/* the class streak: the days it met, counted back from today like a habit */
function classStreak(r){
  const set = r.days || {};
  let n = 0, cursor = new Date();
  for (let i = 0; i < 60; i++){
    const k = dayKey(cursor);
    if (set[k]) n++;
    else if (i > 0 && !(r.calDays || []).includes(k)) break;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}
/* The sign-in result, applied the moment the popup resolves. It is not left to
   the auth listener: that fires the instant Google answers, which is before the
   calendar read has finished, so the classes would land after the board was
   already drawn and nothing would show. */
function applyGoogleSignIn(x){
  if (!x) return;
  const g = x.extra || {};
  S.profile = S.profile || {name:'', desc:''};
  const gp = (g.picture || x.photo || '').trim();
  const gn = (g.name || x.name || '').trim();
  if (!S.profile.name && gn) S.profile.name = gn.slice(0, 24);
  if (!S.profile.photo && gp) S.profile.photo = gp;
  if (!S.profile.locale && g.locale) S.profile.locale = g.locale;
  if (!S.profile.given && g.given) S.profile.given = g.given;
  if (Array.isArray(x.classes)){
    S.classes = x.classes; S.calendarOn = true; S.calendarNote = false;
  } else {
    S.calendarOn = false; S.calendarNote = !!x.refused;
  }
  /* what the calendar read actually did, kept so Account can report it */
  S.calDiag = x.diag || S.calDiag || null;
  save();
  try{ render(); }catch(e){}
}
/* Reads the calendar only when he asks for it, keeps only a title and a start
   time, and leaves the app untouched if he says no. */
let CAL_TOKEN = null;
/* Why the last calendar attempt did not finish, in one sentence. Each stage of
   the route has its own words, so a screenshot of Account says where it broke. */
function calStageText(code){
  const c = String(code || '');
  if (/gis-load-failed/.test(c)) return "Google's sign-in library did not load on this device.";
  if (/gis-closed/.test(c)) return 'The Google window was closed before the calendar was shared.';
  if (/gis-no-scope/.test(c)) return 'Google signed in but did not include the calendar permission.';
  if (/gis-no-token/.test(c)) return 'Google answered without a token.';
  if (/gis-blocked/.test(c)) return "The browser blocked Google's window.";
  const ge = c.match(/gis-error-([a-z_]+)/i);
  if (ge) return "Google's sign-in library refused: " + ge[1] + '.';
  if (/popup-closed-by-user|cancelled-popup/.test(c)) return 'The Google window was closed before the calendar was shared.';
  if (/popup-blocked/.test(c)) return "The browser blocked Google's window.";
  if (/sign-in-needed/.test(c)) return 'Sign in first, then read the calendar.';
  if (/no-token/.test(c)) return 'Google finished without handing back a calendar token.';
  return 'The calendar read did not finish.';
}
async function readCalendar(){
  if (!ACCOUNT.user){ toast('Sign in first, then connect the calendar'); return; }
  let m = null;
  try{
    m = await loadAuth();
    const token = await m.connectCalendar();
    CAL_TOKEN = token;
    const list = await m.fetchClasses(token, 35, 14);
    S.calDiag = (m.lastCalendar && m.lastCalendar()) || null;
    S.calStage = '';
    S.classes = list;
    S.calendarOn = true;
    /* a read that came back with no calendar permission is not "connected" */
    S.calendarNote = !!(S.calDiag && S.calDiag.hasCalendarScope === false);
    save();
    renderBoard();
    if (sheet.classList.contains('open')) openSheet('account');
    toast(list.length ? list.length + ' classes read from your calendar'
      : (S.calDiag && S.calDiag.hasCalendarScope === false
          ? 'Google did not give the calendar. Sign out and sign in again.'
          : 'Connected. No classes in the window'));
    try{ const k = window.rehlaNotifyKit; if (k && k.syncClasses) k.syncClasses(list.map(c => ({ id: c.id, title: c.title, at: c.at }))); }catch(e){}
  }catch(e){
    const code = String((e && (e.code || e.message)) || '');
    S.calDiag = (m && m.lastCalendar && m.lastCalendar()) || S.calDiag || { ok: false, error: code.slice(0, 80), calendars: [], items: 0, withStart: 0, classes: 0, daysBack: 35, daysAhead: 14 };
    if (!S.calDiag.error) S.calDiag.error = code.slice(0, 80);
    S.calStage = calStageText(code) + ' Press Refresh to try again.';
    save();
    if (sheet.classList.contains('open')) openSheet('account');
    toast(S.calStage);
  }
}

/* A habit can be ticked by hand as well as by the timer. His own ticks live in
   their own map for Study, so an AUTO update can never wipe them or count twice. */
function studyManual(){
  if (!S.studyManual || typeof S.studyManual !== 'object') S.studyManual = {};
  return S.studyManual;
}
function habOn(r, k){ return r.auto ? !!(r.days[k] || studyManual()[k]) : !!r.days[k]; }
function habToggleRow(id, k){
  if (id === '__study'){
    const m = studyManual();
    if (m[k]) delete m[k]; else m[k] = 1;
  } else {
    const h = habList().find(x => x.id === id);
    if (!h) return;
    h.days = h.days || {};
    if (h.days[k]) delete h.days[k]; else h.days[k] = 1;
  }
  save();
}
function habSource(r, k){
  if (!r.auto) return '';
  if (r.days[k]) return 'auto';
  return studyManual()[k] ? 'you' : 'auto';
}
function habMonth(){
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth(), dim: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), today: now.getDate() };
}
function habOverall(){
  const { y, m, today } = habMonth();
  const rows = habitRows();
  let cells = 0, done = 0;
  for (const r of rows) for (let d = 1; d <= today; d++){
    cells++; if (habOn(r, dayKey(new Date(y, m, d)))) done++;
  }
  return cells ? Math.round(done / cells * 100) : 0;
}
function habTick(){
  const { y, m, today } = habMonth();
  let done = 0;
  for (const r of habitRows()) for (let d = 1; d <= today; d++) if (habOn(r, dayKey(new Date(y, m, d)))) done++;
  return done;
}
const habEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* The habit editor: the per-card menu, the add/edit form, and the one delete
   question. One sheet, three states, so the delete confirm sits where the menu
   was and nothing new opens on top of the board. */
function habitEditHTML(){
  const e = HAB_EDIT || { mode: 'new', name: '', icon: '', color: HAB_PICK };
  const row = e.id ? habitRows().find(x => x.id === e.id) : null;
  const nm = row ? row.name : (e.name || '');
  const colour = e.color || HAB_COLORS[0];
  const mark = `<span class="hbicon" style="--c:${colour}">${row && row.icon ? habIconSVG(row.icon) : '<i class="hbmark"></i>'}</span>`;

  if (e.mode === 'menu'){
    return `<div class="hmname">${mark}<b>${habEsc(nm)}</b></div>
      ${e.id === '__study'
        ? `<p class="hdelnote">Study ticks itself from your flights, so it cannot be deleted or renamed. Every other habit on the board you can rename, recolour or remove.</p>`
        : `<button class="hmenurow" data-act="habedit"><b>Edit habit</b><span>Name, icon and colour</span></button>
           <button class="hmenurow danger" data-act="habdelask"><b>Delete habit</b><span>Its day history goes too</span></button>`}`;
  }
  if (e.mode === 'delete'){
    return `<p class="hdelnote">Delete <b>${habEsc(nm)}</b>? Its grid of days goes with it, and there is no undo.</p>
      <div class="hrow2"><button class="btn ghost" data-act="habback">Keep it</button>
      <button class="btn danger" data-act="habdel">Delete</button></div>`;
  }
  const isNew = e.mode === 'new';
  return `<div class="sec">Name</div>
    <input id="habEditName" class="hin" type="text" maxlength="24" value="${habEsc(e.name)}" placeholder="Name it" autocomplete="off">
    <div class="sec">Icon <em>optional</em></div>
    <div class="hicons">
      <button class="hic none${e.icon ? '' : ' on'}" data-act="habpicki" data-i="">none</button>
      ${Object.keys(HAB_ICONS).map(k => `<button class="hic${e.icon === k ? ' on' : ''}" data-act="habpicki" data-i="${k}" style="color:${colour}" aria-label="${k}">${habIconSVG(k)}</button>`).join('')}
    </div>
    <div class="sec">Colour</div>
    <div class="hswatches">${HAB_COLORS.map(c => `<button class="hsw${c === colour ? ' on' : ''}" data-act="habpickc" data-c="${c}" style="background:${c}" aria-label="Colour"></button>`).join('')}</div>
    <button class="btn primary block" data-act="habsave" style="margin-top:18px">${isNew ? 'Add habit' : 'Save changes'}</button>
    ${isNew ? '' : '<button class="hmenurow danger" data-act="habdelask"><b>Delete habit</b></button>'}`;
}
function wireHabit(){
  const box = $('habEditName');
  if (!box) return;
  box.addEventListener('input', () => { if (HAB_EDIT) HAB_EDIT.name = box.value; });
}
function habitsHTML(){
  const { y, m, dim, today } = habMonth();
  const rows = habitRows();
  const todayK = dayKey(new Date(y, m, today));
  const monthName = new Date(y, m, 1).toLocaleDateString('en-GB', { month: 'long' });
  const overall = habOverall();
  const ticks = habTick();

  /* the same cards as the board, one per habit, plus the same add card */
  const cards = rows.map(r => habCardHTML(
    { ...r, on: habOn(r, todayK), src: habSource(r, todayK), streak: habStreak(r) }, todayK)).join('');

  /* the year, one square per day, deeper the more of that day's habits were ticked */
  const total = rows.length || 1;
  const jan1 = new Date(y, 0, 1);
  const dec31 = new Date(y, 11, 31);
  const firstCol = new Date(jan1); firstCol.setDate(1 - firstCol.getDay());
  const cols = [];
  for (let d = new Date(firstCol); d <= dec31; d.setDate(d.getDate() + 1)){
    const k = dayKey(d);
    let n = 0;
    for (const r of rows) if (r.days[k]) n++;
    const inYear = d.getFullYear() === y && d <= new Date(y, m, today);
    cols.push(!inYear ? -1 : (n === 0 ? 0 : Math.min(4, Math.ceil(n / total * 4))));
  }
  const weeks = [];
  for (let i = 0; i < cols.length; i += 7) weeks.push(cols.slice(i, i + 7));
  const year = `<div class="hyear">${weeks.map(w =>
      `<div class="hweek">${Array.from({ length: 7 }, (_, i) => {
        const v = w[i];
        return `<i class="hyc${v > 0 ? ' l' + v : ''}${v === -1 ? ' out' : ''}"></i>`;
      }).join('')}</div>`).join('')}</div>`;

  const summary = `<div class="hstats">
    <span><b>${overall}%</b> ${monthName}</span><i>·</i>
    <span><b>${rows.length}</b> ${rows.length === 1 ? 'habit' : 'habits'}</span><i>·</i>
    <span><b>${ticks}</b> ticks today</span></div>`;

  return `${summary}
    <div class="hbcards">${cards}${habAddHTML()}</div>
    <div class="sec">This year</div>
    ${year}
    <div class="formula">Deeper means more of your habits were ticked that day. Study ticks itself every day you fly.</div>`;
}

/* Habits over time, on the board: Day, Week, Month, Year. It used to be a
   Habits page of its own; that page is gone and this card is its only home.
   Year is the default, and the range switches in place without leaving the board. */
function heatCardHTML(){
  const range = S.heatRange || 'year';
  const rows = habitRows();
  const total = rows.length || 1;
  const today = new Date();
  const day = dayKey(today);
  const chip = (v, l) => `<button data-act="heatrange" data-r="${v}" class="${range === v ? 'on' : ''}">${l}</button>`;
  const seg = `<div class="seg" style="margin:0 0 10px">${chip('day','Day')}${chip('week','Week')}${chip('month','Month')}${chip('year','Year')}</div>`;
  const cell = (v, extra = '') => `<i class="hyc${v > 0 ? ' l' + Math.min(4, v) : ''}${v === -1 ? ' out' : ''}"${extra}></i>`;
  const level = n => n === 0 ? 0 : Math.min(4, Math.ceil(n / total * 4));

  let body = '';
  if (range === 'day'){
    /* today, one mark per habit: filled means it was ticked */
    body = `<div style="display:flex;flex-wrap:wrap;gap:8px">${rows.map(r => {
      const on = !!r.days[day];
      return `<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:var(--card2,rgba(255,255,255,.06))">
        <i style="width:10px;height:10px;border-radius:50%;background:${on ? r.color : 'transparent'};border:2px solid ${r.color};display:block"></i>
        <span style="font-size:13px;font-weight:600">${habEsc(r.name)}</span>
        <span style="font-size:12px;opacity:.6">${on ? 'ticked' : 'not yet'}</span></div>`;
    }).join('')}</div>`;
  } else if (range === 'week'){
    /* the last seven days, deepest where the most habits were ticked */
    const days = [];
    for (let i = 6; i >= 0; i--){ const t = new Date(); t.setDate(t.getDate() - i); days.push(t); }
    body = `<div style="display:flex;gap:8px;align-items:flex-end">${days.map(t => {
      const k = dayKey(t);
      let n = 0; for (const r of rows) if (r.days[k]) n++;
      const lv = level(n);
      return `<div style="flex:1;text-align:center">
        <div style="height:56px;border-radius:10px;background:${lv ? 'var(--accent)' : 'rgba(255,255,255,.08)'};opacity:${lv ? 0.35 + lv * 0.16 : 1}"></div>
        <div style="font-size:11px;opacity:.55;margin-top:6px">${t.toLocaleDateString('en-GB',{weekday:'narrow'})}</div></div>`;
    }).join('')}</div>`;
  } else if (range === 'month'){
    const { y, m, dim, today: t0 } = habMonth();
    const cells = [];
    for (let d = 1; d <= dim; d++){
      const dt = new Date(y, m, d), k = dayKey(dt);
      let n = 0; for (const r of rows) if (r.days[k]) n++;
      cells.push(cell(d <= t0 ? level(n) : -1));
    }
    body = `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${cells.join('')}</div>`;
  } else {
    const { y, m, today: t0 } = habMonth();
    const jan1 = new Date(y, 0, 1), dec31 = new Date(y, 11, 31);
    const firstCol = new Date(jan1); firstCol.setDate(1 - firstCol.getDay());
    const cols = [];
    for (let d = new Date(firstCol); d <= dec31; d.setDate(d.getDate() + 1)){
      const k = dayKey(d);
      let n = 0; for (const r of rows) if (r.days[k]) n++;
      const inYear = d.getFullYear() === y && d <= new Date(y, m, t0);
      cols.push(!inYear ? -1 : level(n));
    }
    const weeks = [];
    for (let i = 0; i < cols.length; i += 7) weeks.push(cols.slice(i, i + 7));
    body = `<div class="hyear">${weeks.map(w =>
      `<div class="hweek">${Array.from({ length: 7 }, (_, i) => cell(w[i])).join('')}</div>`).join('')}</div>`;
  }

  return `<div class="bcard bwide"><div class="bsub">Habits over time</div>${seg}${body}
    <div class="formula">Deeper means more of your habits were ticked that day. Study ticks itself every day you fly.</div></div>`;
}

/* space, stars and the planet itself, drawn from the same country shapes the
   globe uses, so the card is the app's world and not a stock picture */
function drawStars(g, W, H){
  let seed = 20261220;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 460; i++){
    const x = rnd() * W, y = rnd() * H, r = rnd() * 1.5 + 0.35, a = rnd() * 0.7 + 0.15;
    g.globalAlpha = a;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
}
function drawPlanet(g, cx, cy, R, rotLon, rotLat){
  const d2r = Math.PI / 180, p0 = rotLat * d2r, l0 = rotLon * d2r;
  const proj = (lon, lat) => {
    const l = lon * d2r - l0, p = lat * d2r;
    const cosP = Math.cos(p), sinP = Math.sin(p);
    const x = cosP * Math.sin(l);
    const y = Math.cos(p0) * sinP - Math.sin(p0) * cosP * Math.cos(l);
    const z = Math.sin(p0) * sinP + Math.cos(p0) * cosP * Math.cos(l);
    return [cx + R * x, cy - R * y, z];
  };
  const atm = g.createRadialGradient(cx, cy, R * 0.95, cx, cy, R * 1.20);
  atm.addColorStop(0, 'rgba(110,170,255,.40)'); atm.addColorStop(1, 'rgba(110,170,255,0)');
  g.fillStyle = atm; g.beginPath(); g.arc(cx, cy, R * 1.20, 0, Math.PI * 2); g.fill();

  const oc = g.createRadialGradient(cx - R * 0.35, cy - R * 0.40, R * 0.05, cx, cy, R * 1.05);
  oc.addColorStop(0, '#4a9be4'); oc.addColorStop(0.55, '#2568ad'); oc.addColorStop(1, '#0b2a4d');
  g.fillStyle = oc; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();

  g.save();
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
  g.fillStyle = 'rgba(104,150,114,.97)';
  /* every country is drawn as land, including his own. C is the destination list,
     which leaves out the country he is in and the few he cannot fly to; drawing
     from it left his own country as a hole in the planet on the share card. */
  const landSet = (window.WORLD_COUNTRIES && window.WORLD_COUNTRIES.length) ? window.WORLD_COUNTRIES : C;
  for (const c of landSet){
    for (let raw of (c.g || [])){
      /* world.js stores each country's outline as a ring of lon,lat numbers,
         sometimes wrapped one array deeper */
      while (Array.isArray(raw) && raw.length === 1 && Array.isArray(raw[0])) raw = raw[0];
      const ring = Array.isArray(raw) ? (Array.isArray(raw[0]) ? raw[0] : raw) : null;
      if (!ring || ring.length < 6) continue;
      /* project first, then fill only the runs of points that are actually on
         the visible side. A ring that leaves the disc and comes back would
         otherwise be filled as a straight chord across it, which is what put a
         blue rectangle over Egypt and Arabia. Splitting into runs keeps the part
         of the country that is really in view and drops only the join. */
      const runs = [];
      let run = [], prev = null;
      for (let i = 0; i + 1 < ring.length; i += 2){
        const pt = proj(ring[i], ring[i + 1]);
        if (pt[2] < 0){ if (run.length > 2) runs.push(run); run = []; prev = null; continue; }
        if (prev && Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > R * 1.1){ if (run.length > 2) runs.push(run); run = []; }
        run.push(pt); prev = pt;
      }
      if (run.length > 2) runs.push(run);
      for (const seg of runs){
        g.beginPath();
        seg.forEach((pt, i) => { if (i) g.lineTo(pt[0], pt[1]); else g.moveTo(pt[0], pt[1]); });
        g.closePath();
        g.fill();
      }
    }
  }
  /* night side: the planet turns away from the light */
  const sh = g.createRadialGradient(cx - R * 0.45, cy - R * 0.45, R * 0.15, cx, cy, R * 1.12);
  sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(2,6,14,.38)');
  g.fillStyle = sh; g.fillRect(cx - R, cy - R, R * 2, R * 2);
  g.restore();
}
let SHARE_MODE = 'journey';       /* journey = the whole passport, session = the flight he just finished */
let SESSION_CARD = null;
function drawShareCard(){
  if (SHARE_MODE === 'session' && SESSION_CARD) return drawSessionCard();
  if (SHARE_MODE === 'badge' && BADGE_CARD) return drawBadgeCard();
  if (SHARE_MODE === 'week') return drawWeekCard();
  const size = SHARE_SIZES[SHARE_PICK] || SHARE_SIZES['li-post'];
  const W = size.w, H = size.h;
  const f = shareFacts();
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (w, sz) => `${w} ${Math.round(sz)}px -apple-system, "SF Pro Display", "Helvetica Neue", Segoe UI, Roboto, sans-serif`;
  const m = Math.round(W * 0.075);
  const tall = H / W > 1.2;

  /* space */
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#04060d'); bg.addColorStop(0.55, '#070c18'); bg.addColorStop(1, '#0a1224');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  drawStars(g, W, H);
  const R = tall ? W * 0.66 : W * 0.50;
  drawPlanet(g, W * (tall ? 0.86 : 0.84), H * (tall ? 0.64 : 0.60), R, 22, 24);

  /* scrims: the numbers sit on top of the planet and must stay readable */
  const sc = g.createLinearGradient(0, 0, W * 0.70, 0);
  sc.addColorStop(0, 'rgba(4,6,12,.95)'); sc.addColorStop(0.50, 'rgba(4,6,12,.72)'); sc.addColorStop(1, 'rgba(4,6,12,0)');
  g.fillStyle = sc; g.fillRect(0, 0, W, H);
  const sb = g.createLinearGradient(0, H * 0.48, 0, H);
  sb.addColorStop(0, 'rgba(4,6,12,0)'); sb.addColorStop(1, 'rgba(4,6,12,.88)');
  g.fillStyle = sb; g.fillRect(0, H * 0.48, W, H * 0.52);

  /* the flight path, arcing across the sky */
  g.strokeStyle = 'rgba(150,195,255,.30)'; g.lineWidth = Math.max(2, W / 640);
  g.beginPath(); g.moveTo(-W * 0.04, H * 0.80); g.bezierCurveTo(W * 0.30, H * 0.60, W * 0.66, H * 0.42, W * 1.04, H * 0.18); g.stroke();
  g.fillStyle = '#9cc7ff';
  g.beginPath(); g.arc(W * 0.90, H * 0.235, Math.max(5, W / 190), 0, Math.PI * 2); g.fill();

  /* wordmark */
  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(600, W * 0.019);
  if ('letterSpacing' in g) g.letterSpacing = Math.round(W * 0.005) + 'px';
  g.fillText('REHLA', m, m + W * 0.01);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  /* the number that matters: a soft shadow keeps every label legible over the planet */
  g.shadowColor = 'rgba(0,0,0,.60)'; g.shadowBlur = W * 0.014;
  const bigY = tall ? H * 0.36 : H * 0.42;
  const bigSize = tall ? W * 0.30 : W * 0.22;
  g.fillStyle = '#ffffff'; g.font = F(800, bigSize);
  const num = String(f.hours);
  g.fillText(num, m - W * 0.006, bigY);
  const wNum = g.measureText(num).width;
  g.fillStyle = 'rgba(255,255,255,.72)'; g.font = F(600, bigSize * 0.17);
  g.fillText('hours', m + wNum + W * 0.015, bigY);

  g.fillStyle = 'rgba(255,255,255,.78)'; g.font = F(500, W * 0.028);
  g.fillText('studied in the air', m, bigY + W * 0.055);

  /* three real numbers */
  const row = [
    [String(f.landed), f.landed === 1 ? 'country landed' : 'countries landed'],
    [String(f.bestStreak), 'day streak'],
    ['Lv ' + f.level, 'level']
  ];
  const rowY = tall ? H * 0.845 : H * 0.845;
  const step = (W - m * 2) / 3;
  row.forEach(([big, small], i) => {
    const x = m + step * i;
    g.fillStyle = '#ffffff'; g.font = F(700, W * 0.045);
    g.fillText(big, x, rowY);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = F(500, W * 0.020);
    g.fillText(small, x, rowY + W * 0.032);
  });

  g.fillStyle = 'rgba(255,255,255,.40)'; g.font = F(500, W * 0.019);
  g.fillText('abdoaldoushy2009.github.io/rehla', m, H - m * 0.55);
  g.shadowColor = 'transparent'; g.shadowBlur = 0;
  return c;
}
/* the card he shares right after landing: one flight, its real length, his streak.
   It follows whatever size he picked, so a square post and a tall story both fit. */
function fitSize(g, F, text, weight, start, maxW, min){
  let sz = start;
  while (sz > min){
    g.font = F(weight, sz);
    if (g.measureText(text).width <= maxW) return sz;
    sz -= Math.max(1, start * 0.04);
  }
  g.font = F(weight, min);
  return min;
}
function wrapLines(g, F, weight, size, text, maxW, maxLines){
  g.font = F(weight, size);
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = []; let cur = '';
  for (const w of words){
    const t = cur ? cur + ' ' + w : w;
    if (g.measureText(t).width > maxW && cur){ lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}
function drawSessionCard(){
  const size = SHARE_SIZES[SHARE_PICK] || SHARE_SIZES['ig-story'];
  const W = size.w, H = size.h, s = SESSION_CARD;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (w, sz) => `${w} ${Math.round(sz)}px -apple-system, "SF Pro Display", "Helvetica Neue", Segoe UI, Roboto, sans-serif`;
  const m = Math.round(W * 0.085);
  const tall = H / W > 1.2;

  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#04060d'); bg.addColorStop(0.55, '#070c18'); bg.addColorStop(1, '#0a1224');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  drawStars(g, W, H);
  drawPlanet(g, W * 0.88, H * (tall ? 0.60 : 0.58), W * (tall ? 0.64 : 0.50), 22, 24);
  const sc = g.createLinearGradient(0, 0, W * 0.92, 0);
  sc.addColorStop(0, 'rgba(4,6,12,.96)'); sc.addColorStop(0.58, 'rgba(4,6,12,.80)'); sc.addColorStop(1, 'rgba(4,6,12,.12)');
  g.fillStyle = sc; g.fillRect(0, 0, W, H);

  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(600, W * 0.021);
  if ('letterSpacing' in g) g.letterSpacing = Math.round(W * 0.005) + 'px';
  g.fillText('REHLA', m, m + W * 0.01);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  const maxW = W - m * 2;
  g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = W * 0.02;
  const labelY = H * (tall ? 0.255 : 0.185);
  g.fillStyle = 'rgba(255,255,255,.68)'; g.font = F(600, Math.min(W * 0.030, H * 0.030));
  g.fillText('Landed in', m, labelY);

  /* the country, at the largest size that still fits two lines */
  const nameMax = Math.min(W * 0.105, H * 0.085);
  let nameSize = nameMax;
  let lines = wrapLines(g, F, 800, nameSize, s.en || 'a new country', maxW, 2);
  for (let i = 0; i < 12; i++){
    const widest = Math.max(...lines.map(l => { g.font = F(800, nameSize); return g.measureText(l).width; }));
    if (widest <= maxW) break;
    nameSize *= 0.94;
    lines = wrapLines(g, F, 800, nameSize, s.en || 'a new country', maxW, 2);
  }
  const nameLead = nameSize * 1.16;
  g.fillStyle = '#ffffff'; g.font = F(800, nameSize);
  lines.forEach((l, i) => g.fillText(l, m, labelY + nameLead * (1.15 + i)));
  /* a two-line country pushes everything below it down, so the number can never
     land on the name */
  const nameBottom = labelY + nameLead * (1.15 + lines.length - 1) + nameLead * 0.32;

  const dur = fmtDur(s.mins || 0);
  const durY = Math.max(H * (tall ? 0.60 : 0.52), nameBottom + Math.min(W * 0.19, H * 0.135) * 0.95);
  const durSize = fitSize(g, F, dur, 800, Math.min(W * 0.19, H * 0.135), maxW, W * 0.07);
  g.fillStyle = '#ffffff'; g.font = F(800, durSize);
  g.fillText(dur, m - W * 0.006, durY);

  g.fillStyle = 'rgba(255,255,255,.72)'; g.font = F(600, Math.min(W * 0.031, H * 0.026));
  g.fillText('studied, in one flight', m, durY + durSize * 0.52);

  g.fillStyle = 'rgba(255,255,255,.66)'; g.font = F(600, Math.min(W * 0.030, H * 0.026));
  g.fillText((s.streak || 0) + ' day streak', m, durY + durSize * 0.52 + Math.min(W * 0.055, H * 0.055));

  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(600, Math.min(W * 0.022, H * 0.021));
  g.fillText('abdoaldoushy2009.github.io/rehla', m, H - m * 0.5);
  g.shadowColor = 'transparent'; g.shadowBlur = 0;
  return c;
}

/* The badge card: the same sky, the same planet, the same margins as the journey
   card, because it is the same card with different numbers on it. Everything on
   it is a number the app already keeps: the badge's own day count, and his name
   from his profile. Nothing is invented and no stat is estimated. */
let BADGE_CARD = null;
function drawBadgeCard(){
  if (BADGE_CARD && BADGE_CARD.hours) return drawHourCard(BADGE_CARD);
  const size = SHARE_SIZES[SHARE_PICK] || SHARE_SIZES['ig-story'];
  const W = size.w, H = size.h;
  const days = BADGE_CARD.days;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (w, sz) => `${w} ${Math.round(sz)}px -apple-system, "SF Pro Display", "Helvetica Neue", Segoe UI, Roboto, sans-serif`;
  const m = Math.round(W * 0.085);
  const tall = H / W > 1.2;

  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#04060d'); bg.addColorStop(0.55, '#070c18'); bg.addColorStop(1, '#0a1224');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  drawStars(g, W, H);
  drawPlanet(g, W * 0.88, H * (tall ? 0.62 : 0.58), W * (tall ? 0.64 : 0.50), 22, 24);
  const sc = g.createLinearGradient(0, 0, W * 0.92, 0);
  sc.addColorStop(0, 'rgba(4,6,12,.96)'); sc.addColorStop(0.58, 'rgba(4,6,12,.80)'); sc.addColorStop(1, 'rgba(4,6,12,.12)');
  g.fillStyle = sc; g.fillRect(0, 0, W, H);

  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(600, W * 0.021);
  if ('letterSpacing' in g) g.letterSpacing = Math.round(W * 0.005) + 'px';
  g.fillText('REHLA', m, m + W * 0.01);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  g.fillStyle = 'rgba(255,255,255,.66)'; g.font = F(600, Math.min(W * 0.030, H * 0.028));
  g.fillText('Streak badge', m, H * (tall ? 0.28 : 0.24));

  /* the day count, as large as the card allows */
  const numSize = fitSize(g, F, String(days), 800, Math.min(W * 0.34, H * 0.30), W - m * 2, W * 0.12);
  g.fillStyle = '#ffffff'; g.font = F(800, numSize);
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = W * 0.02;
  const numY = H * (tall ? 0.52 : 0.50);
  g.fillText(String(days), m - W * 0.008, numY);
  g.shadowColor = 'transparent'; g.shadowBlur = 0;

  g.fillStyle = 'rgba(255,255,255,.78)'; g.font = F(700, Math.min(W * 0.046, H * 0.040));
  g.fillText('DAY STREAK', m, numY + numSize * 0.30);

  const nm = (BADGE_CARD.name || '').trim();
  if (nm){
    g.fillStyle = 'rgba(255,255,255,.70)'; g.font = F(600, Math.min(W * 0.032, H * 0.028));
    const lines = wrapLines(g, F, 600, Math.min(W * 0.032, H * 0.028), nm, W - m * 2, 2);
    lines.forEach((l, i) => g.fillText(l, m, numY + numSize * 0.30 + Math.min(W * 0.085, H * 0.075) * (1 + i)));
  }

  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(600, Math.min(W * 0.022, H * 0.021));
  g.fillText('abdoaldoushy2009.github.io/rehla', m, H - m * 0.5);
  return c;
}
/* The hour badge as a picture: the same metal he sees in the passport, drawn
   at size on the same sky as the journey card, 1200x1200 by default so it drops
   straight into a LinkedIn post. */
function paintMedal(g, tier, cx, cy, size, rim){
  const t = TIERS[tier] || TIERS.wood;
  g.save();
  g.translate(cx - size / 2, cy - size / 2);
  g.scale(size / 100, size / 100);
  const grd = g.createLinearGradient(8, 6, 92, 94);
  grd.addColorStop(0, t.a); grd.addColorStop(1, t.b);
  const shape = (typeof Path2D !== 'undefined') ? new Path2D(MEDAL) : null;
  g.fillStyle = grd;
  if (shape) g.fill(shape);
  else { g.beginPath(); g.arc(50, 50, 47, 0, Math.PI * 2); g.fill(); }
  g.save();
  if (shape) g.clip(shape); else { g.beginPath(); g.arc(50, 50, 47, 0, Math.PI * 2); g.clip(); }
  if (t.grain){
    g.strokeStyle = 'rgba(77,44,18,.26)'; g.lineWidth = 1.5;
    [33, 55, 77].forEach(y => { g.beginPath(); g.moveTo(4, y); g.bezierCurveTo(30, y + 8, 62, y + 4, 96, y - 8); g.stroke(); });
  }
  if (t.facets){
    g.strokeStyle = tier === 'obsidian' ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.55)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(50, 3); g.lineTo(78, 50); g.lineTo(50, 97); g.lineTo(22, 50); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(3, 50); g.lineTo(97, 50); g.stroke();
  }
  if (t.brushed){
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1;
    [26, 40, 60, 74].forEach(y => { g.beginPath(); g.moveTo(4, y); g.lineTo(96, y); g.stroke(); });
  }
  if (t.sheen){
    g.fillStyle = 'rgba(255,255,255,.42)';
    g.beginPath(); g.moveTo(-6, 78); g.lineTo(66, -6); g.lineTo(86, -6); g.lineTo(14, 92); g.closePath(); g.fill();
  }
  g.restore();
  g.strokeStyle = rim || 'rgba(0,0,0,.20)'; g.lineWidth = 1.4;
  if (shape) g.stroke(shape); else { g.beginPath(); g.arc(50, 50, 47, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}
function drawHourCard(b){
  const W = 1200, H = 1200;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (w, sz) => `${w} ${Math.round(sz)}px -apple-system, "SF Pro Display", "Helvetica Neue", Segoe UI, Roboto, sans-serif`;
  const m = Math.round(W * 0.085);
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#04060d'); bg.addColorStop(0.55, '#070c18'); bg.addColorStop(1, '#0a1224');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  drawStars(g, W, H);
  drawPlanet(g, W * 0.88, H * 0.74, W * 0.52, 22, 24);
  const sc = g.createLinearGradient(0, 0, W * 0.95, 0);
  sc.addColorStop(0, 'rgba(4,6,12,.97)'); sc.addColorStop(0.62, 'rgba(4,6,12,.90)'); sc.addColorStop(1, 'rgba(4,6,12,.34)');
  g.fillStyle = sc; g.fillRect(0, 0, W, H);

  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(600, W * 0.021);
  if ('letterSpacing' in g) g.letterSpacing = Math.round(W * 0.005) + 'px';
  g.fillText('REHLA', m, m + W * 0.01);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  const t = TIERS[b.def.tier] || TIERS.wood;
  const size = W * 0.33, cx = W / 2, cy = H * 0.335;
  paintMedal(g, b.def.tier, cx, cy, size, 'rgba(255,255,255,.30)');
  const numSize = size * (b.def.h >= 100 ? 0.30 : 0.38);
  g.fillStyle = t.ink; g.font = F(800, numSize);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(b.def.h), cx, cy + size * 0.02);

  g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(700, W * 0.024);
  if ('letterSpacing' in g) g.letterSpacing = Math.round(W * 0.004) + 'px';
  g.fillText(t.name.toUpperCase(), W / 2, H * 0.552);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  const bigSize = fitSize(g, F, String(b.def.h), 800, W * 0.15, W * 0.7, W * 0.07);
  g.fillStyle = '#ffffff'; g.font = F(800, bigSize);
  g.fillText(String(b.def.h), W / 2, H * 0.722);
  g.fillStyle = 'rgba(255,255,255,.80)'; g.font = F(700, W * 0.034);
  g.fillText('HOURS STUDIED', W / 2, H * 0.770);
  if (b.at){
    g.fillStyle = 'rgba(255,255,255,.55)'; g.font = F(600, W * 0.024);
    g.fillText('Earned ' + badgeDateLabel(b.at), W / 2, H * 0.818);
  }
  g.textAlign = 'start';
  g.fillStyle = 'rgba(255,255,255,.55)'; g.font = F(600, W * 0.020);
  g.fillText('abdoaldoushy2009.github.io/rehla', m, H - m * 0.5);
  return c;
}
/* The week, counted from what the app already has: sessions and their lengths,
   the habits ticked on those days, and the classes the calendar says met. */
function weekStats(){
  const now = new Date(), days = [];
  for (let i = 6; i >= 0; i--){ const d = new Date(now); d.setDate(now.getDate() - i); days.push(dayKey(d)); }
  const set = {}; for (const k of days) set[k] = 1;
  const sess = (S.sessions || []).filter(x => set[dayKey(new Date(x.t))]);
  const ms = sess.reduce((t, x) => t + (x.ms || 0), 0);
  const longest = sess.reduce((t, x) => Math.max(t, x.ms || 0), 0);
  const byDay = {}; for (const k of days) byDay[k] = 0;
  for (const x of sess){ const k = dayKey(new Date(x.t)); byDay[k] = (byDay[k] || 0) + (x.ms || 0); }
  let best = days[0];
  for (const k of days) if (byDay[k] > byDay[best]) best = k;
  let habs = 0;
  for (const r of habitRows()) for (const k of days) if (habOn(r, k)) habs++;
  const ticks = S.classTicks || {};
  let cls = 0, met = 0;
  for (const id of Object.keys(ticks)) for (const k of days) if (ticks[id] && ticks[id][k]) cls++;
  for (const c of (S.classes || [])) for (const k of days) if ((c.slots || []).some(s => s && s.d === k)) met++;
  const fmt = k => { const d = new Date(k + 'T12:00:00'); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  const bestD = new Date(best + 'T12:00:00');
  return { days, sessions: sess.length, ms, longest, habs, cls, met,
           bestLabel: byDay[best] ? bestD.toLocaleDateString('en-GB', { weekday: 'short' }) : '—',
           range: fmt(days[0]) + ' – ' + fmt(days[6]) };
}
function drawWeekCard(){
  const W = 1200, H = 1200;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const F = (w, sz) => `${w} ${Math.round(sz)}px -apple-system, "SF Pro Display", "Helvetica Neue", Segoe UI, Roboto, sans-serif`;
  const m = Math.round(W * 0.085);
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#04060d'); bg.addColorStop(0.55, '#070c18'); bg.addColorStop(1, '#0a1224');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  drawStars(g, W, H);
  drawPlanet(g, W * 0.86, H * 0.80, W * 0.46, 22, 24);
  const sc = g.createLinearGradient(0, 0, W * 0.95, 0);
  sc.addColorStop(0, 'rgba(4,6,12,.97)'); sc.addColorStop(0.55, 'rgba(4,6,12,.86)'); sc.addColorStop(1, 'rgba(4,6,12,.25)');
  g.fillStyle = sc; g.fillRect(0, 0, W, H);

  const st = weekStats();
  g.fillStyle = 'rgba(255,255,255,.62)'; g.font = F(600, W * 0.021);
  if ('letterSpacing' in g) g.letterSpacing = Math.round(W * 0.005) + 'px';
  g.fillText('REHLA', m, m + W * 0.01);
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  g.fillStyle = 'rgba(255,255,255,.66)'; g.font = F(600, W * 0.030);
  g.fillText('This week', m, H * 0.215);
  g.fillStyle = 'rgba(255,255,255,.42)'; g.font = F(600, W * 0.019);
  g.fillText(st.range, m, H * 0.252);

  const hTxt = (st.ms / 3600000).toFixed(1);
  const numSize = fitSize(g, F, hTxt, 800, Math.min(W * 0.30, H * 0.26), W - m * 2, W * 0.12);
  g.fillStyle = '#ffffff'; g.font = F(800, numSize);
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = W * 0.02;
  g.fillText(hTxt, m - W * 0.008, H * 0.45);
  g.shadowColor = 'transparent'; g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,255,255,.78)'; g.font = F(700, W * 0.038);
  g.fillText('HOURS THIS WEEK', m, H * 0.45 + numSize * 0.28);

  const rows = [
    ['sessions', String(st.sessions)],
    ['longest flight', st.longest ? hhmm(st.longest) : '—'],
    ['best day', st.bestLabel],
    ['habits ticked', String(st.habs)]
  ];
  const colW = (W - m * 2) / 2, y0 = H * 0.615, rowH = H * 0.115;
  rows.forEach((r, i) => {
    const x = m + (i % 2) * colW, y = y0 + Math.floor(i / 2) * rowH;
    g.fillStyle = '#ffffff'; g.font = F(800, W * 0.050);
    g.fillText(r[1], x, y);
    g.fillStyle = 'rgba(255,255,255,.58)'; g.font = F(600, W * 0.021);
    g.fillText(r[0], x, y + W * 0.032);
  });

  if (st.met){
    g.fillStyle = 'rgba(255,255,255,.66)'; g.font = F(600, W * 0.022);
    g.fillText('Classes attended ' + st.cls + ' of ' + st.met, m, H * 0.855);
  }
  g.fillStyle = 'rgba(255,255,255,.55)'; g.font = F(600, W * 0.020);
  g.fillText('abdoaldoushy2009.github.io/rehla', m, H - m * 0.45);
  return c;
}
async function buildShare(){
  try{
    const c = drawShareCard();
    SHARE_URL = c.toDataURL('image/png');
  }catch(e){ SHARE_URL = ''; }
}
/* ---- Focus mode ----
   While a flight runs with focus on, every way out of the session lands on the
   same screen. Nothing is hidden: the flight is running and stopping it is one
   plain button. */
function focusLocked(){ return !!(S.focusMode && S.active && S.active.running); }
function focusBlocked(){ toast('Focus mode — stop the flight to leave'); }
const flockFmt = t => { t = Math.max(0, Math.floor(t / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0'); };
function focusLockHTML(){
  const a = S.active;
  if (!a) return `<div class="empty">No flight is running.</div>`;
  const c = byId.get(a.id) || { en: 'your flight' };
  const pct = Math.min(100, elapsed() / a.target * 100).toFixed(1);
  return `<div class="flock">
    <div class="flocktag">Focus mode</div>
    <div class="flockbig" id="flockLeft">${flockFmt(Math.max(0, a.target - elapsed()))}</div>
    <div class="flocksub" id="flockSub">left to ${c.en}</div>
    <div class="flockbar"><i id="flockFill" style="width:${pct}%"></i></div>
    <div class="flockline" id="flockDone">${flockFmt(elapsed())} studied</div>
    <button class="btn ghost block" data-act="focusstop" style="margin-top:26px">Stop the flight</button>
    <div class="formula" style="text-align:center;margin-top:14px">Stopping the flight is the way out. Focus mode goes off with it.</div>
  </div>`;
}
/* The lock screen: one screen for the length of the flight. Fullscreen and the
   kept-awake screen are the browser's to give or refuse; what is certain is that
   every door in the app leads back here until the flight stops. */
function focusTick(){
  const a = S.active; if (!a) return;
  const e = elapsed();
  const left = document.getElementById('flockLeft'), done = document.getElementById('flockDone'),
        sub = document.getElementById('flockSub'), fill = document.getElementById('flockFill');
  if (left) left.textContent = flockFmt(Math.max(0, a.target - e));
  if (done) done.textContent = flockFmt(e) + ' studied';
  if (sub){ const c = byId.get(a.id); sub.textContent = 'left to ' + (c ? c.en : 'your flight'); }
  if (fill) fill.style.width = Math.min(100, e / a.target * 100).toFixed(1) + '%';
}
function paintFocusLock(){
  const wrap = document.getElementById('flockwrap'), box = document.getElementById('flock');
  if (!wrap || !box) return;
  if (!focusLocked()){
    if (!wrap.hidden){ wrap.hidden = true; box.innerHTML = ''; }
    return;
  }
  if (wrap.hidden){ box.innerHTML = focusLockHTML(); wrap.hidden = false; }
  focusTick();
}
async function focusEnter(){
  try{ closeSheet(); }catch(e){}
  paintFocusLock();
  try{
    if (!document.fullscreenElement && document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  }catch(e){}   /* iPhone Safari has no page fullscreen: the screen still holds him */
  try{ if (PLAY.playing) playerCmd('pauseVideo'); }catch(e){}
}
function focusExit(){
  try{ if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); }catch(e){}
  paintFocusLock();
}

function shareHTML(){
  const chips = Object.keys(SHARE_SIZES).map(k => `<button class="chip${k === SHARE_PICK ? ' on' : ''}" data-act="sharepick" data-p="${k}">${SHARE_SIZES[k].label}</button>`).join('');
  const size = SHARE_SIZES[SHARE_PICK];
  const weekLine = SHARE_MODE === 'week'
    ? `<div class="sec">Your week</div>
       <div class="sub" style="margin:0 4px 10px">This week's hours, sessions, habits and classes, as one picture.</div>` : '';
  const badgeLine = SHARE_MODE === 'badge' && BADGE_CARD
    ? `<div class="sec">${BADGE_CARD.hours ? BADGE_CARD.hours + ' hours · ' + tierName(BADGE_CARD.def) : 'Your ' + BADGE_CARD.days + '-day streak badge'}</div>
       <div class="sub" style="margin:0 4px 10px">Earned once, kept for good. Save it or send it.</div>` : '';
  return `${weekLine}${badgeLine}<div class="sec">Where it is going</div>
    <div class="chips">${chips}</div>
    <div class="sub" style="margin:10px 4px 10px">${size.w} × ${size.h}. Your own numbers, nothing made up.</div>
    ${SHARE_URL ? `<img src="${SHARE_URL}" alt="Your journey card" style="width:100%;max-width:min(100%,560px);margin:0 auto;border-radius:14px;display:block;box-shadow:var(--shadow)">`
      : `<div class="empty inline">Drawing your card…</div>`}
    <div class="row" style="margin-top:14px">
      <button class="btn primary grow" data-act="sharesend">Share</button>
      <button class="btn ghost grow" data-act="sharesave">Save image</button>
    </div>
    <div class="formula">Share opens your phone's own sheet, so it goes straight into WhatsApp or LinkedIn. Save puts the picture in your photos.</div>`;
}
function shareFile(){
  const bin = atob((SHARE_URL || '').split(',')[1] || '');
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return new File([buf], 'rehla.png', { type: 'image/png' });
}
async function shareSend(){
  if (!SHARE_URL){ toast('Your card is still drawing'); return; }
  const file = shareFile();
  if (navigator.canShare && navigator.canShare({ files: [file] })){
    try{ await navigator.share({ files: [file], title: 'My Rehla journey', text: 'Studying as a flight.' }); return; }
    catch(e){ if (String(e && e.name) === 'AbortError') return; }
  }
  shareSave();
  toast('Saved the picture - attach it in WhatsApp or LinkedIn');
}
function shareSave(){
  if (!SHARE_URL){ toast('Your card is still drawing'); return; }
  const a = document.createElement('a');
  a.href = SHARE_URL; a.download = 'rehla.png';
  document.body.appendChild(a); a.click(); a.remove();
}

function queuePush(){
  if (!SYNC_UID) return;
  clearTimeout(PUSH_T);
  /* the timer has nobody to report to, so it reports on screen itself */
  PUSH_T = setTimeout(() => { pushNow().catch(e => loudFail('Your account did not save the last change — ' + syncReason(e))); }, 1200);
}
async function pushNow(){
  if (!SYNC_UID) return true;
  if (PUSHING){ PUSH_AGAIN = true; return true; }
  PUSHING = true;
  const uid = SYNC_UID;
  try{
    const m = await loadAuth();
    await m.push(uid, S);
    try{ await m.publishPerson(uid, S.profile.name || (ACCOUNT.user && ACCOUNT.user.displayName) || '', S.profile.photo || '', publicCard()); }catch(e){}
    try{ await claimInvite(uid); }catch(e){}
    if (SYNC_UID === uid){ ACCOUNT.sync = 'ok'; ACCOUNT.note = ''; }
    return true;
  }catch(e){
    if (SYNC_UID === uid){ ACCOUNT.sync = 'fail'; ACCOUNT.note = syncReason(e); }
    throw e;                    /* the caller decides what to say: nothing is swallowed */
  }finally{
    PUSHING = false;
    if (PUSH_AGAIN){ PUSH_AGAIN = false; queuePush(); }
  }
}
/* the copy on this device is the one he sees: if the phone refuses to store it,
   say so instead of pretending the change is safe */
const save = () => {
  let ok = true;
  try{ localStorage.setItem(STORE, JSON.stringify(S)); }
  catch(e){ ok = false; toast('This device is out of storage — the change is on screen but not saved'); }
  queuePush();
  return ok;
};
/* A habit change shows on the board the moment it is made, then gets written.
   If the write fails the change is undone and he is told, so the board never
   shows him something that is not really there. */
async function commitHabit(apply, undo, label){
  apply();
  save();
  renderBoard();
  if (!SYNC_UID) return true;
  clearTimeout(PUSH_T);
  try{ await pushNow(); return true; }
  catch(e){
    undo();
    save();
    renderBoard();
      loudFail(label + ' did not save — ' + syncReason(e));
    return false;
  }
}
/* Anything that throws while he is using the app says so on screen, once, instead
   of failing in a console he will never open. */
let LOUD_AT = 0;
function loudFail(msg){
  try{ console.error('[rehla]', msg); }catch(e){}
  const now = Date.now();
  if (now - LOUD_AT < 5000) return;
  LOUD_AT = now;
  try{ toast(String(msg).slice(0, 150)); }catch(e){}
}
window.addEventListener('error', e => loudFail('Something broke: ' + ((e && e.message) || 'unknown error')));
window.addEventListener('unhandledrejection', e => loudFail('Something broke: ' + String((e && e.reason && e.reason.message) || (e && e.reason) || 'unknown')));

/* ============ geo ============ */
const toVec = (lat, lon, r = R) => {
  const phi = (90 - lat) * RAD, th = (lon + 180) * RAD;
  return new THREE.Vector3(-r*Math.sin(phi)*Math.cos(th), r*Math.cos(phi), r*Math.sin(phi)*Math.sin(th));
};
const toLatLon = v => {
  const r = v.length() || 1;
  const lat = 90 - Math.acos(Math.max(-1, Math.min(1, v.y / r))) * DEG;
  let lon = Math.atan2(v.z, -v.x) * DEG - 180;
  lon = ((lon + 540) % 360) - 180;
  return {lat, lon};
};
const gc = (a, b) => {
  const t = x => x * RAD;
  const dLat = t(b.lat - a.lat), dLon = t(b.lon - a.lon);
  const h = Math.sin(dLat/2)**2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLon/2)**2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const flightMin = km => Math.max(20, Math.round((km / CRUISE * 60 + TAXI) / 5) * 5);
const destPoint = (lat, lon, brg, km) => {
  const d = km / 6371, b = brg * RAD, p1 = lat * RAD, l1 = lon * RAD;
  const p2 = Math.asin(Math.sin(p1)*Math.cos(d) + Math.cos(p1)*Math.sin(d)*Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b)*Math.sin(d)*Math.cos(p1), Math.cos(d) - Math.sin(p1)*Math.sin(p2));
  return {lat: p2 * DEG, lon: ((l2 * DEG + 540) % 360) - 180};
};

/* ============ format ============ */
const fmtDur = m => { m = Math.round(m); const h = Math.floor(m/60), mm = m%60;
  return h ? (mm ? `${h}h ${mm}m` : `${h}h`) : `${mm}m`; };
const fmtClock = ms => { ms = Math.max(0, ms); const t = Math.floor(ms/1000);
  const h = Math.floor(t/3600), m = Math.floor((t%3600)/60), s = t%60;
  return [h,m,s].map(v => String(v).padStart(2,'0')).join(':'); };
const fmtNum = n => Number(n).toLocaleString('en-US');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const clock12 = d => { let h = d.getHours(); const m = String(d.getMinutes()).padStart(2,'0');
  const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; return `${h}:${m} ${ap}`; };
const arDate = ts => { const d = new Date(ts);
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`; };

/* ============ countries ============ */
let C = [], byId = new Map();
const bbox = g => { let x0=180,x1=-180,y0=90,y1=-90;
  for (const poly of g) for (const ring of poly) for (let i=0;i<ring.length;i+=2){
    const x=ring[i], y=ring[i+1];
    if (x<x0) x0=x; if (x>x1) x1=x; if (y<y0) y0=y; if (y>y1) y1=y;
  } return {x0,x1,y0,y1}; };
/* drop anything already saved that points at an excluded country, so a landed
   stamp, a half-finished flight, a daily challenge or a session cannot keep it alive */
const scrubExcluded = () => {
  const bad = id => EXCLUDED.has(String(id || '').toUpperCase());
  let hit = false;
  for (const k of Object.keys(S.landed || {})) if (bad(k)){ delete S.landed[k]; hit = true; }
  for (const k of Object.keys(S.partial || {})) if (bad(k)){ delete S.partial[k]; hit = true; }
  if (Array.isArray(S.sessions)){
    const n = S.sessions.length;
    S.sessions = S.sessions.filter(x => !bad(x && x.id));
    if (S.sessions.length !== n) hit = true;
  }
  if (S.active && bad(S.active.id)){ S.active = null; hit = true; }
  if (S.daily && bad(S.daily.id)){ S.daily = null; hit = true; }
  if (S.here && bad(S.here.id)){ S.here = null; hit = true; }
  if (hit) save();
};
/* the raw country whose outline holds this point, from the full data set */
const rawCountryId = (lat, lon) => {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const G = geomTable();
  for (const raw of window.WORLD_COUNTRIES){
    const g = G[raw.id];
    const bb = g ? {x0:g[0], x1:g[1], y0:g[2], y1:g[3]} : bbox(raw.g);
    if (lon < bb.x0 - 1 || lon > bb.x1 + 1) continue;
    if (lat < bb.y0 - 1 || lat > bb.y1 + 1) continue;
    if (contains({g: raw.g}, lat, lon)) return raw.id;
  }
  return null;
};
/* flights take off from the country he picked as the start; with nothing picked
   they take off from where he is */
const origin = () => S.start || S.home;
const startIsChosen = () => !!(S.start && S.start.id);
/* a point is usable only when it really has coordinates: a saved start or home
   with a missing or broken lat/lon turns every distance into NaN, which empties
   the whole country list and leaves the globe with nothing to draw */
const goodPoint = p => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon)
  && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
/* outlines are expensive to measure (a few hundred thousand points). Measure
   them once, keep the result in the browser, and reuse it on every later visit. */
const GEOM_KEY = 'rehla.geom.v1';
let GEOM = null;
function geomTable(){
  if (GEOM) return GEOM;
  if (!window.WORLD_COUNTRIES || !window.WORLD_COUNTRIES.length) return {};
  try{
    const raw = localStorage.getItem(GEOM_KEY);
    if (raw){
      const o = JSON.parse(raw);
      if (o && o.n === window.WORLD_COUNTRIES.length && o.t){ GEOM = o.t; return GEOM; }
    }
  }catch(e){}
  const t = {};
  for (const c of window.WORLD_COUNTRIES){
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
    const bb = bbox(c.g);
    if (![bb.x0, bb.x1, bb.y0, bb.y1].every(Number.isFinite)) continue;
    const a = shapeAreaKm2(c.g);
    t[c.id] = [bb.x0, bb.x1, bb.y0, bb.y1, Number.isFinite(a) ? a : 0];
  }
  GEOM = t;
  try{ localStorage.setItem(GEOM_KEY, JSON.stringify({ n: window.WORLD_COUNTRIES.length, t })); }catch(e){}
  return t;
}
const prepare = () => {
  /* the map data may not be here yet (it loads behind the first screen) */
  if (!window.WORLD_COUNTRIES || !window.WORLD_COUNTRIES.length) return;
  if (!goodPoint(S.home)) S.home = { ...HOME0 };
  if (S.start && !goodPoint(S.start)) S.start = null;
  const H = origin();
  // where he really is is never a destination, even when the start is somewhere else
  const homeId = rawCountryId(S.home.lat, S.home.lon);
  const G = geomTable();
  C = window.WORLD_COUNTRIES.map(c => {
    const g = G[c.id];
    if (!g) return null;
    const d = gc(H, {lat:c.lat, lon:c.lon});
    if (!Number.isFinite(d)) return null;
    const area = g[4];
    return Object.assign({}, c, {dist: Math.round(d), mins: flightMin(d),
      bbox: {x0:g[0], x1:g[1], y0:g[2], y1:g[3]},
      area, bonus: 130 * (1 - Math.min(1, Math.sqrt(area) / 700))});
  }).filter(c => c && Number.isFinite(c.dist) && c.dist >= MIN_DIST
      && !EXCLUDED.has(String(c.id || '').toUpperCase())
      && !EXCLUDED.has(String(c.c2 || '').toUpperCase())
      && !(homeId && c.id === homeId));
  C.sort((a,b) => a.dist - b.dist);
  byId = new Map(C.map(c => [c.id, c]));
  hereC = computeHere();
  startC = computeStart();
};
const inRing = (lon, lat, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2){
    const xi = ring[i], yi = ring[i+1], xj = ring[j], yj = ring[j+1];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
};
const contains = (c, lat, lon) => {
  for (const poly of c.g){
    if (!inRing(lon, lat, poly[0])) continue;
    let hole = false;
    for (let k = 1; k < poly.length; k++) if (inRing(lon, lat, poly[k])) { hole = true; break; }
    if (!hole) return true;
  }
  return false;
};
const countryAt = (lat, lon) => {
  for (const c of C){
    const b = c.bbox;
    if (lon < b.x0 - 1 || lon > b.x1 + 1 || lat < b.y0 - 1 || lat > b.y1 + 1) continue;
    if (contains(c, lat, lon)) return c;
  }
  return null;
};

/* where he is: an explicit "use my location" wins, then the country he landed in
   last (a finished flight takes him there), then the country his home point sits in.
   This country is kept out of the destination list, but it is still drawn, with its
   own flag, so his own country is never a hole in the map. */
const computeHere = () => {
  const atHome = () => {
    for (const raw of window.WORLD_COUNTRIES){
      const bb = bbox(raw.g);
      if (S.home.lon < bb.x0 - 1 || S.home.lon > bb.x1 + 1) continue;
      if (S.home.lat < bb.y0 - 1 || S.home.lat > bb.y1 + 1) continue;
      if (contains({g: raw.g}, S.home.lat, S.home.lon)) return Object.assign({}, raw, {bbox: bb});
    }
    return null;
  };
  if (S.home.label === 'your location') return atHome();
  // S.here is set the moment a flight lands, so the flag moves with him from then on.
  // Older landings do not move it: on a fresh open it is the country he is in.
  if (S.here && S.here.id){
    const raw = window.WORLD_COUNTRIES.find(c => c.id === S.here.id);
    if (raw) return Object.assign({}, raw, {bbox: bbox(raw.g)});
  }
  return atHome();
};

/* the country flights take off from, drawn with a green outline so it never looks
   like a country he has already flown to */
const computeStart = () => {
  if (S.start && S.start.id){
    const raw = window.WORLD_COUNTRIES.find(c => c.id === S.start.id);
    if (raw) return Object.assign({}, raw, {bbox: bbox(raw.g)});
  }
  const o = S.home;
  for (const raw of window.WORLD_COUNTRIES){
    const bb = bbox(raw.g);
    if (o.lon < bb.x0 - 1 || o.lon > bb.x1 + 1) continue;
    if (o.lat < bb.y0 - 1 || o.lat > bb.y1 + 1) continue;
    if (contains({g: raw.g}, o.lat, o.lon)) return Object.assign({}, raw, {bbox: bb});
  }
  return null;
};

/* ---------- tap picking: nearest shape wins, and a small country beats a big
   neighbour that the finger happens to be sitting inside. Distance is measured
   from the finger to the country's outline in km (0 when inside), and each
   country carries a "smallness" bonus of up to 130 km, so microstates and
   islands become reachable without pixel hunting while a tap deep inside a
   large country still lands on the large country. */
const DEGKM = 111.32;
const wrapLon = d => { while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
const segDistKm = (lon, lat, x1, y1, x2, y2) => {
  const kx = Math.cos(lat * RAD) * DEGKM, ky = 110.57;
  const bx = wrapLon(x1 - lon) * kx, by = (y1 - lat) * ky;
  const cx = wrapLon(x2 - lon) * kx, cy = (y2 - lat) * ky;
  const dx = cx - bx, dy = cy - by, L = dx*dx + dy*dy;
  let t = L ? -(bx*dx + by*dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(bx + t*dx, by + t*dy);
};
const shapeDistKm = (c, lon, lat) => {
  if (contains(c, lat, lon)) return 0;
  let best = Infinity;
  for (const poly of c.g) for (const ring of poly)
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2){
      const d = segDistKm(lon, lat, ring[j], ring[j+1], ring[i], ring[i+1]);
      if (d < best) best = d;
    }
  return best;
};
const shapeAreaKm2 = g => {
  let a = 0;
  for (const poly of g){ const ring = poly[0];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2){
      const x1 = ring[j], y1 = ring[j+1], x2 = ring[i], y2 = ring[i+1];
      a += (x1*y2 - x2*y1) * Math.cos(((y1 + y2) / 2) * RAD);
    } }
  return Math.abs(a / 2) * DEGKM * 110.57;
};

/* ============ flag helpers ============ */
const flagUrl = c => `https://flagcdn.com/w320/${c.c2.toLowerCase()}.png`;
const flagEmoji = c => c.c2.replace(/./g, ch => String.fromCodePoint(127397 + ch.charCodeAt()));
const flagHTML = (c, cls='') => c
  ? `<span class="flagbox ${cls}"><img src="${flagUrl(c)}" alt="" loading="lazy"
       onerror="this.parentNode.textContent='${flagEmoji(c)}';this.parentNode.classList.add('emoji')"></span>`
  : '';

/* ============ globe ============ */
const canvas = document.getElementById('globe');
let renderer = null, scene = null, camera = null, world = null;
let texCanvas = null, tctx = null, tex = null, sphere = null, glow = null, starMat = null, overlays = null;
/* built only once three.js has arrived, so the board can open without it */
function buildGlobe(){
  renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
  camera.position.set(0, 0, 3.05);
  world = new THREE.Group();
  scene.add(world);

  texCanvas = document.createElement('canvas');
  texCanvas.width = 2048; texCanvas.height = 1024;
  tctx = texCanvas.getContext('2d');
  tex = new THREE.CanvasTexture(texCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  sphere = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64),
    new THREE.MeshBasicMaterial({map: tex}));
  world.add(sphere);

  glow = new THREE.Mesh(new THREE.SphereGeometry(R * 1.22, 64, 48), new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
    uniforms: {c: {value: new THREE.Color('#2ea8d8')}},
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0);
        vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 c; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(clamp(1.0 - abs(dot(vN, vV)), 0.0, 1.0), 3.2);
        gl_FragColor = vec4(c, f * 0.30); }`
  }));
  world.add(glow);

  const n = 1400, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++){
    const r = 22 + Math.random() * 40, t = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
    pos[i*3]   = r * Math.sin(p) * Math.cos(t);
    pos[i*3+1] = r * Math.cos(p);
    pos[i*3+2] = r * Math.sin(p) * Math.sin(t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starMat = new THREE.PointsMaterial({color:0xbcd9ef, size:0.09, sizeAttenuation:true, transparent:true, opacity:0.75});
  scene.add(new THREE.Points(g, starMat));

  overlays = new THREE.Group();
  world.add(overlays);
  ray = new THREE.Raycaster();
}

/* ---------- texture ---------- */
let sel = null, hover = null, hoverC = null;
/* the country he is in right now: it always carries its flag, selected or not */
let hereC = null;
let startC = null;
const stateOf = c => (hoverC && c.id === hoverC.id) ? 'hover'
                    : (sel && c.id === sel.id) ? 'sel' : S.landed[c.id] ? 'landed'
                    : (c.dist <= S.reach) ? 'avail' : 'locked';
/* ---------- theme tokens (every colour comes from CSS variables) ---------- */
function readTokens(){
  const cs = getComputedStyle(document.documentElement);
  const g = n => (cs.getPropertyValue(n) || '').trim();
  return {
    oceanTop: g('--globe-ocean-top'), oceanMid: g('--globe-ocean-mid'),
    grid: g('--globe-grid'), cap: g('--globe-ocean-top'),
    glow: g('--globe-glow'), star: g('--globe-star'),
    COL: {
      locked: {fill:g('--globe-locked-fill'), line:g('--globe-locked-line')},
      avail:  {fill:g('--globe-avail-fill'),  line:g('--globe-avail-line')},
      landed: {fill:g('--globe-landed-fill'), line:g('--globe-landed-line')},
      sel:    {fill:g('--globe-sel-fill'),    line:g('--globe-sel-line')},
      hover:  {fill:g('--globe-hover-fill'),  line:g('--globe-hover-line')},
      start:  {fill:g('--globe-avail-fill'),  line:'#34c759'}
    }
  };
}
let TK = readTokens();
let COL = TK.COL;
const flagCache = new Map();
let drawTimer = null;
const scheduleDraw = () => { clearTimeout(drawTimer); drawTimer = setTimeout(() => drawEarth(), 80); };
function ensureFlag(c){
  if (flagCache.has(c.id)) return flagCache.get(c.id);
  flagCache.set(c.id, null);
  // an <img> kept in the document: it cannot be collected mid-load, and a failed
  // request is cleared so the next draw tries again instead of staying blank
  const img = document.createElement('img');
  img.crossOrigin = 'anonymous';
  img.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none';
  img.onload = () => { flagCache.set(c.id, img); scheduleDraw(); };
  img.onerror = () => { flagCache.delete(c.id); setTimeout(scheduleDraw, 900); };
  img.src = `https://flagcdn.com/w320/${c.c2.toLowerCase()}.png`;
  document.body.appendChild(img);
  return null;
}
// A ring that crosses the 180th meridian jumps from +179 to -179, which would draw
// a line across the whole map (and, on a globe, a band around the pole). Unwrap each
// ring's longitudes into one continuous run and draw the wrapped copies off-canvas.
function unwrapRing(ring){
  const out = [ring[0], ring[1]];
  let prev = ring[0];
  for (let i = 2; i < ring.length; i += 2){
    let L = ring[i];
    while (L - prev > 180) L -= 360;
    while (L - prev < -180) L += 360;
    out.push(L, ring[i+1]);
    prev = L;
  }
  return out;
}
function pathFor(c){
  tctx.beginPath();
  for (const poly of c.g) for (const ring of poly){
    const u = unwrapRing(ring);
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < u.length; i += 2){ if (u[i] < mn) mn = u[i]; if (u[i] > mx) mx = u[i]; }
    const offs = [0];
    if (mn < -180) offs.push(360);
    if (mx > 180) offs.push(-360);
    for (const off of offs){
      tctx.moveTo(px(u[0] + off), py(u[1]));
      for (let i = 2; i < u.length; i += 2) tctx.lineTo(px(u[i] + off), py(u[i + 1]));
      tctx.closePath();
    }
  }
}
const px = (lon) => (lon + 180) / 360 * texCanvas.width;
const py = (lat) => (90 - lat) / 180 * texCanvas.height;

function drawEarth(){
  if (!sphere || !tctx) return;
  const W = texCanvas.width, H = texCanvas.height;
  tctx.clearRect(0, 0, W, H);
  const og = tctx.createLinearGradient(0, 0, 0, H);
  og.addColorStop(0, TK.oceanTop); og.addColorStop(.5, TK.oceanMid); og.addColorStop(1, TK.oceanTop);
  tctx.fillStyle = og; tctx.fillRect(0, 0, W, H);

  tctx.strokeStyle = TK.grid; tctx.lineWidth = 1.2;
  for (let lon = -180; lon <= 180; lon += 30){
    tctx.beginPath(); tctx.moveTo(px(lon), 0); tctx.lineTo(px(lon), H); tctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30){
    tctx.beginPath(); tctx.moveTo(0, py(lat)); tctx.lineTo(W, py(lat)); tctx.stroke();
  }

  const order = {locked:0, avail:1, landed:2, here:3, sel:4, hover:5};
  // paint the country's own flag inside its shape; false until the image is ready
  const flagFill = (c) => {
    const img = flagCache.get(c.id) || ensureFlag(c);
    if (!img) return false;
    pathFor(c);
    tctx.save(); tctx.clip();
    const b = c.bbox;
    const x0 = px(b.x0), x1 = px(b.x1), y0 = py(b.y1), y1 = py(b.y0);
    const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
    // stretch the flag to the country's own box so the whole shape carries it,
    // which keeps narrow countries readable instead of showing a slice of it
    tctx.drawImage(img, x0, y0, bw, bh);
    tctx.restore();
    pathFor(c);
    return true;
  };
  const draw = (c, st) => {
    // the country he is in carries its flag all the time, selected or not
    if (st === 'here'){
      if (!flagFill(c)){
        pathFor(c);
        tctx.fillStyle = COL.landed.fill; tctx.fill('evenodd');
      }
      pathFor(c);
      tctx.strokeStyle = COL.landed.line; tctx.lineWidth = 2.6; tctx.stroke();
      return;
    }
    if (st === 'landed'){
      pathFor(c);
      tctx.fillStyle = COL.landed.fill; tctx.fill('evenodd');
      tctx.strokeStyle = COL.landed.line; tctx.lineWidth = 2.4; tctx.stroke();
      return;
    }
    // the selected country carries its flag too, under a light veil so it still
    // reads as selected and the flag stays legible against the white fill
    if (st === 'sel' && hereC && c.id === hereC.id && flagFill(c)){
      tctx.fillStyle = 'rgba(255,255,255,0.15)';
      tctx.fill('evenodd');
      tctx.shadowColor = COL.sel.line; tctx.shadowBlur = 22;
      tctx.strokeStyle = COL.sel.line; tctx.lineWidth = 3; tctx.stroke();
      tctx.shadowBlur = 0;
      return;
    }
    pathFor(c);
    tctx.fillStyle = COL[st].fill;
    if (st === 'sel' || st === 'hover'){ tctx.shadowColor = COL[st].line; tctx.shadowBlur = st === 'sel' ? 22 : 18; }
    tctx.fill('evenodd');
    tctx.shadowBlur = 0;
    tctx.strokeStyle = COL[st].line; tctx.lineWidth = st === 'sel' ? 3 : st === 'hover' ? 2.6 : 1.6;
    tctx.stroke();
  };
  const buckets = {locked:[], avail:[], landed:[], here:[], sel:[], hover:[]};
  for (const c of C) buckets[stateOf(c)].push(c);
  if (hereC){
    // the country he is in is drawn from its own raw entry, because it may be
    // outside the destination list, and 'here' takes over from 'landed'
    for (const st of ['locked','avail','landed']) buckets[st] = buckets[st].filter(c => c.id !== hereC.id);
    const st = (hoverC && hereC.id === hoverC.id) ? 'hover' : (sel && sel.id === hereC.id) ? 'sel' : 'here';
    if (st === 'here') buckets.here.push(hereC);
    if (st === 'sel' && !buckets.sel.some(c => c.id === hereC.id)) buckets.sel.push(hereC);
  }
  for (const st of ['locked','avail','landed','here','sel','hover']) for (const c of buckets[st]) draw(c, st);
  if (startC && !(hereC && hereC.id === startC.id)){
    pathFor(startC);
    tctx.strokeStyle = COL.start.line; tctx.lineWidth = 3.4;
    tctx.setLineDash([7, 5]);
    tctx.stroke();
    tctx.setLineDash([]);
  }
  const cap = 34;
  tctx.fillStyle = TK.cap;
  tctx.fillRect(0, 0, W, cap); tctx.fillRect(0, H - cap, W, cap);
  tex.needsUpdate = true;
}

/* ---------- overlays: ring, arcs, pins ---------- */
const V = (lat, lon, r = R * 1.004) => toVec(lat, lon, r);
const lineMat = (color, opacity, w = 1) => new THREE.LineBasicMaterial({color, transparent:true, opacity, linewidth:w});

function clearOverlays(){
  flagSprites = [];
  while (overlays.children.length){
    const o = overlays.children.pop();
    o.geometry && o.geometry.dispose();
    o.material && o.material.dispose && o.material.dispose();
  }
}
function addRing(){
  const pts = [];
  for (let i = 0; i <= 160; i++){
    const p = destPoint(origin().lat, origin().lon, i / 160 * 360, S.reach);
    pts.push(V(p.lat, p.lon, R * 1.002));
  }
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  overlays.add(new THREE.Line(g, lineMat(0x9fe9ff, 0.12)));
}
function arcPoints(a, b, lift = 0.22, n = 72){
  const A = a.clone().normalize(), B = b.clone().normalize(), out = [];
  for (let i = 0; i <= n; i++){
    const t = i / n;
    const v = new THREE.Vector3().copy(A).lerp(B, t).normalize().multiplyScalar(R * (1 + lift * Math.sin(Math.PI * t)));
    out.push(v);
  }
  return out;
}
function addArc(aLat, aLon, bLat, bLon, color, opacity, lift){
  const g = new THREE.BufferGeometry().setFromPoints(arcPoints(V(aLat, aLon), V(bLat, bLon), lift));
  overlays.add(new THREE.Line(g, lineMat(color, opacity)));
}
let flightLine = null, flightGlow = null, flightEdge = null, routeMeshes = [];
function flightDest(){
  return sel || (S.active ? byId.get(S.active.id) : null);
}
function tubeMesh(points, radius, color, opacity, additive, over){
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, Math.max(12, points.length), radius, 8, false);
  const mat = new THREE.MeshBasicMaterial({color, transparent:true, opacity, depthWrite:false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthTest: !over});
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 9;
  return m;
}
function killObj(o){ if (!o) return; if (o.parent) o.parent.remove(o); o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }
/* The route is drawn over the globe so the journey always reads. The half that belongs
   behind the planet is faded to a hint instead of punching through it. */
function facingRuns(points){
  const cam = camera.position, runs = [];
  let cur = null, prevVis = null;
  const v = new THREE.Vector3();
  for (let i = 0; i < points.length; i++){
    const p = points[i];
    v.copy(p).applyMatrix4(world.matrixWorld);
    const vis = v.clone().normalize().dot(cam.clone().sub(v).normalize()) > -0.05;
    if (cur === null){ cur = { vis, pts: [p] }; }
    else if (vis !== prevVis){ cur.pts.push(p); runs.push(cur); cur = { vis, pts: [points[i - 1], p] }; }
    else cur.pts.push(p);
    prevVis = vis;
  }
  if (cur) runs.push(cur);
  return runs;
}
function buildRoute(all){
  routeMeshes.forEach(killObj); routeMeshes = [];
  const narrow = innerWidth < 900;
  for (const run of facingRuns(all)){
    if (run.pts.length < 2) continue;
    if (narrow){
      if (run.vis){
        const gl = tubeMesh(run.pts, 0.026, 0xffffff, 0.14, true, true);
        gl.renderOrder = 7; overlays.add(gl); routeMeshes.push(gl);
      }
      const line = tubeMesh(run.pts, 0.016, 0xffffff, run.vis ? 0.55 : 0.14, false, true);
      line.renderOrder = 8; overlays.add(line); routeMeshes.push(line);
      continue;
    }
    if (run.vis){
      const edge = tubeMesh(run.pts, 0.016, 0x061018, 0.55, false, true);
      edge.renderOrder = 7; overlays.add(edge); routeMeshes.push(edge);
      const core = tubeMesh(run.pts, 0.008, 0xffffff, 0.30, false, true);
      core.renderOrder = 8; overlays.add(core); routeMeshes.push(core);
    } else {
      const faint = tubeMesh(run.pts, 0.009, 0xffffff, 0.11, false, true);
      faint.renderOrder = 7; overlays.add(faint); routeMeshes.push(faint);
    }
  }
}
function updateFlightArc(frac){
  const d = flightDest();
  if (!d) return;
  const all = arcPoints(V(origin().lat, origin().lon), V(d.lat, d.lon), 0.26, 60);
  buildRoute(all);
  const n = Math.max(2, Math.round(all.length * Math.max(0.012, Math.min(1, frac))));
  const pts = all.slice(0, n);
  const seg = pts.length > 2 ? pts : [pts[0], pts[pts.length - 1]];
  killObj(flightLine); killObj(flightGlow); killObj(flightEdge);
  const narrow = innerWidth < 900;
  if (narrow){
    flightGlow = tubeMesh(seg, 0.046, 0xffffff, 0.20, true, true); flightGlow.renderOrder = 10; overlays.add(flightGlow);
    flightLine = tubeMesh(seg, 0.024, 0xffffff, 1.0,  true, true); flightLine.renderOrder = 11; overlays.add(flightLine);
  } else {
    flightEdge = tubeMesh(seg, 0.032, 0x061018, 0.62, false, true); flightEdge.renderOrder = 9;  overlays.add(flightEdge);
    flightGlow = tubeMesh(seg, 0.050, 0xffffff, 0.22, true,  true); flightGlow.renderOrder = 10; overlays.add(flightGlow);
    flightLine = tubeMesh(seg, 0.020, 0xffffff, 1.0,  true,  true); flightLine.renderOrder = 11; overlays.add(flightLine);
  }
}
/* ---------- the plane: rides the arc from home to destination ---------- */
let planeSprite = null, planePath = null;
function makePlaneTexture(){
  const S2 = 160, cv = document.createElement('canvas');
  cv.width = cv.height = S2;
  const g = cv.getContext('2d');
  g.translate(S2 / 2, S2 / 2);
  /* wings and tail in the accent colour, body solid white: reads against the ocean
     and against a bright country fill alike */
  g.fillStyle = '#0a84ff';
  g.beginPath(); g.moveTo(-4, -6); g.lineTo(-30, 30); g.lineTo(-6, 30); g.lineTo(14, -6); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-4, 6);  g.lineTo(-30, -30); g.lineTo(-6, -30); g.lineTo(14, 6); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-24, 0); g.lineTo(-42, 13); g.lineTo(-42, -13); g.closePath(); g.fill();
  g.shadowColor = 'rgba(255,255,255,.85)'; g.shadowBlur = 7;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(52, 0); g.lineTo(-16, 12); g.lineTo(-30, 12); g.lineTo(-18, 0);
  g.lineTo(-30, -12); g.lineTo(-16, -12); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function ensurePlane(){
  if (planeSprite) return planeSprite;
  planeSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makePlaneTexture(), transparent: true, depthTest: false, depthWrite: false, opacity: 1
  }));
  const big = innerWidth < 900 ? 0.215 : 0.17;
  planeSprite.scale.set(big, big, 1);
  planeSprite.renderOrder = 12;
  planeSprite.visible = false;
  overlays.add(planeSprite);
  return planeSprite;
}
let planePathFor = null;
function buildPlanePath(){
  const d = flightDest();
  planePath = d ? arcPoints(V(origin().lat, origin().lon), V(d.lat, d.lon), 0.2, 120) : null;
  planePathFor = d ? d.id : null;
  if (planeSprite) planeSprite.visible = false;
}
function updatePlane(){
  const sp = ensurePlane();
  const d = flightDest();
  if (!S.active || !d){ sp.visible = false; return; }
  if (!planePath || planePathFor !== d.id) buildPlanePath();
  if (!planePath){ sp.visible = false; return; }
  const frac = Math.max(0, Math.min(1, elapsed() / S.active.target));
  const n = planePath.length - 1;
  const i = Math.round(frac * n);
  const p = planePath[i];
  sp.visible = true;
  sp.position.copy(p).multiplyScalar(1.012);
  const a = planePath[Math.max(0, i - 1)].clone().applyMatrix4(world.matrixWorld).project(camera);
  const b = planePath[Math.min(n, i + 1)].clone().applyMatrix4(world.matrixWorld).project(camera);
  sp.material.rotation = Math.atan2(b.y - a.y, b.x - a.x);
  sp.material.opacity = frac > 0.995 ? 0 : 1;
}
let flagSprites = [];
/* the badge keeps a constant size on screen, so the current country's flag reads
   the same whether the globe is zoomed out to the whole world or zoomed in */
function sizeFlagBadge(){
  if (!flagSprites.length) return;
  const h = canvas.clientHeight || window.innerHeight;
  const pxPerWorld = (h / 2) / Math.tan(camera.fov * RAD / 2) / Math.max(0.3, camera.position.z - 1);
  const w = 26 / pxPerWorld;
  for (const sp of flagSprites){ if (sp.parent) sp.scale.set(w, w * 0.63, 1); }
}
function addFlagBadge(c){
  const t = new THREE.TextureLoader().load(`https://flagcdn.com/w160/${c.c2.toLowerCase()}.png`);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:t, transparent:true, depthWrite:false}));
  sp.position.copy(V(c.lat, c.lon, R * 1.02));
  sp.scale.set(0.062, 0.039, 1);
  overlays.add(sp); flagSprites.push(sp);
}
function addPin(lat, lon, color, size = 0.011){
  const m = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8),
    new THREE.MeshBasicMaterial({color}));
  m.position.copy(V(lat, lon, R * 1.006));
  overlays.add(m);
}
function buildOverlays(){
  if (!overlays) return;
  clearOverlays();
  addRing();
  const landed = Object.keys(S.landed);
  const recent = landed.slice(-14);
  for (const id of recent){
    const c = byId.get(id); if (!c) continue;
    addArc(origin().lat, origin().lon, c.lat, c.lon, 0xffb547, 0.30, 0.16);
    addPin(c.lat, c.lon, 0xffb547);
  }
  addPin(origin().lat, origin().lon, 0x54e08a, 0.014);
  flightLine = null; flightGlow = null; flightEdge = null; routeMeshes = []; planeSprite = null;
  /* a flag on every country he has finished and on the one he is in now, so the
     globe and the passport tell the same story. Two badges closer than ~330 km
     would pile on top of each other, so the first placed wins and the other is
     skipped instead of drawn as a smear. */
  const flagged = [];
  if (hereC) flagged.push(hereC);
  for (const id of Object.keys(S.landed)){ const c = byId.get(id); if (c && !(hereC && c.id === hereC.id)) flagged.push(c); }
  const placed = [];
  for (const c of flagged){
    if (placed.some(p => gc(p, c) < 330)) continue;
    placed.push(c); addFlagBadge(c);
  }
  if (sel){
    addPin(sel.lat, sel.lon, 0x9df6ff, 0.012);
    updateFlightArc(S.active ? Math.min(1, elapsed() / S.active.target) : 0);
    buildPlanePath();
  }
}

/* ============ interaction ============ */
let ry = 0, rx = 0, vy = 0, vx = 0, dragging = false, moved = 0, downT = 0;
let pointers = new Map(), pinchStart = 0, zoomStart = 0, gestureMulti = false;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function faceHome(){
  const v = toVec(origin().lat, origin().lon);
  ry = -Math.atan2(v.x, v.z);
  rx = Math.atan2(v.y, v.z);
  vy = vx = 0;
}
const ndc = (e) => {
  const r = canvas.getBoundingClientRect();
  return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
};
let ray = null;   /* built with the globe, not before it */
function latLonAt(e){
  ray.setFromCamera(ndc(e), camera);
  const hit = ray.intersectObject(sphere, false)[0];
  if (!hit) return null;
  const local = sphere.worldToLocal(hit.point.clone());
  return toLatLon(local);
}
/* what the finger is about to pick: nearest shape, small countries favoured.
   Tolerance is in km and grows as the globe is zoomed out, because a finger is
   a fixed number of pixels and a pixel is more km when the globe is small. */
/* a finger is a fixed number of pixels, so the tolerance is measured in pixels
   and converted to km at the current zoom: ~22px of finger slop, 120km floor,
   900km ceiling (the ceiling matters only when zoomed right out) */
function pickRadiusKm(){
  const h = canvas.clientHeight || window.innerHeight;
  const pxPerDeg = (h / 2) / Math.tan(camera.fov * RAD / 2) / Math.max(0.3, camera.position.z - 1) * RAD;
  return clamp(22 * 110.57 / Math.max(0.2, pxPerDeg), 120, 900);
}
function pick(e){
  const p = latLonAt(e);
  if (!p) return null;
  const {lat, lon} = p;
  const tol = pickRadiusKm();
  const padLat = tol / 110.57 + 2;
  let best = null, bestScore = Infinity;
  for (const c of C){
    const b = c.bbox;
    if (lat < b.y0 - padLat || lat > b.y1 + padLat) continue;
    const padLon = padLat / Math.max(0.2, Math.cos(lat * RAD));
    const gap = (lon < b.x0 || lon > b.x1) ? Math.min(Math.abs(wrapLon(lon - b.x0)), Math.abs(wrapLon(lon - b.x1))) : 0;
    if (gap > padLon) continue;
    const score = shapeDistKm(c, lon, lat) - c.bonus;
    if (score < bestScore){ bestScore = score; best = c; }
  }
  return bestScore <= tol ? best : null;
}
const setHover = c => {
  if ((hoverC && hoverC.id) === (c && c.id)) return;
  hoverC = c; drawEarth();
};
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if (pointers.size === 1){
    dragging = true; moved = 0; downT = Date.now(); vy = vx = 0; gestureMulti = false;
    setHover(pick(e));                       // show what this press would pick
  }
  if (pointers.size === 2){
    gestureMulti = true; setHover(null);      // a second finger means pinch, not tap
    const [a,b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x-b.x, a.y-b.y); zoomStart = camera.position.z;
  }
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if (pointers.size === 2 && pinchStart){
    const [a,b] = [...pointers.values()];
    const d = Math.hypot(a.x-b.x, a.y-b.y);
    camera.position.z = clamp(zoomStart * (pinchStart / Math.max(20, d)), baseZ*0.55, baseZ*1.8);
    return;
  }
  if (pointers.size > 1){ gestureMulti = true; return; }
  if (!dragging) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  moved += Math.abs(dx) + Math.abs(dy);
  if (moved > 12 && hoverC) setHover(null);   // it is a drag now, not a tap
  ry += dx * 0.0055; rx = clamp(rx + dy * 0.0055, -1.15, 1.15);
  vy = dx * 0.0016; vx = dy * 0.0016;
});
canvas.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStart = 0;
  if (dragging && pointers.size === 0){
    dragging = false;
    // a tap: one finger the whole way, barely moved, and not a slow hold
    const tap = !gestureMulti && moved < 12 && Date.now() - downT < 700;
    setHover(null);
    if (tap){
      const c = pick(e);
      if (c){ sel = c; render(); }
    }
  }
});
canvas.addEventListener('pointercancel', () => {
  pointers.clear(); dragging = false; pinchStart = 0; setHover(null);
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  camera.position.z = clamp(camera.position.z * Math.exp(e.deltaY * 0.0016), baseZ*0.55, baseZ*1.8);
}, {passive:false});

/* ============ render loop ============ */
let lastT = 0;
function animate(t){
  if (!renderer) return;
  requestAnimationFrame(animate);
  const dt = Math.min(64, t - lastT || 16); lastT = t;
  if (!dragging){
    ry += vy * (dt / 16); rx = clamp(rx + vx * (dt / 16), -1.15, 1.15);
    vy *= 0.93; vx *= 0.93;
    if (Math.abs(vy) < 0.00015) vy = 0;
    if (Math.abs(vx) < 0.00015) vx = 0;
    if (!S.active && !vy && !vx) ry += 0.00045 * (dt / 16);
  }
  world.rotation.set(rx, ry, 0);
  sizeFlagBadge();
  updatePlane();
  renderer.render(scene, camera);
  tickTimer();
}
let baseZ = 6;
function resize(){
  if (!renderer) return;
  // the canvas can be narrower than the window on desktop (globe left, chrome right),
  // so size the buffer from the canvas itself, not the window
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = 38;
  camera.updateProjectionMatrix();
  const wide = window.matchMedia('(min-width:900px)').matches;
  const flying = !!S.active;
  /* a phone on its side lays the card beside the globe, so the globe keeps the full height */
  const short = h <= 560 && w > h;
  /* the card is measured, not estimated: the globe has to fit above it in full,
     whatever the card actually holds while a flight is running */
  const realPanel = (!wide && !short && panel && panel.offsetHeight) ? panel.offsetHeight : 0;
  const panelH = (wide || short) ? 0 : Math.min(h * 0.62, Math.max(realPanel, flying ? h * 0.30 : 0) || 300);
  const headH = (wide || short) ? 0 : 54;
  const cw = w;
  /* the halo is a shell 1.22x the globe's radius: the globe is sized so that
     shell still fits the band it is centred in, so the halo never clips */
  const HALO = 1.22;
  const bandTop = headH, bandBot = h - panelH, bandH = Math.max(120, bandBot - bandTop);
  /* a tall narrow screen has the air to fill: let the globe take more of the band there */
  /* on a wide screen the card is beside the globe, so the globe is sized to the
     room left over, with air around it, instead of filling the window */
  const D = wide
    ? Math.min(cw * 0.86, (h - 96) * 0.78) / HALO
    : Math.min(cw * 0.97, bandH * (h > w ? 1.0 : 0.94)) / HALO;
  const half = camera.fov * Math.PI / 360;
  const tanA = (D / 2) / (h / 2) * Math.tan(half);
  baseZ = 1 / Math.sin(Math.atan(tanA));
  camera.position.z = baseZ;
  const rHalo = D * HALO / 2;
  const wantY = wide ? h * 0.5 : bandTop + bandH * 0.58;
  const centerY = Math.min(Math.max(wantY, rHalo + 2), Math.max(rHalo + 2, h - rHalo - 2));
  const offsetPx = h / 2 - centerY;
  world.position.y = offsetPx * (2 * Math.tan(half) * baseZ) / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

/* ============ UI ============ */
const $ = id => document.getElementById(id);
const panel = $('panel'), chipsEl = $('chips'), hintEl = $('hint'), toastEl = $('toast');
let toastT = null;
function toast(msg){
  toastEl.textContent = msg; toastEl.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 2600);
}
const availCount = () => C.filter(c => !S.landed[c.id] && c.dist <= S.reach).length;
/* minutes studied today, the number the streak is built from */
const todayMs = () => { const k = dayKey(); return (S.sessions || []).filter(x => dayKey(new Date(x.t)) === k).reduce((t, x) => t + x.ms, 0); };
const progressStrip = () => {
  const st = streakInfo();
  const hrs = totalMs() / 3600000;
  const mins = Math.round(todayMs() / 60000);
  return `<div class="strip">
    <div><b>${fmtNum(S.reach)}</b><span>${startIsChosen() ? 'from ' + S.start.label : 'km reach'}</span></div>
    <div><b>${hrs >= 10 ? Math.round(hrs) : hrs.toFixed(1)}</b><span>hours</span></div>
    <div data-act="goalcycle" role="button" aria-label="Daily goal"><b>${S.goal ? mins + '/' + S.goal : mins}</b><span>${S.goal ? 'of ' + S.goal + ' min' : 'min today'}</span></div>
    <div><b>${st.days}</b><span>day streak</span></div>
  </div>
  <div class="stripnote">${availCount()} countries in reach · ${landedCount()} landed</div>`;
};
const landedCount = () => Object.keys(S.landed).length;

function renderChips(){ chipsEl.innerHTML = ''; }
/* the subject row scrolls sideways; a soft fade on the right edge shows there is more,
   and it disappears once the last chip is fully in view */
function wireSubjFade(){
  const sb = document.querySelector('.subjbar');
  if (!sb) return;
  const upd = () => {
    const noScroll = sb.scrollWidth <= sb.clientWidth + 1;
    const atStart = sb.scrollLeft <= 2;
    const atEnd = sb.scrollLeft + sb.clientWidth >= sb.scrollWidth - 2;
    sb.classList.toggle('nofade', noScroll);
    sb.classList.toggle('at-end', !noScroll && atEnd);
    sb.classList.toggle('mid', !noScroll && !atStart && !atEnd);
  };
  sb.addEventListener('scroll', upd, {passive:true});
  requestAnimationFrame(upd);
  setTimeout(upd, 60);
}
function render(){
  resize();
  renderChips();
  renderPanel();
  renderBoard();
  paintFocusLock();
  syncPlayerChrome();
  if (sel) ensureFlag(sel);   // start the flag before the texture is drawn
  wireSubjFade();
  drawEarth();
  buildOverlays();
  if (window.trHTML) window.trHTML(document.body);
}
function dailyGet(){
  const today = dayKey();
  if (S.daily && S.daily.date === today && byId.has(S.daily.id)) return byId.get(S.daily.id);
  const pool = C.filter(c => !S.landed[c.id] && c.dist <= S.reach);
  if (!pool.length) return null;
  let h = 7; for (const ch of today) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const c = pool[h % pool.length];
  S.daily = {date: today, id: c.id, state: 'open'};
  save();
  return c;
}
function renderPanel(){
  const a = S.active;
  if (panel) panel.classList.toggle('flightpanel', !!a);
  document.body.classList.toggle('inflight', !!a);
  if (a){
    const c = byId.get(a.id);
    if (!c){
      /* the country table loads behind the first screen: an id it cannot look
         up yet is not a bad id, and a flight that survives a reload must not be
         thrown away because the map was a moment late */
      if (!C.length) return;
      S.active = null; save(); return renderPanel();
    }
    const paused = !a.running;
    /* While the timer runs the globe owns the top of the screen: the card is
       the clock and its two buttons, and everything else waits behind Details. */
    panel.innerHTML = `<div class="card flight">
      <div class="dest">${flagHTML(c,'lg')}<div><div class="nm">${c.en}</div>
        <div class="meta">${c.sub} · ${fmtNum(c.dist)} km</div></div></div>
      <div class="state" style="margin-top:2px"><span class="dot ${paused?'amber':'green'}"></span>
        ${paused ? 'Paused' : 'In flight'}${a.exam ? ' · exam mode' : ''}${S.focusMode ? ' · focus' : ''}</div>
      <div class="timer" id="timer">${fmtClock(a.target - elapsed())}</div>
      <div class="bar"><i id="prog" style="width:${Math.min(100, elapsed()/a.target*100).toFixed(1)}%"></i></div>
      <div class="sub" style="margin-bottom:2px">Landing at ${clock12(new Date(Date.now() + (a.target - elapsed())))}</div>
      <div class="sub" id="left">${paused ? 'Resume to land' : fmtDur(Math.ceil((a.target-elapsed())/60000)) + ' left'}</div>
      ${a.exam
        ? `<div class="row" style="margin-top:12px">
        <button class="btn ghost grow" data-act="abort">Give up this flight</button></div>`
        : `<div class="row" style="margin-top:12px">
        <button class="btn ${paused?'primary':'ghost'} grow" data-act="${paused?'resume':'pause'}">
          ${paused ? 'Resume flight' : 'Pause'}</button>
        <button class="btn ghost" data-act="abort">End</button></div>`}
      <button class="ftoggle" data-act="ftoggle" aria-expanded="${S.flightOpen ? 'true' : 'false'}">
        <span>${S.flightOpen ? 'Hide' : 'Details'}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${S.flightOpen ? 180 : 0}deg)">
          <path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="fdetails${S.flightOpen ? ' open' : ''}">
        ${(c.f && c.f.length && !(S.flightSong && NOW)) ? `<div class="factcard" id="factcard" data-act="countryinfo" role="button" aria-label="About ${c.en}"><span class="fc-dot"></span><span class="fc-txt">${c.f[0]}</span><span class="fc-more">›</span></div>` : ''}
        ${a.exam ? `<div class="notice warn">Exam mode: this flight cannot be paused, and if you leave the page for more than five minutes it is lost. The app cannot stop you switching apps or closing the tab — it only refuses to credit a flight you leave.</div>` : ''}
        ${(a.exam || (S.flightSong && NOW)) ? '' : `<div class="notice">The screen is kept awake where the browser allows it. If you leave the page, the clock keeps the true time and picks up where it should.</div>`}
        <div class="examrow"><div class="grow"><div class="nm">Focus mode</div>
          <div class="meta">${S.focusMode ? 'On — the app keeps you on this flight until you stop it.' : 'Off — you can move around while the timer runs.'}</div></div>
          <button class="switch ${S.focusMode?'on':''}" data-act="focus" aria-label="Focus mode"><i></i></button></div>
        <div class="examrow"><div class="grow"><div class="nm">Song with the timer</div>
          <div class="meta">${S.flightSong ? (NOW ? 'On — the player floats over the page.' : 'On — add a track in Listen and it shows here.') : 'Off — the timer alone.'}</div></div>
          <button class="switch ${S.flightSong?'on':''}" data-act="flightsong" aria-label="Song with the timer"><i></i></button></div>
      </div>
    </div>`;
    hintEl.style.opacity = 0;
    return;
  }
  if (sel){
    const c = sel;
    const isLanded = !!S.landed[c.id];
    const reachable = c.dist <= S.reach;
    const part = S.partial[c.id] || 0;
    panel.innerHTML = `<div class="card">
      <div class="dest">${flagHTML(c,'lg')}<div class="grow"><div class="nm">${c.en}</div>
        <div class="meta">${c.sub} · ${fmtNum(c.dist)} km from ${origin().label}</div></div>
        ${(S.start && S.start.id === c.id) ? `<span class="sharelink" style="color:#34c759">Start</span>`
          : `<button class="sharelink" data-act="setstart">Start here</button>`}
        ${!isLanded && reachable ? `<button class="sharelink" data-act="shareflight">Share</button>` : ''}</div>
      ${(c.f && c.f.length) ? `<div class="factcard" data-act="countryinfo" role="button" aria-label="About ${c.en}"><span class="fc-dot"></span><span class="fc-txt">${c.f[0]}</span><span class="fc-more">›</span></div>` : ''}
      <div class="timer small">${fmtDur(c.mins)}</div>
      ${!isLanded && reachable ? `<div class="sub" style="margin-top:2px">Start now, land at ${clock12(new Date(Date.now() + c.mins*60000))}</div>` : ''}
      ${part > 0 && !isLanded ? `<div class="bar"><i style="width:${Math.min(100, part/(c.mins*60000)*100).toFixed(1)}%"></i></div>` : ''}
      <div class="sub">${isLanded ? 'Already in your passport' : reachable ? 'Study time for this flight' : 'Beyond your reach'}</div>
      ${!isLanded && reachable ? `<div class="subjbar">${SUBJECTS.map(x => `<button class="subj ${S.subject===x?'on':''}" style="--c:${subjColor(x)}" data-act="sub" data-sub="${x}">${x}</button>`).join('')}</div>
      ${crewList().length > 1 ? `<div class="whofly"><span class="wf-label">Flying as</span>
        ${crewList().map(m => `<button class="wfchip ${crewActive().id === m.id ? 'on' : ''}" data-act="crewset" data-id="${m.id}"
          style="--c:${m.color}">${m.name}</button>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:14px">
        ${isLanded
          ? `<button class="btn ghost grow" data-act="close">Pick another country</button>`
          : reachable
            ? `<button class="btn primary grow" data-act="start">Start flight</button><button class="btn ghost" data-act="close">✕</button>`
            : `<button class="btn ghost grow" data-act="close">Locked — extend your reach</button>`}
      </div>` : ''}
      ${!isLanded && reachable ? `<div class="examrow"><div class="grow"><div class="nm">Exam mode</div>
        <div class="meta">No pausing. Leaving the page loses the flight.</div></div>
        <button class="switch ${S.exam?'on':''}" data-act="exam" aria-label="Exam mode"><i></i></button></div>` : ''}
      ${!isLanded && reachable ? `<div class="examrow"><div class="grow"><div class="nm">Focus mode</div>
        <div class="meta">${S.focusMode ? 'On — the app holds you in this flight until you stop it.' : 'Off — the timer keeps running while you move around.'}</div></div>
        <button class="switch ${S.focusMode?'on':''}" data-act="focus" aria-label="Focus mode"><i></i></button></div>` : ''}
      <div class="formula">Flight time = great-circle distance ÷ 850 km/h + 30 min for taxi, climb and descent</div>
    </div>`;
    hintEl.style.opacity = 0;
    return;
  }
  const d = dailyGet();
  /* ?calm=1 renders the decluttered home for review: the numbers as one tight
     strip, the Daily challenge as the only primary action, no instructions and
     no formula (the formula still sits on the country card) */
  /* the decluttered home he approved: the numbers as one tight strip, the Daily
     challenge as the only primary action, no instructions and no formula (the
     formula lives on the country card, where the flight time is decided) */
  panel.innerHTML = `<div class="card calm">
    ${progressStrip()}
    <div class="row" style="margin-top:10px">
      ${d ? `<button class="btn sunset block" data-act="daily">Daily challenge · ${d.en} · ${fmtDur(d.mins)}</button>`
          : `<button class="btn sunset block" data-act="list">Pick today's country</button>`}
    </div>
    <div class="row" style="margin-top:2px;justify-content:center">
      <button class="quietlink" data-act="list">All countries</button>
    </div>
  </div>`;
  hintEl.style.opacity = 0;
}

/* ============ timer ============ */
function elapsed(){
  const a = S.active; if (!a) return 0;
  return (a.base || 0) + (a.running ? Date.now() - a.startedAt : 0);
}
let lastTick = 0, lastArc = 0, factIdx = 0, factTimer = null;
function startFacts(c){
  clearInterval(factTimer); factIdx = 0;
  const facts = (c && c.f) ? c.f.slice() : [];
  if (facts.length < 2) return;
  factTimer = setInterval(() => {
    const el = document.getElementById('factcard');
    if (!el || !S.active){ clearInterval(factTimer); return; }
    factIdx = (factIdx + 1) % facts.length;
    const t = el.querySelector('.fc-txt'); if (!t) return;
    el.classList.add('fade');
    setTimeout(() => { t.textContent = facts[factIdx]; el.classList.remove('fade'); }, 240);
  }, 11000);
}
function tickTimer(){
  const a = S.active; if (!a) return;
  const now = performance.now();
  if (now - lastTick < 200) return;
  lastTick = now;
  if (a.exam && Date.now() - (a.hb || 0) > 4000){ a.hb = Date.now(); save(); }
  const e = elapsed();
  if (e >= a.target) return land();
  const t = document.getElementById('timer');
  const p = document.getElementById('prog');
  const l = document.getElementById('left');
  if (t) t.textContent = fmtClock(a.target - e);
  if (p) p.style.width = Math.min(100, e / a.target * 100).toFixed(1) + '%';
  if (l && a.running) l.textContent = fmtDur(Math.ceil((a.target - e) / 60000)) + ' left';
  focusTick();
  if (now - lastArc > 1500){ lastArc = now; updateFlightArc(Math.min(1, e / a.target)); }
}

/* ============ flight ============ */
function beginFlight(id){
  const c = byId.get(id); if (!c) return;
  if (S.daily && S.daily.date === dayKey() && S.daily.state === 'lost' && S.daily.id === id){
    toast('Today\'s challenge is used — pick another country'); return;
  }
  if (S.daily && S.daily.id === id && S.daily.date === dayKey() && S.daily.state === 'open') S.daily.state = 'started';
  VIEW = 'globe';
  sel = c;
  S.active = {id, startedAt: Date.now(), base: S.partial[id] || 0, running: true, target: c.mins * 60000,
              sub: S.subject || 'General', exam: !!S.exam, hb: Date.now(), mid: crewActive().id};
  S.exam = false;   /* exam mode is per flight: a later flight must not start unpausable by surprise */
  askNotify();
  save(); requestFreeze(); render(); startFacts(c);
  if (S.focusMode) focusEnter();
}
function pauseFlight(){
  const a = S.active; if (!a || !a.running) return;
  commit(a); a.running = false; save(); renderPanel();
}
function commit(a){
  const e = elapsed();
  const delta = Math.max(0, e - (a.base || 0));
  if (delta > 500){
    S.partial[a.id] = (S.partial[a.id] || 0) + delta;
    S.sessions.push({t: Date.now(), ms: delta, id: a.id, sub: a.sub || 'General', mid: a.mid || 'me'});
    a.base = S.partial[a.id]; a.startedAt = Date.now();
  }
  return delta;
}
function resumeFlight(){
  const a = S.active; if (!a || a.running) return;
  a.startedAt = Date.now(); a.running = true; save(); renderPanel();
}
function abortFlight(){
  const a = S.active; if (!a) return;
  if (S.daily && S.daily.id === a.id && S.daily.date === dayKey()) S.daily.state = 'lost';
  clearInterval(factTimer);
  focusExit();
  if (a.exam){
    S.active = null; save(); releaseFreeze(); render();
    toast('Exam flight given up — nothing credited'); return;
  }
  commit(a);
  S.active = null; save(); releaseFreeze(); render(); toast('Flight ended — progress saved');
}
function land(){
  const a = S.active; if (!a) return;
  const c = byId.get(a.id);
  commit(a);
  S.active = null;
  if (c){
    S.landed[c.id] = {at: Date.now(), mins: c.mins, km: c.dist, sub: a.sub || 'General', mid: a.mid || 'me'};
    delete S.partial[c.id];
    S.reach += STEP; S.flights++;
    if (S.daily && S.daily.id === c.id && S.daily.date === dayKey()){ S.streak++; S.daily.state = 'done'; }
    sel = c;
    S.here = {id: c.id, at: Date.now()};
    hereC = computeHere();
  }
  focusExit();
  save(); releaseFreeze(); render();
  if (c){
    SESSION_CARD = {id: c.id, en: c.en, mins: c.mins, streak: S.streak || 0, at: Date.now()};
    notify('You landed in ' + c.en, fmtDur(c.mins) + ' studied. Reach is now ' + fmtNum(S.reach) + ' km.'); showArrival(c);
  }
  if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
}

/* ============ notifications ============ */
async function askNotify(){
  try{
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const p = await Notification.requestPermission();
    return p === 'granted';
  }catch(e){ return false; }
}
function notify(title, body){
  try{ if ('Notification' in window && Notification.permission === 'granted') new Notification(title, {body, tag:'rehla'}); }catch(e){}
}

/* ============ achievements ============ */
function achievements(){
  const out = [];
  const ids = Object.keys(S.landed);
  if (!ids.length) return out;
  let longest = null, most = null;
  for (const id of ids){
    const c = byId.get(id); if (!c) continue;
    const l = S.landed[id];
    if (!longest || l.mins > longest.mins) longest = {c, mins: l.mins};
    const spent = (S.sessions || []).filter(x => x.id === id).reduce((a, x) => a + x.ms, 0);
    const total = spent + (S.partial[id] || 0);
    if (!most || total > most.ms) most = {c, ms: total};
  }
  if (longest) out.push({t:'Longest flight', v:`${longest.c.en} · ${fmtDur(longest.mins)}`});
  if (most && most.ms > 0) out.push({t:'Most studied', v:`${most.c.en} · ${(most.ms/3600000).toFixed(1)} h`});
  out.push({t:'Countries landed', v:String(ids.length)});
  if (S.streak > 0) out.push({t:'Best streak', v:`${Math.max(S.streak, S.bestStreak || 0)} days`});
  const regs = {};
  for (const c of C){ const r = regs[c.reg] = regs[c.reg] || {t:0,d:0}; r.t++; if (S.landed[c.id]) r.d++; }
  const done = Object.entries(regs).filter(([k,v]) => v.d === v.t).map(([k]) => k);
  if (done.length) out.push({t:'Continent cleared', v:done.join(', ')});
  return out;
}

/* ============ freeze (honest) ============ */
let wakeLock = null;
async function requestFreeze(){
  /* fullscreen belongs to focus mode alone; a flight only keeps the screen awake */
  try{
    if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
  }catch(e){}
}
function releaseFreeze(){
  try{ wakeLock && wakeLock.release(); }catch(e){}
  wakeLock = null;
}
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible'){
    if (S.active && S.active.running){ try{ wakeLock = await navigator.wakeLock.request('screen'); }catch(e){} }
  } else if (S.active && S.active.running){
    leftDuringFlight = true;
    const a = S.active, c = byId.get(a.id);
    if (c){
      const left = Math.max(0, a.target - elapsed());
      notify('Still flying to ' + c.en, fmtDur(Math.ceil(left/60000)) + ' left. The clock keeps running.');
    }
  }
});
let leftDuringFlight = false;
window.addEventListener('beforeunload', e => {
  if (S.active && S.active.running){ e.preventDefault(); e.returnValue = ''; }
});
/* focus mode: a running flight keeps him in the app, and the back gesture is
   caught by the same lock rather than dropping him somewhere unexpected */
window.addEventListener('popstate', () => { if (focusLocked()) toast('Focus mode — stop the flight to leave'); });

/* ============ sheets ============ */
const sheet = $('sheet'), sheetTitle = $('sheetTitle'), sheetContent = $('sheetContent');
/* The player is shown wherever the person is looking: the Listen screen, or the
   flight screen when he has asked for the song there. Anywhere else it is not
   playing at all, because YouTube's terms do not allow a hidden player. */
/* One real player, two sizes. In Listen it is the full card; anywhere else,
   while something is playing, it shrinks into the corner. The element is never
   moved in the DOM or reloaded, so the video keeps playing as it changes size. */
function playerMode(){
  if (!NOW || NOW.kind === 'audio') return 'off';
  if (document.body.classList.contains('gated')) return 'off';
  const inListen = sheet.classList.contains('open') && sheet.dataset.kind === 'listen';
  if (inListen) return 'full';
  /* the bar is the player's home outside Listen: it stays while a video is
     loaded, so a pause (iOS pauses the frame when the sheet closes) never makes
     it vanish. Nothing loaded means no bar at all. */
  return 'mini';
}
function playerShouldShow(){ return playerMode() !== 'off'; }
function syncPlayerChrome(){
  const box = document.getElementById('bgPlayer');
  if (!box) return;
  const on = playerShouldShow();
  /* the artwork holds the same slot until the video is actually playing */
  const poster = document.getElementById('playerPoster');
  if (poster){
    const wantPoster = !!(NOW && NOW.kind !== 'audio' && !(PLAY.playing && PLAY.ready) &&
      (sheet.classList.contains('open') ? sheet.dataset.kind === 'listen'
        : true));
    if (wantPoster){
      const art = NOW.art || (NOW.kind === 'playlist' ? '' : `https://i.ytimg.com/vi/${NOW.id}/hqdefault.jpg`);
      poster.style.backgroundImage = art ? `url("${art}")` : 'none';
      poster.hidden = false;
    } else if (!poster.hidden){ poster.hidden = true; poster.style.backgroundImage = 'none'; }
    document.body.classList.toggle('posteron', wantPoster);
  }
  /* only a hidden YouTube or Spotify player has to stop; his own audio is meant
     to keep playing when the screen changes */
  if (!on && PLAY.playing && NOW && NOW.kind !== 'audio'){
    try{ playerCmd('pauseVideo'); }catch(e){}
    PLAY.playing = false;
  }
  const mode = playerMode();
  box.classList.toggle('on', on);
  box.classList.toggle('full', mode === 'full');
  box.classList.toggle('mini', mode === 'mini');
  const bt0 = document.getElementById('bgTitle'), bs0 = document.getElementById('bgSub');
  if (bt0) bt0.textContent = NOW ? String(NOW.title || NOW.id || '') : '';
  if (bs0) bs0.textContent = !NOW ? '' : (NOW.kind === 'playlist' ? 'YouTube playlist' : 'YouTube video');
  const yb0 = document.querySelector('.bgyt'); if (yb0) yb0.classList.toggle('on', !!PLAY.yt);
  /* Listen: the player keeps the slot the stylesheet gives it above the list.
     The list's own box starts under the card (a margin, not padding), so no row
     ever slides behind the video and nothing here has to be measured. */
  applyPlayerGeom();
  document.body.classList.toggle('playeron', mode === 'full');
  document.body.classList.toggle('baron', mode === 'mini');
  box.setAttribute('aria-hidden', on ? 'false' : 'true');
}
/* the small player: he decides where it sits and how big it is, and the choice
   survives a reload. A square card, so one number is the size. */
const PLAYER_MIN = 108, PLAYER_MAX = 360, PLAYER_PAD = 8;
function playerGeom(){
  const g = S.playerPos;
  if (!g) return null;
  const w = Math.max(PLAYER_MIN, Math.min(PLAYER_MAX, Math.min(Number(g.w) || 150, window.innerWidth - 16)));
  const vw = window.innerWidth, vh = window.innerHeight;
  return { w,
    x: Math.max(PLAYER_PAD, Math.min(Math.max(PLAYER_PAD, vw - w - PLAYER_PAD), Number(g.x) || 0)),
    y: Math.max(PLAYER_PAD, Math.min(Math.max(PLAYER_PAD, vh - w - PLAYER_PAD), Number(g.y) || 0)) };
}
function applyPlayerGeom(){
  const box = document.getElementById('bgPlayer');
  if (!box) return;
  const g = box.classList.contains('mini') ? playerGeom() : null;
  if (!g){
    box.classList.remove('moved');
    box.style.left = box.style.top = box.style.right = box.style.bottom = box.style.width = box.style.height = '';
    return;
  }
  box.classList.add('moved');
  box.style.left = g.x + 'px'; box.style.top = g.y + 'px';
  box.style.right = 'auto'; box.style.bottom = 'auto';
  box.style.width = g.w + 'px'; box.style.height = g.w + 'px';
}
(function wirePlayerGeom(){
  const box = document.getElementById('bgPlayer');
  if (!box) return;
  let drag = null;
  box.addEventListener('pointerdown', e => {
    if (!box.classList.contains('mini')) return;
    const grip = e.target.closest('.bgdrag, .bgresize');
    if (!grip) return;
    const r = box.getBoundingClientRect();
    drag = { mode: grip.classList.contains('bgresize') ? 'size' : 'move',
             sx: e.clientX, sy: e.clientY, x: r.left, y: r.top, w: r.width };
    try{ box.setPointerCapture(e.pointerId); }catch(_){}
    box.classList.add('dragging');
    e.preventDefault(); e.stopPropagation();
  }, {passive:false});
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.mode === 'move'){
      S.playerPos = { x: drag.x + (e.clientX - drag.sx), y: drag.y + (e.clientY - drag.sy), w: drag.w };
    } else {
      S.playerPos = { x: drag.x, y: drag.y, w: drag.w + (e.clientX - drag.sx) };
    }
    applyPlayerGeom();
    e.preventDefault();
  }, {passive:false});
  const end = e => {
    if (!drag) return;
    drag = null; box.classList.remove('dragging');
    try{ box.releasePointerCapture(e.pointerId); }catch(_){}
    save();
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  window.addEventListener('resize', () => applyPlayerGeom());
})();
function closeSheet(){
  sheet.classList.remove('open');
  document.body.classList.remove('sheetopen');
  if (GROUP_UNSUB){ try{ GROUP_UNSUB(); }catch(e){} GROUP_UNSUB = null; }
  syncPlayerChrome();
}
let HAB_RETURN = false;
function openSheet(kind){
  if (kind === 'habit') HAB_RETURN = false;
  if (focusLocked()){ toast('Focus mode — stop the flight to leave'); return; }
  const prevKind = sheet.dataset.kind;
  if (kind === 'countries') sheetTitle.textContent = 'All countries';
  if (kind === 'passport')  sheetTitle.textContent = 'Passport';
  if (kind === 'progress')  sheetTitle.textContent = 'Progress';
  if (kind === 'journey')   sheetTitle.textContent = 'Journey';
  if (kind === 'profile')   sheetTitle.textContent = 'Profile';
  if (kind === 'week')      sheetTitle.textContent = 'This week';
  if (kind === 'crew')      sheetTitle.textContent = 'Crew';
  if (kind === 'nav')       sheetTitle.textContent = 'Rehla';
  if (kind === 'country')   sheetTitle.textContent = (sel && sel.en) || 'Country';
  if (kind === 'friend')    sheetTitle.textContent = (FRIEND && FRIEND.name) || 'Friend';
  if (kind === 'group')     sheetTitle.textContent = (GROUP && GROUP.name) || 'Work group';
  if (kind === 'account')   sheetTitle.textContent = 'Account';
  if (kind === 'boarding')  sheetTitle.textContent = 'Boarding';
  if (kind === 'listen')    sheetTitle.textContent = 'Listen';
  if (kind === 'share')     sheetTitle.textContent = SHARE_MODE === 'badge' ? 'Share your badge' : 'Share your journey';
  if (kind === 'habit')     sheetTitle.textContent = !HAB_EDIT || HAB_EDIT.mode === 'new' ? 'New habit'
    : HAB_EDIT.mode === 'edit' ? 'Edit habit' : HAB_EDIT.mode === 'delete' ? 'Delete habit' : (HAB_EDIT.name || 'Habit');
  if (kind === 'player')    sheetTitle.textContent = '';
  sheet.dataset.kind = kind;
  const doneBtn = document.getElementById('sheetDone');
  if (doneBtn){
    /* the player's way out is back to Listen, not out of everything */
    doneBtn.textContent = kind === 'player' ? 'Back' : 'Done';
    /* an empty data-act is not "no action": the click handler reads the attribute
       first, so leaving it on Done swallowed the tap. Give each sheet exactly one. */
    if (kind === 'player'){ doneBtn.dataset.act = 'playerback'; doneBtn.removeAttribute('data-close'); }
    else { doneBtn.removeAttribute('data-act'); doneBtn.dataset.close = '1'; }
  }
  syncPlayerChrome();
  const body = kind === 'boarding' ? boardingHTML()
    : kind === 'countries' ? listHTML()
    : kind === 'passport' ? passportHTML()
    : kind === 'progress' ? progressHTML()
    : kind === 'journey' ? journeyHTML()
    : kind === 'week' ? weekHTML()
    : kind === 'crew' ? crewHTML()
    : kind === 'profile' ? profileHTML()
    : kind === 'account' ? accountHTML()
    : kind === 'habit' ? habitEditHTML()
    : kind === 'share' ? shareHTML()
    : kind === 'player' ? playerHTML()
    : kind === 'listen' ? listenHTML()
    : kind === 'country' ? countryHTML() : kind === 'friend' ? friendHTML() : kind === 'group' ? groupHTML() : navHTML();
  /* every section is a page: a large title that scrolls away, and the bar
     title that takes its place once the page is scrolled */
  /* with a video loaded, Listen starts with the track itself, right under the card */
  const skipTitle = false; /* the player is pinned below the header, so the title stays */
  const keepScroll = (prevKind === kind) ? sheetContent.scrollTop : 0;
  sheetContent.innerHTML = (skipTitle ? '' : `<h1 class="ltitle">${sheetTitle.textContent}</h1>`) + body;
  if (window.trHTML) window.trHTML(sheetContent);
  if (kind === 'account') setTimeout(wireAccount, 0);
  if (kind === 'habit') setTimeout(wireHabit, 0);
  if (kind === 'share' && !SHARE_URL){
    buildShare().then(() => { if (sheet.dataset.kind === 'share') openSheet('share'); });
  }
  if (kind === 'group') setTimeout(wireGroup, 0);
  if (kind === 'group' && GROUP && ACCOUNT.user){
    if (GROUP_UNSUB){ try{ GROUP_UNSUB(); }catch(e){} GROUP_UNSUB = null; }
    GROUP_MSGS = []; GROUP_ERR = '';
    (async () => {
      try{
        const m = await loadAuth();
        GROUP_UNSUB = m.watchGroupMessages(GROUP.id, (list, err) => {
          const box = $('gText'); if (box) GROUP_DRAFT = box.value;
          if (err){ GROUP_ERR = 'Messages are not switched on yet: the database rules for groups have not been published.'; }
          else GROUP_MSGS = list;
          if (sheet.dataset.kind === 'group') openSheet('group');
        });
      }catch(e){ GROUP_ERR = 'Could not open this group.'; }
    })();
  }
  if ((kind === 'crew' || kind === 'group') && ACCOUNT.user && !SOCIAL.loaded && !SOCIAL.busy){
    loadSocial().then(() => { if (sheet.dataset.kind === kind) openSheet(kind); });
  }
  if (kind === 'crew' && ACCOUNT.user && !SOCIAL.loaded && !SOCIAL.busy){
    loadSocial().then(() => { if (sheet.dataset.kind === 'crew') openSheet('crew'); });
  }
  sheet.classList.remove('scrolled');
  sheetContent.onscroll = () => sheet.classList.toggle('scrolled', sheetContent.scrollTop > 26);
  sheet.classList.add('open');
  document.body.classList.add('sheetopen');
  sheetContent.scrollTop = keepScroll;
  if (kind === 'profile') wireProfilePhoto();
  if (kind === 'journey'){
    /* put the current stop in the middle of the sheet, with room above and below */
    requestAnimationFrame(() => {
      const el = sheetContent.querySelector('g.cur');
      if (!el) return;
      const r = el.getBoundingClientRect(), c = sheetContent.getBoundingClientRect();
      const delta = (r.top + r.height / 2) - (c.top + c.height / 2);
      sheetContent.scrollTop = Math.max(0, sheetContent.scrollTop + delta);
    });
  }
}
const flagImg = c => `<img src="https://flagcdn.com/w80/${(c.c2 || '').toLowerCase()}.png" alt=""
  width="30" height="20" loading="lazy" style="display:block;width:30px;height:20px;object-fit:cover;border-radius:3px">`;
function dayLabel(ts){
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
function rowHTML(c){
  const landed = !!S.landed[c.id];
  const reachable = c.dist <= S.reach;
  const cls = landed ? 'landed' : reachable ? 'avail' : 'locked';
  /* three states, each with the one thing that answers "what happens if I pick this":
     open = the flight time, landed = the day it landed, locked = the distance still
     missing before it is in reach */
  const meta = landed
    ? `${fmtNum(c.dist)} km · landed ${dayLabel(S.landed[c.id] && S.landed[c.id].at)}`
    : reachable
      ? `${fmtNum(c.dist)} km away`
      : `${fmtNum(Math.max(0, c.dist - S.reach))} km beyond your reach`;
  const tag = landed ? 'landed' : reachable ? fmtDur(c.mins) : 'locked';
  return `<div class="item ${cls}" data-pick="${c.id}">
    <span class="flagbox" style="width:34px;height:24px;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:4px">${flagImg(c)}</span>
    <div class="grow"><div class="nm">${c.en}</div>
      <div class="meta">${meta}</div></div>
    <span class="tag">${tag}</span></div>`;
}
/* ============ boarding: the countries in reach, as passes ============ */
/* Nothing is computed twice here. The set is the same in-reach set the Countries
   screen uses (C, already nearest first, carrying the same dist and mins), and the
   times are the clock plus that same flight time. Gate and seat are decoration. */
const passOrigin = () => {
  const p = origin();
  const raw = (window.WORLD_COUNTRIES || []).find(x => x && p && x.id === p.id);
  return raw || (hereC && hereC.c2 ? hereC : null) || p || {};
};
const passCode = x => String((x && (x.c2 || x.id)) || '-').toUpperCase().slice(0, 2);
function boardingHTML(){
  const H = passOrigin();
  const now = new Date();
  const avail = C.filter(c => !S.landed[c.id] && c.dist <= S.reach);
  if (!avail.length) return `<div class="empty">Nothing is in reach right now. Land a shorter flight and the next one opens.</div>`;
  const card = c => {
    const arr = new Date(now.getTime() + c.mins * 60000);
    /* gate and seat are dressing: stable per country, never a booking */
    let h = 0; for (const ch of String(c.id)) h = (h * 31 + ch.charCodeAt(0)) % 997;
    const gate = 'B' + (h % 24 + 1), seat = (h % 24 + 1) + String.fromCharCode(65 + h % 6);
    return `<div class="pass" data-act="board" data-id="${c.id}">
      <div class="ptop"><span>REHLA</span><span>BOARDING PASS</span></div>
      <div class="proute">
        <div><b>${passCode(H)}</b><span>${H.en || H.label || 'your location'}</span></div>
        <i>&#8594;</i>
        <div><b>${passCode(c)}</b><span>${c.en}</span></div>
      </div>
      <div class="pgrid">
        <div><span>Departs</span><b>${clock12(now)}</b></div>
        <div><span>Arrives</span><b>${clock12(arr)}</b></div>
        <div><span>Flight</span><b>${fmtDur(c.mins)}</b></div>
        <div><span>Distance</span><b>${fmtNum(c.dist)} km</b></div>
      </div>
      <div class="pstub">
        <div><span>Gate</span><b>${gate}</b></div>
        <div><span>Seat</span><b>${seat}</b></div>
        <div class="pcode"></div>
        <span class="pgo">Board</span>
      </div>
    </div>`;
  };
  return `<div class="sub" style="margin:2px 4px 10px">${avail.length} ${avail.length === 1 ? 'country is' : 'countries are'} in reach from ${H.en || H.label || 'here'} right now. Tap a pass to board.</div>`
    + `<div class="passes">${avail.map(card).join('')}</div>`
    + `<div class="formula">Departs is the clock now, Arrives is that plus the same flight time the Countries screen shows. Gate, seat and the barcode are decoration: nothing here is a real booking.</div>`;
}
function listHTML(){
  // "what can I finish in the time I have?" — the filter is in minutes of study,
  // because that is the thing he actually knows before he starts
  const cap = S.listMax || 0;
  const fits = c => !cap || c.mins <= cap;
  const avail = C.filter(c => !S.landed[c.id] && c.dist <= S.reach && fits(c));
  const landed = C.filter(c => S.landed[c.id] && fits(c));
  const far = C.filter(c => !S.landed[c.id] && c.dist > S.reach && fits(c));
  const chip = (v, label) => `<button data-act="listmax" data-v="${v}" class="${cap === v ? 'on' : ''}">${label}</button>`;
  const seg = `<div class="seg" style="margin:2px 0 10px">${chip(0,'All')}${chip(30,'30 min')}${chip(60,'1 hour')}${chip(120,'2 hours')}</div>`;
  if (!C.length) return seg + (WORLD_FAILED
    ? `<div class="empty">The countries did not load. Check the connection and reload.</div>`
    : `<div class="loadrows"><i></i><i></i><i></i><i></i><i></i></div>
    <div class="empty">Loading the countries…</div>`);
  if (!avail.length && !landed.length && !far.length)
    return seg + `<div class="empty">Nothing fits ${cap} minutes. Raise the filter or study longer.</div>`;
  const soonest = far.slice().sort((a,b) => a.dist - b.dist)[0];
  return seg
    + `<div class="sec">In reach now (${avail.length})</div>`
    + (avail.length
        ? `<div class="list">${avail.map(rowHTML).join('')}</div>`
        : `<div class="empty inline">Nothing open in reach${cap ? ' under ' + fmtDur(cap) : ''}. Land a shorter flight and the next one opens.</div>`)
    + `<div class="sec">Landed (${landed.length})</div>`
    + (landed.length
        ? `<div class="list">${landed.map(rowHTML).join('')}</div>`
        : `<div class="empty inline">No countries landed yet. Finish one flight and it moves up here with its date.</div>`)
    + `<div class="sec">Beyond your reach (${far.length})</div>`
    + (soonest
        ? `<div class="sub" style="margin:2px 6px 8px">Closest is ${soonest.en}, ${fmtNum(Math.max(0, soonest.dist - S.reach))} km further than you can fly today.</div>`
        : '')
    + `<div class="list">${far.map(rowHTML).join('')}</div>`;
}
/* ============ passport: a booklet you turn ============ */
const BOOK = { page: 0 };
/* the name that goes on the data page: his full legal Latin form, given for
   documents. The app's own UI keeps the short name. */
const LEGAL_NAME = 'Abdalrahman Aldoushy Abdalkarim Ahmed';
const STAMP_INK = ['#1f4b8f','#1b1b1b','#3a2b6b','#15564a','#6b1f2a'];

/* Each emblem is drawn from that country's own symbols. Anything not drawn
   here falls back to a rosette struck in the country's own flag colours, so
   no two countries ever share a stamp by accident. */
const EMBLEM = {
  EGY:'<path d="M-16 12 L0 -13 L16 12 Z"/><path d="M-19 12 H19" stroke-width="2.4"/>',
  SAU:'<path d="M0 4 V-6"/><path d="M0 -6 C-6 -12 -12 -10 -13 -4"/><path d="M0 -6 C-3 -14 -9 -14 -11 -10"/><path d="M0 -6 C0 -15 -5 -17 -8 -14"/><path d="M0 -6 C6 -12 12 -10 13 -4"/><path d="M0 -6 C3 -14 9 -14 11 -10"/><path d="M0 -6 C0 -15 5 -17 8 -14"/><path d="M-13 10 C-4 5 4 5 13 10" /><path d="M13 12 C4 7 -4 7 -13 12"/>',
  TUR:'<path d="M12.25 -4.35 A13 13 0 1 1 12.25 4.35 A8.8 8.8 0 1 0 12.25 -4.35 Z" fill="currentColor" stroke="none"/><path d="M-2.6 -4.2 L-1 -0.9 L2.6 -0.5 L-0.1 1.9 L0.7 5.4 L-2.6 3.6 L-5.9 5.4 L-5.1 1.9 L-7.8 -0.5 L-4.2 -0.9 Z" fill="currentColor" stroke="none" transform="translate(6.2 0.4)"/>',
  MAR:'<path d="M0 -14 L4.1 -4.3 L14.5 -4.3 L6.1 2.2 L9.2 12.5 L0 6.3 L-9.2 12.5 L-6.1 2.2 L-14.5 -4.3 L-4.1 -4.3 Z" stroke-width="2.2"/>',
  DZA:'<path d="M12.25 -4.35 A13 13 0 1 1 12.25 4.35 A8.8 8.8 0 1 0 12.25 -4.35 Z" fill="currentColor" stroke="none"/><path d="M-2.6 -4.2 L-1 -0.9 L2.6 -0.5 L-0.1 1.9 L0.7 5.4 L-2.6 3.6 L-5.9 5.4 L-5.1 1.9 L-7.8 -0.5 L-4.2 -0.9 Z" fill="currentColor" stroke="none" transform="translate(6.0 0.2)"/>',
  TUN:'<path d="M12.25 -4.35 A13 13 0 1 1 12.25 4.35 A8.8 8.8 0 1 0 12.25 -4.35 Z" fill="currentColor" stroke="none"/><path d="M-2.6 -4.2 L-1 -0.9 L2.6 -0.5 L-0.1 1.9 L0.7 5.4 L-2.6 3.6 L-5.9 5.4 L-5.1 1.9 L-7.8 -0.5 L-4.2 -0.9 Z" fill="currentColor" stroke="none" transform="translate(5.8 0.6)"/>',
  JOR:'<path d="M0 -13.5 L2.7 -5.6 L10.6 -8.4 L6 -1.4 L13.2 3 L4.8 3.9 L5.9 12.2 L0 6.2 L-5.9 12.2 L-4.8 3.9 L-13.2 3 L-6 -1.4 L-10.6 -8.4 L-2.7 -5.6 Z" fill="currentColor" stroke="none"/>',
  ARE:'<path d="M-14 -9 H14 V9 H-14 Z"/><path d="M-6 -9 V9"/>',
  QAT:'<path d="M-12 -9 H2 V9 H-12 Z"/><path d="M2 -9 l5 2.6 -5 2.6 5 2.6 -5 2.6 5 2.6"/>',
  LBN:'<path d="M0 -15 L7 -2 L3 -2 L9 7 H3 L5 12 H-5 L-3 7 H-9 L-3 -2 H-7 Z"/>',
  PSE:'<path d="M-12 12 C-4 4 4 -4 12 -12"/><path d="M-6 6 C-9 2 -8 -2 -4 -3 C-2 1 -3 5 -6 6 Z" fill="currentColor" stroke="none"/><path d="M0 0 C3 -4 7 -4 9 -1 C6 3 2 3 0 0 Z" fill="currentColor" stroke="none"/><path d="M-3 10 C-7 8 -8 4 -5 2 C-2 4 -1 8 -3 10 Z" fill="currentColor" stroke="none"/><path d="M6 -4 C8 -8 12 -9 14 -6 C12 -2 8 -2 6 -4 Z" fill="currentColor" stroke="none"/>',
  GRC:'<path d="M-14 -6 L0 -14 L14 -6 Z"/><path d="M-12 -4 H12"/><path d="M-9 -4 V9 M-3 -4 V9 M3 -4 V9 M9 -4 V9"/><path d="M-13 9 H13"/>',
  ITA:'<path d="M-8 -14 H5 V-8.5 L8 -3.5 L9.5 1.5 L12 4.5 L13.5 9 L9.5 11.5 L6 8.5 L3 3.5 L0 0 L-2.5 -4.5 L-5.5 -8.5 L-7.5 -10.5 Z" fill="currentColor" stroke="none" opacity=".18"/><path d="M-8 -14 H5 V-8.5 L8 -3.5 L9.5 1.5 L12 4.5 L13.5 9 L9.5 11.5 L6 8.5 L3 3.5 L0 0 L-2.5 -4.5 L-5.5 -8.5 L-7.5 -10.5 Z" stroke-width="2.2"/>',
  FRA:'<path d="M0 -14 C6 -7 6 -2 0 2 C-6 -2 -6 -7 0 -14 Z"/><path d="M0 2 V12"/><path d="M-8 5 C-4 1 4 1 8 5"/><path d="M-5 12 H5"/>',
  ESP:'<path d="M0 11 A12 12 0 0 1 -12 -1 L0 -3 L12 -1 A12 12 0 0 1 0 11 Z" fill="currentColor" stroke="none" opacity=".22"/><path d="M0 11 L-12 -1 M0 11 L-6 -2.6 M0 11 L0 -3 M0 11 L6 -2.6 M0 11 L12 -1"/><path d="M-12 -1 A12 12 0 0 1 12 -1"/>',
  GBR:'<path d="M-13 6 V-6 L-6 0 L0 -9 L6 0 L13 -6 V6 Z"/><path d="M-14 10 H14"/>',
  DEU:'<path d="M0 -15 C5 -11 7 -6 5 -1 C8 2 7 7 3 9 C4 12 2 15 0 15 C-2 15 -4 12 -3 9 C-7 7 -8 2 -5 -1 C-7 -6 -5 -11 0 -15 Z"/><path d="M0 -13 V14"/>',
  JPN:'<path d="M-1.8 -2.7 C-4.6 -8.1 -4.3 -14.1 -2.7 -14.7 L0 -10.8 L2.7 -14.7 C4.3 -14.1 4.7 -8.1 1.8 -2.7 Z M2 -2.5 C6.2 -6.9 12 -8.4 13.2 -7.2 L10.3 -3.3 L14.9 -2 C14.7 -0.3 9.1 1.9 3.1 0.9 Z M3 1.1 C8.5 3.8 11.7 8.8 10.9 10.3 L6.3 8.7 L6.5 13.5 C4.8 13.9 1 9.2 0.1 3.2 Z M-0.1 3.2 C-1 9.2 -4.8 13.9 -6.5 13.5 L-6.3 8.7 L-10.9 10.3 C-11.7 8.8 -8.5 3.8 -3 1.1 Z M-3.1 0.9 C-9.1 1.9 -14.7 -0.3 -14.9 -2 L-10.3 -3.3 L-13.2 -7.2 C-12 -8.4 -6.2 -6.9 -2 -2.5 Z" fill="currentColor" stroke="none"/><circle cx="0" cy="0" r="2.2" fill="currentColor" stroke="none"/>',
  USA:'<path d="M0 -14 L3.3 -4.5 L13.3 -4.3 L5.3 1.7 L8.2 11.3 L0 5.6 L-8.2 11.3 L-5.3 1.7 L-13.3 -4.3 L-3.3 -4.5 Z" fill="currentColor" stroke="none"/>',
  CAN:'<path d="M0 -14 L3 -7 L8 -9 L7 -3 L14 -2 L9 3 L12 8 L4 7 L0 14 L-4 7 L-12 8 L-9 3 L-14 -2 L-7 -3 L-8 -9 L-3 -7 Z" fill="currentColor" stroke="none"/>',
  NLD:'<path d="M-9 -12 V0 A9 9 0 0 0 9 0 V-12 L3 -5 L0 -12 L-3 -5 Z"/><path d="M0 9 V15"/>',
  CHE:'<path d="M-3.5 -11 H3.5 V-3.5 H11 V3.5 H3.5 V11 H-3.5 V3.5 H-11 V-3.5 H-3.5 Z" fill="currentColor" stroke="none"/>',
  IRL:'<path d="M0 2 C-9 2 -11 -6 -5 -8 C-9 -12 -2 -15 0 -9 C2 -15 9 -12 5 -8 C11 -6 9 2 0 2 Z" fill="currentColor" stroke="none"/><path d="M0 3 V15"/>',
  BRA:'<path d="M0 -13 L14 0 L0 13 L-14 0 Z"/><circle cx="0" cy="0" r="5"/>',
  PRT:'<circle cx="0" cy="0" r="12"/><path d="M-8 -9 C0 -3 0 3 -8 9"/><path d="M8 -9 C0 -3 0 3 8 9"/><path d="M-11 3 H11"/>',
  SWE:'<path d="M-12 -11 H12 V11 H-12 Z"/><path d="M-12 0 H12"/><path d="M-3 -11 V11"/>',
  RUS:'<path d="M0 -16 C4 -10 8 -5 8 1 C8 8 4 12 0 12 C-4 12 -8 8 -8 1 C-8 -5 -4 -10 0 -16 Z"/><path d="M0 12 V16"/><path d="M-4 16 H4"/>',
  KEN:'<path d="M-13 -15 L13 -15" stroke-width="1.6" opacity=".5"/><path d="M-14 -16 L-9 15 M14 -16 L9 15" stroke-width="2.6"/><path d="M0 -12 C8 -7 8 6 0 14 C-8 6 -8 -7 0 -12 Z" fill="currentColor" stroke="none" opacity=".16"/><path d="M0 -12 C8 -7 8 6 0 14 C-8 6 -8 -7 0 -12 Z" stroke-width="2.4"/><path d="M0 -12 V14" stroke-width="2.4"/>',
  PAK:'<path d="M12.25 -4.35 A13 13 0 1 1 12.25 4.35 A8.8 8.8 0 1 0 12.25 -4.35 Z" fill="currentColor" stroke="none"/><path d="M-2.6 -4.2 L-1 -0.9 L2.6 -0.5 L-0.1 1.9 L0.7 5.4 L-2.6 3.6 L-5.9 5.4 L-5.1 1.9 L-7.8 -0.5 L-4.2 -0.9 Z" fill="currentColor" stroke="none" transform="translate(6.4 -1.2)"/>',
  ZAF:'<path d="M-1.2 -3.8 Q-0.8 -11.4 0.0 -13.0 Q0.8 -11.4 1.2 -3.8 Z M2.3 -3.3 Q8.4 -7.7 10.2 -8.1 Q9.4 -6.5 3.7 -1.5 Z M4.0 -0.3 Q11.2 1.8 12.7 2.9 Q10.9 3.3 3.5 2.0 Z M2.7 2.9 Q5.6 9.9 5.6 11.7 Q4.2 10.6 0.6 4.0 Z M-0.6 4.0 Q-4.2 10.6 -5.6 11.7 Q-5.6 9.9 -2.7 2.9 Z M-3.5 2.0 Q-10.9 3.3 -12.7 2.9 Q-11.2 1.8 -4.0 -0.3 Z M-3.7 -1.5 Q-9.4 -6.5 -10.2 -8.1 Q-8.4 -7.7 -2.3 -3.3 Z" fill="currentColor" stroke="none" opacity=".35"/><circle cx="0" cy="0" r="4.6" fill="currentColor" stroke="none"/>',
};

const hexOf = id => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const stampInk = id => STAMP_INK[hexOf(id) % STAMP_INK.length];
/* the fallback: a rosette struck in the country's own flag colours */
function rosette(c){
  const n = 8, out = [];
  for (let i = 0; i < n; i++){
    const a = i * Math.PI * 2 / n;
    const x = Math.cos(a) * 8, y = Math.sin(a) * 8;
    out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2"/>`);
  }
  return out.join('') + '<circle cx="0" cy="0" r="4.6"/>';
}
const dateShort = ts => {
  const d = new Date(ts);
  const M = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  return `${String(d.getDate()).padStart(2,'0')} ${M[d.getMonth()]} ${d.getFullYear()}`;
};
/* ---------- stamps ----------
   Real passport stamps, redrawn. The shapes and the placement follow photos of
   actual stamps held in Wikimedia Commons' passport-stamp collections: Schengen
   and Egyptian stamps are oval, Japan's is a circle, Turkey's and Morocco's are
   rectangles with a double rule. Nothing here is a copy of a photograph: each is
   drawn in vector so it stays sharp and can carry the date, and the ink colour
   follows the colour that country's control actually uses. The capital city is
   the "port" line, because a study flight lands in the capital, and the small
   crest is the country's own mark. */
const STYLE = {
  EGY:{s:'ovalarc', ink:'#1f4b8f', ar:'جمهورية مصر العربية'},
  JPN:{s:'circle',  ink:'#2a5fa8'},
  TUR:{s:'rect',    ink:'#1b1b1b', hdr:'TÜRKİYE CUMHURİYETİ'},
  MAR:{s:'rect',    ink:'#1f4b6e', hdr:'ROYAUME DU MAROC', ar:'المملكة المغربية'},
  DZA:{s:'rect',    ink:'#1b1b1b'}, TUN:{s:'rect', ink:'#1f4b8f'},
  SAU:{s:'rect',    ink:'#15564a'}, ARE:{s:'rect', ink:'#1b1b1b'},
  QAT:{s:'rect',    ink:'#6b1f2a'}, JOR:{s:'rect', ink:'#1b1b1b'},
  LBN:{s:'rect',    ink:'#15564a'}, PSE:{s:'rect', ink:'#1b1b1b'},
  USA:{s:'oval',    ink:'#1b1b1b'}, CAN:{s:'rect', ink:'#1b1b1b'},
  GBR:{s:'oval',    ink:'#3a2b6b'},
  FRA:{s:'schengen',ink:'#1b1b1b'}, DEU:{s:'schengen',ink:'#1b1b1b'},
  ITA:{s:'schengen',ink:'#1b1b1b'}, ESP:{s:'schengen',ink:'#1b1b1b'},
  PRT:{s:'schengen',ink:'#1b1b1b'}, GRC:{s:'schengen',ink:'#1b1b1b'},
  NLD:{s:'schengen',ink:'#1b1b1b'}, SWE:{s:'schengen',ink:'#1b1b1b'},
  IRL:{s:'oval',    ink:'#15564a'}, CHE:{s:'schengen',ink:'#1b1b1b'},
  BRA:{s:'oval',    ink:'#1b1b1b'}, RUS:{s:'rect', ink:'#1b1b1b'},
  KEN:{s:'rect',    ink:'#1b1b1b'}, ZAF:{s:'rect', ink:'#1b1b1b'},
  PAK:{s:'rect',    ink:'#15564a'}
};
const capitalOf = c => {
  const f = (c.f || []).find(x => /^Capital:/i.test(x));
  if (!f) return '';
  return f.replace(/^Capital:\s*/i, '').replace(/\s*\(.*$/, '').replace(/[,\s]*D\.C\.?$/i, '')
          .split(/[;,]/)[0].trim().toUpperCase();
};
const dateStamp = ts => {
  const d = new Date(ts);
  const M = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  return `${String(d.getDate()).padStart(2,'0')} ${M[d.getMonth()]}. ${d.getFullYear()}`;
};
function stampSVG(c, l, i){
  const st = STYLE[c.id] || {s:'oval'};
  const ink = st.ink || stampInk(c.id);
  const name = String(c.en || '').toUpperCase();
  const cap = capitalOf(c);
  const date = dateStamp(l.at);
  const num = (() => { const d = new Date(l.at);
    return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`; })();
  const crest = EMBLEM[c.id] || rosette(c);
  const tilt = (hexOf(c.id) % 9) - 4;
  /* one width rule for every template: monospace advance is .6em, plus tracking */
  const fit = (txt, maxW, base, track) => {
    const w = txt.length * (base * 0.6 + track);
    if (w <= maxW) return {fs:base, ls:track};
    const k = maxW / w;
    return {fs:+(base*k).toFixed(2), ls:+(track*k).toFixed(2)};
  };
  const box = (x,y,w,h,sw,o) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="none" stroke="${ink}" stroke-width="${sw}" opacity="${o||1}"/>`;
  const cr = (x,y,sc) => `<g transform="translate(${x} ${y}) scale(${sc})" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".85">${crest}</g>`;
  const ENTRY = (x,y) => `<text x="${x}" y="${y}" font-size="5.6" letter-spacing="1.4" fill="${ink}" text-anchor="middle" opacity=".8">ENTRY</text>`;
  let art = '';
  if (st.s === 'rect'){
    const h = fit(st.hdr || name, 86, 6.8, .8);
    const c2 = fit(cap || 'ENTRY', 84, 11, .5);
    art = box(9,25,102,72,2.4) + box(13,29,94,64,.9,.85)
        + `<text x="60" y="41" font-size="${h.fs}" font-weight="700" letter-spacing="${h.ls}" fill="${ink}" text-anchor="middle">${(st.hdr || name)}</text>`
        + (st.ar ? `<text x="60" y="50" font-size="6" fill="${ink}" text-anchor="middle" opacity=".85">${st.ar}</text>` : '')
        + (cap ? `<text x="60" y="${st.ar ? 62 : 58}" font-size="${c2.fs}" font-weight="700" letter-spacing="${c2.ls}" fill="${ink}" text-anchor="middle">${cap}</text>` : '')
        + `<text x="60" y="${cap ? 76 : (st.ar ? 66 : 62)}" font-size="9.4" font-weight="700" letter-spacing=".5" fill="${ink}" text-anchor="middle">${date}</text>`
        + ENTRY(60,88) + cr(97,84,.32);
  } else if (st.s === 'schengen'){
    const n = fit(name, 78, 7.6, 1.2);
    art = `<ellipse cx="60" cy="62" rx="50" ry="35" fill="none" stroke="${ink}" stroke-width="2.2"/>`
        + `<ellipse cx="60" cy="62" rx="45" ry="30" fill="none" stroke="${ink}" stroke-width=".8" opacity=".55"/>`
        + `<text x="60" y="41" font-size="${n.fs}" font-weight="700" letter-spacing="${n.ls}" fill="${ink}" text-anchor="middle">${name}</text>`
        + Array.from({length:8},(_,k)=>{const a2=k*Math.PI/4, x=28+Math.cos(a2)*5.4, y=55+Math.sin(a2)*5.4; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.1" fill="${ink}" opacity=".9"/>`;}).join('')
        + `<text x="45" y="57" font-size="5.4" font-weight="700" letter-spacing=".7" fill="${ink}" text-anchor="middle">ENTRY</text>`
        + `<path d="M39 66 H46 M43 63 l3 3 -3 3" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`
        + box(58,49,44,17,1,.9)
        + `<text x="80" y="61" font-size="6.6" font-weight="700" fill="${ink}" text-anchor="middle">${num}</text>`
        + `<text x="60" y="84" font-size="5.6" letter-spacing="1.2" fill="${ink}" text-anchor="middle" opacity=".8">IMMIGRATION</text>`;
  } else if (st.s === 'circle'){
    art = `<circle cx="60" cy="60" r="42" fill="none" stroke="${ink}" stroke-width="2.4"/>`
        + `<circle cx="60" cy="60" r="37" fill="none" stroke="${ink}" stroke-width=".8" opacity=".5"/>`
        + `<text x="60" y="46" font-size="13" font-weight="700" fill="${ink}" text-anchor="middle" letter-spacing="1">入国</text>`
        + `<text x="60" y="60" font-size="8" font-weight="700" letter-spacing="1.8" fill="${ink}" text-anchor="middle">JAPAN</text>`
        + `<text x="60" y="71" font-size="7.6" font-weight="700" letter-spacing=".2" fill="${ink}" text-anchor="middle">${date}</text>`
        + `<text x="60" y="84" font-size="5.4" letter-spacing="1" fill="${ink}" text-anchor="middle" opacity=".8">IMMIGRATION</text>`;
  } else if (st.s === 'ovalarc'){
    const pid = 'sp' + i;
    const c2 = fit(cap || 'ENTRY', 80, 10.2, .8);
    art = `<defs><path id="${pid}" d="M60 60 m-38 0 a38 38 0 1 1 76 0"/></defs>`
        + `<ellipse cx="60" cy="62" rx="50" ry="35" fill="none" stroke="${ink}" stroke-width="2.2"/>`
        + `<ellipse cx="60" cy="62" rx="45" ry="30" fill="none" stroke="${ink}" stroke-width=".8" opacity=".55"/>`
        + `<text fill="${ink}" font-size="7.8" font-weight="700" letter-spacing="2"><textPath href="#${pid}" startOffset="50%" text-anchor="middle">${name}</textPath></text>`
        + `<text x="60" y="51" font-size="6" fill="${ink}" text-anchor="middle" opacity=".9">${st.ar || ''}</text>`
        + (cap ? `<text x="60" y="64" font-size="${c2.fs}" font-weight="700" letter-spacing="${c2.ls}" fill="${ink}" text-anchor="middle">${cap}</text>` : '')
        + `<text x="60" y="77" font-size="8.4" font-weight="700" fill="${ink}" text-anchor="middle">${date}</text>`
        + ENTRY(60,88) + cr(34,83,.26);
  } else {
    const n = fit(name, 64, 7.4, 1.2);
    const c2 = fit(cap || 'ENTRY', 78, 9.8, .6);
    art = `<ellipse cx="60" cy="62" rx="50" ry="35" fill="none" stroke="${ink}" stroke-width="2.2"/>`
        + `<ellipse cx="60" cy="62" rx="45" ry="30" fill="none" stroke="${ink}" stroke-width=".8" opacity=".55"/>`
        + `<text x="60" y="44" font-size="${n.fs}" font-weight="700" letter-spacing="${n.ls}" fill="${ink}" text-anchor="middle">${name}</text>`
        + (cap ? `<text x="60" y="59" font-size="${c2.fs}" font-weight="700" letter-spacing="${c2.ls}" fill="${ink}" text-anchor="middle">${cap}</text>` : '')
        + `<text x="60" y="${cap ? 72 : 64}" font-size="8.4" font-weight="700" fill="${ink}" text-anchor="middle">${date}</text>`
        + ENTRY(60,84) + cr(34,80,.24);
  }
  return `<div class="stmp-w" style="--tilt:${tilt}deg">
    <svg viewBox="0 0 120 120" role="img" aria-label="${name} stamp">
      <g font-family="ui-monospace,SFMono-Regular,Menlo,monospace">${art}</g>
    </svg></div>`;
}

/* ============ hour badges: one for every ten hours flown ============
   Twenty of them, 10 hours to 200, and one silhouette for the whole ladder so
   the set reads as one set: the metal does the work. Wood, bronze, silver,
   gold, diamond, platinum, and then two above platinum - titanium, and obsidian,
   which is the darkest material above platinum and still reads as a metal.
   Each is drawn here, not photographed, and the number is the total the app
   already counts. */
const TIERS = {
  wood:     { name: 'Wood',     a: '#bd7c40', b: '#5c3819', ink: '#2f1c0a', grain: true },
  bronze:   { name: 'Bronze',   a: '#e3ab6b', b: '#7d4318', ink: '#3d2109' },
  silver:   { name: 'Silver',   a: '#eef1f5', b: '#98a1ac', ink: '#262b31' },
  gold:     { name: 'Gold',     a: '#f8de94', b: '#ab7d24', ink: '#3a2805' },
  diamond:  { name: 'Diamond',  a: '#eaf8ff', b: '#8cc3e8', ink: '#102c3c', facets: true },
  platinum: { name: 'Platinum', a: '#f6f8fa', b: '#a7b1bb', ink: '#252c33', sheen: true },
  titanium: { name: 'Titanium', a: '#c3cad2', b: '#5c656e', ink: '#161b20', brushed: true, sheen: true },
  obsidian: { name: 'Obsidian', a: '#3d434e', b: '#0c0f14', ink: '#eef3f9', facets: true }
};
/* one silhouette for all twenty: a round medallion, the shape a badge is */
const MEDAL = 'M50 3a47 47 0 1 0 0 94 47 47 0 1 0 0-94Z';
const badgeTierOf = h => h <= 10 ? 'wood' : h <= 20 ? 'bronze' : h <= 30 ? 'silver'
  : h <= 40 ? 'gold' : h <= 50 ? 'diamond' : h <= 60 ? 'platinum' : h <= 130 ? 'titanium' : 'obsidian';
const BADGE_DEFS = Array.from({ length: 20 }, (_, i) => {
  const h = (i + 1) * 10;
  return { id: 'h' + h, h, tier: badgeTierOf(h) };
});
const tierName = d => (TIERS[d.tier] || TIERS.wood).name;
let BADGE_UID = 0;
/* the badge, drawn: the metal, its detail, and the hours inside it */
function badgeSVG(d, on){
  const t = TIERS[d.tier] || TIERS.wood;
  const fs = d.h >= 100 ? 27 : 33;
  const num = `<text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-family="-apple-system,Segoe UI,Roboto,sans-serif" font-weight="800" font-size="${fs}" fill="${on ? t.ink : 'rgba(126,126,134,.6)'}">${d.h}</text>`;
  if (!on) return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${MEDAL}" fill="rgba(126,126,134,.24)"/>${num}</svg>`;
  const u = 'bd' + (++BADGE_UID), gid = 'g' + u, cid = 'c' + u;
  let detail = '';
  if (t.grain) detail += `<path d="M4 33c22 9 54 5 92-8M4 55c22 9 54 5 92-8M4 77c22 9 54 5 92-8" fill="none" stroke="#4d2c12" stroke-opacity=".26" stroke-width="1.5"/>`;
  if (t.facets) detail += `<path d="M50 3 78 50 50 97 22 50Z" fill="none" stroke="rgba(255,255,255,${d.tier === 'obsidian' ? '.28' : '.55'})" stroke-width="1.2"/>`
    + `<path d="M3 50h94" stroke="rgba(255,255,255,${d.tier === 'obsidian' ? '.20' : '.45'})" stroke-width="1.2"/>`;
  if (t.brushed) detail += `<path d="M4 26h92M4 40h92M4 60h92M4 74h92" stroke="rgba(255,255,255,.16)" stroke-width="1"/>`;
  if (t.sheen) detail += `<path d="M-6 78 66 -6h20L14 92Z" fill="rgba(255,255,255,.42)"/>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>`
    + `<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.a}"/><stop offset="1" stop-color="${t.b}"/></linearGradient>`
    + `<clipPath id="${cid}"><path d="${MEDAL}"/></clipPath></defs>`
    + `<path d="${MEDAL}" fill="url(#${gid})"/><g clip-path="url(#${cid})">${detail}</g>`
    + `<path d="${MEDAL}" fill="none" stroke="rgba(0,0,0,.20)" stroke-width="1.4"/>${num}</svg>`;
}
const badgeDateLabel = k => {
  if (!k) return '';
  const d = new Date(k + 'T12:00:00');
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
/* the day the total crossed each ten hours, from the flights themselves: the
   session that took him over the line is the one that dates the badge */
function hoursDate(h){
  const list = (S.sessions || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0));
  let acc = 0;
  for (const x of list){ acc += x.ms || 0; if (acc >= h * 3600000) return dayKey(new Date(x.t)); }
  return '';
}
/* A badge is earned once and kept: the date is written down the first time it
   is seen, so losing the hours later never takes the badge back. */
let BADGE_SAVE_T = null;
function badgeState(){
  S.badges = S.badges || {};
  const hrs = totalMs() / 3600000;
  let wrote = false;
  const out = BADGE_DEFS.map(d => {
    const on = hrs >= d.h || !!S.badges[d.id];
    if (on && !S.badges[d.id]){ S.badges[d.id] = hoursDate(d.h) || dayKey(); wrote = true; }
    return { def: d, on, at: S.badges[d.id] || '' };
  });
  if (wrote){ clearTimeout(BADGE_SAVE_T); BADGE_SAVE_T = setTimeout(save, 400); }
  return out;
}
function badgeCount(){ return badgeState().filter(b => b.on).length; }
function badgeGridHTML(){
  return badgeState().map(b => {
    const inner = `<span class="bg-med">${badgeSVG(b.def, b.on)}</span>
      <span class="bg-t">${tierName(b.def)}</span>
      <span class="bg-nm">${b.def.h} hours</span>
      <span class="bg-at">${b.on ? badgeDateLabel(b.at) : 'Locked'}</span>`;
    return b.on
      ? `<button class="bg-cell on" data-act="hourbadge" data-b="${b.def.id}" aria-label="${b.def.h} hours badge, ${tierName(b.def)}, earned ${badgeDateLabel(b.at)}">${inner}</button>`
      : `<div class="bg-cell" aria-label="${b.def.h} hours badge, ${tierName(b.def)}, locked">${inner}</div>`;
  }).join('');
}
/* ---- verified badges ----
   His real credentials, the ones an issuer actually issued and will verify:
   the issuer's own badge image, the public verification link, and the issuer's
   page. This list is filled from the issuer's record only. Nothing is invented,
   and while it is empty the group is not drawn at all, so the page never shows
   a broken empty section. */
const VERIFIED_BADGES = [
  /* { id, name, issuer, image, verify, site, date } */
];
function verifiedHTML(){
  if (!VERIFIED_BADGES.length) return '';
  const rows = VERIFIED_BADGES.map(v => `<div class="vb">
      <span class="vb-img">${v.image ? `<img src="${v.image}" alt="${v.name}" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
      <span class="vb-body">
        <b>${v.name}</b>
        <em>${v.issuer}</em>
        ${v.date ? `<span class="vb-date">Issued ${v.date}</span>` : ''}
        <span class="vb-links">${v.verify ? `<a href="${v.verify}" target="_blank" rel="noopener">Verify</a>` : ''}${v.site ? `<a href="${v.site}" target="_blank" rel="noopener">Issuer page</a>` : ''}</span>
      </span>
    </div>`).join('');
  return `<div class="bk-h" style="margin-top:20px">VERIFIED BADGES · ${VERIFIED_BADGES.length}</div>
    <div class="vbadges">${rows}</div>`;
}
/* the page in the passport where they are kept */
function badgesLeafHTML(no){
  const list = badgeState(), onN = list.filter(b => b.on).length;
  return `<div class="bk-page">
    <div class="bk-h">HOUR BADGES · ${onN} OF ${list.length}</div>
    <div class="bg-grid">${badgeGridHTML()}</div>
    ${verifiedHTML()}
    <div class="bk-note">One for every ten hours of flights. The metal climbs with the hours: wood, bronze, silver, gold, diamond, platinum, titanium, obsidian. A badge is earned once and kept.</div>
    <div class="bk-no">${no}</div>
  </div>`;
}
/* the same twenty, small, for the progress sheet */
function badgeStripHTML(){
  const list = badgeState(), onN = list.filter(b => b.on).length;
  return `<div class="bstrip">${list.map(b => `<span class="bstrip-b${b.on ? ' on' : ''}" title="${b.def.h} hours · ${tierName(b.def)}">${badgeSVG(b.def, b.on)}</span>`).join('')}</div>
    <div class="bstrip-line"><b>${onN}</b> <span>of</span> <b>${list.length}</b> <span>earned</span> <span>·</span> <span>kept in your passport</span></div>
    <button class="btn ghost small" data-act="badgesopen" style="margin-top:10px">See your badges</button>`;
}
const PER_PAGE = 6;
function bookLeaves(){
  const ids = Object.keys(S.landed || {}).sort((a,b) => S.landed[b].at - S.landed[a].at);
  const leaves = [];
  leaves.push({kind:'data'});
  leaves.push({kind:'badges'});
  for (let i = 0; i < ids.length; i += PER_PAGE) leaves.push({kind:'stamps', ids: ids.slice(i, i + PER_PAGE), from: i});
  if (!ids.length) leaves.push({kind:'stamps', ids: [], from: 0});
  return leaves;
}
function dataLeafHTML(){
  const u = (typeof ACCOUNT !== 'undefined' && ACCOUNT.user) || null;
  const nm = (S.profile && S.profile.name) || (u && (u.displayName || u.email)) || 'Traveller';
  const photo = (S.profile && S.profile.photo) || (u && u.photoURL) || '';
  const n = Object.keys(S.landed || {}).length;
  const km = Object.keys(S.landed || {}).reduce((t, k) => t + (S.landed[k].km || 0), 0);
  const hrs = (totalMs() / 3600000).toFixed(1);
  const first = Object.keys(S.landed || {}).reduce((m, k) => Math.min(m, S.landed[k].at || Date.now()), Date.now());
  const no = 'RL' + String(hexOf((u && u.uid) || nm) % 9000000 + 1000000);
  const ini = (nm.trim()[0] || 'R').toUpperCase();
  return `<div class="bk-page">
    <div class="bk-h">PASSPORT · DATA PAGE</div>
    <div class="dp">
      <div class="dp-photo">${photo ? `<img src="${photo}" alt="">` : `<span class="dp-ini">${ini}</span>`}</div>
      <div>
        <div class="dp-row"><span class="dp-k">NAME</span><span class="dp-v dp-name">${LEGAL_NAME}</span></div>
        <div class="dp-row"><span class="dp-k">PASSPORT NO.</span><span class="dp-v">${no}</span></div>
        <div class="dp-row"><span class="dp-k">ISSUED</span><span class="dp-v">${n ? dateShort(first) : '—'}</span></div>
        <div class="dp-row"><span class="dp-k">TYPE</span><span class="dp-v">P · REHLA</span></div>
      </div>
    </div>
    <div class="dp-stats">
      <div class="dp-stat"><b>${n}</b><span>COUNTRIES</span></div>
      <div class="dp-stat"><b>${fmtNum(S.reach)}</b><span>KM REACH</span></div>
      <div class="dp-stat"><b>${hrs}</b><span>HOURS</span></div>
    </div>
    <div class="dp-note">This passport records study flights only. Every stamp is a country you reached and finished.</div>
    <div class="bk-no">1</div>
  </div>`;
}
function stampsLeafHTML(leaf, no){
  const cells = leaf.ids.map((id, k) => {
    const c = byId.get(id); if (!c) return '';
    return stampSVG(c, S.landed[id], leaf.from + k);
  }).join('');
  const blank = leaf.ids.length ? '' : '<div class="bk-empty">No stamps yet.<br>Finish a flight and the first one is struck here.</div>';
  return `<div class="bk-page">
    <div class="bk-h">ENTRY STAMPS${leaf.ids.length ? ' · ' + (leaf.from + 1) + '–' + (leaf.from + leaf.ids.length) : ''}</div>
    <div class="stamps">${cells}</div>${blank}
    <div class="bk-note">Each stamp marks a study flight you finished. They are a keepsake of the work, not immigration stamps.</div>
    <div class="bk-no">${no}</div>
  </div>`;
}
function passportHTML(){
  const leaves = bookLeaves();
  const two = typeof window !== 'undefined' && window.innerWidth >= 900;
  const step = two ? 2 : 1;
  const maxPage = leaves.length - 1;
  if (BOOK.page > maxPage) BOOK.page = maxPage;
  if (BOOK.page < 0) BOOK.page = 0;
  if (two && BOOK.page % 2) BOOK.page -= 1;
  /* a spread is two different leaves. Clamping the second one to the last leaf
     drew the final page twice; when the book has an odd number of leaves the
     right-hand side is a blank page, the way a real booklet ends. */
  const shown = two ? (BOOK.page + 1 <= maxPage ? [BOOK.page, BOOK.page + 1] : [BOOK.page]) : [BOOK.page];
  const pages = shown.map((ix, k) => {
    const leaf = leaves[ix];
    const no = ix + 1;
    if (leaf.kind === 'data') return dataLeafHTML().replace('<div class="bk-no">1</div>', `<div class="bk-no">${no}</div>`);
    if (leaf.kind === 'badges') return badgesLeafHTML(no);
    return stampsLeafHTML(leaf, no);
  }).join('');
  const blank = (two && shown.length === 1) ? '<div class="bk-page bk-blank" aria-hidden="true"></div>' : '';
  const lastShown = shown[shown.length - 1];
  return `<div class="book">
    ${BOOK.page === 0 ? `<div class="bk-cover">
      <div class="bk-foil">
        <div class="bk-mark"><svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" fill="none"><path d="M134 52c5 42-1 72-21 90-14 13-36 14-51 4" stroke="currentColor" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
        <div class="bk-t">REHLA</div>
        <div class="bk-s">PASSPORT</div>
      </div>
      <div class="bk-hair"></div>
      <div class="bk-flagline">${Object.keys(S.landed || {}).length} COUNTRIES · ${fmtNum(S.reach)} KM REACH</div>
    </div>` : ''}
    <div class="bk"><div class="bk-spread">${pages}${blank}</div></div>
    <div class="bk-nav">
      <button class="bk-btn" data-act="bookprev" ${BOOK.page === 0 ? 'disabled' : ''} aria-label="Previous page">‹</button>
      <span class="bk-pg">${BOOK.page + 1} / ${leaves.length}</span>
      <button class="bk-btn" data-act="booknext" ${lastShown >= maxPage ? 'disabled' : ''} aria-label="Next page">›</button>
    </div>
  </div>`;
}
function totalMs(){
  let t = 0;
  for (const x of S.sessions || []) t += x.ms;
  if (S.active && S.active.running) t += Math.max(0, elapsed() - (S.active.base || 0));
  return t;
}
function dayMap(){
  const m = {};
  for (const x of S.sessions || []){ const k = dayKey(new Date(x.t)); m[k] = (m[k] || 0) + x.ms; }
  const k0 = dayKey();
  if (S.active && S.active.running) m[k0] = (m[k0] || 0) + Math.max(0, elapsed() - (S.active.base || 0));
  return m;
}
function subjectBars(){
  const map = {};
  for (const x of S.sessions || []){ const k = x.sub || 'General'; map[k] = (map[k] || 0) + x.ms; }
  const entries = Object.entries(map).sort((a,b) => b[1] - a[1]);
  if (!entries.length) return '<div class="sub" style="margin:4px 2px 8px">No flights yet.</div>';
  const max = Math.max(...entries.map(e => e[1]));
  return entries.map(([k,v]) => `<div class="prog"><div class="top"><b style="color:${subjColor(k)}">${k}</b><span>${(v/3600000).toFixed(1)} h</span></div>
    <div class="track"><i style="width:${(v/max*100).toFixed(1)}%;background:${subjColor(k)}"></i></div></div>`).join('');
}

/* ============ streak: consecutive study days, one free rest day a week ============ */
const STUDY_DAY_MS = 10 * 60 * 1000;   // 10 minutes of study makes a day count
const EXAM_GRACE_MS = 5 * 60 * 1000;   // an exam flight survives up to 5 min away from the page
const weekStartKey = dt => {
  const x = new Date(dt); const off = (x.getDay() + 6) % 7;   // Monday-based week
  x.setDate(x.getDate() - off); return dayKey(x);
};
function streakInfo(){
  const map = dayMap(), today = new Date(), todayK = dayKey(today);
  const has = k => (map[k] || 0) >= STUDY_DAY_MS;
  const restUsed = {};            // one rest day per calendar week
  let n = 0, d = new Date(today), guard = 0;
  while (guard++ < 400){
    const k = dayKey(d);
    if (has(k)) n++;
    else if (k === todayK){ /* the day is still going: no penalty */ }
    else {
      const wk = weekStartKey(d);
      if (restUsed[wk]) break;    // this week's rest day is already spent
      restUsed[wk] = k;
    }
    d.setDate(d.getDate() - 1);
  }
  const last7 = [];
  for (let i = 6; i >= 0; i--){
    const dd = new Date(today); dd.setDate(dd.getDate() - i);
    const k = dayKey(dd);
    last7.push({ k, state: has(k) ? 'on' : (Object.values(restUsed).includes(k) ? 'rest' : (k === todayK ? 'today' : 'off')) });
  }
  const thisWeek = weekStartKey(today);
  const restLeft = Object.keys(restUsed).includes(thisWeek) ? 0 : 1;
  const best = Math.max(S.bestStreak || 0, n);
  /* the high-water mark is what badges are earned on, so it is written down the
     moment it rises: a streak that breaks tomorrow must not take the badge back */
  if (best > (S.bestStreak || 0)){ S.bestStreak = best; try{ save(); }catch(e){} }
  return { days: n, best, last7, restLeft };
}



/* ============ weekly report: days, subjects, best time of day ============ */
function weekHTML(){
  const now = new Date();
  const d0 = d => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
  const today0 = d0(now);
  const start = new Date(today0); start.setDate(start.getDate() - 6);
  const prevStart = new Date(start); prevStart.setDate(prevStart.getDate() - 7);
  const map = dayMap();
  const dayKeys = [], prevKeys = [];
  for (let i = 6; i >= 0; i--){ const d = new Date(today0); d.setDate(d.getDate() - i); dayKeys.push({ d, k: dayKey(d) }); }
  for (let i = 13; i >= 7; i--){ const d = new Date(today0); d.setDate(d.getDate() - i); prevKeys.push(dayKey(d)); }
  const sumKeys = ks => ks.reduce((a, k) => a + (map[k] || 0), 0);
  const curMs = sumKeys(dayKeys.map(x => x.k)), prevMs = sumKeys(prevKeys);
  const studied = dayKeys.filter(x => (map[x.k] || 0) >= STUDY_DAY_MS).length;
  const inWin = t => t >= start.getTime() && t <= now.getTime();
  const subj = {}, h24 = new Array(24).fill(0);
  let longest = 0, count = 0;
  for (const x of S.sessions || []) if (inWin(x.t)){
    count++;
    subj[x.sub || 'General'] = (subj[x.sub || 'General'] || 0) + x.ms;
    longest = Math.max(longest, x.ms);
    h24[new Date(x.t).getHours()] += x.ms;
  }
  const bms = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 };
  for (let hh = 0; hh < 24; hh++){
    const v = h24[hh];
    if (hh >= 5 && hh < 12) bms.Morning += v;
    else if (hh >= 12 && hh < 17) bms.Afternoon += v;
    else if (hh >= 17 && hh < 22) bms.Evening += v;
    else bms.Night += v;
  }
  const bt = Object.entries(bms).sort((a, b) => b[1] - a[1])[0];
  const btotal = Object.values(bms).reduce((a, b) => a + b, 0);
  const h = ms => ms >= 36000000 ? Math.round(ms / 3600000) : (ms / 3600000).toFixed(1);
  const fmtD = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const range = fmtD(start) + ' – ' + fmtD(now);
  const wd = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const dayDots = `<div class="wkdays">${dayKeys.map(x =>
    `<div class="wkday"><span class="sdot ${(map[x.k] || 0) >= STUDY_DAY_MS ? 'on' : ''}"></span><em>${wd[x.d.getDay()]}</em></div>`).join('')}</div>`;
  const delta = prevMs > 0 ? Math.round((curMs - prevMs) / prevMs * 100) : null;
  const deltaTxt = delta === null
    ? (curMs > 0 ? 'nothing logged the week before' : '')
    : (delta >= 0 ? '+' + delta + '% vs the week before' : delta + '% vs the week before');
  const entries = Object.entries(subj).sort((a, b) => b[1] - a[1]);
  const maxS = entries.length ? entries[0][1] : 1;
  const subjRows = entries.map(([k, v]) => `<div class="prog"><div class="top"><b style="color:${subjColor(k)}">${k}</b>
      <span>${(v / 3600000).toFixed(1)} h · ${Math.round(v / curMs * 100)}%</span></div>
      <div class="track"><i style="width:${(v / maxS * 100).toFixed(1)}%;background:${subjColor(k)}"></i></div></div>`).join('');
  const timeRows = Object.entries(bms).map(([k, v]) => `<div class="prog"><div class="top"><b>${k}</b>
      <span>${btotal ? Math.round(v / btotal * 100) : 0}%</span></div>
      <div class="track"><i style="width:${btotal ? (v / btotal * 100).toFixed(1) : 0}%"></i></div></div>`).join('');
  if (!count){
    return `<div class="sec" style="margin-top:4px">${range}</div>
      <div class="empty">No study logged in the last 7 days.<br>Start a flight and this fills in.</div>`;
  }
  return `<div class="sec" style="margin-top:4px">${range}</div>
    <div class="stats3">
      <div><b>${h(curMs)}</b><span>hours</span></div>
      <div><b>${studied}/7</b><span>days studied</span></div>
      <div><b>${longest ? fmtDur(longest / 60000) : '—'}</b><span>longest session</span></div>
    </div>
    ${dayDots}
    ${deltaTxt ? `<div class="wkdelta">${deltaTxt}</div>` : ''}
    <div class="sec">Best time of day</div>
    <div class="wkbest"><b>${bt[1] ? bt[0] : '—'}</b><span>${bt[1] ? 'is when you study most · ' + ({ Morning: '5am – 12pm', Afternoon: '12pm – 5pm', Evening: '5pm – 10pm', Night: '10pm – 5am' }[bt[0]]) : 'no sessions yet'}</span></div>
    ${timeRows}
    <div class="sec">Subjects this week</div>
    ${subjRows || '<div class="sub" style="margin:4px 2px 8px">Nothing logged.</div>'}
    <div class="formula">${count} session${count === 1 ? '' : 's'} in the last 7 days · ${h(curMs)} h studied</div>`;
}


/* ============ crew: a group flight on this device, no accounts ============ */
function crewList(){
  if (!S.crew) S.crew = { members: [], active: 'me' };
  if (!Array.isArray(S.crew.members)) S.crew.members = [];
  const me = { id: 'me', name: profileName() || 'You', color: '#0a84ff' };
  return [me].concat(S.crew.members.map((m, i) => ({ id: m.id, name: m.name,
    color: CREW_COLORS[i % CREW_COLORS.length] })));
}
const CREW_COLORS = ['#ff9f0a', '#30d158', '#bf5af2', '#ff375f', '#64d2ff', '#ffd60a'];
function crewActive(){ const id = (S.crew && S.crew.active) || 'me'; return crewList().find(m => m.id === id) || crewList()[0]; }
function crewStats(){
  const mem = crewList(), rows = [];
  for (const m of mem){
    let ms = 0, flights = 0;
    for (const x of S.sessions || []){ const mid = x.mid || 'me'; if (mid === m.id) ms += x.ms; }
    for (const id in S.landed){ if ((S.landed[id].mid || 'me') === m.id) flights++; }
    if (S.active && S.active.running && (S.active.mid || 'me') === m.id) ms += Math.max(0, elapsed() - (S.active.base || 0));
    rows.push({ m, ms, flights });
  }
  return rows;
}
async function loadSocial(force){
  if (SOCIAL.busy) return;
  if (SOCIAL.loaded && !force) return;
  const u = ACCOUNT.user;
  if (!u || !authMod){ SOCIAL.loaded = true; return; }
  SOCIAL.busy = true; SOCIAL.err = '';
  try{
    const m = await loadAuth();
    const [friends, reqs, groups] = await Promise.all([ m.myFriends(u.uid), m.myRequests(u.uid), m.myGroups(u.uid) ]);
    SOCIAL.groups = groups;
    SOCIAL.friends = friends;
    SOCIAL.incoming = (reqs.incoming || []).filter(r => r.status === 'pending');
    SOCIAL.outgoing = (reqs.outgoing || []).filter(r => r.status === 'pending');
  }catch(e){
    /* permission-denied here means the database rules for friends have not been
       published yet. Say that, rather than showing an empty list that looks real. */
    const code = (e && (e.code || e.message)) || '';
    SOCIAL.err = /permission|insufficient/i.test(String(code))
      ? 'Friends are not switched on yet: the database rules for them have not been published.'
      : 'Could not reach the database just now.';
  }
  SOCIAL.busy = false; SOCIAL.loaded = true;
}

/* Crew: a streak with one person, or a challenge to one person. Both sides are
   recorded here, on this phone, because that is what works with no backend:
   every tick is his own. A version where the other person ticks on their own
   phone needs the account backend (see the note in the screen). */
function duelList(){
  if (!Array.isArray(S.duels)) S.duels = [];
  return S.duels;
}
function duelFor(mid){
  return duelList().filter(d => d.who === mid);
}
function duelMyDays(){
  const map = dayMap();
  return Object.keys(map).filter(k => map[k] >= STUDY_DAY_MS);
}
function duelDaysBoth(d){
  const mine = duelMyDays();
  const theirs = Object.keys(d.theirs || {});
  return mine.filter(k => theirs.includes(k));
}
function duelRun(days){
  /* consecutive days ending today or yesterday */
  if (!days.length) return 0;
  const set = new Set(days);
  const d = new Date();
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0, guard = 0;
  while (guard++ < 400 && set.has(dayKey(d))){ n++; d.setDate(d.getDate() - 1); }
  return n;
}
function flyMineMs(d){
  let ms = d.mineMs || 0;
  const a = S.active;
  if (a && a.id === d.cid && a.running){
    const el = Date.now() - (a.startedAt || Date.now());
    ms += Math.max(0, el);
  }
  return ms;
}
function duelStatus(d){
  if (d.state === 'pending') return 'Waiting for them to take it up';
  if (d.kind === 'streak') return duelRun(duelDaysBoth(d)) + '-day shared streak';
  return 'Live · ' + Math.round(((d.mine || 0) / 60000)) + 'm of ' + Math.round((d.target || 0) / 60000) + 'm';
}
/* ---- invite link and leaderboard ----
   The link carries the inviter's uid. A friend who joins through it lands in his
   account as invited by him: one field, nothing else about them is copied over.
   The board ranks him and his friends on the streak and hours the app already
   keeps, and shows nobody else. */
const escName = v => String(v == null ? '' : v).replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
const INVITE_KEY = 'rehla.ref';
try{
  const r0 = new URLSearchParams(location.search).get('ref');
  if (r0 && /^[A-Za-z0-9_-]{6,64}$/.test(r0)) localStorage.setItem(INVITE_KEY, r0);
}catch(e){}
async function claimInvite(uid){
  try{
    const r0 = localStorage.getItem(INVITE_KEY);
    if (!r0 || !uid || r0 === uid) return;
    const m = await loadAuth();
    if (await m.setInvitedBy(uid, r0)) localStorage.removeItem(INVITE_KEY);
  }catch(e){}
}
const LB = { rows: null, busy: false, err: false };
async function loadBoard(){
  const u = ACCOUNT.user;
  if (!u || LB.busy) return;
  LB.busy = true; LB.err = false;
  try{
    const m = await loadAuth();
    if (!SOCIAL.loaded) await loadSocial();
    const ids = (SOCIAL.friends || []).map(f => f && (f.uid || f.uid === undefined ? f.uid : '')).filter(Boolean);
    LB.rows = await m.leaderboard(u.uid, ids);
  }catch(e){ LB.err = true; LB.rows = null; }
  LB.busy = false;
  if (sheet.classList.contains('open') && sheet.dataset.kind === 'crew') openSheet('crew');
}
function lbBoardHTML(){
  if (!ACCOUNT.user) return '';
  if (LB.rows && LB.rows.length){
    const rows = LB.rows.map((r, i) => `<div class="duelrow lbrow${r.me ? ' me' : ''}">
      <b class="lbrank">${i + 1}</b>
      <div class="grow"><div class="nm">${(r.name || 'Someone').replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]))}${r.me ? ' (you)' : ''}</div>
        <div class="meta">${r.bestStreak} ${r.bestStreak === 1 ? 'day' : 'days'} streak · ${Math.round(r.hours)} h flown</div></div>
    </div>`).join('');
    return `<div class="sec">Leaderboard</div><div class="duellist">${rows}</div>
      <div class="formula" style="margin-top:8px">You and the people you have added. Ranked on best streak, then hours.</div>`;
  }
  if (LB.err) return `<div class="sec">Leaderboard</div><div class="formula dim" style="margin-top:6px">The board could not load just now.</div>`;
  return `<div class="sec">Leaderboard</div><div class="formula dim" style="margin-top:6px">${LB.busy ? 'Loading the board…' : 'Add a friend and the board fills up.'}</div>`;
}
function inviteRowHTML(){
  const u = ACCOUNT.user;
  const link = u ? 'https://abdoaldoushy2009.github.io/rehla/?ref=' + u.uid : '';
  return `<div class="sec">Invite a friend</div>
  <div class="sub" style="margin:0 4px 8px">Send them this link. When they join with it, they land in your account as invited by you.</div>
  <button class="btn primary block" data-act="inviteshare">${u ? 'Share the link' : 'Sign in to get your link'}</button>
  ${u ? `<div class="formula" id="inviteLink" style="margin-top:8px;word-break:break-all">${link}</div>` : ''}`;
}
async function inviteShare(){
  const u = ACCOUNT.user;
  if (!u){ toast('Sign in first and your link appears here'); return; }
  const link = 'https://abdoaldoushy2009.github.io/rehla/?ref=' + u.uid;
  const text = 'Study with me on Rehla: ' + link;
  try{
    if (navigator.share){ await navigator.share({ title: 'Rehla', text, url: link }); return; }
  }catch(e){ if (e && e.name === 'AbortError') return; }
  try{ await navigator.clipboard.writeText(link); toast('Link copied'); }
  catch(e){ toast(link); }
}

function crewHTML(){
  const st = streakInfo();
  const d0 = dailyGet();
  const best = st.best || 0;
  const people = crewList().filter(m => m.id !== 'me');
  if (ACCOUNT.user && !LB.rows && !LB.busy) setTimeout(loadBoard, 0);
  const duels = duelList();
  const todayK = dayKey();
  const row = m => {
    const mine = duelFor(m.id);
    const shared = mine.find(x => x.kind === 'streak');
    const chal = mine.find(x => x.kind === 'challenge');
    const fly = mine.find(x => x.kind === 'fly');
    return `<div class="duelrow">
      <span class="crewdot" style="background:${m.color}"></span>
      <div class="grow"><div class="nm">${m.name}</div>
        <div class="meta">${shared ? duelStatus(shared) : 'No streak yet'}${chal ? ' · ' + duelStatus(chal) : ''}</div></div>
      ${shared ? '' : `<button class="btn ghost sm" data-act="duelstreak" data-id="${m.id}">Streak</button>`}
      ${chal ? '' : `<button class="btn ghost sm" data-act="duelchal" data-id="${m.id}">Challenge</button>`}
      ${fly ? '' : `<button class="btn ghost sm" data-act="duelfly" data-id="${m.id}">Fly</button>`}
    </div>`;
  };
  const flyCard = d => {
    const m = crewList().find(x => x.id === d.who) || { name: 'Someone', color: '#999' };
    const c = byId.get(d.cid);
    const name = c ? (c.en || c.id) : 'a flight';
    const mine = flyMineMs(d), theirs = d.theirsMs || 0;
    const pct = ms => Math.min(100, Math.round(ms / Math.max(1, d.target) * 100));
    const ahead = mine === theirs ? 'level' : (mine > theirs ? 'you are ahead' : m.name + ' is ahead');
    return `<div class="duelcard">
      <div class="duelhead"><b>Flying with ${m.name}</b><span class="duelstate${d.state === 'live' ? ' on' : ''}">${d.state === 'pending' ? 'pending' : 'live'}</span></div>
      <div class="formula">${name} · ${fmtDur(Math.round(d.target / 60000))} · ${ahead}</div>
      <div class="flybars">
        <div class="flyrow"><span>You</span><div class="flytr"><i style="width:${pct(mine)}%"></i></div><b>${Math.round(mine / 60000)}m</b></div>
        <div class="flyrow"><span>${m.name}</span><div class="flytr"><i style="width:${pct(theirs)}%"></i></div><b>${Math.round(theirs / 60000)}m</b></div>
      </div>
      <button class="bbtn" data-act="flystart" data-id="${d.id}">Fly it now</button>
      <button class="bbtn ghost" data-act="flytheirs" data-id="${d.id}">Mark 10 min for ${m.name}</button>
    </div>`;
  };
  const live = duels.map(d => {
    const m = crewList().find(x => x.id === d.who) || { name: 'Someone', color: '#999' };
    if (d.kind === 'fly') return flyCard(d);
    const both = duelDaysBoth(d);
    const ticked = !!(d.theirs || {})[todayK];
    return `<div class="duelcard">
      <div class="duelhead"><b>${d.kind === 'streak' ? 'Streak with ' + m.name : 'Challenge · ' + m.name}</b>
        <span class="duelstate${d.state === 'live' ? ' on' : ''}">${d.state === 'pending' ? 'pending' : 'live'}</span></div>
      <div class="formula">${duelStatus(d)}</div>
      ${d.kind === 'streak'
        ? `<div class="formula dim">${both.length} day${both.length === 1 ? '' : 's'} studied by both · you ${duelMyDays().length}, them ${Object.keys(d.theirs || {}).length}</div>
           <button class="bbtn${ticked ? '' : ' ghost'}" data-act="dueltheirs" data-id="${d.id}" aria-pressed="${ticked ? 'true' : 'false'}">${ticked ? m.name + ' studied today ✓' : m.name + ' studied today'}</button>`
        : `<div class="formula dim">${d.state === 'pending' ? 'Sent · not taken up yet' : 'Both sides tick their own days here'}</div>
           ${d.state === 'pending' ? `<button class="bbtn" data-act="duelaccept" data-id="${d.id}">They took it up</button>` : ''}`}
    </div>`;
  }).join('');
  return `
  <div class="crewhero">
    <div class="bsub">Your streak</div>
    <div class="crewbig"><b>${st.days}</b><span>${st.days === 1 ? 'day' : 'days'}</span></div>
    <div class="crewline">Best ${best} · a day counts at ${Math.round(STUDY_DAY_MS / 60000)} minutes · one rest day a week is allowed</div>
  </div>
  <div class="crewhero">
    <div class="bsub">Daily challenge</div>
    ${d0 ? `<div class="crewbig"><b>${d0.en || d0.id}</b></div>
      <div class="crewline">${fmtDur(d0.mins)} · ${fmtNum(d0.dist)} km from your start</div>
      <button class="btn sunset block" data-act="daily" style="margin-top:16px">Fly it now</button>`
      : `<div class="crewline">Every country you can reach is already landed, so there is no challenge left today.</div>`}
  </div>
  ${lbBoardHTML()}
  <div class="sec">Streak, challenge or fly with someone</div>
  ${people.length ? `<div class="duellist">${people.map(row).join('')}</div>`
    : `<div class="empty inline">Add someone below, then you can start a streak with them or send them a challenge.</div>`}
  ${live ? `<div class="sec">Going on</div>${live}` : ''}
  <div class="sec">Find someone on Rehla</div>
  <div class="crewadd"><input id="friendName" type="text" maxlength="32" placeholder="Their profile name" autocomplete="off">
    <button class="btn primary" data-act="friendfind">Find</button></div>
  ${SOCIAL.err ? `<div class="formula dim" style="margin-top:8px">${escName(SOCIAL.err)}</div>` : ''}
  ${(SOCIAL.results || []).length
    ? `<div class="duellist" style="margin-top:10px">${SOCIAL.results.map(p => `<div class="duelrow">
        <div class="grow"><div class="nm">${escName(p.name || 'Someone')}</div>
          <div class="meta">${p.bestStreak || 0} ${(p.bestStreak || 0) === 1 ? 'day' : 'days'} streak · ${Math.round(p.hours || 0)} h flown</div></div>
        <button class="btn ghost sm" data-act="friendadd" data-uid="${escName(p.uid)}">Add</button>
      </div>`).join('')}</div>`
    : `<div class="formula dim" style="margin-top:8px">${SOCIAL.term ? 'Nobody found with that name.' : 'Type at least two letters of the name they use on Rehla.'}</div>`}
  <div class="crewadd" style="margin-top:12px"><input id="crewName" type="text" maxlength="16" placeholder="Their name" autocomplete="off">
    <button class="btn primary" data-act="crewadd">Add</button></div>
  <div class="formula" style="margin-top:10px">Everyone here is on this phone, so both sides are ticked here. A streak that the other person ticks on their own phone needs the account backend, which this build does not have yet.</div>`;
}

/* ============ badges and month comparison ============ */
function badges(){
  const hrs = totalMs() / 3600000, ctry = Object.keys(S.landed).length, st = streakInfo();
  const regs = {};
  for (const c of C){ const r = regs[c.reg] = regs[c.reg] || { t:0, d:0 }; r.t++; if (S.landed[c.id]) r.d++; }
  const cleared = Object.entries(regs).filter(([k, v]) => v.d === v.t).length;
  const night = (S.sessions || []).some(x => { const hh = new Date(x.t).getHours(); return hh >= 0 && hh < 5; });
  return [
    { n:'First landing',     on: ctry >= 1 },
    { n:'10 countries',      on: ctry >= 10 },
    { n:'25 countries',      on: ctry >= 25 },
    { n:'7-day streak',      on: st.best >= 7,  days: 7 },
    { n:'30-day streak',     on: st.best >= 30, days: 30 },
    { n:'100-day streak',    on: st.best >= 100, days: 100 },
    { n:'10 hours',          on: hrs >= 10 },
    { n:'50 hours',          on: hrs >= 50 },
    { n:'100 hours',         on: hrs >= 100 },
    { n:'A continent cleared', on: cleared >= 1 },
    { n:'1,000 km reach',    on: S.reach >= 1000 },
    { n:'5,000 km reach',    on: S.reach >= 5000 },
    { n:'Night flight',      on: night }
  ];
}
function monthCompare(){
  const now = new Date();
  const mk = d => d.getFullYear() * 12 + d.getMonth();
  const cur = mk(now), prev = cur - 1;
  let a = 0, b = 0, ca = 0, cb = 0;
  for (const x of S.sessions || []){
    const k = mk(new Date(x.t));
    if (k === cur) a += x.ms; else if (k === prev) b += x.ms;
  }
  if (S.active && S.active.running) a += Math.max(0, elapsed() - (S.active.base || 0));
  for (const id in S.landed){
    const k = mk(new Date(S.landed[id].at));
    if (k === cur) ca++; else if (k === prev) cb++;
  }
  const delta = b > 0 ? (a - b) / b * 100 : null;
  return { a, b, ca, cb, delta };
}

function progressHTML(){
  const map = dayMap(), today = new Date(), todayK = dayKey(today);
  const st = streakInfo();
  const dots = st.last7.map(x => `<span class="sdot ${x.state}"></span>`).join('');
  const streakCard = `<div class="streakcard">
      <div class="sc-left"><b>${st.days}</b><span>day streak</span></div>
      <div class="sc-right"><div class="dots">${dots}</div>
        <div class="sc-meta">${st.restLeft ? '1 rest day left this week' : 'rest day used this week'} · best ${st.best}</div></div>
    </div>`;
  const total = C.length, done = Object.keys(S.landed).length;
  const days = [];
  for (let i = 13; i >= 0; i--){ const d = new Date(today); d.setDate(d.getDate() - i);
    const k = dayKey(d); days.push({k, ms: map[k] || 0, label: String(d.getDate())}); }
  const max = Math.max(3600000, ...days.map(x => x.ms));
  const wk = []; for (let i = 0; i < 7; i++){ const d = new Date(today); d.setDate(d.getDate() - i); wk.push(dayKey(d)); }
  const sum = ks => ks.reduce((a, k) => a + (map[k] || 0), 0);
  const monthMs = Object.keys(map).filter(k => k.startsWith(todayK.slice(0, 7))).reduce((a, k) => a + map[k], 0);
  const h = ms => ms >= 36000000 ? Math.round(ms / 3600000) : (ms / 3600000).toFixed(1);
  const bars = days.map(x => `<div class="col"><div class="bar-v" style="height:${Math.max(2, x.ms / max * 100).toFixed(1)}%"></div><span>${x.label}</span></div>`).join('');
  const regions = {};
  for (const c of C){ const r = regions[c.reg] = regions[c.reg] || {t:0,d:0}; r.t++; if (S.landed[c.id]) r.d++; }
  const rbars = Object.entries(regions).sort((a,b) => b[1].t - a[1].t).map(([r, v]) => {
    const p = v.d / v.t * 100;
    return `<div class="prog"><div class="top"><b>${r}</b><span>${v.d} / ${v.t} · ${p.toFixed(0)}%</span></div><div class="track"><i style="width:${p.toFixed(1)}%"></i></div></div>`;
  }).join('');
  const mc = monthCompare();
  const hrsA = (mc.a / 3600000), hrsB = (mc.b / 3600000);
  const deltaTxt = mc.delta === null
    ? (mc.a > 0 ? 'first month of study' : 'nothing logged yet')
    : (mc.delta >= 0 ? '+' + mc.delta.toFixed(0) + '% vs last month' : mc.delta.toFixed(0) + '% vs last month');
  const monthCard = `<div class="monthbcard">
      <div class="mc-row mc-head"><span></span><span>hours</span><span>countries</span></div>
      <div class="mc-row"><span>This month</span><b>${hrsA.toFixed(1)}</b><b>${mc.ca}</b></div>
      <div class="mc-row"><span>Last month</span><b>${hrsB.toFixed(1)}</b><b>${mc.cb}</b></div>
      <div class="mc-delta">${deltaTxt}</div>
    </div>`;
  const bd = badges();
  const badgeGrid = `<div class="badges">${bd.map(x =>
    `<div class="badge ${x.on ? 'on' : ''}"><span>${x.n}</span></div>`).join('')}</div>`;
  /* the share action is its own row, not a box crammed into the badge: the pill
     says what the badge is, the row says what you can do with it */
  const shareable = bd.filter(x => x.days && x.on);
  const badgeShare = shareable.length
    ? `<div class="sec">Share a badge</div>` + shareable.map(x =>
        `<div class="brow"><span>${x.n}</span><button class="btn ghost sm" data-act="badgeshare" data-days="${x.days}">Share image</button></div>`).join('')
      + `<div class="formula" style="margin-top:8px">A badge is earned once. A broken streak does not take it back.</div>`
    : `<div class="formula" style="margin-top:8px">A badge is earned once. A broken streak does not take it back.</div>`;
  return `${streakCard}<div class="big"><b>${(done / total * 100).toFixed(1)}%</b><span>of the world</span></div>
    <div class="stats3">
      <div><b>${h(map[todayK] || 0)}</b><span>hours today</span></div>
      <div><b>${h(sum(wk))}</b><span>last 7 days</span></div>
      <div><b>${h(totalMs())}</b><span>all time</span></div>
    </div>
    ${monthCard}
    <div class="sec">Last 14 days</div>
    <div class="chart">${bars}</div>
    <div class="sec">By subject</div>
    ${subjectBars()}
    <div class="sec">Badges</div>
    ${badgeGrid}
    ${badgeShare}
    <div class="sec">Achievements</div>
    <div class="ach">${achievements().map(x => `<div><b>${x.t}</b><span>${x.v}</span></div>`).join('')}</div>
    <div class="sec">Continents</div>
    ${rbars}
    <div class="formula">${h(totalMs())} h studied · ${S.flights} flights · ${done} countries<br>Reach ${fmtNum(S.reach)} km — every landing adds ${STEP} km.</div>`;
}
/* the public card: what anyone signed in may see about an account */
function profileCardHTML(c){
  const h = ms => ms >= 3600000 ? (Math.round(ms / 360000) / 10) + ' h' : Math.max(1, Math.round(ms / 60000)) + ' min';
  return `<div class="stats3" style="margin-top:6px">
      <div><b>${c.level || 1}</b><span>level</span></div>
      <div><b>${h(c.bestMs || 0)}</b><span>longest study</span></div>
      <div><b>${c.bestStreak || 0}</b><span>best streak</span></div>
    </div>
    <div class="sec">Studied with</div>
    ${(c.withWhom && c.withWhom.length)
      ? `<div class="list">${c.withWhom.map(n => `<div class="item"><div class="grow"><div class="nm">${n}</div></div></div>`).join('')}</div>`
      : `<div class="empty inline">Nobody added to their crew yet.</div>`}`;
}
/* a photo is shrunk before it is sent: the free plan has no file storage, so the
   image travels inside the message record and must stay small */
function wireGroup(){
  const f = $('gPhoto');
  if (f) f.addEventListener('change', () => {
    const file = f.files && f.files[0];
    if (!file || !GROUP) return;
    (async () => {
      let dataUrl;
      try{ dataUrl = await shrinkImage(file, 512); }
      catch(e){ toast('Could not read that photo'); return; }
      try{
        const m = await loadAuth(); const u = ACCOUNT.user; if (!u) return;
        await m.sendGroupMessage(GROUP.id, u.uid, S.profile.name || u.displayName || '', '', dataUrl);
      }catch(e){ toast('Photo did not send'); }
    })();
  });
  const box = $('gText');
  if (box) box.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); box.blur(); box.focus(); document.querySelector('[data-act="gsend"]').click(); } });
}

function groupHTML(){
  const g = GROUP;
  if (!g) return `<div class="empty">Open a work group from Crew.</div>`;
  const h = ms => ms >= 3600000 ? (Math.round(ms / 360000) / 10) + ' h' : Math.max(1, Math.round(ms / 60000)) + ' min';
  const me = ACCOUNT.user ? ACCOUNT.user.uid : null;
  const msgs = GROUP_MSGS.map(m => {
    const mine = m.from === me;
    const when = m.at && m.at.toDate ? m.at.toDate().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
    return `<div class="msg${mine ? ' mine' : ''}">
      ${mine ? '' : `<div class="who">${m.fromName || 'Someone'}</div>`}
      ${m.image ? `<img src="${m.image}" alt="" style="max-width:100%;border-radius:12px;display:block;margin-bottom:6px">` : ''}
      ${m.text ? `<div class="txt">${m.text.replace(/</g, '&lt;')}</div>` : ''}
      <div class="when">${when}</div></div>`;
  }).join('');
  const members = g.members || [];
  const nameOf = uid => uid === me ? 'You' : ((SOCIAL.friends || []).find(f => f.uid === uid) || {}).name || 'Traveller';
  const memberRows = members.map(uid => `<div class="item">
      <div class="grow"><div class="nm">${nameOf(uid)}</div></div></div>`).join('');
  const addable = (SOCIAL.friends || []).filter(f => members.indexOf(f.uid) === -1);
  const addRows = addable.map(f => `<div class="item">
      <span class="flagbox" style="width:34px;height:34px;border-radius:50%;overflow:hidden">${face(f)}</span>
      <div class="grow"><div class="nm">${f.name || 'Traveller'}</div></div>
      <button class="btn ghost sm" data-act="gadd" data-uid="${f.uid}" data-name="${(f.name || '').replace(/"/g, '')}">Add</button></div>`).join('');
  return `<div class="notice">A work group is for people who study together. Everyone in it sees the messages and the photos sent here.</div>
    <div class="gcols">
      <div class="colA">
        <div class="sec">Members (${members.length})</div>
        <div class="list">${memberRows}</div>
        <div class="sec">Add someone</div>
        ${addRows ? `<div class="list">${addRows}</div>`
          : `<div class="empty inline">${(SOCIAL.friends || []).length ? 'Everyone you are friends with is already in this group.' : 'Add a friend in Crew first, then you can put them in a group.'}</div>`}
      </div>
      <div class="colB">
        ${GROUP_ERR ? `<div class="notice warn">${GROUP_ERR}</div>` : ''}
        <div class="sec">Messages</div>
        <div class="msgs" id="msgs">${msgs || `<div class="empty inline">No messages yet. Say hello.</div>`}</div>
        <div class="crewadd" style="margin-top:10px">
          <input id="gText" type="text" maxlength="500" placeholder="Write a message" autocomplete="off" value="${(GROUP_DRAFT || '').replace(/"/g, '&quot;')}">
          <button class="btn primary" data-act="gsend">Send</button>
        </div>
        <div class="row" style="margin-top:8px">
          <input id="gPhoto" type="file" accept="image/*" style="display:none" data-act="gphotoinput">
          <button class="btn ghost grow" data-act="gphoto">Send a photo</button>
        </div>
        <div class="sec">Voice</div>
        <div class="notice">Live voice rooms are not available yet. They need a relay server the project does not have, so nothing here pretends to connect.</div>
      </div>
    </div>`;
}

function friendHTML(){
  const f = FRIEND;
  if (!f) return `<div class="empty">Open a friend from Crew.</div>`;
  return `<div class="dest" style="margin:6px 2px 12px">
      ${f.photo ? `<img src="${f.photo}" alt="" referrerpolicy="no-referrer" style="width:56px;height:56px;border-radius:50%;object-fit:cover;display:block">`
        : `<span style="width:56px;height:56px;border-radius:50%;background:var(--fill-1);display:grid;place-items:center;font-weight:600;font-size:22px;color:var(--label-2)">${(f.name||'?').charAt(0).toUpperCase()}</span>`}
      <div class="grow"><div class="nm" style="font-size:20px">${f.name || 'Traveller'}</div>
        <div class="meta">${f.hours || 0} hours studied in total</div></div></div>
    ${profileCardHTML(f)}
    <div class="formula">Level: every 5 hours of study is a level. Longest study is their best single flight. Best streak is the most days in a row they studied.</div>`;
}

function countryHTML(){
  /* Every country's page: the sourced structural record, nothing invented.
     Facts come from the world data (capital, currency, independence, area, population),
     and a country with no sourced facts simply shows none. */
  const c = sel;
  if (!c) return `<div class="empty">Pick a country on the globe first.</div>`;
  const landed = !!S.landed[c.id];
  const reachable = c.dist <= S.reach;
  const facts = (c.f || []);
  return `<div class="dest" style="margin:6px 2px 14px">${flagHTML(c,'lg')}
      <div class="grow"><div class="meta" style="font-size:14px">${c.sub} · ${c.reg}</div>
        ${c.ar ? `<div class="nm" style="font-size:17px;margin-top:2px">${c.ar}</div>` : ''}</div></div>
    <div class="list">
      <div class="item"><div class="grow"><div class="nm">${fmtDur(c.mins)}</div>
        <div class="meta">Study time from ${origin().label}</div></div>
        <span class="tag">${fmtNum(c.dist)} km</span></div>
      <div class="item"><div class="grow"><div class="nm">${landed ? 'Landed' : reachable ? 'In reach' : 'Beyond your reach'}</div>
        <div class="meta">${landed ? 'In your passport since ' + dayLabel(S.landed[c.id] && S.landed[c.id].at)
          : reachable ? 'You can fly this one today'
          : fmtNum(Math.max(0, c.dist - S.reach)) + ' km further than your reach'}</div></div></div>
    </div>
    ${facts.length ? `<div class="sec">About ${c.en}</div>
      <div class="list">${facts.map(f => `<div class="item"><div class="grow"><div class="meta" style="font-size:15px;color:var(--label)">${f}</div></div></div>`).join('')}</div>`
      : `<div class="sec">About ${c.en}</div><div class="empty inline">No sourced facts for this country yet.</div>`}
    <div class="row" style="margin-top:14px">
      ${landed ? `<button class="btn ghost grow" data-act="close">Close</button>`
        : reachable ? `<button class="btn primary grow" data-act="start">Start flight</button><button class="btn ghost" data-act="close">✕</button>`
        : `<button class="btn ghost grow" data-act="close">Close</button>`}
    </div>
    <div class="formula">Flight time = great-circle distance to the capital ÷ 850 km/h + 30 min for taxi, climb and descent.<br>
    Facts are structural and sourced from the country data; where one is missing it is left out.</div>`;
}

/* ============ ads ============
   AdSense needs his own account, an approved site and a publisher ID.
   Nothing loads until AD_CLIENT holds one, so the app is unchanged today
   and switches on the moment he pastes it in. */
/* the visitor count: one number, counted once per browser session */
let VISITS = null;
/* ?ref=instagram in the link: one extra count on that channel's own counter, so
   he can see which channel brought people. A label only — no IP, no fingerprint,
   nothing about the person. */
function refParam(){
  try{
    const r = (new URLSearchParams(location.search).get('ref') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    return r;
  }catch(e){ return ''; }
}
async function loadVisits(){
  try{
    const m = await loadAuth();
    const first = !sessionStorage.getItem('rehla.visit');
    const n = first ? await m.countVisit() : await m.readVisits();
    if (first){
      sessionStorage.setItem('rehla.visit', '1');
      const ref = refParam();
      if (ref && !sessionStorage.getItem('rehla.ref')){
        sessionStorage.setItem('rehla.ref', ref);
        try{ await m.countRef(ref); }catch(e){}
      }
    }
    VISITS = n || 0;
    const el = $('visitN'), wrap = $('visitWrap');
    if (el) el.textContent = VISITS.toLocaleString('en-GB');
    if (wrap) wrap.hidden = false;
  }catch(e){}
}
const AD_CLIENT = '';                                  /* e.g. 'ca-pub-1234567890123456' */
const AD_SLOTS = { board: '', countries: '' };         /* optional numeric slot ids */
let ADS_READY = false;
function adsOn(){ return !!AD_CLIENT; }
function initAds(){
  if (!adsOn() || ADS_READY) return;
  ADS_READY = true;
  const s = document.createElement('script');
  s.async = true; s.crossOrigin = 'anonymous';
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(AD_CLIENT);
  document.head.appendChild(s);
}
function adSlot(name){
  if (!adsOn()) return '';
  return `<div class="adbox"><span class="adlabel">Ad</span>
    <ins class="adsbygoogle" style="display:block" data-ad-client="${AD_CLIENT}"
      ${AD_SLOTS[name] ? `data-ad-slot="${AD_SLOTS[name]}"` : ''} data-ad-format="auto" data-full-width-responsive="true"></ins></div>`;
}
function pushAds(){
  if (!adsOn()) return;
  for (const el of document.querySelectorAll('ins.adsbygoogle')){
    if (el.getAttribute('data-adsbygoogle-status')) continue;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch(e){}
  }
}

/* ============ the scoreboard: the app's first screen ============
   Every number here is computed from what he actually did in Rehla.
   Water and sleep are the only two he fills himself. */
let VIEW = 'board';
const WATER_GOAL = 8;
function mondayOf(d){ const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); x.setHours(0,0,0,0); return x; }
function hrsOf(ms){ return Math.round(ms / 36000) / 100; }
function hhmm(ms){ const m = Math.round((ms || 0) / 60000); const h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : `${m}m`; }
function boardWeek(){
  const mon = mondayOf(new Date()), out = [];
  for (let i = 0; i < 7; i++){
    const d = new Date(mon); d.setDate(mon.getDate() + i);
    const k = dayKey(d);
    const items = (S.sessions || []).filter(x => dayKey(new Date(x.t)) === k);
    out.push({ d, k, items, ms: items.reduce((a, b) => a + (b.ms || 0), 0) });
  }
  return out;
}
/* How much of the habit is actually done this month: the days ticked divided by
   the days of the month that have already passed, never the future ones. A habit
   that started after the 1st is counted from its first day, so a brand new habit
   reads 100% the day he ticks it instead of 3%. */
function habMonthStat(r){
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth(), today = now.getDate();
  const monthEnd = new Date(y, m + 1, 0).getDate();
  let from = 1;
  if (r.since){
    const s = new Date(String(r.since) + 'T00:00:00');
    if (isFinite(s.getTime()) && s.getFullYear() === y && s.getMonth() === m) from = Math.max(1, s.getDate());
  }
  if (from > today) return { done: 0, days: 1, fill: 0, pct: 0 };
  let days = 0, done = 0;
  /* every tick this month counts, including one dated later in the month: that is
     the only way the glass can be asked to overflow, and clamping it would hide
     work he actually did */
  for (let d = from; d <= monthEnd; d++){
    if (d <= today) days++;
    if (habOn(r, dayKey(new Date(y, m, d)))) done++;
  }
  const fill = days ? done / days : 0;
  return { done, days, fill, pct: Math.round(fill * 100) };
}
const GLASS_AT = {};
/* the level a glass was drawn at last time, so a press can be seen filling it
   instead of the card simply reappearing at its new height */
function glassAnimate(){
  const list = Array.prototype.slice.call(document.querySelectorAll('.glliq[data-to]'));
  if (!list.length) return;
  requestAnimationFrame(() => {
    for (const g of list){
      const to = g.getAttribute('data-to');
      g.style.transform = 'translateY(' + to + 'px)';
      g.removeAttribute('data-to');
    }
  });
}
/* The water glass. One glass of water is one eighth of it, the surface is never a
   flat line, and past the target it reaches the rim and spills: a thin trickle and
   single drops, a little at a time. */
function waterGlassHTML(water){
  const goal = WATER_GOAL || 8;
  const f = water / goal;
  /* a glass that is exactly at the target sits full with a little headspace under
     the rim; only past the target does the water reach the rim and start to spill */
  const shown = f <= 1 ? f * 0.88 : 1 + Math.min(f - 1, 0.18);
  /* the inside of the glass runs from y 11.6 (rim) to 78.6 (floor) */
  const surf = Math.round((78.6 - 67 * Math.min(shown, 1.18)) * 10) / 10;
  const over = water > goal;
  const was = GLASS_AT.water;
  const from = was === undefined ? surf : was;
  GLASS_AT.water = surf;
  const rise = (was !== undefined && Math.abs(was - surf) > 0.4) ? ` data-to="${surf}"` : '';
  return `<svg class="wgl${over ? ' over' : ''}" viewBox="0 0 60 88" width="64" height="94" aria-hidden="true" focusable="false">
    <defs><clipPath id="wgc"><path d="M11.6 11.8 L15.4 76.2 A5.6 5.6 0 0 0 21 81.2 H39 A5.6 5.6 0 0 0 44.6 76.2 L48.4 11.8 Z"/></clipPath></defs>
    <g clip-path="url(#wgc)">
      <g class="glliq" style="transform:translateY(${from}px)"${rise}>
        <path class="glwave" d="M-36 0 q6 -1.7 12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 t12 0 V96 H-36 Z"/>
      </g>
    </g>
    <path class="glbody" d="M9.4 10 L13.4 76.8 A6.6 6.6 0 0 0 20 83.2 H40 A6.6 6.6 0 0 0 46.6 76.8 L50.6 10"/>
    <ellipse class="glrim" cx="30" cy="10" rx="20.6" ry="3.4"/>
    ${over ? `<path class="glspill" d="M48.4 12.4 q4.8 6.6 3.2 17.4"/>
      <circle class="gldrop d1" cx="53.4" cy="34" r="3"/>
      <circle class="gldrop d2" cx="55" cy="46" r="2.4"/>
      <circle class="gldrop d3" cx="52.6" cy="57" r="1.9"/>` : ''}
  </svg>`;
}
function habStreak(r){
  let n = 0, g = 0, d = new Date(); const todayK = dayKey();
  while (g++ < 400){
    const k = dayKey(d);
    if (r.days[k]) n++;
    else if (k === todayK) { /* today is still open */ }
    else break;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
/* The stats card: day, month or year, always as bars whose height is the time.
   A square-root scale keeps a normal day visible next to his best one. */
function statsRange(){ return (S.statsRange === 'day' || S.statsRange === 'year') ? S.statsRange : 'month'; }
function statsData(){
  const r = statsRange();
  const now = new Date();
  const byDay = {};
  for (const x of (S.sessions || [])){
    if ((x.ms || 0) < 60000) continue;
    const k = dayKey(new Date(x.t));
    byDay[k] = (byDay[k] || 0) + x.ms;
  }
  const bars = [], labels = [];
  if (r === 'day'){
    const k = dayKey(now);
    const per = new Array(24).fill(0);
    for (const x of (S.sessions || [])){
      if ((x.ms || 0) < 60000) continue;
      const d = new Date(x.t);
      if (dayKey(d) !== k) continue;
      per[d.getHours()] += x.ms;
    }
    for (let h = 0; h < 24; h++){ bars.push({ ms: per[h], label: h }); labels.push(h % 6 === 0 ? String(h) : ''); }
    return { bars, labels, total: per.reduce((a, b) => a + b, 0), unit: 'today', best: 0 };
  }
  if (r === 'year'){
    const y = now.getFullYear();
    const per = new Array(12).fill(0);
    for (const k in byDay){ const d = new Date(k + 'T12:00:00'); if (d.getFullYear() === y) per[d.getMonth()] += byDay[k]; }
    const M = ['J','F','M','A','M','J','J','A','S','O','N','D'];
    for (let m = 0; m < 12; m++){ bars.push({ ms: per[m], label: M[m] }); labels.push(M[m]); }
    return { bars, labels, total: per.reduce((a, b) => a + b, 0), unit: String(y), best: 0 };
  }
  const y = now.getFullYear(), m = now.getMonth();
  const dim = new Date(y, m + 1, 0).getDate();
  const per = new Array(dim).fill(0);
  let best = 0, bestDay = 0;
  for (let d = 1; d <= dim; d++){
    const k = dayKey(new Date(y, m, d));
    per[d - 1] = byDay[k] || 0;
    if (per[d - 1] > best){ best = per[d - 1]; bestDay = d; }
  }
  for (let d = 1; d <= dim; d++){ bars.push({ ms: per[d - 1], label: d }); labels.push(d === 1 || d % 5 === 0 ? String(d) : ''); }
  return { bars, labels, total: per.reduce((a, b) => a + b, 0), unit: new Date(y, m, 1).toLocaleDateString('en-GB', { month: 'long' }), best, bestDay };
}
function statsHTML(){
  const r = statsRange();
  const { bars, labels, total, unit, best, bestDay } = statsData();
  const max = Math.max.apply(null, bars.map(x => x.ms).concat([1]));
  const cols = bars.map(x => {
    const h = x.ms ? Math.max(6, Math.round(Math.sqrt(x.ms / max) * 100)) : 3;
    return `<i class="ybar${x.ms ? ' on' : ''}" style="height:${h}%" title="${x.ms ? hrsOf(x.ms).toFixed(1) + 'h' : 'nothing'}"></i>`;
  }).join('');
  const labs = labels.map(t => `<i>${t}</i>`).join('');
  const seg = [['day', 'Day'], ['month', 'Month'], ['year', 'Year']].map(([k, nm]) =>
    `<button class="sseg-b${r === k ? ' on' : ''}" data-act="srange" data-r="${k}" aria-pressed="${r === k}">${nm}</button>`).join('');
  const sub = r === 'month' && best
    ? `Best day ${bestDay} · ${hrsOf(best).toFixed(1)}h`
    : r === 'year' ? 'Twelve months of study' : 'Hours of study today';
  return `<div class="shead"><div class="sseg">${seg}</div>
      <div class="stot"><b>${hrsOf(total).toFixed(1)}</b><span>hours ${unit}</span></div></div>
    <div class="ybars">${cols}</div><div class="ylabels">${labs}</div>
    <div class="bfoot">${sub}</div>`;
}
function boardHeat(rows){
  const now = new Date(), y = now.getFullYear(), total = rows.length || 1;
  const dec31 = new Date(y, 11, 31);
  const first = new Date(y, 0, 1); first.setDate(1 - first.getDay());
  const cols = [];
  for (let d = new Date(first); d <= dec31; d.setDate(d.getDate() + 1)){
    const k = dayKey(d);
    let n = 0; for (const r of rows) if (r.days[k]) n++;
    const inYear = d.getFullYear() === y && d <= now;
    cols.push(!inYear ? -1 : (n === 0 ? 0 : Math.min(4, Math.ceil(n / total * 4))));
  }
  const weeks = []; for (let i = 0; i < cols.length; i += 7) weeks.push(cols.slice(i, i + 7));
  return `<div class="hyear">${weeks.map(w => `<div class="hweek">${Array.from({ length: 7 }, (_, i) => {
    const v = w[i]; return `<i class="hyc${v > 0 ? ' l' + v : ''}${v === -1 ? ' out' : ''}"></i>`; }).join('')}</div>`).join('')}</div>`;
}
function radarSVG(){
  const bySub = {};
  for (const s of S.sessions || []){ const n = s.sub || 'Other'; bySub[n] = (bySub[n] || 0) + (s.ms || 0); }
  const parts = Object.entries(bySub).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (parts.length < 3) return `<div class="bempty">Fly a few sessions and your subjects appear here.</div>`;
  const max = Math.max(...parts.map(p => p[1])) || 1, N = parts.length, cx = 100, cy = 100, R = 66;
  const pt = (i, r) => { const a = -Math.PI / 2 + i * 2 * Math.PI / N; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  let rings = '';
  for (const f of [0.34, 0.67, 1]) rings += `<polygon points="${Array.from({ length: N }, (_, i) => pt(i, R * f).join(',')).join(' ')}" fill="none" stroke="var(--sep)" stroke-width="1"/>`;
  let spokes = '';
  for (let i = 0; i < N; i++){ const [x, y] = pt(i, R); spokes += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--sep)" stroke-width="1"/>`; }
  const shape = parts.map((p, i) => pt(i, R * Math.max(.12, p[1] / max)).join(',')).join(' ');
  const labels = parts.map((p, i) => { const [x, y] = pt(i, R + 16);
    return `<text x="${x}" y="${y}" font-size="9.5" fill="var(--label-3)" text-anchor="middle" dominant-baseline="middle">${p[0]}</text>`; }).join('');
  return `<svg class="bradar" viewBox="0 0 200 200" role="img" aria-label="Where your study time goes">${rings}${spokes}
    <polygon points="${shape}" fill="rgba(10,132,255,.16)" stroke="var(--accent)" stroke-width="1.6" stroke-linejoin="round"/>${labels}</svg>`;
}
function boardHTML(){
  const wk = boardWeek(), rows = habitRows(), st = streakInfo(), todayK = dayKey();
  const badgesOn = badgeCount();
  const hours = hrsOf(totalMs());
  const landed = Object.keys(S.landed || {}).length;
  const weekMs = wk.reduce((a, b) => a + b.ms, 0);
  const water = (S.water || {})[todayK] || 0;
  const sleep = (S.sleep || {})[todayK];
  const ring = (pct, big, small, col) => `<div class="bring">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="41" fill="none" stroke="var(--fill-1)" stroke-width="10"/>
        <circle cx="50" cy="50" r="41" fill="none" stroke="${col}" stroke-width="10" stroke-linecap="round"
          stroke-dasharray="${(Math.max(0, Math.min(1, pct)) * 257).toFixed(1)} 257" transform="rotate(-90 50 50)"/></svg>
      <div class="bring-n"><b>${big}</b><span>${small}</span></div></div>`;
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  /* one row per day: the day, its sessions, and the day's total. An empty day
     is a thin quiet row, not a hole in the week. */
  const weekBoard = wk.map((d, i) => `<div class="wrow${d.k === todayK ? ' now' : ''}">
      <div class="wrd">${DAYS[i]}<i>${d.d.getDate()}</i></div>
      <div class="wrsess">${d.items.length
        ? d.items.map(x => { const c = byId.get(x.id);
            return `<span class="wpill"><b>${c ? (c.en || c.id) : (x.id || 'Study')}</b><i>${Math.round((x.ms || 0) / 60000)}m${x.sub ? ' · ' + x.sub : ''}</i></span>`; }).join('')
        : '<span class="wempty">nothing</span>'}</div>
      <div class="wrtot">${d.ms ? hhmm(d.ms) : ''}</div>
    </div>`).join('');
  const bestDay = wk.reduce((a, b) => (b.ms > a.ms ? b : a), wk[0]);
  const longest = (S.sessions || []).reduce((a, b) => Math.max(a, b.ms || 0), 0);
  const habitsToday = rows.map(r => ({ ...r, on: habOn(r, todayK), src: habSource(r, todayK), streak: habStreak(r) }));

  const now = new Date();
  /* the calendar was refused at sign-in: say it once, in one line, with the one
     thing that fixes it */
  const calLine = (S.calendarNote && !(Array.isArray(S.classes) && S.classes.length))
    ? `<div class="notice" style="display:flex;gap:10px;align-items:center;justify-content:space-between">
        <span>You are signed in with Google, but the calendar was not shared${(S.calDiag && S.calDiag.error) ? ' (' + S.calDiag.error + ')' : ''}, so your classes are not on the board.</span>
        <button class="btn ghost sm" data-act="calconnect" style="flex:none">Add calendar</button></div>`
    : '';
  return `
  <div class="bhead"><h1>Your board</h1></div>
  ${calLine}
  <div class="bcard bhabits">
    <div class="bsub">Today's habits</div>
    <div class="hbcards">${habitsToday.map(r => habCardHTML(r, todayK)).join('')}${habAddHTML()}</div>
    ${classDayHTML()}
  </div>
  <p class="bdate">${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
  <div class="bgrid">
    <div class="bcard bring-card"><div class="bsub">Best streak</div>${ring(st.best / 30, st.best, st.best === 1 ? 'day' : 'days', '#0aa3a3')}
      <div class="bfoot">${st.days} running now</div></div>
    <div class="bcard bstrip-card">
      <div class="bstat"><b>${landed}</b><span>countries landed</span></div>
      <div class="bstat"><b>${hrsOf(weekMs).toFixed(1)}</b><span>hours this week</span></div>
    </div>
    <div class="bcard byear bstudy"><div class="bsub">Study time</div>
      <div class="bstudytop">
        <div class="bstudying">${ring(hours / 40, hours.toFixed(1), 'hours total', 'var(--accent)')}</div>
        <div class="bstudymeta"><b>${hours.toFixed(1)}</b><span>hours total</span><em>${todayMsLine(wk, todayK)}</em></div>
      </div>
      ${statsHTML()}
      <button class="flink bstart" data-act="startstudy">Start a flight</button></div>
    <div class="bcard bwide"><div class="bsub">This week</div><div class="wboard">${weekBoard}</div></div>
    <div class="bcard"><div class="bsub">The week in numbers</div><div class="bnums">
      <div><b>${wk.reduce((a, b) => a + b.items.length, 0)}</b><span>sessions</span></div>
      <div><b>${hrsOf(weekMs).toFixed(1)}</b><span>hours</span></div>
      <div><b>${longest ? hhmm(longest) : '0m'}</b><span>longest flight</span></div>
      <div><b>${bestDay.ms ? DAYS[wk.indexOf(bestDay)] : '-'}</b><span>best day</span></div>
    </div></div>
    <div class="bcard"><div class="bsub">Water</div>
      <div class="bwater"><div class="wglnum"><b>${water}<span>/${WATER_GOAL}</span></b><em>glasses today</em></div>${waterGlassHTML(water)}</div>
      <div class="bbtns"><button class="bbtn" data-act="wateradd">Add a glass</button>${water ? '<button class="bbtn ghost" data-act="watersub">Remove</button>' : ''}</div></div>
    <div class="bcard"><div class="bsub">Sleep</div>
      <div class="bsleep"><b>${sleep != null ? Number(sleep).toFixed(1) : '-'}</b><span>hours last night</span></div>
      <div class="brow2"><input id="sleepIn" type="number" min="0" max="16" step="0.5" inputmode="decimal" value="${sleep != null ? sleep : ''}" placeholder="e.g. 7.5" aria-label="Hours slept last night"><span>h</span></div></div>
    <div class="bcard"><div class="bsub">Subjects</div>${radarSVG()}</div>
    ${heatCardHTML()}
    ${adSlot('board')}
  </div>
  <div class="bfoot2"><button class="flink" data-act="shareopen">Share your journey</button><span class="fdot">·</span><button class="flink" data-act="shareweek">This week</button><span class="fdot">·</span><button class="flink" data-act="badgesopen">${badgesOn} <span>${badgesOn === 1 ? 'badge' : 'badges'}</span></button><span class="fdot">·</span><a href="privacy.html">Privacy</a><span id="visitWrap"${VISITS === null ? ' hidden' : ''}> · <span id="visitN">${VISITS === null ? '' : VISITS.toLocaleString('en-GB')}</span> visits</span></div>`;
}
function todayMsLine(wk, k){
  const d = wk.find(x => x.k === k);
  return d && d.ms ? hhmm(d.ms) + ' today' : 'nothing today yet';
}
/* One habit card, the same on the board and on the Habits page: icon, name,
   the menu, the check, five weeks of days and the streak. */
function habCardHTML(r, todayK){
  const cells = [];
  /* the grid is five weeks of days: the same window is the honest denominator
     for the percentage, so the number always matches the squares beside it */
  let doneDays = 0;
  for (let i = 34; i >= 0; i--){
    const t = new Date(); t.setDate(t.getDate() - i);
    const on = habOn(r, dayKey(t));
    if (on) doneDays++;
    cells.push(`<i class="hbc${on ? ' on' : ''}"></i>`);
  }
  const pct = r.cls ? 0 : habMonthStat(r).pct;
  const on = r.cls ? !!r.att : !!r.on;
  const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5.5 5.5L20 7"/></svg>';
  return `<div class="hbcard${r.cls && r.att ? ' att' : ''}" style="--c:${r.color}">
    <div class="hbtop">
      <span class="hbicon" aria-hidden="true">${r.icon ? habIconSVG(r.icon) : '<i class="hbmark"></i>'}</span>
      <span class="hbname">${habEsc(r.name)}${r.src ? ` <em>${r.src}</em>` : ''}</span>
      ${r.cls ? '' : `<button class="hbmenu" data-act="habmenu" data-h="${r.id}" aria-label="Options for ${habEsc(r.name)}">&#8943;</button>`}
      <button class="hbcheck${on ? ' on' : ''}" data-act="${r.cls ? 'ctick' : 'btick'}" data-h="${r.id}" data-d="${todayK}"
        aria-label="${r.cls ? (on ? 'Undo attended for ' : 'Mark attended: ') + habEsc(r.name) : 'Check ' + habEsc(r.name) + ' for today'}"
        aria-pressed="${on ? 'true' : 'false'}">${r.cls ? TICK : ''}</button>
    </div>
    <div class="hbbody"><div class="hbgrid">${cells.join('')}</div>
      <div class="hbstats">
        <div class="hbstat"><b>${(r.cls ? classStreak(r) : r.streak) ? (r.cls ? classStreak(r) : r.streak) + 'd' : '—'}</b><span>streak</span></div>
        ${r.cls ? '' : `<div class="hbstat"><b>${pct}%</b><span>this month</span></div>`}
      </div></div>
    ${r.cls ? `<div class="hbatt${r.att ? ' on' : ''}">${r.att ? TICK + '<span>Attended today</span>' : '<span>Tap to mark attended</span>'}</div>` : ''}
  </div>`;
}
function habAddHTML(){
  return `<button class="hbadd" data-act="habnew" aria-label="Add a habit">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>Add habit</span></button>`;
}

function renderBoard(){
  const el = $('board'), p = $('panel');
  if (!el) return;
  el.hidden = VIEW !== 'board';
  if (p) p.hidden = VIEW === 'board';   /* the board is a whole screen, not a card over the map */
  if (el.hidden) return;
  el.innerHTML = boardHTML();
  glassAnimate();
  pushAds();
}
function navHTML(){
  /* The phone's island: the same five destinations the desktop capsule carries,
     at full size, with room for a line about each. No settings live here. */
  const landed = Object.keys(S.landed || {}).length;
  const rows = [
    ['board','Your board', 'Hours, streak, habits, water, sleep and the week', ''],
    ['globe','Map', 'The globe, and every country you can reach', ''],
    ['boarding','Boarding', 'The countries in reach right now, as passes', ''],
    ['countries','Countries', `${C.length} countries · distance and flight time`, ''],
    ['share','Share', 'Your journey as a card you can post', ''],
    ['passport','Passport', landed ? `${landed} landed, with dates` : 'Every country you land, with dates', String(landed)],
    ['listen','Listen', 'Any YouTube link, playing while you fly', S.listen ? 'on' : ''],
    ['privacy','Privacy', 'What Rehla stores and what it does not', ''],
    ['account','Account', ACCOUNT.user ? (ACCOUNT.user.email || ACCOUNT.user.displayName || 'signed in') : 'Save your progress and keep it on every device', ACCOUNT.user ? (ACCOUNT.sync === 'ok' ? 'saved' : 'not saving') : 'guest']
  ];
  return `<div class="list" style="margin-top:6px">` + rows.map(([to,nm,meta,tag]) =>
    `<div class="item" data-act="go" data-to="${to}"><div class="grow"><div class="nm">${nm}</div>
      <div class="meta">${meta}</div></div>${tag ? `<span class="tag">${tag}</span>` : ''}</div>`).join('') + `</div>`;
}

/* ============ listen: any YouTube link ============ */
/* He changed this: songs are fine. Paste any YouTube link and it plays here.
   Saved links live with the rest of the progress, so they follow the account. */
/* Spotify playlists play through Spotify's own embed: their player, their rules.
   The audio is never pulled out of it. */
const spotifyId = (url) => {
  const u = String(url || '').trim();
  const m = u.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track)\/([A-Za-z0-9]{16,})/);
  return m ? { kind: m[1], id: m[2] } : null;
};
const ytId = (url) => {
  const u = String(url || '').trim();
  if (!u) return null;
  let m = u.match(/(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/|v\/)?([A-Za-z0-9_-]{11})/);
  if (m) return { kind:'video', id:m[1] };
  m = u.match(/[?&]list=([A-Za-z0-9_-]{10,})/);
  if (m) return { kind:'playlist', id:m[1] };
  m = u.match(/^([A-Za-z0-9_-]{11})$/);
  if (m) return { kind:'video', id:m[1] };
  return null;
};
const listenLinks = () => (S.listenLinks || []).filter(x => x && x.id);
/* The track every account starts with. It is a normal entry in the list: it can
   be removed by hand like any other, and once removed it does not come back. */
const DEFAULT_TRACK = '5gJZyE07sNw';
let PL_OPEN = null;
if (!S.listenSeeded){
  S.listenSeeded = true;
  if (!(S.listenLinks || []).some(x => x && x.id === DEFAULT_TRACK))
    S.listenLinks = [{ kind:'video', id:DEFAULT_TRACK, title:'', at:Date.now() }].concat(S.listenLinks || []);
  save();
}
/* YouTube will say what a video is called, if asked; when it will not, the row
   keeps its plain label rather than inventing one */
/* Spotify will say what a playlist is called, without a key */
async function spotifyTitle(sp){
  try{
    const r = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/' + sp.kind + '/' + sp.id));
    if (!r.ok) return;
    const j = await r.json();
    const row = (S.listenLinks || []).find(x => x && x.kind === 'spotify' && x.id === sp.id);
    if (row && j && j.title && !row.title){ row.title = String(j.title).slice(0, 120); save(); if (sheet.dataset.kind === 'listen') openSheet('listen'); }
  }catch(e){}
}
const TITLE_TRIED = new Set();
async function fetchTitle(id){
  if (TITLE_TRIED.has(id)) return;
  TITLE_TRIED.add(id);
  try{
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !j.title) return;
    const row = (S.listenLinks || []).find(x => x && x.id === id);
    if (row && !row.title){ row.title = String(j.title).slice(0, 120); save(); if (sheet.dataset.kind === 'listen') openSheet('listen'); }
  }catch(e){}
}
/* What a YouTube embed can and cannot hide.
   controls=0 removes YouTube's bar and its big play button, modestbranding=1
   drops the YouTube wordmark, rel=0 stops the grid of other videos at the end,
   iv_load_policy=3 turns annotations off, playsinline keeps playback in the
   page instead of jumping to the full player, fs=0 and disablekb=1 take away
   the fullscreen button and the keyboard shortcuts. Two things no parameter
   can remove: the "Watch on YouTube" link some owners force, and the
   "Video unavailable" panel if embedding is blocked. The YT button puts
   controls=1 back on purpose, because a Skip Ad button only exists in
   YouTube's own bar. */
const YT_PARAMS = 'rel=0&modestbranding=1&playsinline=1&enablejsapi=1&iv_load_policy=3&fs=0&disablekb=1';
const ytParams = () => YT_PARAMS + (PLAY.yt ? '&controls=1' : '&controls=0');
const listenSrc = x => x.kind === 'playlist'
  ? `https://www.youtube-nocookie.com/embed/videoseries?list=${x.id}&${ytParams()}`
  : `https://www.youtube-nocookie.com/embed/${x.id}?${ytParams()}`;

/* ---- Listen: one player that outlives the screen ----
   The player lives in the page, not in the Listen screen, so closing the screen
   never tears it down. Everything here is best-effort: what a phone browser
   allows is decided by the browser, not by us. */
let NOW = (S.listenNow && S.listenNow.id) ? S.listenNow : null;
function playerFrame(){ return document.getElementById('bgFrame'); }
function playerCmd(func, args){
  const f = playerFrame();
  if (!f || !f.contentWindow) return;
  try{ f.contentWindow.postMessage(JSON.stringify({ event:'command', func, args: args || [] }), '*'); }catch(e){}
}
/* YouTube tells the page where it is, if the page asks. This is the only honest
   source for the progress bar: if it never answers, the bar simply does not move. */
const PLAY = { playing: false, t: 0, dur: 0, ready: false, yt: false };
function askPlayer(){
  const f = playerFrame();
  if (!f || !f.contentWindow) return;
  try{ f.contentWindow.postMessage(JSON.stringify({ event:'listening', id:'bgFrame', channel:'widget' }), '*'); }catch(e){}
}
/* seek by dragging the bar, not only by tapping it: one rule for the YouTube
   player and for his own audio */
function seekFrom(bar, clientX){
  /* measure the track, not the whole row: the row carries the time labels too */
  const track = bar.querySelector('.tr') || bar;
  const box = track.getBoundingClientRect();
  const f = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
  if (NOW && NOW.kind === 'audio'){
    if (PLAY.dur){ try{ AUDIO.currentTime = f * PLAY.dur; }catch(e){} PLAY.t = f * PLAY.dur; paintPlayer(); }
    return;
  }
  if (PLAY.dur){ PLAY.t = f * PLAY.dur; playerCmd('seekTo', [PLAY.t, true]); paintPlayer(); }
}
document.addEventListener('input', e => {
  if (e.target && e.target.id === 'plVol'){ setVolume(Number(e.target.value) / 100); }
});
document.addEventListener('pointerdown', e => {
  const bar = e.target && e.target.closest ? e.target.closest('[data-act="pseek"]') : null;
  if (!bar) return;
  e.preventDefault();
  try{ bar.setPointerCapture(e.pointerId); }catch(err){}
  seekFrom(bar, e.clientX);
  const move = ev => seekFrom(bar, ev.clientX);
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}, { passive:false });
document.addEventListener('change', e => {
  const t = e.target;
  if (t && t.id === 'ytFile' && t.files && t.files[0]) addAudioFile(t.files[0]);
});
window.addEventListener('message', e => {
  if (!e.origin || e.origin.indexOf('youtube') < 0) return;
  let d = e.data;
  try{ if (typeof d === 'string') d = JSON.parse(d); }catch(err){ return; }
  if (!d || typeof d !== 'object') return;
  if (d.event === 'infoDelivery' && d.info){
    /* the player knows what it is playing: take the name from it, not from a label */
    try{
      const vd = d.info.videoData;
      if (vd && vd.title && NOW && NOW.kind !== 'audio' && NOW.title !== vd.title){
        NOW.title = String(vd.title).slice(0, 140);
        const row = (S.listenLinks || []).find(x => x && x.id === NOW.id);
        if (row && !row.title){ row.title = NOW.title; save(); }
        if (S.listenNow && S.listenNow.id === NOW.id){ S.listenNow.title = NOW.title; save(); }
        refreshPlayerUI();
      }
    }catch(err){}
    if (typeof d.info.currentTime === 'number'){ PLAY.t = d.info.currentTime; PLAY.ready = true; }
    if (typeof d.info.duration === 'number' && d.info.duration > 0) PLAY.dur = d.info.duration;
    if (typeof d.info.playerState === 'number') PLAY.playing = d.info.playerState === 1;
    paintPlayer();
  } else if (d.event === 'onStateChange' && typeof d.info === 'number'){
    PLAY.playing = d.info === 1;
    paintPlayer();
    if (d.info === 0 && !endedGuard){ endedGuard = true; setTimeout(() => { endedGuard = false; onTrackEnd(); }, 400); }
  }
});
let endedGuard = false;
try{ if (typeof S.vol === 'number') AUDIO.volume = Math.max(0, Math.min(1, S.vol)); }catch(e){}
try{ applySpeed(); applyMute(); paintBgBar(); }catch(e){}
/* a long video name would wrap the whole list: four words, then an ellipsis */
function shortName(s){
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const w = s.split(' ');
  return w.length > 4 ? w.slice(0, 4).join(' ') + '…' : s;
}
const mmss = s => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
function paintPlayer(){
  const fill = document.getElementById('plFill'), cur = document.getElementById('plCur'),
        dur = document.getElementById('plDur'), btn = document.getElementById('plPlay');
  if (fill && PLAY.dur){
    const pct = Math.max(0, Math.min(100, PLAY.t / PLAY.dur * 100));
    fill.style.width = pct + '%';
    const th = document.getElementById('plThumb'); if (th) th.style.left = pct + '%';
  }
  if (cur) cur.textContent = PLAY.ready ? mmss(PLAY.t) : '0:00';
  if (dur) dur.textContent = PLAY.dur ? mmss(PLAY.dur) : '0:00';
  if (btn) btn.setAttribute('aria-label', PLAY.playing ? 'Pause' : 'Play');
  if (btn) btn.classList.toggle('paused', !PLAY.playing);
  paintBgBar();
  syncPlayerChrome();
}
function playSpotify(x){
  const f = playerFrame();
  if (!f) return;
  try{ AUDIO.pause(); }catch(e){}
  AUDIO_ITEM = null;
  NOW = { kind:'spotify', spot: x.spot || 'playlist', id: x.id, title: x.title || 'Spotify playlist' };
  S.listenNow = NOW; save();
  PLAY.t = 0; PLAY.dur = 0; PLAY.ready = false; PLAY.playing = true;
  f.onload = null;
  f.src = 'https://open.spotify.com/embed/' + (x.spot || 'playlist') + '/' + x.id + '?utm_source=generator';
  syncPlayerChrome(); paintPlayer();
}
function playNow(x){
  const f = playerFrame();
  if (!f || !x) return;
  try{ AUDIO.pause(); }catch(e){}
  AUDIO_ITEM = null;
  NOW = { kind: x.kind, id: x.id, title: x.title || '', art: x.art || '' };
  if (!x.title && x.kind === 'video') fetchTitle(x.id);
  S.listenNow = NOW; save();
  PLAY.t = 0; PLAY.dur = 0; PLAY.ready = false; PLAY.playing = true;
  f.onload = () => { askPlayer(); setVolume(PLAY.vol == null ? 1 : PLAY.vol); setTimeout(askPlayer, 900); setTimeout(askPlayer, 2400); };
  f.src = listenSrc(x) + '&autoplay=1';
  setMediaSession(NOW);
  syncPlayerChrome();
}
function refreshPlayerUI(){
  if (sheet.classList.contains('open') && sheet.dataset.kind === 'listen') openSheet('listen');
  else { renderPanel(); syncPlayerChrome(); }
}
function stopNow(){
  const f = playerFrame();
  if (f) f.src = 'about:blank';
  try{ AUDIO.pause(); AUDIO.removeAttribute('src'); AUDIO.load(); }catch(e){}
  AUDIO_ITEM = null;
  PLAY.playing = false; PLAY.t = 0; PLAY.dur = 0; PLAY.ready = false;
  NOW = null; S.listenNow = null; save();
  syncPlayerChrome();
  if ('mediaSession' in navigator){ try{ navigator.mediaSession.metadata = null; }catch(e){} }
}
/* the lock screen and the headphone buttons, where the browser lets a page set them */
function setMediaSession(x){
  if (!('mediaSession' in navigator)) return;
  try{
    navigator.mediaSession.metadata = new MediaMetadata({
      title: x.title || 'Listen', artist: 'Rehla', album: 'Study flight'
    });
    navigator.mediaSession.setActionHandler('play', () => playerCmd('playVideo'));
    navigator.mediaSession.setActionHandler('pause', () => playerCmd('pauseVideo'));
    navigator.mediaSession.setActionHandler('stop', () => { playerCmd('stopVideo'); });
  }catch(e){}
}

/* volume: the audio element has one, and YouTube's player takes one */
function setVolume(v){
  v = Math.max(0, Math.min(1, v));
  PLAY.vol = v; S.vol = v; save();
  try{ AUDIO.volume = v; }catch(e){}
  if (NOW && NOW.kind !== 'audio') playerCmd('setVolume', [Math.round(v * 100)]);
}
/* the same controls, drawn small, for the flight screen */
function nowPlayingHTML(){
  const links = listenLinks();
  const i = links.findIndex(x => x.id === (NOW && NOW.id));
  const inQ = QUEUE.ids.length > 0;
  const prev = inQ ? (links.find(x => x.id === QUEUE.ids[QUEUE.i - 1]) || null) : (i > 0 ? links[i - 1] : null);
  const next = inQ ? queueNext() : (i >= 0 && i < links.length - 1 ? links[i + 1] : null);
  const pct = PLAY.dur ? Math.max(0, Math.min(100, PLAY.t / PLAY.dur * 100)) : 0;
  return `<div class="np">
    <div class="np-top">
      <div class="np-art">${NOW.art ? `<img src="${NOW.art}" alt="">`
        : NOW.kind === 'playlist' ? '<span>List</span>'
        : NOW.kind === 'audio' ? '<span>♪</span>'
        : `<img src="https://i.ytimg.com/vi/${NOW.id}/mqdefault.jpg" alt="" loading="lazy">`}</div>
      <div class="grow"><div class="np-title">${NOW.title || 'Playing'}</div>
        <div class="np-sub">Rehla · study flight</div></div>
      <button class="pl-play${PLAY.playing ? '' : ' paused'}" id="plPlay" data-act="ptoggle" aria-label="${PLAY.playing ? 'Pause' : 'Play'}">
        ${PLAY.playing
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.8v14.4L19 12z" fill="currentColor"/></svg>'}
      </button>
    </div>
    <div class="pl-bar" data-act="pseek" role="slider" aria-label="Seek" tabindex="0">
      <div class="pl-track"><i id="plFill" style="width:${pct}%"></i><span class="pl-thumb" id="plThumb" style="left:${pct}%"></span></div>
      <div class="pl-times"><span id="plCur">${PLAY.ready ? mmss(PLAY.t) : '0:00'}</span><span id="plDur">${PLAY.dur ? mmss(PLAY.dur) : '0:00'}</span></div>
    </div>
    <div class="pl-ctrls">
      <button class="pl-btn" data-act="pprev" ${prev ? '' : 'disabled'} aria-label="Previous">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14M20 5.5v13L9.5 12z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>
      </button>
      <button class="pl-btn" data-act="pnext" ${next ? '' : 'disabled'} aria-label="Next">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 5v14M4 5.5v13L14.5 12z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>
      </button>
    </div>
  </div>`;
}

/* ============ audio: the person's own files and links ============
   A plain HTML5 audio element, so it keeps playing when the screen changes —
   this is his own music, not YouTube's, and nothing here touches YouTube. */
const AUDIO = new Audio();
AUDIO.preload = 'metadata';
let AUDIO_ITEM = null;
const AUDIO_FAILED = new Set();
const IDB_NAME = 'rehla.audio';
let idbP = null;
function idb(){
  if (idbP) return idbP;
  idbP = new Promise((res, rej) => {
    let r; try{ r = indexedDB.open(IDB_NAME, 1); }catch(e){ rej(e); return; }
    r.onupgradeneeded = () => { try{ r.result.createObjectStore('files'); }catch(e){} };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return idbP;
}
async function idbPut(id, blob){
  const db = await idb();
  return new Promise((res, rej) => { const tx = db.transaction('files','readwrite');
    tx.objectStore('files').put(blob, id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
async function idbGet(id){
  const db = await idb();
  return new Promise((res, rej) => { const tx = db.transaction('files','readonly');
    const q = tx.objectStore('files').get(id); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function idbDel(id){
  try{ const db = await idb(); const tx = db.transaction('files','readwrite');
    tx.objectStore('files').delete(id); }catch(e){}
}
/* a file kept on the device comes back after a reload as a fresh object URL */
async function hydrateAudio(){
  for (const x of (S.listenLinks || [])){
    if (x && x.kind === 'audio' && x.src === 'file' && !x._url){
      try{ const blob = await idbGet(x.id); if (blob) x._url = URL.createObjectURL(blob); }catch(e){}
    }
  }
  if (S.listenNow && S.listenNow.kind === 'audio'){
    const row = (S.listenLinks || []).find(x => x && x.id === S.listenNow.id);
    if (row) AUDIO_ITEM = row;
  }
}
/* the tags inside the file, where the file has them; nothing is invented */
const b64 = u8 => { let s = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s); };
function id3Text(u8, enc){
  try{
    if (enc === 1 || enc === 2){
      let s = ''; for (let i = 0; i + 1 < u8.length; i += 2) s += String.fromCharCode(u8[i] | (u8[i+1] << 8));
      return s.replace(/\u0000+$/,'').trim();
    }
    const t = new TextDecoder(enc === 3 ? 'utf-8' : 'iso-8859-1').decode(u8);
    return t.replace(/\u0000+$/,'').trim();
  }catch(e){ return ''; }
}
async function readTags(file){
  const out = {};
  try{
    const buf = new Uint8Array(await file.slice(0, 640 * 1024).arrayBuffer());
    if (!(buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33)) return out;
    const ver = buf[3];
    const size = (buf[6] << 21) | (buf[7] << 14) | (buf[8] << 7) | buf[9];
    let p = 10;
    while (p + 10 < buf.length && p < size + 10){
      const id = String.fromCharCode(buf[p], buf[p+1], buf[p+2], buf[p+3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const fsz = ver >= 4
        ? ((buf[p+4] << 21) | (buf[p+5] << 14) | (buf[p+6] << 7) | buf[p+7])
        : ((buf[p+4] << 24) | (buf[p+5] << 16) | (buf[p+6] << 8) | buf[p+7]);
      const start = p + 10;
      if (fsz <= 0 || start + fsz > buf.length) break;
      if (id === 'TIT2' || id === 'TPE1'){
        const enc = buf[start];
        const txt = id3Text(buf.slice(start + 1, start + fsz), enc);
        if (txt) out[id === 'TIT2' ? 'title' : 'artist'] = txt.slice(0, 120);
      } else if (id === 'APIC' && !out.art){
        let q = start + 1;
        while (q < start + fsz && buf[q] !== 0) q++;
        const mime = String.fromCharCode.apply(null, buf.slice(start + 1, q)) || 'image/jpeg';
        q++; q++;                                   /* picture type byte */
        while (q < start + fsz && buf[q] !== 0) q++; /* description */
        q++;
        const data = buf.slice(q, start + fsz);
        if (data.length > 40 && data.length < 900 * 1024) out.art = 'data:' + mime + ';base64,' + b64(data);
      }
      p = start + fsz;
    }
  }catch(e){}
  return out;
}
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)(\?|#|$)/i;
function audioUrlTitle(u){
  try{ const n = decodeURIComponent((new URL(u)).pathname.split('/').pop() || '');
    return n.replace(AUDIO_EXT, '').replace(/[_+]+/g, ' ').trim().slice(0, 90) || 'Your link'; }
  catch(e){ return 'Your link'; }
}
async function addAudioFile(file){
  if (!file) return;
  const id = 'a' + Date.now().toString(36);
  try{ await idbPut(id, file); }catch(e){ toast('That file could not be kept on this device'); return; }
  const tags = await readTags(file);
  const item = { kind:'audio', src:'file', id, file: file.name,
    title: tags.title || file.name.replace(AUDIO_EXT, '').replace(/[_]+/g, ' ').slice(0, 90),
    artist: tags.artist || '', art: tags.art || '', at: Date.now() };
  item._url = URL.createObjectURL(file);
  S.listenLinks = (S.listenLinks || []).concat([item]);
  save(); openSheet('listen');
  if (!AUDIO_ITEM) playAudio(item);
}
function playAudio(x){
  const src = x._url || x.url || '';
  if (!src){ toast('That file is missing from this device'); return; }
  AUDIO_ITEM = x;
  NOW = { kind:'audio', id:x.id, title:x.title || x.file || 'Your track', art:x.art || '', src };
  S.listenNow = { kind:'audio', id:x.id, title:NOW.title, art:NOW.art, src }; save();
  PLAY.t = 0; PLAY.dur = 0; PLAY.ready = false; PLAY.playing = true;
  try{ AUDIO.pause(); }catch(e){}
  AUDIO.src = src;
  const p = AUDIO.play();
  if (p && p.catch) p.catch(() => { PLAY.playing = false; AUDIO_FAILED.add(x.id);
    toast('That track did not play. Check the file or the link.'); refreshPlayerUI(); });
  setMediaSession(NOW); syncPlayerChrome(); paintPlayer(); refreshPlayerUI();
}
AUDIO.addEventListener('loadedmetadata', () => { PLAY.ready = true; PLAY.dur = AUDIO.duration || 0; paintPlayer(); });
AUDIO.addEventListener('timeupdate', () => { PLAY.t = AUDIO.currentTime || 0; PLAY.ready = true; paintPlayer(); });
AUDIO.addEventListener('play', () => { PLAY.playing = true; paintPlayer(); });
AUDIO.addEventListener('pause', () => { PLAY.playing = false; paintPlayer(); });
AUDIO.addEventListener('ended', () => { PLAY.playing = false; onTrackEnd(); });
AUDIO.addEventListener('error', () => {
  if (!AUDIO_ITEM) return;
  AUDIO_FAILED.add(AUDIO_ITEM.id); PLAY.playing = false;
  toast('That track did not play. Check the file or the link.');
  refreshPlayerUI();
});
function audioToggle(){
  if (!AUDIO_ITEM && NOW && NOW.kind === 'audio'){
    const row = (S.listenLinks || []).find(x => x && x.id === NOW.id); if (row) AUDIO_ITEM = row;
  }
  if (!AUDIO_ITEM) return false;
  if (AUDIO.paused){ const p = AUDIO.play(); if (p && p.catch) p.catch(() => toast('That track did not play.')); }
  else AUDIO.pause();
  return true;
}
/* ---------- the bar's own controls: shuffle, repeat, speed, mute ---------- */
const PLAYOPTS = () => {
  if (typeof S.shuffle !== 'boolean') S.shuffle = false;
  if (!S.repeat) S.repeat = 'off';
  if (!S.speed) S.speed = 1;
  if (typeof S.muted !== 'boolean') S.muted = false;
  return S;
};
function paintBgBar(){
  const b = document.getElementById('bgBar');
  if (!b) return;
  const q = id => b.querySelector('[data-act="' + id + '"]');
  const o = PLAYOPTS();
  const sh = q('pshuffle'); if (sh) sh.classList.toggle('on', !!o.shuffle);
  const rp = q('prepeat');
  if (rp){
    rp.classList.toggle('on', o.repeat !== 'off');
    rp.querySelector('svg').style.opacity = o.repeat === 'off' ? '' : '';
    rp.setAttribute('aria-label', o.repeat === 'one' ? 'Repeat one' : o.repeat === 'all' ? 'Repeat all' : 'Repeat off');
    rp.title = o.repeat === 'one' ? 'Repeating this track' : o.repeat === 'all' ? 'Repeating the list' : 'Repeat off';
  }
  const sp = q('pspeed'); if (sp) sp.textContent = (o.speed === 1 ? '1' : String(o.speed)) + '×';
  const mu = q('pmute'); if (mu) mu.classList.toggle('on', !!o.muted || PLAY.vol === 0);
  const pl = q('ptoggle');
  if (pl) pl.innerHTML = PLAY.playing
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.8v14.4L19 12z" fill="currentColor"/></svg>';
  const f = document.getElementById('bgFill');
  const pct0 = PLAY.dur ? Math.max(0, Math.min(100, PLAY.t / PLAY.dur * 100)) : 0;
  if (f) f.style.width = pct0 + '%';
  /* the same position and length under the mini player, so he can scrub there too */
  /* the same numbers in the pinned Listen bar */
  const cf = document.getElementById('bgCurF'), df = document.getElementById('bgDurF');
  if (cf) cf.textContent = PLAY.ready ? mmss(PLAY.t) : '0:00';
  if (df) df.textContent = PLAY.dur ? mmss(PLAY.dur) : '0:00';
  const fm = document.getElementById('bgFillM'), km = document.getElementById('bgKnobM'),
        cm = document.getElementById('bgCurM'), dm = document.getElementById('bgDurM');
  if (fm) fm.style.width = pct0 + '%';
  if (km) km.style.left = pct0 + '%';
  if (cm) cm.textContent = PLAY.ready ? mmss(PLAY.t) : '0:00';
  if (dm) dm.textContent = PLAY.dur ? mmss(PLAY.dur) : '0:00';
  /* paused: his own cover, so YouTube's grey poster and its play badge never
     sit over the card. The player itself is untouched and appears on play. */
  const box2 = document.getElementById('bgPlayer');
  if (box2) box2.classList.toggle('idle', !PLAY.playing);
  const mt = document.querySelector('.minictl [data-act="ptoggle"]');
  if (mt) mt.innerHTML = PLAY.playing
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.8v14.4L19 12z" fill="currentColor"/></svg>';
  const bt = document.getElementById('bgTitle'), bs = document.getElementById('bgSub');
  if (bt) bt.textContent = (NOW && (NOW.title || NOW.id)) ? String(NOW.title || NOW.id) : '';
  if (bs) bs.textContent = !NOW ? '' : (NOW.kind === 'playlist' ? 'YouTube playlist' : 'YouTube video');
  const yb = q('pyt'); if (yb) yb.classList.toggle('on', !!PLAY.yt);
  const st2 = document.getElementById('bgStart');
  if (st2) st2.innerHTML = PLAY.playing
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.4" fill="currentColor"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.8v14.4L19 12z" fill="currentColor"/></svg>';
}
function applySpeed(){
  const r = PLAYOPTS().speed || 1;
  try{ AUDIO.playbackRate = r; }catch(e){}
  playerCmd('setPlaybackRate', [r]);
}
function applyMute(){
  const m = !!PLAYOPTS().muted;
  try{ AUDIO.muted = m; }catch(e){}
  if (m) playerCmd('mute'); else playerCmd('unMute');
  if (PLAY.vol === 0 && !m) playerCmd('unMute');
}
/* one place for what happens when a track runs out */
function onTrackEnd(){
  const o = PLAYOPTS();
  if (o.repeat === 'one'){
    if (NOW && NOW.kind === 'audio'){ try{ AUDIO.currentTime = 0; AUDIO.play(); }catch(e){} }
    else { playerCmd('seekTo', [0, true]); playerCmd('playVideo'); PLAY.playing = true; }
    paintBgBar(); return;
  }
  if (o.shuffle) { shuffleNext(); return; }
  const ok = nextTrack(1);
  if (!ok && o.repeat === 'all' && QUEUE.ids.length){
    QUEUE.i = 0;
    const first = listenLinks().find(x => x.id === QUEUE.ids[0]);
    if (first){ startItem(first); refreshPlayerUI(); }
  }
}
function shuffleNext(){
  const links = listenLinks().filter(x => x.id !== (NOW && NOW.id));
  if (!links.length) return false;
  const pick = links[Math.floor(Math.random() * links.length)];
  startItem(pick); refreshPlayerUI(); return true;
}
function audioSeek(frac){ if (PLAY.dur){ try{ AUDIO.currentTime = frac * PLAY.dur; }catch(e){} } }
/* A playlist is a queue: it plays straight through and stops at its end. */
let QUEUE = { ids: [], i: 0, pl: null };
function queueStart(pl){
  const ids = (pl.items || []).filter(id => listenLinks().some(x => x.id === id));
  if (!ids.length){ toast('That playlist is empty'); return; }
  QUEUE = { ids, i: 0, pl: pl.id };
  startItem(listenLinks().find(x => x.id === ids[0]));
  refreshPlayerUI();
}
function nextTrack(step){
  step = step || 1;
  if (QUEUE.ids.length){
    const j = QUEUE.i + step;
    if (j >= 0 && j < QUEUE.ids.length){
      QUEUE.i = j;
      const item = listenLinks().find(x => x.id === QUEUE.ids[j]);
      if (item){ startItem(item); refreshPlayerUI(); return true; }
    }
    if (j >= QUEUE.ids.length){ toast('End of the playlist'); PLAY.playing = false; paintPlayer(); return false; }
    return false;
  }
  const links = listenLinks();
  const i = links.findIndex(x => x.id === (NOW && NOW.id));
  const j = i + step;
  if (links[j]){ startItem(links[j]); refreshPlayerUI(); return true; }
  return false;
}
const queueNext = () => QUEUE.ids.length ? (listenLinks().find(x => x.id === QUEUE.ids[QUEUE.i + 1]) || null) : null;
function startItem(x){
  if (x.kind === 'audio') playAudio(x);
  else if (x.kind === 'spotify') playSpotify(x);
  else playNow(x);
}

/* The default is the bar, not the player: artwork, name, one play button.
   Tapping it opens the full player as its own sheet. */
function plRow(x){
  const nm = shortName(x.title || x.file) || (x.kind === 'playlist' ? 'YouTube playlist' : x.kind === 'audio' ? 'Your track' : 'YouTube video');
  const kind = x.kind === 'playlist' ? 'Playlist' : x.kind === 'spotify' ? 'Spotify' : x.kind === 'audio' ? 'Your file' : 'Video';
  const art = x.kind === 'audio' ? '<span>\u266a</span>'
    : x.kind === 'playlist' ? '<span>List</span>'
    : `<img src="https://i.ytimg.com/vi/${x.id}/mqdefault.jpg" alt="" loading="lazy">`;
  return `<div class="item lrow">
    <div class="lthumb${x.kind === 'playlist' ? ' list' : (x.kind === 'audio' ? ' audio' : '')}">${art}</div>
    <div class="grow"><div class="nm">${nm}</div><div class="meta">${kind}${x.artist ? ' \u00b7 ' + x.artist : ''}</div></div>
    <button class="btn ghost sm" data-act="listenplay" data-id="${x.id}">Play</button></div>`;
}
/* The card is pinned over Listen, so the screen starts with the track itself:
   its title, what it is, how long, then the queue that follows it. */
function nowHeadHTML(){
  if (!NOW) return '';
  const links = listenLinks();
  const i = links.findIndex(x => x.id === NOW.id);
  const inQ = QUEUE.ids.length > 0;
  const upNext = (inQ ? QUEUE.ids.slice(QUEUE.i + 1) : links.slice(i + 1).map(x => x.id))
    .map(id => links.find(x => x.id === id)).filter(Boolean);
  const title = shortName(NOW.title || NOW.file) || 'Playing';
  const sub = [NOW.kind === 'video' ? 'Video' : NOW.kind === 'audio' ? 'Your file' : NOW.kind === 'playlist' ? 'Playlist' : 'Spotify',
               NOW.artist, PLAY.dur ? mmss(PLAY.dur) : ''].filter(Boolean).join(' \u00b7 ');
  return `<div class="plhead"><div class="plname">${title}</div><div class="plsub">${sub}</div></div>
    ${upNext.length ? `<div class="sec">Up next</div><div class="list">${upNext.slice(0, 6).map(plRow).join('')}</div>` : ''}`;
}
function playerHTML(){
  /* The card is the player and it stays pinned at the top; this is what scrolls
     under it: the track's own details, then what plays next, then the library. */
  const links = listenLinks();
  if (!NOW){
    return `<div class="sec">Your library</div>` + (links.length
      ? `<div class="list">${links.map(plRow).join('')}</div>`
      : `<div class="empty inline">Nothing added yet. Add a file or a link in Listen and it shows up here.</div>`);
  }
  const i = links.findIndex(x => x.id === NOW.id);
  const inQ = QUEUE.ids.length > 0;
  const upNext = (inQ ? QUEUE.ids.slice(QUEUE.i + 1) : links.slice(i + 1).map(x => x.id))
    .map(id => links.find(x => x.id === id)).filter(Boolean);
  const title = shortName(NOW.title || NOW.file) || 'Playing';
  const sub = [NOW.kind === 'video' ? 'Video' : NOW.kind === 'audio' ? 'Your file' : NOW.kind === 'playlist' ? 'Playlist' : 'Spotify',
               NOW.artist, PLAY.dur ? mmss(PLAY.dur) : ''].filter(Boolean).join(' \u00b7 ');
  const rest = links.filter(x => x.id !== NOW.id);
  return `<div class="plhead"><div class="plname">${title}</div><div class="plsub">${sub}</div></div>
    ${upNext.length
      ? `<div class="sec">Up next</div><div class="list">${upNext.map(plRow).join('')}</div>`
      : `<div class="sec">${inQ ? 'End of the queue' : 'Your library'}</div>` + (rest.length
          ? `<div class="list">${rest.map(plRow).join('')}</div>`
          : `<div class="empty inline">Nothing else added yet. Add more in Listen.</div>`)}`;
}
function playlistsHTML(links){
  const pls = S.playlists || [];
  const nameOf = id => { const x = links.find(y => y.id === id); return x ? (shortName(x.title || x.file) || 'Track') : null; };
  if (PL_OPEN){
    const pl = pls.find(p => p.id === PL_OPEN);
    if (!pl){ PL_OPEN = null; return ''; }
    const inside = pl.items.map(id => ({ id, nm: nameOf(id) })).filter(x => x.nm);
    const outside = links.filter(x => !pl.items.includes(x.id));
    return `<div class="sec">${pl.name}</div>
      <div class="sub" style="margin:0 4px 10px">${inside.length} track${inside.length === 1 ? '' : 's'} · plays straight through</div>
      <div class="list">${inside.map((x, k) => `<div class="item">
          <span class="plnum">${k + 1}</span>
          <div class="grow"><div class="nm">${x.nm}</div></div>
          <button class="sharelink" data-act="pldrop" data-pl="${pl.id}" data-id="${x.id}" aria-label="Take out">✕</button>
        </div>`).join('') || `<div class="empty inline">Nothing in it yet. Add a track below.</div>`}</div>
      ${inside.length ? `<div class="row" style="margin-top:10px"><button class="btn primary block" data-act="plplay" data-id="${pl.id}">Play this playlist</button></div>` : ''}
      ${outside.length ? `<div class="sec">Add a track</div><div class="list">${outside.map(x => `<div class="item">
          <div class="grow"><div class="nm">${shortName(x.title || x.file) || 'Track'}</div></div>
          <button class="btn ghost sm" data-act="pladd" data-pl="${pl.id}" data-id="${x.id}">Add</button>
        </div>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn ghost block" data-act="plclose">Done</button></div>`;
  }
  return `${pls.length ? `<div class="sec">Playlists</div>` : ''}
    ${pls.length ? `<div class="list" style="margin-top:10px">${pls.map(p => `<div class="item">
        <div class="grow"><div class="nm">${p.name}</div>
          <div class="meta">${p.items.length} track${p.items.length === 1 ? '' : 's'}</div></div>
        <button class="btn ghost sm" data-act="plplay" data-id="${p.id}">Play</button>
        <button class="btn ghost sm" data-act="plopen" data-id="${p.id}">Tracks</button>
        <button class="sharelink" data-act="plrm" data-id="${p.id}" aria-label="Delete playlist">✕</button>
      </div>`).join('')}</div>`
      : ''}`;
}
/* Creating is adding, so it lives with the rest of the add controls at the
   bottom of the screen, under the music he already has. */
function plNewHTML(){
  return `<div class="sec">Create a playlist</div>
    <div class="crewadd"><input id="plName" type="text" placeholder="Name a playlist" autocomplete="off" maxlength="40">
      <button class="btn primary" data-act="plnew">Create</button></div>
    <div class="sub" style="margin:8px 4px 0">Name it, then add tracks to it. It plays straight through.</div>`;
}
function listenHTML(){
  if (!S.listen) return `<div class="sec">Off</div>
     <div class="sub" style="margin:0 4px 14px">Nothing loads until you turn it on.</div>
     <button class="btn primary block" data-act="listenon">Turn on</button>
     <div class="formula">Any YouTube link you add plays here, on this screen.</div>`;

  const links = listenLinks();
  /* a row with no title yet asks YouTube once for the real name */
  links.filter(x => !x.title && x.kind === 'video').slice(0, 3).forEach(x => fetchTitle(x.id));
  const playingId = NOW ? NOW.id : null;
  const art = x => x.art ? `<img src="${x.art}" alt="">`
    : x.kind === 'playlist' ? '<span>Playlist</span>'
    : x.kind === 'spotify' ? '<span>Spotify</span>'
    : x.kind === 'audio' ? '<span>♪</span>'
    : `<img src="https://i.ytimg.com/vi/${x.id}/mqdefault.jpg" alt="" loading="lazy">`;
  const kindLabel = x => x.kind === 'playlist' ? 'YouTube playlist'
    : x.kind === 'spotify' ? 'Spotify · ' + (x.spot || 'playlist')
    : x.kind === 'audio' ? (x.src === 'file' ? 'From your phone' : 'Audio link')
    : 'Video';
  const failed = x => AUDIO_FAILED.has(x.id);
  const card = (x, i) => `<div class="item lrow">
      <div class="lthumb${x.kind === 'playlist' ? ' list' : (x.art ? '' : (x.kind === 'audio' ? ' audio' : ''))}">${art(x)}</div>
      <div class="grow"><div class="nm">${shortName(x.title || x.file) || (x.kind === 'playlist' ? 'YouTube playlist' : x.kind === 'audio' ? 'Your track' : 'YouTube video')}</div>
        <div class="meta">${failed(x) ? 'Could not play — check the file or link' : kindLabel(x)}${x.artist ? ' · ' + x.artist : ''}</div></div>
      ${x.id === playingId && !failed(x)
        ? `<span class="tag">${PLAY.playing ? 'Playing' : 'Paused'}</span>`
        : `<button class="btn ghost sm" data-act="listenplay" data-id="${x.id}">Play</button>`}
      <button class="sharelink" data-act="listenrm" data-id="${x.id}" aria-label="Remove">✕</button></div>`;

  return `${nowHeadHTML()}
  <div class="lcols">
    <div class="lcolA">
    ${links.length
      ? `<div class="sec">Your music</div><div class="list">${links.map(card).join('')}</div>`
      : `<div class="empty inline" style="margin-top:14px">Nothing added yet. Add a file or a link below and it shows up here.</div>`}
    ${playlistsHTML(links)}
    </div>
    <div class="lcolB">
    <div class="sec">Add a song from your phone</div>
    <button class="btn ghost block" data-act="listenfile">Choose an audio file</button>
    <input id="ytFile" type="file" accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac" hidden>
    <div class="sub" style="margin:8px 4px 0">Your own file stays on this device. It keeps playing when you leave this screen.</div>
    <div class="sec">Or add a link</div>
    <div class="crewadd"><input id="ytUrl" type="url" inputmode="url" placeholder="YouTube or audio file link" autocomplete="off">
      <button class="btn primary" data-act="listenadd">Add</button></div>
    <div class="sub" style="margin:8px 4px 0">A YouTube video or playlist plays here, on this screen. A direct audio link (mp3, m4a, ogg, wav) keeps playing while you study.</div>
    ${plNewHTML()}
    </div>
  </div>
    <div class="row" style="margin-top:14px"><button class="btn ghost block" data-act="listenoff">Turn off</button></div>`;
}

/* ============ first open: the gate ============ */
/* No account, no entry. Everything behind this stays hidden and unusable until
   a user is signed in; progress already on this device is merged into the
   account by adoptAccount, never replaced. */
const GATE = { busy: false, mode: 'signin' };

function gateEl(){ return document.getElementById('gate'); }
function gateNote(text, kind){
  const n = document.getElementById('gNote');
  if (!n) return;
  n.textContent = text || '';
  n.className = 'gnote' + (kind ? ' ' + kind : '');
}
function gateBusy(on, label){
  GATE.busy = !!on;
  const g = gateEl();
  if (!g) return;
  for (const b of g.querySelectorAll('button')) b.disabled = !!on;
  const signin = g.querySelector('[data-g="signin"]');
  if (signin) signin.textContent = on && label ? label : 'Sign in';
}
function showGate(){
  const g = gateEl();
  if (!g) return;
  g.classList.add('open');
  document.body.classList.add('gated');
  gateBusy(false);
  gateNote('');
}
/* the sign-in screen has two modes on one form: log in, or create an account */
function setGateMode(mode){
  GATE.mode = mode === 'signup' ? 'signup' : 'signin';
  const g = gateEl(); if (!g) return;
  for (const b of g.querySelectorAll('[data-g="mode"]')){
    const on = b.dataset.mode === GATE.mode;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  const t = document.getElementById('gTitle'), sub = document.getElementById('gSub');
  const primary = document.getElementById('gPrimary');
  const pass = document.getElementById('gPass');
  if (GATE.mode === 'signup'){
    if (t) t.textContent = 'Create your account';
    if (sub) sub.textContent = 'Your flights, streak and passport, on every device.';
    if (primary){ primary.textContent = 'Create account'; primary.dataset.g = 'signup'; }
    if (pass) pass.autocomplete = 'new-password';
  } else {
    if (t) t.textContent = 'Welcome back';
    if (sub) sub.textContent = 'Sign in and your flights come with you.';
    if (primary){ primary.textContent = 'Log in'; primary.dataset.g = 'signin'; }
    if (pass) pass.autocomplete = 'current-password';
  }
  gateNote('');
}

function hideGate(){
  const g = gateEl();
  if (!g) return;
  g.classList.remove('open');
  document.body.classList.remove('gated');
}

/* Firebase speaks in codes; the screen should speak in sentences. */
function gateReason(e){
  const code = String((e && e.code) || '');
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(code))
    return 'That email and password do not match an account.';
  if (/invalid-email/.test(code)) return 'That does not look like an email address.';
  if (/email-already-in-use/.test(code)) return 'That email already has an account. Use Sign in.';
  if (/weak-password/.test(code)) return 'Use at least 6 characters for the password.';
  if (/too-many-requests/.test(code)) return 'Too many tries. Wait a minute, then try again.';
  if (/popup-closed|cancelled-popup|popup-blocked/.test(code)) return 'The Google window closed before it finished. Try again.';
  if (/network-request-failed/.test(code)) return 'No connection. Check the network and try again.';
  if (/operation-not-allowed/.test(code)) return 'That sign-in method is not switched on for this app yet.';
  if (/requires-recent-login/.test(code)) return 'Sign in again to continue.';
  return (e && e.message) || 'Something went wrong. Try again.';
}

async function gateAction(kind){
  if (kind === 'guest'){
    try{ localStorage.setItem('rehla.guest','1'); }catch(e){}
    hideGate(); toast('Browsing as a guest'); return;
  }
  if (GATE.busy) return;
  const email = (document.getElementById('gEmail') || {}).value || '';
  const pass = (document.getElementById('gPass') || {}).value || '';
  const mail = email.trim();
  if (kind === 'email'){
    const f = document.getElementById('gForm');
    if (f) f.hidden = false;
    gateNote('');
    const el = document.getElementById('gEmail'); if (el) el.focus();
    return;
  }
  if ((kind === 'signin' || kind === 'signup' || kind === 'reset') && !mail){
    gateNote('Type your email first.', 'bad'); return;
  }
  if ((kind === 'signin' || kind === 'signup') && !pass){
    gateNote('Type your password too.', 'bad'); return;
  }
  gateNote(kind === 'google' ? 'Opening Google…' : 'Working…');
  gateBusy(true, kind === 'signin' ? 'Signing in…' : 'Working…');
  try{
    const m = await loadAuth();
    if (kind === 'google'){ await m.signInGoogle(); try{ applyGoogleSignIn(m.lastSignIn && m.lastSignIn()); }catch(e){} }
    else if (kind === 'signin') await m.signInEmail(mail, pass);
    else if (kind === 'signup'){
      await m.signUpEmail(mail, pass);
      gateNote('Account created. If a confirmation email is on its way to ' + mail +
        ', open it, then sign in.', 'good');
      gateBusy(false);
      return;
    } else if (kind === 'reset'){
      await m.resetPassword(mail);
      gateNote('Password reset sent to ' + mail + '. Check the inbox, then sign in.', 'good');
      gateBusy(false);
      return;
    }
    gateNote('Signed in. Loading your record…', 'good');
  }catch(e){
    gateNote(gateReason(e), 'bad');
    gateBusy(false);
  }
}

document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-g]');
  if (!b) return;
  e.preventDefault();
  if (b.dataset.g === 'mode'){ setGateMode(b.dataset.mode); return; }
  gateAction(b.dataset.g);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (!t || !t.id || (t.id !== 'gEmail' && t.id !== 'gPass')) return;
  e.preventDefault();
  gateAction(GATE.mode === 'signup' ? 'signup' : 'signin');
});

/* the gate goes up before anything else paints, in a neutral state until the
   session check answers */
/* a guest who has already chosen to browse without an account is not stopped
   by the gate again - the session check still closes it for a signed-in user */
const guestChosen = (() => { try { return localStorage.getItem('rehla.guest') === '1'; } catch(e){ return false; } })();
if (!guestChosen){ showGate(); gateBusy(true); gateNote('Checking your session…'); }
/* if the auth layer never answers (slow network, blocked module), the form still
   has to appear - a signed-in user who arrives late closes the gate anyway */
setTimeout(() => { if (!ACCOUNT.user){ gateBusy(false); gateNote(''); } }, 6000);

/* ============ account: real sign-in, guest still works ============ */
let ACCOUNT = {user: null, note: '', sync: 'none'};   // sync: none | ok | fail
/* friends live in Firestore, not on this phone: people/<uid> is the public card,
   requests/<from>_<to> a pending ask, friendships/<a>_<b> the accepted pair */
let FRIEND = null;
let SOCIAL = { loaded: false, busy: false, err: '', friends: [], incoming: [], outgoing: [], results: [], term: '', groups: [] };
let GROUP = null;            // the open work group
let GROUP_MSGS = [];         // its messages, newest last
let GROUP_UNSUB = null;      // the live listener, closed with the sheet
let GROUP_ERR = '';
let GROUP_DRAFT = '';
let authMod = null;
const loadAuth = async () => { if (!authMod) authMod = await import('./auth.js?v=12'); return authMod; };

function mergeProgress(local, remote){
  if (!remote) return local || {};
  const a = JSON.parse(JSON.stringify(local || {})), b = JSON.parse(JSON.stringify(remote || {}));
  const out = Object.assign({}, b, a);
  const landed = Object.assign({}, b.landed || {});
  for (const k of Object.keys(a.landed || {})){
    const x = a.landed[k], y = landed[k];
    landed[k] = y ? {at: Math.min(x.at || 0, y.at || 0), mins: Math.max(x.mins || 0, y.mins || 0),
      km: y.km || x.km, sub: y.sub || x.sub, mid: y.mid || x.mid} : x;
  }
  /* the profile merges field by field: a device that has never had a photo must
     take the photo from the account, not overwrite it with an empty one */
  const profA = a.profile || {}, profB = b.profile || {};
  out.profile = {
    name:   profA.name   || profB.name   || '',
    desc:   profA.desc   || profB.desc   || '',
    photo:  profA.photo  || profB.photo  || '',
    locale: profA.locale || profB.locale || '',
    given:  profA.given  || profB.given  || ''
  };
  out.landed = landed;
  /* class attendance is his own record: a day marked on the phone is still marked
     on the laptop, so the two are united instead of the newer one winning */
  const ticks = {};
  for (const src of [b.classTicks || {}, a.classTicks || {}]){
    for (const id of Object.keys(src)){
      ticks[id] = Object.assign({}, ticks[id] || {}, src[id] || {});
    }
  }
  out.classTicks = ticks;
  out.reach = Math.max(a.reach || 0, b.reach || 0);
  out.streak = Math.max(a.streak || 0, b.streak || 0);
  out.bestStreak = Math.max(a.bestStreak || 0, b.bestStreak || 0);
  out.flights = Math.max(a.flights || 0, b.flights || 0);
  const seen = new Set(), sess = [];
  for (const x of [...(b.sessions || []), ...(a.sessions || [])]){
    const k = x.t + ':' + x.ms;
    if (!seen.has(k)){ seen.add(k); sess.push(x); }
  }
  sess.sort((p, q) => p.t - q.t);
  out.sessions = sess;
  const pa = a.profile || {}, pb = b.profile || {};
  out.profile = { name: pa.name || pb.name || '', photo: pa.photo || pb.photo || '' };
  out.home = a.home || b.home;
  out.start = a.start || b.start;
  out.goal = a.goal || b.goal;
  return out;
}

async function adoptAccount(u){
  ACCOUNT.user = u;
  SYNC_UID = u ? u.uid : null;
  ACCOUNT.note = '';
  ACCOUNT.sync = 'none';
  if (u){
    try{
      const m = await loadAuth();
      const remote = await m.pull(u.uid);
      S = mergeProgress(S, remote);   // never loses what is on this device
      /* what Google hands over at sign-in fills the profile once, and only
         where it is empty: nothing he has typed is ever overwritten, and an
         empty field stays empty rather than being guessed at. */
      const g = u.googleExtra || {};
      S.profile = S.profile || {name:'', desc:''};
      if (!S.profile.name && (g.name || u.displayName)) S.profile.name = String(g.name || u.displayName).slice(0, 24);
      /* the Google photo: taken when the profile has none, and refreshed when the
         stored one is a Google URL that Google has since replaced. A photo he
         uploaded is a data URL, so it is never overwritten. */
      const gp = String(g.picture || u.photoURL || '').trim();
      const cur = String(S.profile.photo || '');
      if (gp && (!cur || (cur !== gp && /googleusercontent\.com|google\.com\/a\//.test(cur)))) S.profile.photo = gp;
      if (!S.profile.locale && g.locale) S.profile.locale = g.locale;
      if (!S.profile.given && g.given) S.profile.given = g.given;
      /* the calendar came with the same consent, so the classes are on the board
         the moment the sign-in lands: no second button, no second prompt */
      if (Array.isArray(u.googleClasses)){
        S.classes = u.googleClasses;
        S.calendarOn = true;
        S.calendarNote = false;
      } else if (u.googleCalendarRefused){
        /* Google did not give the calendar: he is signed in, and one line says
           why the classes are missing and what to press */
        S.calendarNote = true;
      }
      save();
      await m.push(u.uid, S);
      ACCOUNT.sync = 'ok';            // the write went through, not just the sign-in
      /* the public card other people can find: a name and a photo, never progress */
      try{ await m.publishPerson(u.uid, S.profile.name || u.displayName || '', S.profile.photo || '', publicCard()); }catch(e){}
      try{ await claimInvite(u.uid); }catch(e){}
      prepare();
      render();
    }catch(e){
      ACCOUNT.sync = 'fail';
      ACCOUNT.note = syncReason(e);
    }
  }
  if (sheet.classList.contains('open')) openSheet('account');
}

/* Say plainly why the account is not saving, without the Firebase noise. */
function syncReason(e){
  const code = (e && e.code) || '';
  const msg = (e && e.message) || '';
  if (code === 'permission-denied' || /insufficient permissions/i.test(msg))
    return 'the database refused the write (permission denied)';
  if (code === 'unavailable' || /network|offline/i.test(msg))
    return 'the database could not be reached';
  return msg || code || 'the save did not confirm';
}

function accountHTML(){
  const u = ACCOUNT.user;  /* Language and theme are the two appearance settings, so they sit together:
     one group, language first, theme directly under it. */
  const langBlock = `<div class="sec">Appearance</div>
  <div class="sub" style="margin:0 4px 6px">Language</div>
  <div class="seg">
    <button data-act="setlang" data-lang="ar" class="${(window.getLang && window.getLang()==='ar')?'on':''}">العربية</button>
    <button data-act="setlang" data-lang="en" class="${(window.getLang && window.getLang()==='en')?'on':''}">English</button>
  </div>
  <div class="sub" style="margin:6px 4px 0">English is the default. Arabic is one tap away, and the choice is remembered on this device.</div>
  <div class="sub" style="margin:14px 4px 6px">Theme</div>
  <div class="seg">${THEMES.map(([id,label]) => `<button data-theme-set="${id}" class="${currentTheme()===id?'on':''}">${label}</button>`).join('')}</div>
  <div class="sub" style="margin:6px 4px 0">Dark is what his phone uses; light is here too. The choice is remembered on this device.</div>` + notifyRowHTML() + calendarRowHTML() + inviteRowHTML();
  if (!u) return `<div class="sec">Save your progress</div>
    <div class="notice">Everything you have flown is stored in this browser only. Sign in and it follows you to any device.</div>
    <button class="btn primary block" data-act="google" style="margin-top:12px">Continue with Google</button>
    <div class="sub" style="margin:8px 4px 0;text-align:center">Google asks once: your name and photo, and read-only access to your calendar so your classes appear on the board. Nothing is written back, and you can change your name or photo in Account.</div>
    <div class="sec" style="margin-top:18px">or with email</div>
    <div class="row" style="gap:8px"><input id="aEmail" type="email" inputmode="email" placeholder="Email"
      style="flex:1;background:var(--fill-1);border:0;border-radius:12px;padding:13px 14px;color:var(--label);font:inherit;font-size:16px;outline:none"></div>
    <div class="row" style="gap:8px;margin-top:8px"><input id="aPass" type="password" placeholder="Password"
      style="flex:1;background:var(--fill-1);border:0;border-radius:12px;padding:13px 14px;color:var(--label);font:inherit;font-size:16px;outline:none"></div>
    <div class="row" style="gap:8px;margin-top:10px">
      <button class="btn ghost grow" data-act="emailsignin">Sign in</button>
      <button class="btn ghost grow" data-act="emailsignup">Create account</button>
    </div>
    <div class="formula">Your password is held by Firebase, never by this app. Nothing is shared with anyone else, and no one can find you in the app until you add them yourself.</div>
    ${ACCOUNT.note ? `<div class="notice">${ACCOUNT.note}</div>` : ''}
    ${langBlock}`;

  const ok = ACCOUNT.sync === 'ok';
  const nm = profileName().trim() || (u.displayName || '') || 'Traveller';
  const desc = (S.profile && S.profile.desc) || '';
  const hope = (S.hope || []).map(id => byId.get(id)).filter(Boolean);
  const done = Object.keys(S.landed || {}).map(id => byId.get(id)).filter(Boolean)
      .sort((x,y) => (S.landed[y.id].at||0) - (S.landed[x.id].at||0));
  const hours = (totalMs() / 3600000).toFixed(1);
  const st = streakInfo();
  const joined = (u.metadata && u.metadata.creationTime)
    ? new Date(u.metadata.creationTime) : null;
  const joinedTxt = joined ? dateShort(joined.getTime()) : '—';
  const themeLabel = ({auto:'Auto', light:'Light', dark:'Dark', lightglass:'Light glass', glass:'Dark glass'})[document.documentElement.dataset.themePref || 'auto'] || 'Auto';

  const chip = c => `<button class="hchip" data-act="hopedel" data-id="${c.id}" title="Remove">
      ${c.en}<span class="hx">×</span></button>`;
  const doneChip = c => `<span class="hchip done">${c.en}</span>`;

  return `<div class="pf-grid">
  <div class="colA">
  <div class="pf-head">
    <button class="pf-av" data-act="photo" aria-label="Change photo">${avatarHTML(88)}</button>
    <div class="pf-id">
      <div class="pf-name">${nm}</div>
      <div class="pf-region"><span class="dot"></span>Flying from ${origin().label || 'Assiut, Egypt'}</div>
      <div class="pf-status"><span class="tag ${ok?'':'warn'}">${ok ? 'saving to account' : 'not saving yet'}</span></div>
    </div>
  </div>
  <input id="pPhoto" type="file" accept="image/*" style="display:none">
  ${PHOTO_NOTE ? `<div class="notice warn" style="margin-top:10px">${PHOTO_NOTE}</div>` : ''}

  <div class="sec">About</div>
  <div class="pf-card">
    <label class="pf-lab" for="pDesc">A line about you</label>
    <textarea id="pDesc" class="pf-desc" maxlength="140" rows="2"
      placeholder="What you are studying, or where you are trying to get to.">${desc}</textarea>
    <div class="pf-foot"><span class="pf-count" id="pDescCount">${desc.length}/140</span>
      <button class="btn primary sm" data-act="saveDesc">Save</button></div>
  </div>


  <div class="sec">Your numbers</div>
  <div class="stats3">
    <div><b>${done.length}</b><span>countries</span></div>
    <div><b>${fmtNum(S.reach)}</b><span>km reach</span></div>
    <div><b>${hours}</b><span>hours</span></div>
  </div>
  <div class="stats3" style="margin-top:8px">
    <div><b>${S.flights || 0}</b><span>flights</span></div>
    <div><b>${st.days}</b><span>day streak</span></div>
    <div><b>${S.bestStreak || 0}</b><span>best streak</span></div>
  </div>

  </div>
  <div class="colB">
  <div class="sec">Countries finished <span class="sec-note">${done.length}</span></div>
  <div class="pf-card">
    ${done.length ? `<div class="chips">${done.map(doneChip).join('')}</div>`
      : '<div class="pf-note">No stamps yet. Finish a flight and the first country lands here.</div>'}
  </div>
  <div class="sec">Hope to go <span class="sec-note">${hope.length ? hope.length : ''}</span></div>
  <div class="pf-card">
    <div class="pf-note">Places you want to reach. They stay out of your passport until you fly them.</div>
    <div class="chips" id="hopeChips">${hope.length ? hope.map(chip).join('') : '<span class="chips-empty">Nothing on the list yet.</span>'}</div>
    <div class="hope-add">
      <input id="hopeQ" type="text" placeholder="Add a country" autocomplete="off"
        style="flex:1;background:var(--fill-1);border:0;border-radius:12px;padding:12px 14px;color:var(--label);font:inherit;font-size:15px;outline:none">
    </div>
    <div id="hopeRes" class="hope-res"></div>
  </div>

  <div class="sec">Account</div>
  <div class="list">
    <div class="item"><div class="grow"><div class="nm">Email</div>
      <div class="meta">${u.email || '—'}</div></div></div>
    <div class="item"><div class="grow"><div class="nm">Joined</div>
      <div class="meta">The day this record began</div></div><span class="tag">${joinedTxt}</span></div>
    ${(S.profile && S.profile.locale) ? `<div class="item"><div class="grow"><div class="nm">Language</div>
      <div class="meta">What Google reports for your account</div></div><span class="tag">${S.profile.locale}</span></div>` : ''}
  </div>

  ${langBlock}

  <div class="sec">Where flights start</div>
  <div class="list">
    <div class="item" data-act="startinfo"><div class="grow"><div class="nm">Start</div>
      <div class="meta">${startIsChosen() ? 'Flights take off from the country you picked' : 'Flights take off from where you are'} · tap a country, then Start here</div></div><span class="tag">${origin().label}</span></div>
    <div class="item" data-act="loc"><div class="grow"><div class="nm">Use my real location</div>
      <div class="meta">Start from where you are now (${S.home.label})</div></div></div>
  </div>

  <div class="sec">Your progress</div>
  <div class="list">
    <div class="item" data-act="journey"><div class="grow"><div class="nm">Journey</div>
      <div class="meta">The route ahead, stop by stop</div></div><span class="tag">${done.length}</span></div>
    <div class="item" data-act="progress"><div class="grow"><div class="nm">Progress</div>
      <div class="meta">World share, continents, hours studied</div></div></div>
    <div class="item" data-act="week"><div class="grow"><div class="nm">This week</div>
      <div class="meta">Days, subjects and your best time of day</div></div></div>
    <div class="item" data-act="reset"><div class="grow"><div class="nm" style="color:var(--danger)">Reset progress</div>
      <div class="meta">Erase every flight and the passport</div></div></div>
  </div>

  <div class="sec">Your public card</div>
  <div class="sub" style="margin:0 4px 6px">What anyone signed in can see about you.</div>
  ${profileCardHTML(publicCard())}
  <div class="row" style="margin-top:10px"><button class="btn ghost block" data-act="shareopen">Share your journey</button></div>

  <div class="row" style="margin-top:12px"><button class="btn ghost block" data-act="signout">Sign out</button></div>
  <div class="formula">${ok
    ? 'Everything here is saved to this account, so it follows you to another device.'
    : 'Signed in, but this account is not saving yet: ' + ACCOUNT.note + '. Nothing is lost; it stays on this device.'}</div>
  </div>
  </div>`;
}

/* the hope-to-go search: filters the country list as he types */
function wireAccount(){
  const q = document.getElementById('hopeQ'), res = document.getElementById('hopeRes'),
        d = document.getElementById('pDesc'), cnt = document.getElementById('pDescCount');
  if (d && cnt) d.addEventListener('input', () => { cnt.textContent = d.value.length + '/140'; });
  if (!q || !res) return;
  const draw = () => {
    const term = q.value.trim().toLowerCase();
    if (!term) { res.innerHTML = ''; return; }
    const hits = C.filter(c => !S.landed[c.id] && (S.hope || []).indexOf(c.id) < 0
      && (c.en.toLowerCase().indexOf(term) === 0 || c.en.toLowerCase().indexOf(term) > 0)).slice(0, 6);
    res.innerHTML = hits.length
      ? hits.map(c => `<button class="hres" data-act="hopeadd" data-id="${c.id}">
          <span>${c.en}</span><span class="hadd">Add</span></button>`).join('')
      : '<div class="pf-note" style="margin-top:8px">No country matches that.</div>';
  };
  q.addEventListener('input', draw);
}

async function accountAction(kind){
  const email = ($('aEmail') || {}).value || '';
  const pass = ($('aPass') || {}).value || '';
  try{
    const m = await loadAuth();
    if (kind === 'google'){ await m.signInGoogle(); try{ applyGoogleSignIn(m.lastSignIn && m.lastSignIn()); }catch(e){} }
    else if (kind === 'emailsignin'){
      if (!email || !pass) return toast('Enter your email and password');
      await m.signInEmail(email, pass);
    } else if (kind === 'emailsignup'){
      if (!email || !pass) return toast('Enter your email and password');
      if (pass.length < 6) return toast('Use at least 6 characters for the password');
      await m.signUpEmail(email, pass);
    } else if (kind === 'signout'){
      await m.signOutNow(); ACCOUNT.user = null; SYNC_UID = null; ACCOUNT.note = ''; ACCOUNT.sync = 'none';
      closeSheet(); showGate(); return;
    }
    // onAuthStateChanged in auth.js fires and adoptAccount runs from the listener
    toast('Signed in');
  }catch(e){
    const msg = (e && e.code) ? String(e.code).replace('auth/', '').replace(/-/g, ' ') : (e && e.message) || 'could not sign in';
    ACCOUNT.note = 'Sign-in did not complete: ' + msg + '. Your progress on this device is untouched.';
    openSheet('account');
  }
}

/* ============ profile: name, photo, record ============ */
function profileName(){ return (S.profile && S.profile.name) || ''; }
function profilePhoto(){ return (S.profile && S.profile.photo) || ''; }

/* The default avatar is a deliberate mark: his initial in the accent, or the
   plane when there is no name yet. Never an empty grey circle. */
function fallbackInner(size, nm){
  return nm
    ? `<span style="font-size:${Math.round(size*0.40)}px;font-weight:800;color:var(--on-accent);
        letter-spacing:-.03em;line-height:1">${nm.charAt(0).toUpperCase()}</span>`
    : `<svg width="${Math.round(size*0.42)}" height="${Math.round(size*0.42)}" viewBox="0 0 24 24"
        fill="none" stroke="var(--on-accent)" stroke-width="1.8" stroke-linejoin="round"
        stroke-linecap="round"><path d="M21 3 3 10.5l7 3 3 7L21 3Z"/></svg>`;
}
/* one person's face: their photo if they have one, otherwise the first letter
   of their name on a soft disc. Used wherever a friend is listed. */
function face(p){
  const src = (p && p.photo) || '';
  const nm = (p && p.name) || 'Traveller';
  if (src) return `<img src="${src}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">`;
  return `<span style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:var(--fill-2);font-weight:700;font-size:14px;color:var(--label-2)">${(nm[0] || 'T').toUpperCase()}</span>`;
}

function avatarHTML(size){
  size = size || 84;
  const nm = profileName().trim(), photo = profilePhoto();
  const ring = `width:${size}px;height:${size}px;border-radius:50%;overflow:hidden;flex:none;
    display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 .5px var(--sep);`;
  if (photo) return `<div style="${ring}background:var(--surface-2);position:relative">
    <img src="${photo}" alt="" referrerpolicy="no-referrer" loading="lazy"
      onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
      style="width:100%;height:100%;object-fit:cover;display:block">
    <div style="display:none;position:absolute;inset:0;align-items:center;justify-content:center;
      background:linear-gradient(180deg,var(--accent-lt) 0%,var(--accent) 100%)">${fallbackInner(size, nm)}</div></div>`;
  const inner = fallbackInner(size, nm);
  return `<div style="${ring}background:linear-gradient(180deg,var(--accent-lt) 0%,var(--accent) 100%)">${inner}</div>`;
}

function photoHeadHTML(){
  const nm = profileName().trim(), photo = profilePhoto();
  const line = photo
    ? 'Only people you accept as friends will see it'
    : ACCOUNT.user ? 'Add a photo to your record' : 'Add a photo · it follows your account once you sign in';
  return `<div style="display:flex;align-items:center;gap:14px;margin:8px 0 0">
      ${avatarHTML(84)}
      <div class="grow" style="min-width:0">
        <div style="font-size:19px;font-weight:800;letter-spacing:-.02em;line-height:1.15;overflow:hidden;
          text-overflow:ellipsis;white-space:nowrap">${nm || 'Your name'}</div>
        <div style="font-size:12.5px;color:var(--label-2);margin-top:3px;line-height:1.35">${line}</div>
      </div>
    </div>
    <div class="row" style="gap:8px;margin:12px 0 2px">
      <button class="btn ghost block" data-act="photo">${photo ? 'Change photo' : 'Add photo'}</button>
      ${photo ? '<button class="btn ghost" data-act="photodel" style="flex:none;padding:0 16px">Remove</button>' : ''}
    </div>
    <input id="pPhoto" type="file" accept="image/*" style="display:none">
    ${PHOTO_NOTE ? `<div class="notice warn" style="margin-top:10px">${PHOTO_NOTE}</div>` : ''}`;
}
let PHOTO_NOTE = '';

function wireProfilePhoto(){
  const inp = document.getElementById('pPhoto');
  if (!inp) return;
  inp.addEventListener('change', () => {
    const f = inp.files && inp.files[0];
    if (f) takePhoto(f);
  });
}

/* 512px square, centre crop, JPEG — small enough to keep in the account, big
   enough to read at 84px and in a friend list later. */
function shrinkImage(file, size){
  size = size || 384;
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try{
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const g = c.getContext('2d');
        const s = Math.min(img.width, img.height) || size;
        g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        resolve(c.toDataURL('image/jpeg', 0.82));
      }catch(e){ reject(e); }
      finally{ URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not an image')); };
    img.src = url;
  });
}

async function takePhoto(file){
  if (!/^image\//.test(file.type || '')){ toast('That file is not a photo'); return; }
  if (file.size > 12 * 1024 * 1024){ toast('That photo is too big (12 MB max)'); return; }
  toast('Saving photo…');
  let dataUrl;
  try{ dataUrl = await shrinkImage(file); }
  catch(e){ toast('Could not read that photo'); return; }
  PHOTO_NOTE = '';
  S.profile = S.profile || {};
  S.profile.photo = dataUrl;      // small enough to live with the account record
  save();
  const u = ACCOUNT.user;
  if (u){
    try{
      const m = await loadAuth();
      await m.push(u.uid, S);
      ACCOUNT.sync = 'ok';
    }catch(e){
      ACCOUNT.sync = 'fail';
      PHOTO_NOTE = 'The photo is on this device, but it did not reach the account: ' + syncReason(e) + '.';
    }
  }
  openSheet('profile');
  toast(u && ACCOUNT.sync === 'ok' ? 'Photo saved to your account' : 'Photo saved on this device');
}

async function removePhoto(){
  const old = profilePhoto();
  S.profile = S.profile || {};
  S.profile.photo = '';
  save();
  PHOTO_NOTE = '';
  const u = ACCOUNT.user;
  if (u){ try{ const m = await loadAuth(); await m.push(u.uid, S); }catch(e){} }
  openSheet('profile');
  toast('Photo removed');
}
function profileHTML(){
  const nm = profileName();
  const hours = Math.floor(totalMs() / 3600000);
  const countries = Object.keys(S.landed).length;
  const themeLabel = ({auto:'Auto', light:'Light', dark:'Dark', lightglass:'Light glass', glass:'Dark glass'})[document.documentElement.dataset.themePref || 'auto'] || 'Auto';
  const mins = Math.round(totalMs() / 60000);
  const st = streakInfo();
  const longest = (S.sessions || []).reduce((m, x) => Math.max(m, x.ms || 0), 0);
  return photoHeadHTML() + `<div class="stats3" style="margin-top:16px">
      <div><b>${mins}</b><span>minutes</span></div>
      <div><b>${st.days}</b><span>day streak</span></div>
      <div><b>${countries}</b><span>countries</span></div>
    </div>
    <div class="stats3" style="margin-top:8px">
      <div><b>${longest ? fmtDur(longest) : '—'}</b><span>longest flight</span></div>
      <div><b>${S.bestStreak || 0}</b><span>best streak</span></div>
      <div><b>${S.flights || 0}</b><span>flights</span></div>
    </div>
    <div class="sec" style="margin-top:14px">Passport</div>
    ${passportHTML()}
    <div class="sec" style="margin-top:6px">Your name</div>
    <div class="row" style="gap:8px">
      <input id="pName" value="${nm.replace(/"/g,'&quot;')}" placeholder="Your name" maxlength="24"
        style="flex:1;background:var(--fill-1);border:0;border-radius:12px;padding:13px 14px;color:var(--label);font:inherit;font-size:16px;outline:none">
      <button class="btn primary sm" data-act="saveName">Save</button>
    </div>
    <div class="notice${ACCOUNT.user && ACCOUNT.sync !== 'ok' ? ' warn' : ''}">${ACCOUNT.user
      ? (ACCOUNT.sync === 'ok'
          ? 'Signed in as ' + (ACCOUNT.user.email || ACCOUNT.user.displayName || 'your account') + '. Your progress is saved to the account, so it follows you to another device.'
          : 'Signed in as ' + (ACCOUNT.user.email || ACCOUNT.user.displayName || 'your account') + ', but this account is not saving yet. Everything here still lives on this device.')
      : 'Saved on this browser for now. Sign in from the Account row and your progress follows you to another device instead of living only here.'}</div>
    <div class="sec">This profile</div>
    <div class="list">
      <div class="item"><div class="grow"><div class="nm">Name</div>
        <div class="meta">What the app calls you</div></div><span class="tag">${nm || 'not set'}</span></div>
      <div class="item" data-act="startinfo"><div class="grow"><div class="nm">Start</div>
        <div class="meta">Every distance is measured from here</div></div><span class="tag">${origin().label || 'Assiut'}</span></div>
    </div>
    <div class="sec">Your numbers</div>
    <div class="stats3">
      <div><b>${hours}</b><span>hours</span></div>
      <div><b>${countries}</b><span>countries</span></div>
      <div><b>${S.flights || 0}</b><span>flights</span></div>
    </div>
    <div class="formula">The numbers above are this browser's record. Signing in moves it to your account and keeps it there.</div>`;
}
/* ============ journey: the level path ============ */
function journeyHTML(){
  const stops = C.slice().sort((a, b) => a.dist - b.dist).slice(0, 22);
  const H = 94, height = stops.length * H + 30;
  const pt = i => ({ x: 170 + Math.sin(i * 0.8) * 84, y: height - 58 - i * H });
  const done = i => !!S.landed[stops[i].id];
  const cur = stops.findIndex(c => !S.landed[c.id]);
  const nodes = stops.map((c, i) => ({ c, i, ...pt(i) }));
  let paths = '';
  for (let i = 0; i < nodes.length - 1; i++){
    const a = nodes[i], b = nodes[i + 1], my = (a.y + b.y) / 2;
    const on = done(i);
    paths += `<path d="M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${a.x.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}"
      fill="none" stroke="${on ? 'var(--accent)' : 'var(--fill-2)'}" stroke-width="${on ? 3.5 : 2.5}"
      stroke-linecap="round" stroke-dasharray="${on ? 'none' : '2 7'}"/>`;
  }
  const nodeHTML = nodes.map((n, i) => {
    const c = n.c, isDone = done(i), isCur = i === cur;
    const r = isCur ? 22 : 18;
    const ring = isCur ? 'stroke="var(--accent)" stroke-width="3"'
      : isDone ? 'stroke="var(--orange)" stroke-width="2"'
      : 'stroke="var(--sep)" stroke-width="1.5"';
    const sub = isDone ? 'landed' : isCur ? 'next · ' + fmtDur(c.mins) : fmtDur(c.mins);
    return `<g data-act="jump" data-id="${c.id}"${isCur ? ' class="cur"' : ''} style="cursor:pointer">
      <circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${r}" fill="rgba(255,255,255,.08)" ${ring}/>
      <image x="${(n.x - 13).toFixed(1)}" y="${(n.y - 9).toFixed(1)}" width="26" height="18"
        href="https://flagcdn.com/w80/${c.c2.toLowerCase()}.png" preserveAspectRatio="none"/>
      <text x="${n.x.toFixed(1)}" y="${(n.y + r + 16).toFixed(1)}" text-anchor="middle" font-size="12.5"
        font-weight="${isCur ? 700 : 500}" fill="var(--label)">${c.en}</text>
      <text x="${n.x.toFixed(1)}" y="${(n.y + r + 30).toFixed(1)}" text-anchor="middle" font-size="10.5"
        fill="${isCur ? 'var(--accent)' : 'var(--label-2)'}">${sub}</text>
    </g>`;
  }).join('');
  const next = stops[cur];
  const flown = Object.keys(S.landed).length;
  const startY = height + 6;
  return `<div class="sec" style="margin-top:6px">${flown} landed · next stop ${next ? next.en : '—'}</div>
    <div style="background:var(--surface);border-radius:var(--radius-group);padding:30px 0 150px">
      <svg viewBox="0 0 340 ${height}" width="100%" style="display:block">
        ${paths}${nodeHTML}
        <text x="170" y="${startY}" text-anchor="middle" font-size="11" fill="var(--label-2)">${origin().label || 'Assiut'} · start</text>
      </svg>
    </div>
    <div class="formula">Each stop costs the study time it takes to fly there: great-circle distance ÷ 850 km/h plus 30 minutes. Tap a stop to fly it when it is in reach.</div>`;
}
/* ============ arrival ============ */
/* ============ notifications: the switch and the one offer ============ */
function nkit(){ return window.rehlaNotifyKit || null; }
function notifyAskOnce(){
  try { localStorage.setItem('rehla.notifyAsk','1'); } catch(e){}
}
function notifyOfferHTML(){
  const k = nkit(); if (!k) return '';
  if (k.state() !== 'default' || k.needsHomeScreen()) return '';
  let asked = false; try { asked = localStorage.getItem('rehla.notifyAsk') === '1'; } catch(e){}
  if (asked) return '';
  return `<button class="btn ghost block" style="margin-top:10px" data-act="notifyon">Get a nudge when the day is running out</button>`;
}
/* Calendar: it arrives with the Google sign-in itself, on the same consent
   screen, so there is no second Connect step. These rows only report it and let
   him refresh or stop it. An email account that never went through Google keeps
   one honest row that still does something. */
function calendarRowHTML(){
  const n = (Array.isArray(S.classes) ? S.classes : []).length;
  const d = S.calDiag;
  const connected = !!(n || S.calendarOn);
  const noScope = !!(d && d.hasCalendarScope === false);
  const cals = d && Array.isArray(d.calendars) ? d.calendars.length : 0;
  const head = '<div class="sec">Calendar</div>';

  /* the state is a word, not a colour: a screenshot of this section answers
     "is it connected" and "did it read anything" without anyone guessing */
  const stateRow = `<div class="list"><div class="item">
    <div class="grow"><div class="nm">${connected ? 'Connected' : 'Not connected'}</div>
      <div class="meta">${connected
        ? (cals ? cals + ' calendar' + (cals === 1 ? '' : 's') + ' read, ' + n + ' class' + (n === 1 ? '' : 'es') + ' on the board'
               : n + ' class' + (n === 1 ? '' : 'es') + ' on the board')
        : (noScope
            ? 'Your Google session was signed in before the calendar was added, so it has no calendar access yet.'
            : 'The calendar has not been read on this device yet.')}</div></div>
    <span class="tag">${connected ? 'on' : 'off'}</span></div></div>`;

  const diagLine = d ? `<div class="sub" style="margin:6px 6px 0;line-height:1.6">Calendar read: ${d.hasCalendarScope
      ? 'the token carries the calendar scope' : 'the token has NO calendar scope'}. Calendars: ${(d.calendars || []).length
      ? d.calendars.map(c => c.summary + ' ' + c.events + (c.error ? ' (' + c.error + ')' : '')).join(', ') : 'none'}. ${d.items || 0} events, ${d.withStart || 0} with a start time, ${d.classes || 0} classes. Window ${d.daysBack || 35} days back, ${d.daysAhead || 14} ahead.${d.listStatus && d.listStatus !== 200 ? ' Calendar list HTTP ' + d.listStatus + '.' : ''}${d.error ? ' Last error: ' + d.error + '.' : ''}</div>` : '';

  const connectRow = `<div class="row" style="margin-top:8px"><button class="btn primary block" data-act="calconnect">${noScope ? 'Sign in to Google again for the calendar' : 'Connect calendar'}</button></div>`;
  const actions = connected
    ? `<div class="list" style="margin-top:8px">
        <div class="item" data-act="calrefresh"><div class="grow"><div class="nm">Refresh classes</div>
          <div class="meta">Reads the last 35 days and the next 14 again</div></div></div>
        <div class="item" data-act="caldisconnect"><div class="grow"><div class="nm">Disconnect calendar</div>
          <div class="meta">Stops the reading and removes the classes from the board</div></div></div></div>`
    : connectRow;

  const stageLine = S.calStage
    ? `<div class="notice" style="margin-top:8px;display:block">Last attempt: ${habEsc(S.calStage)}</div>` : '';

  return head + stateRow + stageLine + actions + diagLine
    + `<div class="formula">Read-only: a class title and its start time. No descriptions, no attendees, nothing written back.</div>`;
}

function notifyRowHTML(){
  const k = nkit(); if (!k) return '';
  const st = k.state();
  if (st === 'unsupported') return '';
  const head = '<div class="sec">Notifications</div>';
  if (k.needsHomeScreen()){
    return head + `<div class="list"><div class="item"><div class="grow"><div class="nm">On the iPhone</div>
      <div class="meta">Add Rehla to your Home Screen first: Share, then Add to Home Screen. Notifications cannot reach a Safari tab.</div></div></div></div>`;
  }
  if (st === 'denied'){
    return head + `<div class="list"><div class="item"><div class="grow"><div class="nm">Blocked in this browser</div>
      <div class="meta">Allow notifications for this site in the browser settings, then come back.</div></div></div></div>`;
  }
  if (st === 'granted'){
    return head + `<div class="list">
      <div class="item"><div class="grow"><div class="nm">Notifications</div>
        <div class="meta">An evening nudge when today has no study in it, and a reminder about half an hour before a class. Nothing else.</div></div><span class="tag">on</span></div>
      <div class="item" data-act="notifyoff"><div class="grow"><div class="nm">Turn off</div>
        <div class="meta">Removes this device. Nothing is sent here again.</div></div></div>
    </div>`;
  }
  return head + `<div class="list"><div class="item" data-act="notifyon"><div class="grow"><div class="nm">Turn on notifications</div>
    <div class="meta">An evening nudge when today has no study in it, and a reminder about half an hour before a class. Nothing else.</div></div><span class="tag">off</span></div></div>`;
}

function showArrival(c){
  const facts = (c.f || []).slice(0, 5);
  const next = C.find(x => !S.landed[x.id] && x.dist <= S.reach);
  $('modalBox').innerHTML = `
    <div class="row center" style="gap:14px">${flagHTML(c,'lg')}
      <div><h3>You landed in ${c.en}</h3><div class="sub" style="text-align:left">${c.sub} · ${fmtNum(c.dist)} km</div></div></div>
    ${facts.length ? `<ul class="facts">${facts.map(f => `<li>${f}</li>`).join('')}</ul>`
      : `<div class="sub" style="margin-top:14px">Not enough data for this country yet.</div>`}
    <div class="notice">Your reach grew by ${STEP} km — now ${fmtNum(S.reach)} km.</div>
    <div class="row" style="margin-top:16px">
      ${next ? `<button class="btn primary grow" data-act="nextflight" data-id="${next.id}">Fly on to ${next.en}</button>
                <button class="btn ghost" data-close="1">Done</button>`
              : `<button class="btn primary grow" data-close="1">Done</button>`}
    </div>
    <button class="btn ghost block" style="margin-top:10px" data-act="sharesession">Share this flight</button>
    ${notifyOfferHTML()}
    ${next ? `<div class="formula">${next.en} · ${fmtDur(next.mins)} more · or stop here for today</div>` : ''}`;
  $('modal').classList.add('open');
  if (window.trHTML) window.trHTML($('modalBox'));
}

/* ============ location & reset ============ */
function useLocation(){
  if (!navigator.geolocation) return toast('This browser cannot share your location');
  toast('Getting your location…');
  navigator.geolocation.getCurrentPosition(p => {
    S.home = {lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4), label: 'your location'};
    S.start = null;
    save(); prepare(); faceHome(); sel = null; render();
    toast('Distances recalculated from where you are');
  }, () => toast('Could not get your location — still using Assiut'), {enableHighAccuracy:true, timeout:9000, maximumAge:60000});
}
function resetAll(){
  if (!confirm('Erase every flight and the passport? This cannot be undone.')) return;
  S = fresh(); save(); sel = null; closeSheet(); prepare(); faceHome(); render(); toast('Reset');
}

/* ============ events ============ */
document.addEventListener('click', e => {
  const thEl = e.target.closest('[data-theme-set]');
  if (thEl){ applyTheme(thEl.dataset.themeSet, true); return; }
  const lgEl = e.target.closest('[data-act="setlang"]');
  if (lgEl){ if (window.setLang) window.setLang(lgEl.dataset.lang); return; }
  const nOn = e.target.closest('[data-act="notifyon"]');
  if (nOn){
    const k = nkit(); if (!k) return;
    notifyAskOnce();
    k.enable().then(r => {
      if (r.ok) toast('Notifications are on for this device');
      else if (r.reason === 'homescreen') toast('On the iPhone, add Rehla to your Home Screen first');
      else if (r.reason === 'denied') toast('This browser is blocking notifications for the site');
      else if (r.reason === 'unsupported') toast('This browser cannot receive notifications');
      else toast('Could not turn notifications on');
      if (sheet.classList.contains('open') && sheet.dataset.kind === 'account') openSheet('account');
    });
    return;
  }
  const nOff = e.target.closest('[data-act="notifyoff"]');
  if (nOff){
    const k = nkit(); if (!k) return;
    k.disable().then(() => {
      toast('Notifications are off for this device');
      if (sheet.classList.contains('open') && sheet.dataset.kind === 'account') openSheet('account');
    });
    return;
  }
  const actEl = e.target.closest('[data-act]');
  /* only a button that names an action is an action; one with an empty data-act
     falls through to the close handling below */
  if (actEl && actEl.dataset.act){
    const a = actEl.dataset.act;
    if (a === 'pick'){ const c = byId.get(actEl.dataset.id); if (c){ sel = c; $('modal').classList.remove('open'); closeSheet(); render(); } return; }
    if (a === 'start'){ if (sel) beginFlight(sel.id); return; }
    if (a === 'board'){ const id = actEl.dataset.id; closeSheet(); if (id) beginFlight(id); return; }
    if (a === 'daily'){ const d = dailyGet(); if (d){ sel = d; beginFlight(d.id); } return; }
    /* the board's main action: the daily challenge if there is one, otherwise
       the country list, so it always does something */
    if (a === 'duelstreak' || a === 'duelchal'){
      const id = actEl.dataset.id;
      const d = { id: 'd' + Date.now().toString(36), kind: a === 'duelstreak' ? 'streak' : 'challenge',
        who: id, state: a === 'duelstreak' ? 'live' : 'pending', theirs: {}, mine: 0,
        target: a === 'duelstreak' ? 0 : 20 * 60000, at: Date.now() };
      duelList().push(d); save(); openSheet('crew'); return;
    }
    if (a === 'duelfly'){
      const id = actEl.dataset.id;
      const c = sel || dailyGet() || (C.length ? C[0] : null);
      const d = { id: 'd' + Date.now().toString(36), kind: 'fly', who: id, state: 'live',
        cid: c ? c.id : null, target: c ? Math.max(1, (c.mins || 25)) * 60000 : 25 * 60000,
        mineMs: 0, theirsMs: 0, at: Date.now() };
      duelList().push(d); save(); openSheet('crew'); return;
    }
    if (a === 'flystart'){
      const d = duelList().find(x => x.id === actEl.dataset.id);
      if (d && d.cid){ closeSheet(); sel = byId.get(d.cid) || null; if (sel) beginFlight(sel.id); }
      return;
    }
    if (a === 'flytheirs'){
      const d = duelList().find(x => x.id === actEl.dataset.id);
      if (d){ d.theirsMs = (d.theirsMs || 0) + 10 * 60000; save(); openSheet('crew'); }
      return;
    }
    if (a === 'dueltheirs'){
      const d = duelList().find(x => x.id === actEl.dataset.id);
      if (d){ d.theirs = d.theirs || {}; const k = dayKey();
        if (d.theirs[k]) delete d.theirs[k]; else d.theirs[k] = 1; save(); openSheet('crew'); }
      return;
    }
    if (a === 'duelaccept'){
      const d = duelList().find(x => x.id === actEl.dataset.id);
      if (d){ d.state = 'live'; save(); openSheet('crew'); }
      return;
    }
    if (a === 'startstudy'){
      const d = dailyGet();
      if (d){ sel = d; beginFlight(d.id); return; }
      VIEW = 'countries'; render(); return;
    }
    if (a === 'pause') return pauseFlight();
    if (a === 'resume') return resumeFlight();
    if (a === 'abort') return abortFlight();
    if (a === 'sub'){ S.subject = actEl.dataset.sub; save(); renderPanel(); return; }
    if (a === 'setstart'){
      const c = sel; if (!c) return;
      S.start = {id: c.id, lat: c.lat, lon: c.lon, label: c.en};
      sel = null; closeSheet(); prepare(); faceHome(); render();
      toast('Flights now take off from ' + c.en);
      return;
    }
    if (a === 'startinfo'){ toast('Tap any country on the globe, then "Start here"'); return; }
    if (a === 'nextflight'){
      const c = byId.get(actEl.dataset.id);
      $('modal').classList.remove('open');
      if (c){ sel = c; beginFlight(c.id); }
      return;
    }
    if (a === 'account'){ openSheet('account'); return; }
    if (a === 'go'){
      const to = actEl.dataset.to;
      if (to === 'share'){ SHARE_URL = ''; openSheet('share'); return; }
      if (to === 'privacy'){ location.href = 'privacy.html'; return; }
      if (focusLocked()){ focusBlocked(); return; }
      if (to === 'board'){ VIEW = 'board'; closeSheet(); render(); return; }
      if (to === 'globe'){ VIEW = 'globe'; closeSheet(); render(); return; }
      openSheet(to); return;
    }
    if (a === 'countryinfo'){ if (sel) openSheet('country'); return; }
    if (a === 'gcreate'){
      const box = $('groupName');
      const nm = box ? box.value.trim() : '';
      if (!nm){ toast('Give the group a name'); return; }
      (async () => {
        try{
          const m = await loadAuth(); const u = ACCOUNT.user; if (!u) return;
          const gid = await m.createGroup(nm, u.uid, S.profile.name || u.displayName || '');
          SOCIAL.loaded = false; await loadSocial(true);
          const g = (SOCIAL.groups || []).find(x => x.id === gid);
          if (g){ GROUP = g; openSheet('group'); } else closeSheet();
        }catch(e){
          toast(/permission|insufficient/i.test(String(e && (e.code || e.message)))
            ? 'Work groups are not switched on yet' : 'Could not create that group');
          closeSheet();
        }
      })();
      return;
    }
    if (a === 'gadd'){
      const auid = actEl.dataset.uid;
      if (!auid || !GROUP) return;
      (async () => {
        try{
          const m = await loadAuth(); const u = ACCOUNT.user; if (!u) return;
          await m.addToGroup(GROUP.id, auid);
          const groups = await m.myGroups(u.uid);
          SOCIAL.groups = groups;
          const g2 = groups.find(x => x.id === GROUP.id); if (g2) GROUP = g2;
          openSheet('group');
        }catch(e){
          toast(/permission|insufficient/i.test(String(e && (e.code || e.message))) ? 'Only members can add people' : 'Could not add them');
        }
      })();
      return;
    }
    if (a === 'gopen'){
      const g = (SOCIAL.groups || []).find(x => x.id === actEl.dataset.id);
      if (g){ GROUP = g; openSheet('group'); }
      return;
    }
    if (a === 'gsend'){
      const box = $('gText');
      const txt = box ? box.value.trim() : '';
      if (!txt || !GROUP){ return; }
      box.value = '';
      (async () => {
        try{
          const m = await loadAuth(); const u = ACCOUNT.user; if (!u) return;
          await m.sendGroupMessage(GROUP.id, u.uid, S.profile.name || u.displayName || '', txt, null);
        }catch(e){ toast('Message did not send'); }
      })();
      return;
    }
    if (a === 'gphoto'){
      const f = $('gPhoto');
      if (f) f.click();
      return;
    }
    if (a === 'friendopen'){
      FRIEND = SOCIAL.friends.find(f => f.uid === actEl.dataset.uid) || null;
      if (FRIEND) openSheet('friend');
      return;
    }
    if (a === 'listenadd'){
      const box = $('ytUrl');
      const raw = (box ? box.value : '').trim();
      if (!raw){ toast('Paste a YouTube link or an audio file link'); return; }
      const sp = spotifyId(raw);
      const list = S.listenLinks || [];
      if (sp){
        if (list.some(x => x.kind === 'spotify' && x.id === sp.id)){ toast('Already added'); return; }
        const item = { kind:'spotify', spot: sp.kind, id: sp.id, title:'', at: Date.now() };
        S.listenLinks = list.concat([item]); save(); openSheet('listen');
        setTimeout(() => spotifyTitle(sp), 30);
        return;
      }
      const parsed = ytId(raw);
      if (!parsed){
        /* a direct audio link: mp3, m4a, aac, ogg, opus, wav, flac */
        if (AUDIO_EXT.test(raw) && /^https?:\/\//i.test(raw)){
          if (list.some(x => x.kind === 'audio' && x.url === raw)){ toast('Already added'); return; }
          const item = { kind:'audio', src:'url', id:'u' + Date.now().toString(36), url: raw,
            title: audioUrlTitle(raw), artist:'', art:'', at: Date.now() };
          S.listenLinks = list.concat([item]); save(); openSheet('listen');
          return;
        }
        toast('That is not a YouTube link or an audio file link'); return;
      }
      if (list.some(x => x.id === parsed.id)){ toast('Already added'); return; }
      S.listenLinks = list.concat([{ kind: parsed.kind, id: parsed.id, title: '', at: Date.now() }]);
      if (parsed.kind === 'video') setTimeout(() => fetchTitle(parsed.id), 30);
      save(); openSheet('listen');
      return;
    }
    if (a === 'listenfile'){ const inp = $('ytFile'); if (inp) inp.click(); return; }
    if (a === 'plnew'){
      const box = $('plName');
      const nm = box ? box.value.trim() : '';
      if (!nm){ toast('Give the playlist a name'); return; }
      S.playlists = (S.playlists || []).concat([{ id:'p' + Date.now().toString(36), name: nm.slice(0, 40), items: [], at: Date.now() }]);
      save(); openSheet('listen'); return;
    }
    if (a === 'plopen'){ PL_OPEN = actEl.dataset.id; openSheet('listen'); return; }
    if (a === 'plclose'){ PL_OPEN = null; openSheet('listen'); return; }
    if (a === 'plplay'){
      const pl = (S.playlists || []).find(p => p.id === actEl.dataset.id);
      if (pl) queueStart(pl);
      return;
    }
    if (a === 'plrm'){
      S.playlists = (S.playlists || []).filter(p => p.id !== actEl.dataset.id);
      if (PL_OPEN === actEl.dataset.id) PL_OPEN = null;
      if (QUEUE.pl === actEl.dataset.id) QUEUE = { ids: [], i: 0, pl: null };
      save(); openSheet('listen'); return;
    }
    if (a === 'pladd'){
      const pl = (S.playlists || []).find(p => p.id === actEl.dataset.pl);
      if (pl && !pl.items.includes(actEl.dataset.id)){ pl.items.push(actEl.dataset.id); save(); openSheet('listen'); }
      return;
    }
    if (a === 'pldrop'){
      const pl = (S.playlists || []).find(p => p.id === actEl.dataset.pl);
      if (pl){ pl.items = pl.items.filter(id => id !== actEl.dataset.id); save(); openSheet('listen'); }
      return;
    }
    if (a === 'habcolor'){ HAB_PICK = actEl.dataset.c || HAB_COLORS[0]; openSheet('habit'); return; }
    if (a === 'habnew'){ HAB_EDIT = { mode: 'new', name: '', icon: '', color: HAB_PICK }; openSheet('habit'); return; }
    if (a === 'habmenu'){
      const r = habitRows().find(x => x.id === actEl.dataset.h);
      if (!r) return;
      HAB_EDIT = { mode: 'menu', id: r.id, name: r.name, icon: r.icon || '', color: r.color };
      openSheet('habit'); return;
    }
    if (a === 'habedit'){
      const h = habList().find(x => x.id === (HAB_EDIT && HAB_EDIT.id));
      if (!h) return;
      HAB_EDIT = { mode: 'edit', id: h.id, name: h.name, icon: h.icon || '', color: h.color || HAB_COLORS[0] };
      openSheet('habit'); return;
    }
    if (a === 'habpickc'){ if (HAB_EDIT){ HAB_EDIT.color = actEl.dataset.c || HAB_EDIT.color; openSheet('habit'); } return; }
    if (a === 'habpicki'){ if (HAB_EDIT){ HAB_EDIT.icon = actEl.dataset.i || ''; openSheet('habit'); } return; }
    if (a === 'habback'){ if (HAB_EDIT){ HAB_EDIT.mode = 'menu'; openSheet('habit'); } return; }
    if (a === 'habdelask'){ if (HAB_EDIT && HAB_EDIT.id !== '__study'){ HAB_EDIT.mode = 'delete'; openSheet('habit'); } return; }
    if (a === 'habsave'){
      if (!HAB_EDIT) return;
      const nm = String(HAB_EDIT.name || '').trim();
      if (!nm){ toast('Give the habit a name'); return; }
      const ed = HAB_EDIT;
      const before = JSON.parse(JSON.stringify(habList()));
      let apply, undo, label;
      if (ed.mode === 'edit'){
        const h = habList().find(x => x.id === ed.id);
        if (!h) return;
        apply = () => { h.name = nm; h.color = ed.color; h.icon = ed.icon; };
        undo = () => { S.habits = before; };
        label = 'The change';
      } else {
        const row = { id: 'h' + Date.now().toString(36), name: nm, color: ed.color, icon: ed.icon, days: {}, since: dayKey() };
        apply = () => { S.habits = habList().concat([row]); };
        undo = () => { S.habits = habList().filter(x => x.id !== row.id); };
        label = 'The habit';
      }
      HAB_EDIT = null; closeSheet();
      commitHabit(apply, undo, label);
      return;
    }
    if (a === 'habdel'){
      if (!HAB_EDIT || HAB_EDIT.id === '__study') return;
      const id = HAB_EDIT.id;
      const gone = JSON.parse(JSON.stringify(habList().find(x => x.id === id) || null));
      HAB_EDIT = null; closeSheet();
      commitHabit(
        () => { S.habits = habList().filter(x => x.id !== id); },
        () => { if (gone) S.habits = habList().concat([gone]); },
        'Deleting the habit');
      return;
    }
    if (a === 'habadd'){
      /* the old inline input is gone: this opens the same sheet every other
         add path uses, so a tap can never end in silence */
      HAB_EDIT = { mode: 'new', name: '', icon: '', color: HAB_PICK };
      openSheet('habit');
      return;
    }
    if (a === 'srange'){ S.statsRange = actEl.dataset.r; save(); renderBoard(); return; }
    if (a === 'ctick'){
      const id = String(actEl.dataset.h || '').replace(/^cal:/, '');
      const k = actEl.dataset.d || dayKey();
      S.classTicks = S.classTicks || {};
      const mine = S.classTicks[id] = S.classTicks[id] || {};
      if (mine[k]) delete mine[k]; else mine[k] = 1;
      save(); renderBoard();
      return;
    }
    if (a === 'heatrange'){ S.heatRange = actEl.dataset.r || 'year'; save(); renderBoard(); return; }
    if (a === 'calconnect' || a === 'calrefresh'){ readCalendar(); return; }
    if (a === 'caldisconnect'){
      S.classes = []; S.calendarOn = false; CAL_TOKEN = null; save(); renderBoard();
      if (sheet.classList.contains('open')) openSheet('account');
      toast('Calendar disconnected. The classes are off the board.');
      return;
    }
    /* YouTube's own bar, so his real Skip Ad is there during an ad. Nothing is
       blocked or scripted: this only swaps which chrome the player shows. */
    if (a === 'pyt'){
      PLAY.yt = !PLAY.yt;
      if (NOW && NOW.kind !== 'audio'){
        const f = playerFrame();
        if (f){
          const at = Math.max(0, Math.floor(PLAY.t || 0));
          f.src = listenSrc(NOW) + '&autoplay=1&start=' + at;
        }
      }
      syncPlayerChrome(); refreshPlayerUI(); return;
    }
    if (a === 'btick'){
      habToggleRow(actEl.dataset.h, actEl.dataset.d);
      renderBoard();
      return;
    }
    if (a === 'wateradd' || a === 'watersub'){
      const k = dayKey();
      S.water = S.water || {};
      const v = (S.water[k] || 0) + (a === 'wateradd' ? 1 : -1);
      S.water[k] = Math.max(0, Math.min(30, v));
      save(); renderBoard(); return;
    }
    if (a === 'hbtick'){
      habToggleRow(actEl.dataset.h, actEl.dataset.d);
      return;
    }
    if (a === 'habrm'){
      const id = actEl.dataset.h;
      const gone = JSON.parse(JSON.stringify(habList().find(x => x.id === id) || null));
      commitHabit(
        () => { S.habits = habList().filter(x => x.id !== id); },
        () => { if (gone) S.habits = habList().concat([gone]); },
        'Deleting the habit');
      return;
    }
    if (a === 'focus'){
      S.focusMode = !S.focusMode; save(); render();
      if (S.focusMode){
        if (S.active && S.active.running) focusEnter();
        else toast('Focus mode on — it holds you in the flight once you start');
      } else { focusExit(); toast('Focus mode off'); }
      return;
    }
    if (a === 'focusstop'){ S.focusMode = false; abortFlight(); return; }
    if (a === 'shareopen'){ SHARE_MODE = 'journey'; SHARE_URL = ''; openSheet('share'); return; }
    if (a === 'badgeshare'){
      const days = +actEl.dataset.days || 0;
      if (!days) return;
      BADGE_CARD = { days, name: (S.profile && S.profile.name) || (ACCOUNT.user && ACCOUNT.user.displayName) || '' };
      SHARE_MODE = 'badge'; SHARE_URL = ''; SHARE_PICK = 'li-post'; /* 1200x1200, ready for LinkedIn */
      openSheet('share');
      buildShare().then(() => { if (sheet.dataset.kind === 'share') openSheet('share'); });
      return;
    }
    if (a === 'hourbadge'){
      const id = actEl.dataset.b || '';
      const b = badgeState().find(x => x.def.id === id);
      if (!b || !b.on) return;
      BADGE_CARD = { hours: b.def.h, at: b.at, def: b.def };
      SHARE_MODE = 'badge'; SHARE_URL = ''; SHARE_PICK = 'li-post'; /* 1200x1200, ready for LinkedIn */
      openSheet('share');
      buildShare().then(() => { if (sheet.dataset.kind === 'share') openSheet('share'); });
      return;
    }
    if (a === 'badgesopen'){
      /* the board's count opens the passport on the page the badges are kept on:
         page 2 on a phone, and on a wide screen the spread that already shows it */
      BOOK.page = (typeof window !== 'undefined' && window.innerWidth >= 900) ? 0 : 1;
      openSheet('passport');
      return;
    }
    if (a === 'shareweek'){
      SHARE_MODE = 'week'; SHARE_URL = ''; SHARE_PICK = 'li-post';   /* 1200x1200 */
      openSheet('share');
      buildShare().then(() => { if (sheet.dataset.kind === 'share') openSheet('share'); });
      return;
    }
    if (a === 'sharesession'){
      if (!SESSION_CARD){ toast('Fly a country to have something to share'); return; }
      SHARE_MODE = 'session'; SHARE_PICK = 'ig-story'; SHARE_URL = '';
      const mo = $('modal'); if (mo) mo.classList.remove('open');
      openSheet('share'); return;
    }
    if (a === 'sharepick'){ SHARE_PICK = actEl.dataset.p || 'li-post'; SHARE_URL = ''; openSheet('share'); return; }
    if (a === 'sharesend'){ shareSend(); return; }
    if (a === 'sharesave'){ shareSave(); return; }
    if (a === 'ptoggle'){
      if (NOW && NOW.kind === 'audio'){ audioToggle(); refreshPlayerUI(); return; }
      /* the frame has not said a word yet: it never started (a blocked autoplay
         looks exactly like this), so load it again instead of "pausing" it */
      if (NOW && !PLAY.ready && (NOW.kind === 'video' || NOW.kind === 'playlist' || NOW.kind === 'spotify')){
        if (NOW.kind === 'spotify') playSpotify(NOW); else playNow(NOW);
        refreshPlayerUI(); return;
      }
      if (PLAY.playing){ playerCmd('pauseVideo'); PLAY.playing = false; }
      else { playerCmd('playVideo'); PLAY.playing = true; }
      paintPlayer(); refreshPlayerUI(); return;
    }
    if (a === 'inviteshare'){ inviteShare(); return; }
    if (a === 'pmore'){
      const box = document.getElementById('bgPlayer');
      if (box){ box.classList.toggle('moreon'); syncPlayerChrome(); }
      return;
    }
    if (a === 'pshuffle'){ const o = PLAYOPTS(); o.shuffle = !o.shuffle; save(); paintBgBar(); paintPlayer(); refreshPlayerUI(); return; }
    if (a === 'prepeat'){ const o = PLAYOPTS(); o.repeat = o.repeat === 'off' ? 'all' : o.repeat === 'all' ? 'one' : 'off'; save();
      toast(o.repeat === 'off' ? 'Repeat off' : o.repeat === 'all' ? 'Repeat the list' : 'Repeat this track');
      paintBgBar(); paintPlayer(); refreshPlayerUI(); return; }
    if (a === 'pspeed'){ const o = PLAYOPTS(); const opts = [1, 1.25, 1.5, 0.75, 2];
      const i = opts.indexOf(o.speed); o.speed = opts[(i + 1) % opts.length]; save(); applySpeed(); paintBgBar(); paintPlayer(); refreshPlayerUI(); return; }
    if (a === 'pmute'){ const o = PLAYOPTS(); o.muted = !o.muted; save(); applyMute(); paintBgBar(); paintPlayer(); refreshPlayerUI(); return; }
    if (a === 'pclose'){ stopNow(); syncPlayerChrome(); return; }
    if (a === 'playeropen'){ if (!(sheet.classList.contains('open') && sheet.dataset.kind === 'listen')) openSheet('listen'); return; }
    if (a === 'pnext' || a === 'pprev'){
      nextTrack(a === 'pnext' ? 1 : -1);
      refreshPlayerUI(); return;
    }
    if (a === 'flightsong'){
      S.flightSong = !S.flightSong; save(); render();
      if (S.flightSong && !NOW) toast('Add a track in Listen first');
      return;
    }
    if (a === 'pseek'){
      const box = actEl.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
      if (NOW && NOW.kind === 'audio'){ audioSeek(f); return; }
      if (PLAY.dur){ PLAY.t = f * PLAY.dur; playerCmd('seekTo', [PLAY.t, true]); paintPlayer(); }
      return;
    }
    if (a === 'listenplay'){
      const x = listenLinks().find(y => y.id === actEl.dataset.id);
      if (x){ AUDIO_FAILED.delete(x.id); QUEUE = { ids: [], i: 0, pl: null }; startItem(x); openSheet('listen'); }
      return;
    }
    if (a === 'ftoggle'){ S.flightOpen = !S.flightOpen; save(); renderPanel(); resize(); return; }
    if (a === 'playeropen'){ openSheet('player'); return; }
    if (a === 'plqueue'){ PL_OPEN = null; openSheet('listen'); return; }
    if (a === 'playerback'){ openSheet('listen'); return; }
    if (a === 'listenstop'){
      stopNow(); openSheet('listen');
      return;
    }
    if (a === 'listenrm'){
      const id = actEl.dataset.id;
      const gone = (S.listenLinks || []).find(x => x.id === id);
      if (gone && gone.kind === 'audio' && gone.src === 'file'){
        idbDel(id);
        if (NOW && NOW.id === id){ try{ AUDIO.pause(); }catch(e){} AUDIO_ITEM = null; NOW = null; S.listenNow = null; }
      }
      S.listenLinks = (S.listenLinks || []).filter(x => x.id !== id);
      save(); openSheet('listen');
      return;
    }
    if (a === 'friendfind'){
      const box = $('friendName');
      SOCIAL.term = box ? box.value : '';
      SOCIAL.results = []; SOCIAL.err = '';
      (async () => {
        try{
          const m = await loadAuth(); const u = ACCOUNT.user; if (!u) return;
          SOCIAL.results = await m.findPeople(SOCIAL.term, u.uid);
          if (!SOCIAL.results.length) toast('Nobody found with that name');
        }catch(e){
          SOCIAL.err = /permission|insufficient/i.test(String(e && (e.code || e.message)))
            ? 'Search is not switched on yet: the database rules for people have not been published.'
            : 'Search failed just now.';
        }
        openSheet('crew');
      })();
      return;
    }
    if (a === 'friendadd'){
      (async () => {
        try{
          const m = await loadAuth(); const u = ACCOUNT.user; if (!u) return;
          await m.sendRequest(u.uid, S.profile.name || u.displayName || '', actEl.dataset.uid);
          toast('Request sent');
          SOCIAL.loaded = false; SOCIAL.results = []; await loadSocial(true);
        }catch(e){ toast('Could not send that request'); }
        openSheet('crew');
      })();
      return;
    }
    if (a === 'acceptreq'){
      (async () => {
        try{
          const m = await loadAuth(); const u = ACCOUNT.user; if (!u) return;
          await m.acceptRequest({ id: actEl.dataset.id, from: actEl.dataset.from, to: u.uid }, u.uid);
          toast('You are friends now');
          SOCIAL.loaded = false; await loadSocial(true);
        }catch(e){ toast('Could not accept that request'); }
        openSheet('crew');
      })();
      return;
    }
    if (a === 'declinereq'){
      (async () => {
        try{
          const m = await loadAuth();
          await m.declineRequest({ id: actEl.dataset.id });
          SOCIAL.loaded = false; await loadSocial(true);
        }catch(e){ toast('Could not decline that request'); }
        openSheet('crew');
      })();
      return;
    }
    if (a === 'google' || a === 'emailsignin' || a === 'emailsignup' || a === 'signout'){
      accountAction(a); return;
    }
    if (a === 'listmax'){
      S.listMax = +actEl.dataset.v || 0; save();
      openSheet('countries');
      return;
    }
    if (a === 'goalcycle'){
      const steps = [0, 30, 60, 90, 120];
      const i = steps.indexOf(S.goal || 0);
      S.goal = steps[(i + 1) % steps.length];
      save(); render();
      toast(S.goal ? 'Daily goal: ' + S.goal + ' min' : 'Daily goal off');
      return;
    }
    if (a === 'startreset'){
      S.start = null; sel = null; closeSheet(); prepare(); faceHome(); render();
      toast('Flights take off from ' + S.home.label + ' again');
      return;
    }
    if (a === 'shareflight'){
      const c = sel; if (!c) return;
      const url = location.origin + location.pathname + '?fly=' + encodeURIComponent(c.id);
      const done = () => toast('Link copied — it opens the flight to ' + c.en);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => toast(url));
      else toast(url);
      return;
    }
    if (a === 'exam'){ S.exam = !S.exam; save(); renderPanel();
      toast(S.exam ? 'Exam mode on — no pausing' : 'Exam mode off'); return; }
    if (a === 'close'){ sel = null; render(); return; }
    if (a === 'list') return openSheet('countries');
    if (a === 'passport') return openSheet('passport');
    if (a === 'bookprev'){ BOOK.page = Math.max(0, BOOK.page - (window.innerWidth >= 900 ? 2 : 1)); openSheet('passport'); return; }
    if (a === 'booknext'){ BOOK.page = BOOK.page + (window.innerWidth >= 900 ? 2 : 1); openSheet('passport'); return; }
    if (a === 'progress') return openSheet('progress');
    if (a === 'journey') return openSheet('journey');
    if (a === 'week') return openSheet('week');
    if (a === 'crew') return; /* the Crew screen was removed; nothing opens it now */
    if (a === 'listen') return openSheet('listen');
    if (a === 'listenon'){ S.listen = true; save(); openSheet('listen'); return; }
    if (a === 'listenoff'){ S.listen = false; save(); openSheet('listen'); return; }
    if (a === 'crewadd'){
      const el = document.getElementById('crewName');
      const v = el ? el.value.trim().slice(0, 16) : '';
      if (!v){ toast('Type a name first'); return; }
      if (!S.crew) S.crew = { members: [], active: 'me' };
      if (crewList().some(m => m.name.toLowerCase() === v.toLowerCase())){ toast('That name is already in the crew'); return; }
      S.crew.members.push({ id: 'm' + Date.now().toString(36), name: v });
      save(); openSheet('crew'); toast(v + ' joined the crew'); return;
    }
    if (a === 'crewdel'){
      const id = actEl.dataset.id;
      if (!S.crew) return;
      S.crew.members = (S.crew.members || []).filter(m => m.id !== id);
      if (S.crew.active === id) S.crew.active = 'me';
      save(); openSheet('crew'); return;
    }
    if (a === 'crewset'){ if (!S.crew) S.crew = { members: [], active: 'me' };
      S.crew.active = actEl.dataset.id; save(); renderPanel(); return; }
    if (a === 'photo'){ const inp = document.getElementById('pPhoto'); if (inp) inp.click(); return; }
    if (a === 'photodel'){ removePhoto(); return; }
    if (a === 'profile') return openSheet('profile');
    if (a === 'saveDesc'){
      const el = document.getElementById('pDesc');
      S.profile = S.profile || {};
      S.profile.desc = el ? el.value.trim().slice(0, 140) : '';
      save(); openSheet('account'); toast('Saved'); return;
    }
    if (a === 'hopeadd'){
      const id = actEl.dataset.id;
      if (id && byId.get(id)){
        S.hope = S.hope || [];
        if (S.hope.indexOf(id) < 0) S.hope.push(id);
        save(); openSheet('account');
      }
      return;
    }
    if (a === 'hopedel'){
      const id = actEl.dataset.id;
      S.hope = (S.hope || []).filter(x => x !== id);
      save(); openSheet('account'); return;
    }
    if (a === 'saveName'){
      const el = document.getElementById('pName');
      const v = el ? el.value.trim().slice(0, 24) : '';
      S.profile = S.profile || {};
      S.profile.name = v;
      save();
      openSheet('profile');
      toast(v ? 'Saved. Hello, ' + v + '.' : 'Name cleared');
      return;
    }
    if (a === 'jump'){ const c = byId.get(actEl.dataset.id); if (c){ closeSheet(); sel = c; render(); } return; }
    if (a === 'loc'){ closeSheet(); return useLocation(); }
    if (a === 'reset'){ closeSheet(); return resetAll(); }
    return;
  }
  const pickEl = e.target.closest('[data-pick]');
  if (pickEl){
    const c = byId.get(pickEl.dataset.pick);
    if (c){ sel = c; closeSheet(); render(); }
    return;
  }
  if (e.target.closest('[data-close]')){
    closeSheet();
    $('modal').classList.remove('open');
  }
});
$('btnNav').addEventListener('click', () => openSheet('nav'));
/* last night's sleep is his own number; it saves when he leaves the field */
document.addEventListener('change', e => {
  if (e.target && e.target.id === 'sleepIn'){
    const v = parseFloat(e.target.value);
    S.sleep = S.sleep || {};
    if (isFinite(v) && v >= 0) S.sleep[dayKey()] = Math.min(16, v);
    else delete S.sleep[dayKey()];
    save();
  }
});
/* the top capsule: the mark goes home, each link opens its section */
for (const b of document.querySelectorAll('[data-nav]')){
  b.addEventListener('click', () => {
    const t = b.dataset.nav;
    /* focus mode holds him in the flight from every door, the nav included */
    if (focusLocked()){ focusBlocked(); return; }
    if (t === 'home'){ if (sheet.classList.contains('open')) closeSheet(); return; }
    if (t === 'board'){ VIEW = 'board'; if (sheet.classList.contains('open')) closeSheet(); render(); return; }
    if (t === 'globe'){ VIEW = 'globe'; render(); return; }
    openSheet(t);
  });
}

/* ============ themes ============ */
const THEMES = [['auto','Auto'],['light','Light'],['dark','Dark'],['lightglass','Light glass'],['glass','Dark glass']];
/* Auto follows the phone: dark after sunset if that is what the phone is set to.
   Every other choice is his, and it sticks. */
const prefersDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
const themePref = () => { try { return localStorage.getItem('rehla.theme') || 'auto'; } catch(e){ return 'auto'; } };
const resolveTheme = n => n === 'auto' ? (prefersDark() ? 'dark' : 'light') : n;
function currentTheme(){ return document.documentElement.dataset.theme || 'light'; }
function applyTheme(name, persist){
  if (!THEMES.some(t => t[0] === name)) name = 'auto';
  const real = resolveTheme(name);
  document.documentElement.dataset.theme = real;
  document.documentElement.dataset.themePref = name;
  if (real !== name) name = real;   /* the tokens read data-theme */
  if (persist){
    try { localStorage.setItem('rehla.theme', name); } catch(e){}
    S.theme = name; save();          /* the theme belongs to the account too */
  }
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', name === 'light' ? '#f2f2f7' : name === 'lightglass' ? '#eef2f8' : '#000000');
  TK = readTokens(); COL = TK.COL;
  try { if (glow && glow.material && glow.material.uniforms) glow.material.uniforms.c.value.set(TK.glow); } catch(e){}
  try { if (starMat) starMat.color.set(TK.star); } catch(e){}
  scheduleDraw();
  const segs = document.querySelectorAll('[data-theme-set]');
  const pref = document.documentElement.dataset.themePref || name;
  segs.forEach(b => b.classList.toggle('on', b.dataset.themeSet === pref));
}
if (window.matchMedia){
  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (themePref() === 'auto') applyTheme('auto', false);
    });
  } catch(e){}
}

/* ============ boot ============
   The board is the first screen and needs none of the map, so it goes up first.
   The 3D engine and the country data arrive behind it, and the globe fills in
   when they land. That way the app opens on a phone without waiting for ~1.9MB. */
window.__dbg = { get THREE(){return THREE;}, get scene(){return scene;}, get world(){return world;},
  get overlays(){return overlays;}, get camera(){return camera;}, get sphere(){return sphere;},
  flags: flagCache, get sel(){return sel;}, get S(){return S;} };
scrubExcluded();
/* the account's theme wins over whatever this device last used */
if (S.theme && S.theme !== document.documentElement.dataset.theme) applyTheme(S.theme, false);
if (window.bootLang) window.bootLang();
window.rehlaRerender = function(){
  try{ render(); }catch(e){}
  try{ if (sheet && sheet.classList.contains('open')) openSheet(sheet.dataset.kind || 'nav'); }catch(e){}
};
initAds();
render();            /* the board, immediately */
loadVisits();
clearBoot();         /* the app is open: take the loading screen away */

function clearBoot(){
  const b = document.getElementById('boot');
  if (!b) return;
  b.classList.add('gone');
  setTimeout(() => { try{ b.remove(); }catch(e){} }, 420);
}
function loadWorld(){
  return new Promise(res => {
    if (window.WORLD_COUNTRIES && window.WORLD_COUNTRIES.length) return res(true);
    const sc = document.createElement('script');
    sc.src = 'world.js?v=6';
    sc.onload = () => res(!!(window.WORLD_COUNTRIES && window.WORLD_COUNTRIES.length));
    sc.onerror = () => res(false);
    document.head.appendChild(sc);
  });
}
function mapReady(){
  const m = document.getElementById('mapload');
  if (m) m.hidden = true;
}
let WORLD_FAILED = false;
function mapFail(msg){
  const m = document.getElementById('mapload');
  if (m){ m.hidden = false; m.textContent = msg; }
}
(async () => {
  try{
    THREE = await import('./three.module.min.js?v=3');
    buildGlobe();
    const gotWorld = await loadWorld();
    if (!gotWorld){ WORLD_FAILED = true; mapFail('The map could not load. Check the connection and reload.'); return; }
    prepare();
    /* a link that opens one flight: ?fly=JOR */
    try{
      const want = new URLSearchParams(location.search).get('fly');
      if (want){
        const k = want.trim().toUpperCase();
        const c = byId.get(k)
          || C.find(x => (x.c2 || '').toUpperCase() === k)
          || C.find(x => (x.en || '').toUpperCase() === k);
        if (c) sel = c;
      }
    }catch(e){}
    if (sel) ensureFlag(sel);
    /* a flight that was running when the page closed opens on the flight, not
       on the board: the timer is the screen that matters then */
    if (S.active) VIEW = 'globe';
    hydrateAudio();
    faceHome();
    resize();
    render();
    mapReady();
    /* the map arrived after the sheet was opened: fill it in, do not leave it
       showing the loading rows */
    try{
      const k = sheet && sheet.dataset ? sheet.dataset.kind : null;
      if (k && sheet.classList.contains('open')) openSheet(k);
    }catch(e){}
    requestAnimationFrame(animate);
  }catch(e){
    /* no WebGL, or the engine never arrived: say so plainly instead of leaving
       a blank circle where the globe should be */
    mapFail('The map could not start on this device. The rest of Rehla still works.');
  }
})();
// accounts are loaded lazily so a blocked CDN can never stop the app from flying
loadAuth().then(m => { m.init(); m.onUser(u => {
    /* only offer the form once the auth layer has really answered, so a signed-in
       person never sees it while their session is still being restored */
    m.onReady(x => { if (!x && !ACCOUNT.user){ gateBusy(false); gateNote(''); } });
    /* a restored session is enough to let him in: the record can fill in behind
       him, he should never wait on a round-trip to be recognised */
    if (u) hideGate();
    adoptAccount(u).then(() => { if (ACCOUNT.user) hideGate(); });
  }); })
  .catch(e => gateNote('Could not reach the sign-in service. Check the connection and reload.', 'bad'));
if (S.active && S.active.exam && S.active.running && Date.now() - (S.active.hb || 0) > EXAM_GRACE_MS){
  S.active = null; save(); sel = null; render();
  setTimeout(() => toast('Exam flight lost — you left the page'), 1000);
}
else if (S.active && elapsed() >= S.active.target) land();
else if (S.active) toast('Your flight is still running — the clock is live');
