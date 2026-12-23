/* Rehla's notifications.
   Web push through Firebase Cloud Messaging. No server of ours: the device token
   is kept in Firestore under the signed-in account, and a scheduled GitHub Action
   reads it and sends. A guest's token stays on this device until they sign in.

   What is honest about it, and the app says so where he turns it on:
   - iPhone needs iOS 16.4 or later AND the app added to the Home Screen; in a
     Safari tab there is no push at all;
   - the two jobs are a streak warning in the evening and a class reminder about
     half an hour before, and the reminder can be a few minutes late because the
     scheduler is not exact;
   - nothing is sent while he is inside the app: those are in-app notices. */

const VAPID_PUBLIC = 'BH3cIiVAbtuUK9xYqDxZ6MdY4CVj161-CEjnkN-JPekrqsAS1jfNq8WTdTp3-t1vAUeTkC_7RM2SNM8yPI5X_ck';
const SW_PATH = './sw.js';

let msgMod = null, authMod = null;
let TOKEN = null;

const DEVICE_ID = (() => {
  let id = null;
  try { id = localStorage.getItem('rehla.device'); } catch (e) {}
  if (!id){
    id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    try { localStorage.setItem('rehla.device', id); } catch (e) {}
  }
  return id;
})();

function prefs(){
  const d = { streak: true, classReminder: true, minutesBefore: 30 };
  try {
    const raw = JSON.parse(localStorage.getItem('rehla.notify') || '{}');
    return Object.assign(d, raw && typeof raw === 'object' ? raw : {});
  } catch (e) { return d; }
}
function setPrefs(p){
  try { localStorage.setItem('rehla.notify', JSON.stringify(Object.assign(prefs(), p))); } catch (e) {}
}

function supported(){
  return ('serviceWorker' in navigator) && ('PushManager' in window) && ('Notification' in window);
}
function state(){
  if (!supported()) return 'unsupported';
  return Notification.permission;   // default | granted | denied
}
function isIOS(){
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandalone(){
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || navigator.standalone === true;
}
/* the one case where the button must explain instead of ask */
function needsHomeScreen(){
  return isIOS() && !isStandalone();
}

async function loadMods(){
  if (!msgMod) msgMod = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging.js');
  if (!authMod) authMod = await import('./auth.js?v=7');
  return { msg: msgMod, auth: authMod };
}

async function registration(){
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.ready; } catch (e) { return null; }
}

/* ask for the permission and get the token. Must be called from a tap. */
async function enable(){
  if (!supported()) return { ok: false, reason: 'unsupported' };
  if (needsHomeScreen()) return { ok: false, reason: 'homescreen' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: perm };
  const { msg, auth } = await loadMods();
  if (!auth.ready()){ auth.init(); }
  const app = auth.firebaseApp();
  if (!app) return { ok: false, reason: 'noapp' };
  const reg = await registration();
  if (!reg) return { ok: false, reason: 'nosw' };
  try {
    const messaging = msg.getMessaging(app);
    const token = await msg.getToken(messaging, { vapidKey: VAPID_PUBLIC, serviceWorkerRegistration: reg });
    if (!token) return { ok: false, reason: 'notoken' };
    TOKEN = token;
    try { localStorage.setItem('rehla.fcm', token); } catch (e) {}
    await saveToken(auth);
    /* a push that arrives while the tab is in front is shown by the app itself */
    try {
      msg.onMessage(messaging, payload => {
        const n = (payload && payload.notification) || {};
        if (n.title && typeof window.rehlaNotify === 'function') window.rehlaNotify(n.title, n.body || '');
      });
    } catch (e) {}
    return { ok: true, token };
  } catch (e) {
    return { ok: false, reason: 'failed', detail: String(e && e.message || e) };
  }
}

async function disable(){
  try {
    const { msg, auth } = await loadMods();
    const app = auth.firebaseApp();
    if (app){
      try {
        const messaging = msg.getMessaging(app);
        await msg.deleteToken(messaging);
      } catch (e) {}
    }
    const uid = auth.user() && auth.user().uid;
    if (uid) await removeToken(auth, uid);
  } catch (e) {}
  TOKEN = null;
  try { localStorage.removeItem('rehla.fcm'); } catch (e) {}
  return { ok: true };
}

async function saveToken(auth){
  const uid = auth.user() && auth.user().uid;
  if (!uid) return false;                 /* a guest keeps it on the device only */
  const db = auth.firebaseDb();
  if (!db) return false;
  const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js');
  const p = prefs();
  await setDoc(doc(db, 'users', uid, 'devices', DEVICE_ID), {
    token: TOKEN || localStorage.getItem('rehla.fcm') || '',
    ua: navigator.userAgent || '',
    ios: isIOS(),
    tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
    tzOffset: new Date().getTimezoneOffset(),
    streak: !!p.streak,
    classReminder: !!p.classReminder,
    minutesBefore: p.minutesBefore || 30,
    seenAt: Date.now()
  }, { merge: true });
  return true;
}

async function removeToken(auth, uid){
  const db = auth.firebaseDb();
  if (!db || !uid) return;
  const { doc, deleteDoc } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js');
  try { await deleteDoc(doc(db, 'users', uid, 'devices', DEVICE_ID)); } catch (e) {}
}

/* called when a sign-in completes: a token taken as a guest becomes a real one */
async function afterSignIn(){
  const token = localStorage.getItem('rehla.fcm');
  if (!token) return false;
  TOKEN = token;
  const { auth } = await loadMods();
  if (!auth.ready()) auth.init();
  return await saveToken(auth);
}

/* the class times the reminder job needs. Written by the app from his calendar,
   only when he has both notifications and a signed-in account. */
async function syncClasses(list){
  const { auth } = await loadMods();
  const uid = auth.user() && auth.user().uid;
  if (!uid) return false;
  const db = auth.firebaseDb();
  if (!db) return false;
  const { doc, setDoc } = await import('https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js');
  await setDoc(doc(db, 'users', uid, 'reminders', 'classes'), {
    events: (list || []).slice(0, 40),
    tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
    at: Date.now()
  }, { merge: true });
  return true;
}

window.rehlaNotifyKit = {
  state, supported, enable, disable, prefs, setPrefs,
  afterSignIn, syncClasses, needsHomeScreen, isIOS, isStandalone,
  deviceId: DEVICE_ID
};
