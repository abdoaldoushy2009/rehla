/* Rehla notifications: the sender.
 *
 * Runs on GitHub's schedule (see .github/workflows/notify.yml), never on a server
 * of ours. It reads the device tokens the app stored under users/<uid>/devices,
 * works out what is due in the person's own time zone, and sends through Firebase
 * Cloud Messaging. Nothing is sent twice: every message leaves a mark.
 *
 * Two jobs:
 *   1. a streak warning in the evening, when today has no study in it yet;
 *   2. a class reminder about half an hour before a class from his calendar.
 *
 * The secret is a service account JSON in FCM_SERVICE_ACCOUNT. It is never logged.
 */

import admin from 'firebase-admin';

const SA = process.env.FCM_SERVICE_ACCOUNT;
if (!SA) {
  console.error('FCM_SERVICE_ACCOUNT is not set: nothing can be sent.');
  process.exit(0);
}

let creds;
try {
  creds = JSON.parse(SA);
} catch (e) {
  console.error('FCM_SERVICE_ACCOUNT is not valid JSON.');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(creds) });
const db = admin.firestore();
const fcm = admin.messaging();

/* ---------- time, in his zone, not the runner's ---------- */
function localParts(tz, when = Date.now()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  });
  const p = {};
  for (const part of fmt.formatToParts(new Date(when))) p[part.type] = part.value;
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour) % 24,
    minute: Number(p.minute)
  };
}

/* ms of study recorded on a given local day, from the progress the app pushes */
function studyMsOn(progress, day, tz) {
  const sessions = (progress && Array.isArray(progress.sessions)) ? progress.sessions : [];
  let ms = 0;
  for (const s of sessions) {
    if (!s || !s.t) continue;
    if (localParts(tz, s.t).day === day) ms += (s.ms || 0);
  }
  return ms;
}

function hasToday(progress, day, tz) {
  const landed = (progress && progress.landed) || {};
  for (const k of Object.keys(landed)) {
    const at = landed[k] && landed[k].at;
    if (at && localParts(tz, at).day === day) return true;
  }
  return studyMsOn(progress, day, tz) >= 60000;
}

/* the streak the person is holding right now, straight from the same record */
function streakDays(progress, tz) {
  const days = new Set();
  for (const s of (progress && progress.sessions) || []) {
    if (s && s.t && (s.ms || 0) >= 60000) days.add(localParts(tz, s.t).day);
  }
  let n = 0;
  let cursor = Date.now();
  for (let i = 0; i < 400; i++) {
    const d = localParts(tz, cursor).day;
    if (days.has(d)) { n++; cursor -= 86400000; continue; }
    /* today not studied yet does not break yesterday's streak */
    if (i === 0) { cursor -= 86400000; continue; }
    break;
  }
  return n;
}

/* ---------- sending ---------- */
async function alreadySent(uid, key) {
  const snap = await db.doc(`users/${uid}/sent/${key}`).get();
  return snap.exists;
}
async function markSent(uid, key, data) {
  await db.doc(`users/${uid}/sent/${key}`).set({ at: admin.firestore.FieldValue.serverTimestamp(), ...data }, { merge: true });
}

async function send(token, title, body, url) {
  try {
    await fcm.send({
      token,
      notification: { title, body },
      data: { url: url || './' },
      webpush: {
        fcmOptions: { link: url || './' },
        notification: { icon: './icon-192.png', badge: './icon-192.png' }
      }
    });
    return 'sent';
  } catch (e) {
    const code = (e && e.code) || '';
    if (/registration-token-not-registered|invalid-argument|invalid-registration/i.test(code + ' ' + (e.message || ''))) {
      return 'dead';
    }
    console.error('send failed:', code || e.message);
    return 'failed';
  }
}

async function eachDevice(fn) {
  const users = await db.collection('users').get();
  for (const user of users.docs) {
    const uid = user.id;
    const devices = await db.collection(`users/${uid}/devices`).get();
    if (devices.empty) continue;
    const progress = (user.data() || {}).progress || null;
    for (const dev of devices.docs) {
      const d = dev.data() || {};
      if (!d.token) continue;
      try {
        const gone = await fn({ uid, deviceId: dev.id, device: d, progress });
        if (gone === 'dead') await dev.ref.delete();
      } catch (e) {
        console.error('device skipped:', e.message);
      }
    }
  }
}

/* ---------- job 1: the evening streak warning ---------- */
async function streakJob() {
  let sent = 0;
  await eachDevice(async ({ uid, device, progress }) => {
    if (!device.streak) return;
    const tz = device.tz || 'UTC';
    const now = localParts(tz);
    if (now.hour < 20 || now.hour >= 23) return;          /* evening only */
    if (hasToday(progress, now.day, tz)) return;           /* he already flew */
    const key = `streak-${now.day}`;
    if (await alreadySent(uid, key)) return;
    const n = streakDays(progress, tz);
    const title = 'Your streak is still alive';
    const body = n > 0
      ? `Nothing logged today. One flight keeps ${n} ${n === 1 ? 'day' : 'days'} going.`
      : 'Nothing logged today. One short flight is enough to start it.';
    const r = await send(device.token, title, body, './?open=board');
    if (r === 'sent') { await markSent(uid, key, { kind: 'streak' }); sent++; }
    return r;
  });
  console.log('streak warnings sent:', sent);
}

/* ---------- job 2: a class reminder, about half an hour before ---------- */
function parseLocal(dateStr, timeStr, tz) {
  /* a class is stored as a local date + time in his zone; turn it into an instant */
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const [hh, mm] = String(timeStr || '').split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh)) return null;
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  /* correct the guess by the zone's offset at that moment */
  const asIfUtc = new Date(guess);
  const there = new Date(asIfUtc.toLocaleString('en-US', { timeZone: tz }));
  const here = new Date(asIfUtc.toLocaleString('en-US', { timeZone: 'UTC' }));
  return guess + (here.getTime() - there.getTime());
}

async function classJob() {
  let sent = 0;
  await eachDevice(async ({ uid, device }) => {
    if (!device.classReminder) return;
    const tz = device.tz || 'UTC';
    const before = Number(device.minutesBefore || 30);
    const snap = await db.doc(`users/${uid}/reminders/classes`).get();
    if (!snap.exists) return;
    const events = (snap.data() || {}).events || [];
    for (const ev of events) {
      const at = ev.at ? Number(ev.at) : parseLocal(ev.date, ev.time, tz);
      if (!at) continue;
      const mins = (at - Date.now()) / 60000;
      if (mins < before - 20 || mins > before + 10) continue;   /* the window the runner can land in */
      const key = `class-${ev.id || at}`;
      if (await alreadySent(uid, key)) continue;
      const r = await send(device.token, 'Class soon', `${ev.title || 'A class'} — about ${Math.round(mins)} minutes from now.`, './?open=board');
      if (r === 'sent') { await markSent(uid, key, { kind: 'class' }); sent++; }
      return r;
    }
  });
  console.log('class reminders sent:', sent);
}

await streakJob();
await classJob();
console.log('done');
