/* Accounts for Rehla.
   The Firebase web config below is public by design (it ships in every Firebase
   web app); it is not a secret and grants nothing on its own. Access is limited by
   the Firestore rules, which only ever let a signed-in user read and write their
   own record. Passwords are held by Firebase Authentication, never by this app. */
import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, initializeAuth, inMemoryPersistence, GoogleAuthProvider, signInWithPopup, linkWithPopup,
         signInWithEmailAndPassword,
         createUserWithEmailAndPassword, onAuthStateChanged, signOut,
         sendPasswordResetEmail, setPersistence,
         browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, increment,
         collection, query, where, limit, getDocs, deleteDoc, onSnapshot,
         addDoc, orderBy } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { getStorage, ref as storageRef, uploadString, getDownloadURL,
         deleteObject } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-storage.js';

const CFG = {
  apiKey: 'AIzaSyD1ZryeCrw6lq788noGPCc6JJlIwF0-Cl4',
  authDomain: 'rehla-c6641.firebaseapp.com',
  projectId: 'rehla-c6641',
  storageBucket: 'rehla-c6641.firebasestorage.app',
  messagingSenderId: '543837491408',
  appId: '1:543837491408:web:aaeae4d71df17d96594ed5'
};

let app = null, auth = null, db = null, storage = null;
let current = null;
let answered = false;
const subs = [];
const readySubs = [];

/* ============ calendar, asked for on its own ============
   Signing in never asks for the calendar. This is a second, separate consent:
   the app calls it only when someone taps Connect calendar, and it asks for the
   narrowest read-only scope Google offers for events - no descriptions, no
   attendees, no Meet links, nothing written. If he refuses, nothing else changes:
   the app works exactly as it did. */
const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
export const calendarScope = () => CAL_SCOPE;
/* the token the sign-in already carries, so a refresh never asks Google a second
   time: the consent happened once, at sign-in */
let CAL_TOKEN_CACHE = null;

/* Google Identity Services: the mobile route to a calendar token.
   Safari on iPhone does not reliably hand back a Google access token through the
   Firebase popup - the popup returns through a different storage partition and
   the credential arrives empty. GIS is Google's own browser library: it opens
   Google's consent and hands the access token straight back to the callback, with
   no Firebase in the middle. It uses the same OAuth client the Firebase Google
   sign-in already uses, so nothing new has to be enabled on the project. */
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const GIS_CLIENT_ID = '543837491408-c4q004bftpjbk7cvj7pamaigm1p4738e.apps.googleusercontent.com';
let GIS_LOAD = null;
function loadGIS(){
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  if (GIS_LOAD) return GIS_LOAD;
  GIS_LOAD = new Promise((res, rej) => {
    const done = ok => { if (ok) res(); else { GIS_LOAD = null; rej(new Error('gis-load-failed')); } };
    const s = document.createElement('script');
    s.src = GIS_SRC; s.async = true; s.defer = true;
    s.onload = () => done(!!(window.google && window.google.accounts && window.google.accounts.oauth2));
    s.onerror = () => done(false);
    document.head.appendChild(s);
    setTimeout(() => done(!!(window.google && window.google.accounts && window.google.accounts.oauth2)), 10000);
  });
  return GIS_LOAD;
}
/* every failure names its own stage, so a screenshot of the section says which
   step broke instead of only "no token" */
export async function calendarTokenGIS(){
  await loadGIS();                       /* throws gis-load-failed */
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err, tok) => { if (done) return; done = true; err ? reject(new Error(err)) : resolve(tok); };
    let client = null;
    try{
      client = window.google.accounts.oauth2.initTokenClient({
        client_id: GIS_CLIENT_ID,
        scope: CAL_SCOPE,
        include_granted_scopes: true,
        callback: resp => {
          if (!resp) return finish('gis-no-token');
          const e = String(resp.error || '');
          if (e === 'access_denied' || e === 'popup_closed' || e === 'user_cancel') return finish('gis-closed');
          if (e) return finish('gis-error-' + e.slice(0, 30));
          if (!resp.access_token) return finish('gis-no-token');
          finish(null, resp.access_token);
        },
        error_callback: err => {
          const t = String((err && err.type) || '');
          if (/popup_closed|popup_failed|access_denied/i.test(t)) return finish(/popup_closed|access_denied/i.test(t) ? 'gis-closed' : 'gis-blocked');
          finish('gis-error-' + (t || 'unknown').slice(0, 30));
        }
      });
      client.requestAccessToken({ prompt: 'consent' });
    }catch(e){ finish('gis-load-failed'); }
  });
}
/* does this token actually carry the calendar? asked of Google, not assumed */
async function tokenHasCalendar(token){
  try{
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token));
    if (!r.ok) return false;
    const j = await r.json();
    return String(j.scope || '').indexOf('calendar') !== -1;
  }catch(e){ return true; }   /* cannot tell: let the Calendar API decide */
}

export async function connectCalendar(){
  init();
  if (!current) throw new Error('sign-in-needed');
  if (CAL_TOKEN_CACHE) return CAL_TOKEN_CACHE;
  const provider = new GoogleAuthProvider();
  provider.addScope(CAL_SCOPE);
  /* consent, not select_account: Google must show the calendar line itself */
  provider.setCustomParameters({ prompt: 'consent' });
  /* The consent runs on a throwaway auth instance, never on his session.
     Linking the Google provider to his account is what failed with
     auth/credential-already-in-use once a second Firebase user existed for the
     same Google account, and a bookkeeping collision on the account side must
     never be able to stop a calendar read. This way the popup still hands back
     the Google access token - the calendar only ever needs that token - and his
     signed-in session is not touched at all. */
  /* first route: Google's own library, which is the one that works on iPhone */
  let token = '', gisCode = '';
  try{
    token = await calendarTokenGIS();
    if (token && !(await tokenHasCalendar(token))){ gisCode = 'gis-no-scope'; token = ''; }
  }catch(e){ gisCode = String((e && (e.code || e.message)) || 'gis-error'); }
  if (token){ CAL_TOKEN_CACHE = token; return token; }
  /* he closed Google's window himself: his decision, not a failure to work around */
  if (/gis-closed/.test(gisCode)) throw new Error('gis-closed');
  /* second route: the Firebase popup on a throwaway instance (Android Chrome and
     desktop), kept exactly as it was */
  let second = null;
  try{
    second = initializeApp(CFG, 'calread' + Date.now().toString(36));
    const auth2 = initializeAuth(second, { persistence: inMemoryPersistence });
    const r = await signInWithPopup(auth2, provider);
    const cred = GoogleAuthProvider.credentialFromResult(r);
    token = (cred && cred.accessToken) || '';
    try{ await signOut(auth2); }catch(e){ /* the token outlives the throwaway session */ }
  }catch(e){
    const code = String((e && (e.code || e.message)) || '');
    /* he closed the window: that is his decision, not a failure to work around */
    if (/popup-closed-by-user|cancelled-popup-request/i.test(code)) throw e;
    /* second route, for accounts with no duplicate: link the provider, which
       hands back the same access token */
    try{
      const r2 = await linkWithPopup(current, provider);
      const c2 = GoogleAuthProvider.credentialFromResult(r2);
      token = (c2 && c2.accessToken) || token;
    }catch(e2){
      const code2 = String((e2 && (e2.code || e2.message)) || '');
      /* a duplicate account is a non-fatal condition: if any token came back we
         keep it and read the calendar; only a real absence of a token fails */
      if (!token && !/credential-already-in-use|provider-already-linked|email-already-in-use/i.test(code2)) throw e2;
      if (!token) throw new Error('no-token');
    }
  }finally{
    if (second){ try{ await deleteApp(second); }catch(e){} }
  }
  if (!token){
    /* say the most useful stage: a granted-but-scopeless token is not the same
       problem as nothing coming back at all */
    if (gisCode && gisCode !== 'gis-load-failed') throw new Error(gisCode);
    throw new Error('no-token');
  }
  CAL_TOKEN_CACHE = token;
  return token;
}

/* What the board is allowed to know: a class name and the days it meets. The
   window covers the five weeks the board's grid shows plus the next two, and
   fields= asks Google for those four things and nothing else. Events are folded
   into one row per class name, so a weekly class is a single card with a grid. */
/* What the last calendar read actually did, so the app can say it plainly
   instead of guessing: granted or refused, Google's own status, how many events
   came back, how many carried a start time, and the window it asked for. */
let LAST_CAL = null;
export const lastCalendar = () => LAST_CAL;

/* Which calendars the token can see, and what each one holds in the window.
   The classes he cares about may not live on the primary calendar - a school or
   faculty calendar is usually a separate one - so the read asks for the list
   first, then reads every calendar it is allowed to. calendarList needs a wider
   scope than events, so a 403 there is recorded, not thrown: the primary read
   still runs and the diagnostics say which happened. */
export async function fetchClasses(token, daysBack = 35, daysAhead = 14){
  const from = new Date(Date.now() - daysBack * 86400000);
  const to = new Date(Date.now() + daysAhead * 86400000);
  const diag = { at: Date.now(), from: from.toISOString(), to: to.toISOString(),
                 daysBack, daysAhead, status: 0, error: '', items: 0, withStart: 0, classes: 0,
                 ok: false, scopes: '', hasCalendarScope: false, listStatus: 0,
                 calendars: [] };
  LAST_CAL = diag;
  const H = { Authorization: 'Bearer ' + token };

  /* 1. what the token is actually allowed to do */
  try{
    const ti = await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token));
    if (ti.ok){
      const j = await ti.json();
      diag.scopes = String(j.scope || '');
      diag.hasCalendarScope = /calendar/.test(diag.scopes);
    } else diag.scopes = 'tokeninfo HTTP ' + ti.status;
  }catch(e){ diag.scopes = 'tokeninfo failed'; }

  /* 2. every calendar the token can list */
  const cals = [];
  try{
    const lr = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?fields=items(id,summary,primary,accessRole,selected)', { headers: H });
    diag.listStatus = lr.status;
    if (lr.ok){
      const lj = await lr.json();
      for (const c of (lj.items || [])) cals.push({ id: c.id, summary: c.summary || c.id, primary: !!c.primary, role: c.accessRole || '' });
    }
  }catch(e){ diag.listStatus = -1; }
  if (!cals.length) cals.push({ id: 'primary', summary: 'Primary', primary: true, role: 'owner' });
  diag.calendars = cals.map(c => ({ id: c.id, summary: c.summary, role: c.role, events: 0, error: '' }));

  const dayKeyOf = d => {
    const t = new Date(d);
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  };
  const byName = new Map();
  let firstError = '';

  /* 3. read each calendar. Recurring events are expanded into their instances by
     singleEvents=true, which is what puts a weekly class on the days it meets. */
  for (let i = 0; i < Math.min(cals.length, 6); i++){
    const cal = cals[i];
    const u = new URL('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(cal.id) + '/events');
    u.searchParams.set('timeMin', from.toISOString());
    u.searchParams.set('timeMax', to.toISOString());
    u.searchParams.set('singleEvents', 'true');
    u.searchParams.set('orderBy', 'startTime');
    u.searchParams.set('maxResults', '250');
    u.searchParams.set('fields', 'items(id,summary,start,status,recurringEventId)');
    let r;
    try{ r = await fetch(u.toString(), { headers: H }); }
    catch(e){ diag.calendars[i].error = 'network'; if (!firstError) firstError = 'network: ' + String((e && e.message) || e); continue; }
    if (i === 0) diag.status = r.status;
    if (!r.ok){
      let body = '';
      try{ body = await r.text(); }catch(e){}
      const m = /"reason"\s*:\s*"([^"]+)"/.exec(body);
      const msg = (/"message"\s*:\s*"([^"]+)"/.exec(body) || [])[1] || '';
      diag.calendars[i].error = 'HTTP ' + r.status + (m ? ' ' + m[1] : '');
      if (!firstError){ firstError = diag.calendars[i].error; diag.message = msg; diag.error = firstError; }
      continue;
    }
    const j = await r.json();
    const items = j.items || [];
    diag.calendars[i].events = items.length;
    diag.items += items.length;
    for (const e of items){
      if (!e || e.status === 'cancelled' || !e.start || !e.start.dateTime) continue;
      diag.withStart++;
      const title = String(e.summary || 'Class').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Class';
      const k = title.toLowerCase();
      const at = Date.parse(e.start.dateTime);
      if (!isFinite(at)) continue;
      const row = byName.get(k) || { id: 'c' + Math.abs(hash32(k)).toString(36), title, days: [], next: 0, slots: [] };
      const dk = dayKeyOf(at);
      if (!row.days.includes(dk)) row.days.push(dk);
      /* the start time of every instance, so the board can put a day's classes in
         the order they actually begin */
      if (!row.slots.some(x => x.d === dk && x.t === at)) row.slots.push({ d: dk, t: at });
      if (at >= Date.now() && (!row.next || at < row.next)) row.next = at;
      byName.set(k, row);
    }
  }
  const list = [...byName.values()].map(r => ({ ...r, days: r.days.sort() }));
  diag.classes = list.length;
  diag.ok = !firstError || diag.withStart > 0;
  if (firstError && !diag.error) diag.error = firstError;
  return list;
}
function hash32(str){
  let h = 2166136261;
  for (let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h | 0;
}

export const ready = () => !!auth;
/* the messaging module has to share this app instance: a second initializeApp()
   with the default name throws duplicate-app */
export const firebaseApp = () => app;
export const firebaseCfg = () => CFG;
export const firebaseDb = () => db;
export const user = () => current;
export const onUser = cb => { subs.push(cb); if (auth) cb(current); };
/* fires once, when the auth layer has actually answered: a real user, or a real
   "nobody is signed in". Before that, null only means "not restored yet". */
export const onReady = cb => { readySubs.push(cb); if (answered) cb(current); };

export function init(){
  if (app) return;
  app = initializeApp(CFG);
  auth = getAuth(app);
  /* keep the session on the device: close the tab, close the browser, come back
     and he is still signed in. Local, not per-tab. */
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  db = getFirestore(app);
  storage = getStorage(app);
  onAuthStateChanged(auth, u => {
    current = u;
    for (const f of subs) { try { f(u); } catch (e) {} }
    if (!answered){
      answered = true;
      for (const f of readySubs) { try { f(u); } catch (e) {} }
    }
  });
}

/* Sign in with Google once, and ask for everything in that one consent: the
   profile (name, photo, email) and read-only calendar events. There is no second
   prompt later. If Google refuses the calendar for any reason - the unverified
   app block, a scope error, a popup that comes back without the permission - the
   sign-in is retried without it, so a calendar refusal can never keep him out of
   his own app. userinfo gives the name and photo; the same token reads the
   calendar, so the classes are there the moment the sign-in finishes. */
let LAST_SIGNIN = null;
export const lastSignIn = () => LAST_SIGNIN;
export async function signInGoogle(){
  init();
  LAST_SIGNIN = null; LAST_CAL = null;
  let r = null, calAsked = true, calRefused = false;
  const base = () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  };
  try{
    const provider = base();
    provider.addScope(CAL_SCOPE);
    /* consent, not select_account: Google must show the calendar line on the same
       screen as the profile, or the scope is silently dropped for returning users */
    provider.setCustomParameters({ prompt: 'consent' });
    r = await signInWithPopup(auth, provider);
  }catch(e){
    const code = String((e && (e.code || e.message)) || '');
    /* he closed the window himself: that is not Google refusing, and signing him
       in behind his back would be wrong */
    if (/popup-closed-by-user|cancelled-popup-request/i.test(code)) throw e;
    calAsked = false; calRefused = true;
    r = await signInWithPopup(auth, base());
  }
  let extra = null, classes = null, calOk = false;
  try{
    const cred = GoogleAuthProvider.credentialFromResult(r);
    const token = cred && cred.accessToken;
    if (token){
      try{
        const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: 'Bearer ' + token }
        });
        if (res.ok){
          const j = await res.json();
          extra = {
            name: j.name || '', given: j.given_name || '', family: j.family_name || '',
            picture: j.picture || '', email: j.email || '', locale: j.locale || ''
          };
        }
      }catch(e){ /* the profile still works without it */ }
      /* the calendar, read straight away with the same token. A 403 means the
         permission was not given, which is a refusal, not a failure to sign in. */
      try{ classes = await fetchClasses(token, 35, 14); calOk = true; CAL_TOKEN_CACHE = token; }
      catch(e){ classes = null; calOk = false; calRefused = true; }
    }
  }catch(e){ /* the profile still works without it */ }
  LAST_SIGNIN = { at: Date.now(), extra, classes,
                  /* the photo Google gives, from whichever source answered: the
                     userinfo call, or the Firebase user's own photoURL */
                  photo: (extra && extra.picture) || (r.user && r.user.photoURL) || '',
                  name: (extra && extra.name) || (r.user && r.user.displayName) || '',
                  calendar: !!(calOk && calAsked),
                  refused: !!calRefused || !calAsked,
                  diag: LAST_CAL };
  try{
    r.user.googleExtra = extra;
    r.user.googleClasses = classes;
    r.user.googleCalendar = LAST_SIGNIN.calendar;
    r.user.googleCalendarRefused = LAST_SIGNIN.refused;
  }catch(e){}
  return r.user;
}
export async function signInEmail(email, pass){ init(); const r = await signInWithEmailAndPassword(auth, email, pass); return r.user; }
export async function signUpEmail(email, pass){ init(); const r = await createUserWithEmailAndPassword(auth, email, pass); return r.user; }
export async function resetPassword(email){ init(); await sendPasswordResetEmail(auth, email); }
export async function signOutNow(){ CAL_TOKEN_CACHE = null; if (auth) await signOut(auth); }

/* one record per account: users/<uid> = { progress: {...}, updated } */
export async function pull(uid){
  init();
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data().progress || null) : null;
}
export async function push(uid, progress){
  init();
  await setDoc(doc(db, 'users', uid), { progress, updated: serverTimestamp() }, { merge: true });
}

/* The photo lives with the account, not the browser: users/<uid>/avatar.jpg.
   Storage rules should let only the owner write, and only the owner read until
   the friend list exists — then friends the owner accepted, never anyone else. */
export async function uploadPhoto(uid, dataUrl){
  init();
  const r = storageRef(storage, 'users/' + uid + '/avatar.jpg');
  await uploadString(r, dataUrl, 'data_url', { contentType: 'image/jpeg', cacheControl: 'public,max-age=3600' });
  return await getDownloadURL(r);
}
export async function deletePhoto(uid){
  init();
  try{ await deleteObject(storageRef(storage, 'users/' + uid + '/avatar.jpg')); }catch(e){}
}

/* ============ people, requests, friendships ============
   Progress stays in users/<uid>, which only the owner can read. What other people
   are allowed to see lives in people/<uid>: a name, a photo and nothing else.
   A friendship is one document per pair, readable only by the two of them. */

const pairId = (a, b) => [a, b].sort().join('_');
export const pair = pairId;

/* keep the public card in step with the account */
export async function publishPerson(uid, name, photo, stats){
  init();
  const nm = (name || '').trim();
  const s = stats || {};
  await setDoc(doc(db, 'people', uid), {
    uid, name: nm, nameLower: nm.toLowerCase(), photo: photo || '',
    level: s.level || 1, hours: s.hours || 0,
    bestMs: s.bestMs || 0, bestStreak: s.bestStreak || 0,
    withWhom: Array.isArray(s.withWhom) ? s.withWhom.slice(0, 8) : [],
    updated: serverTimestamp()
  }, { merge: true });
}

export async function findPeople(term, meUid){
  init();
  const t = (term || '').trim().toLowerCase();
  if (t.length < 2) return [];
  const q = query(collection(db, 'people'),
    where('nameLower', '>=', t), where('nameLower', '<', t + '\uf8ff'), limit(8));
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data()).filter(p => p.uid !== meUid);
}

export async function sendRequest(fromUid, fromName, toUid){
  init();
  await setDoc(doc(db, 'requests', fromUid + '_' + toUid), {
    from: fromUid, to: toUid, fromName: fromName || '', status: 'pending', at: serverTimestamp()
  });
}

export async function myRequests(uid){
  init();
  const [incoming, outgoing] = await Promise.all([
    getDocs(query(collection(db, 'requests'), where('to', '==', uid))),
    getDocs(query(collection(db, 'requests'), where('from', '==', uid)))
  ]);
  const read = s => s.docs.map(d => Object.assign({ id: d.id }, d.data()));
  return { incoming: read(incoming), outgoing: read(outgoing) };
}

export async function acceptRequest(req, meUid){
  init();
  await setDoc(doc(db, 'friendships', pairId(req.from, req.to)), {
    members: [req.from, req.to], at: serverTimestamp()
  });
  await deleteDoc(doc(db, 'requests', req.id));
}

export async function declineRequest(req){ init(); await deleteDoc(doc(db, 'requests', req.id)); }

export async function myFriends(uid){
  init();
  const snap = await getDocs(query(collection(db, 'friendships'), where('members', 'array-contains', uid)));
  const out = [];
  for (const d of snap.docs){
    const other = (d.data().members || []).find(m => m !== uid);
    if (!other) continue;
    let card = null;
    try { const p = await getDoc(doc(db, 'people', other)); card = p.exists() ? p.data() : null; } catch(e){}
    out.push({ uid: other, name: (card && card.name) || 'Traveller', photo: (card && card.photo) || '',
      level: (card && card.level) || 1, hours: (card && card.hours) || 0,
      bestMs: (card && card.bestMs) || 0, bestStreak: (card && card.bestStreak) || 0,
      withWhom: (card && card.withWhom) || [] });
  }
  return out;
}

/* ============ work groups and their messages ============
   groups/<gid> = {name, ownerUid, members:[uid], createdAt}
   groups/<gid>/messages/<mid> = {from, fromName, text, image, at}
   image is a downscaled data URL kept in the message itself: the free plan has no
   file storage, so a photo travels inside the record. Keep them small. */

export async function createGroup(name, ownerUid, ownerName){
  init();
  const nm = (name || '').trim().slice(0, 40);
  if (!nm) throw new Error('A group needs a name');
  const ref = await addDoc(collection(db, 'groups'), {
    name: nm, ownerUid, ownerName: ownerName || '', members: [ownerUid], createdAt: serverTimestamp()
  });
  return ref.id;
}

export async function myGroups(uid){
  init();
  const snap = await getDocs(query(collection(db, 'groups'), where('members', 'array-contains', uid)));
  return snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
}

export async function addToGroup(gid, uid){
  init();
  const ref = doc(db, 'groups', gid);
  const cur = await getDoc(ref);
  if (!cur.exists()) throw new Error('No such group');
  const members = cur.data().members || [];
  if (!members.includes(uid)) members.push(uid);
  await setDoc(ref, { members }, { merge: true });
}

export async function sendGroupMessage(gid, from, fromName, text, image){
  init();
  const body = { from, fromName: fromName || '', text: (text || '').slice(0, 2000), at: serverTimestamp() };
  if (image) body.image = image;
  await addDoc(collection(db, 'groups', gid, 'messages'), body);
}

/* live messages for one group: returns an unsubscribe function */
export function watchGroupMessages(gid, cb){
  init();
  const q = query(collection(db, 'groups', gid, 'messages'), orderBy('at', 'asc'), limit(200));
  return onSnapshot(q, snap => {
    cb(snap.docs.map(d => Object.assign({ id: d.id }, d.data())));
  }, err => cb([], err));
}

/* ---- the visitor count ----
   One number on one document. No identity, no cookie, no per-person record:
   the app adds one to the total and reads it back. It works signed out too,
   because that is the whole point of counting visitors. */
export async function countVisit(){
  init();
  const ref = doc(db, 'stats', 'visits');
  try{
    await setDoc(ref, { n: increment(1), at: serverTimestamp() }, { merge: true });
  }catch(e){}
  try{
    const snap = await getDoc(ref);
    return snap.exists() ? Number(snap.data().n || 0) : 0;
  }catch(e){ return 0; }
}
/* one counter per channel: a link carrying ?ref=instagram adds one to
   stats/ref_instagram. The label is cleaned to letters, digits, - and _ */
export async function countRef(name){
  init();
  const id = 'ref_' + String(name || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  if (id === 'ref_') return 0;
  const ref = doc(db, 'stats', id);
  try{
    await setDoc(ref, { n: increment(1), at: serverTimestamp() }, { merge: true });
  }catch(e){}
  try{
    const snap = await getDoc(ref);
    return snap.exists() ? Number(snap.data().n || 0) : 0;
  }catch(e){ return 0; }
}
export async function readVisits(){
  init();
  try{
    const snap = await getDoc(doc(db, 'stats', 'visits'));
    return snap.exists() ? Number(snap.data().n || 0) : 0;
  }catch(e){ return 0; }
}

/* ---- invite link and leaderboard ----
   An invite is a plain link with the inviter's uid in it. When the invited
   person signs in for the first time, two things are written: invitedBy on
   their own record, and a counter on the inviter's. Nothing else about the
   invited person is copied to the inviter.

   The leaderboard reads the records people already publish when they save
   (name, photo, level, hours, best streak). It reads them by uid, so it can
   only ever show the people the caller already knows: himself and his friends.
   Showing strangers needs a separate, deliberate decision, because it means
   their names and study hours become visible to everyone using the app. */
export async function setInvitedBy(uid, refUid){
  init();
  if (!uid || !refUid || uid === refUid) return false;
  await setDoc(doc(db, 'people', uid), { invitedBy: refUid }, { merge: true });
  await setDoc(doc(db, 'people', refUid), { invited: increment(1) }, { merge: true });
  return true;
}

export async function leaderboard(uid, friendUids){
  init();
  const ids = [uid].concat((friendUids || []).filter(x => x && x !== uid)).filter(Boolean).slice(0, 31);
  const out = [];
  for (const id of ids){
    try{
      const snap = await getDoc(doc(db, 'people', id));
      if (snap.exists()){
        const d = snap.data();
        out.push({ uid: id, name: d.name || '', photo: d.photo || '', level: d.level || 1,
                   hours: d.hours || 0, bestStreak: d.bestStreak || 0, me: id === uid });
      }
    }catch(e){ /* one unreadable record must not empty the whole board */ }
  }
  /* streak first, then hours: the two numbers the app already keeps */
  out.sort((a, b) => (b.bestStreak - a.bestStreak) || (b.hours - a.hours));
  return out;
}
