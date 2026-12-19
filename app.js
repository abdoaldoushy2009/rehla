import * as THREE from './three.module.min.js?v=3';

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
const fresh = () => ({home:{...HOME0}, landed:{}, reach:BASE_REACH, flights:0, sessions:[], partial:{}, subject:'General',
                      daily:null, active:null, streak:0, lastDay:null, bestStreak:0, profile:{name:''}, exam:false, crew:null, start:null, goal:0, listMax:0, listen:false});
let S = (()=>{ try{ const r = localStorage.getItem(STORE); return r ? Object.assign(fresh(), JSON.parse(r)) : fresh(); }catch(e){ return fresh(); } })();
if (S.home && Math.abs(S.home.lat - HOME0.lat) < 0.01 && Math.abs(S.home.lon - HOME0.lon) < 0.01) S.home = {...HOME0};
const save = ()=>{ try{ localStorage.setItem(STORE, JSON.stringify(S)); }catch(e){} };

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
  for (const raw of window.WORLD_COUNTRIES){
    const bb = bbox(raw.g);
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
const prepare = () => {
  const H = origin();
  // where he really is is never a destination, even when the start is somewhere else
  const homeId = rawCountryId(S.home.lat, S.home.lon);
  C = window.WORLD_COUNTRIES.map(c => {
    const d = gc(H, {lat:c.lat, lon:c.lon});
    const area = shapeAreaKm2(c.g);
    return Object.assign({}, c, {dist: Math.round(d), mins: flightMin(d), bbox: bbox(c.g),
      area, bonus: 130 * (1 - Math.min(1, Math.sqrt(area) / 700))});
  }).filter(c => c.dist >= MIN_DIST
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
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene();
let starMat = null;
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
camera.position.set(0, 0, 3.05);
const world = new THREE.Group();
scene.add(world);

const texCanvas = document.createElement('canvas');
texCanvas.width = 2048; texCanvas.height = 1024;
const tctx = texCanvas.getContext('2d');
const tex = new THREE.CanvasTexture(texCanvas);
tex.colorSpace = THREE.SRGBColorSpace;
tex.anisotropy = 4;

const sphere = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64),
  new THREE.MeshBasicMaterial({map: tex}));
world.add(sphere);

const glow = new THREE.Mesh(new THREE.SphereGeometry(R * 1.22, 64, 48), new THREE.ShaderMaterial({
  transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
  uniforms: {c: {value: new THREE.Color('#2ea8d8')}},
  vertexShader: `varying vec3 vN; varying vec3 vV;
    void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0);
      vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 c; varying vec3 vN; varying vec3 vV;
    void main(){ float f = pow(clamp(1.0 - abs(dot(vN, vV)), 0.0, 1.0), 2.4);
      gl_FragColor = vec4(c, f * 0.85); }`
}));
scene.add(glow);

// stars
(() => {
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
})();

const overlays = new THREE.Group();
world.add(overlays);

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
const ray = new THREE.Raycaster();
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
  const panelH = wide ? 0 : Math.min(h * 0.58, flying ? h * 0.56 : 300), headH = wide ? 0 : 54;
  const cw = w;
  const D = Math.min(cw * (wide ? 0.78 : 0.94), Math.max(200, h * (wide ? 0.86 : (flying ? 0.46 : 0.62))));
  const half = camera.fov * Math.PI / 360;
  const tanA = (D / 2) / (h / 2) * Math.tan(half);
  baseZ = 1 / Math.sin(Math.atan(tanA));
  camera.position.z = baseZ;
  const centerY = wide ? h * 0.5 : headH + (h - panelH - headH) * 0.47;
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
  if (sel) ensureFlag(sel);   // start the flag before the texture is drawn
  wireSubjFade();
  drawEarth();
  buildOverlays();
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
  if (a){
    const c = byId.get(a.id); if (!c){ S.active = null; save(); return renderPanel(); }
    const paused = !a.running;
    panel.innerHTML = `<div class="card">
      <div class="dest">${flagHTML(c,'lg')}<div><div class="nm">${c.en}</div>
        <div class="meta">${c.sub} · ${fmtNum(c.dist)} km</div></div></div>
      ${(c.f && c.f.length) ? `<div class="factcard" id="factcard"><span class="fc-dot"></span><span class="fc-txt">${c.f[0]}</span></div>` : ''}
      <div class="state" style="margin-top:10px"><span class="dot ${paused?'amber':'green'}"></span>
        ${paused ? 'Paused' : 'In flight'}${a.exam ? ' · exam mode' : ''}</div>
      <div class="timer" id="timer">${fmtClock(a.target - elapsed())}</div>
      <div class="bar"><i id="prog" style="width:${Math.min(100, elapsed()/a.target*100).toFixed(1)}%"></i></div>
      <div class="sub" style="margin-bottom:2px">Landing at ${clock12(new Date(Date.now() + (a.target - elapsed())))}</div>
      <div class="sub" id="left">${paused ? 'Resume to land' : fmtDur(Math.ceil((a.target-elapsed())/60000)) + ' left'}</div>
      ${a.exam
        ? `<div class="row" style="margin-top:14px">
        <button class="btn ghost grow" data-act="abort">Give up this flight</button></div>
        <div class="notice warn">Exam mode: this flight cannot be paused, and if you leave the page for more than five minutes it is lost. The app cannot stop you switching apps or closing the tab — it only refuses to credit a flight you leave.</div>`
        : `<div class="row" style="margin-top:14px">
        <button class="btn ${paused?'primary':'ghost'} grow" data-act="${paused?'resume':'pause'}">
          ${paused ? 'Resume flight' : 'Pause'}</button>
        <button class="btn ghost" data-act="abort">End</button></div>
        <div class="notice">The screen stays awake and the app runs fullscreen. If you leave the page, the clock keeps the true time and picks up where it should.</div>`}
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
    <div class="row" style="margin-top:6px">
      <button class="btn ghost block" data-act="list" style="opacity:.72">All countries</button>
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
  if (now - lastArc > 1500){ lastArc = now; updateFlightArc(Math.min(1, e / a.target)); }
}

/* ============ flight ============ */
function beginFlight(id){
  const c = byId.get(id); if (!c) return;
  if (S.daily && S.daily.date === dayKey() && S.daily.state === 'lost' && S.daily.id === id){
    toast('Today\'s challenge is used — pick another country'); return;
  }
  if (S.daily && S.daily.id === id && S.daily.date === dayKey() && S.daily.state === 'open') S.daily.state = 'started';
  sel = c;
  S.active = {id, startedAt: Date.now(), base: S.partial[id] || 0, running: true, target: c.mins * 60000,
              sub: S.subject || 'General', exam: !!S.exam, hb: Date.now(), mid: crewActive().id};
  S.exam = false;   /* exam mode is per flight: a later flight must not start unpausable by surprise */
  askNotify();
  save(); requestFreeze(); render(); startFacts(c);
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
  save(); releaseFreeze(); render();
  if (c){ notify('You landed in ' + c.en, fmtDur(c.mins) + ' studied. Reach is now ' + fmtNum(S.reach) + ' km.'); showArrival(c); }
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
  try{
    if (!document.fullscreenElement && document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen({navigationUI:'hide'});
  }catch(e){}
  try{
    if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
  }catch(e){}
}
function releaseFreeze(){
  try{ wakeLock && wakeLock.release(); }catch(e){}
  wakeLock = null;
  try{ if (document.fullscreenElement) document.exitFullscreen(); }catch(e){}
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

/* ============ sheets ============ */
const sheet = $('sheet'), sheetTitle = $('sheetTitle'), sheetContent = $('sheetContent');
function closeSheet(){ sheet.classList.remove('open'); }
function openSheet(kind){
  if (kind === 'countries') sheetTitle.textContent = 'All countries';
  if (kind === 'passport')  sheetTitle.textContent = 'Passport';
  if (kind === 'progress')  sheetTitle.textContent = 'Progress';
  if (kind === 'journey')   sheetTitle.textContent = 'Journey';
  if (kind === 'profile')   sheetTitle.textContent = 'Profile';
  if (kind === 'week')      sheetTitle.textContent = 'This week';
  if (kind === 'crew')      sheetTitle.textContent = 'Crew';
  if (kind === 'menu')      sheetTitle.textContent = 'Menu';
  if (kind === 'account')   sheetTitle.textContent = 'Account';
  if (kind === 'listen')    sheetTitle.textContent = 'Listen';
  sheet.dataset.kind = kind;
  const body = kind === 'countries' ? listHTML()
    : kind === 'passport' ? passportHTML()
    : kind === 'progress' ? progressHTML()
    : kind === 'journey' ? journeyHTML()
    : kind === 'week' ? weekHTML()
    : kind === 'crew' ? crewHTML()
    : kind === 'profile' ? profileHTML()
    : kind === 'account' ? accountHTML()
    : kind === 'listen' ? listenHTML()
    : menuHTML();
  /* every section is a page: a large title that scrolls away, and the bar
     title that takes its place once the page is scrolled */
  sheetContent.innerHTML = `<h1 class="ltitle">${sheetTitle.textContent}</h1>` + body;
  sheet.classList.remove('scrolled');
  sheetContent.onscroll = () => sheet.classList.toggle('scrolled', sheetContent.scrollTop > 26);
  sheet.classList.add('open');
  sheetContent.scrollTop = 0;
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
function rowHTML(c){
  const landed = !!S.landed[c.id];
  const reachable = c.dist <= S.reach;
  const cls = landed ? 'landed' : reachable ? 'avail' : 'locked';
  const tag = landed ? 'landed' : reachable ? 'open' : 'locked';
  return `<div class="item ${cls}" data-pick="${c.id}">
    <span class="flagbox" style="width:34px;height:24px;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:4px">${flagImg(c)}</span>
    <div class="grow"><div class="nm">${c.en}</div>
      <div class="meta">${fmtNum(c.dist)} km · ${fmtDur(c.mins)}</div></div>
    <span class="tag">${tag}</span></div>`;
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
  if (!avail.length && !landed.length && !far.length)
    return seg + `<div class="empty">Nothing fits ${cap} minutes. Raise the filter or study longer.</div>`;
  return seg + `<div class="sec">In reach (${avail.length})</div><div class="list">${avail.map(rowHTML).join('')}</div>
    <div class="sec">Landed (${landed.length})</div>
    ${landed.length ? `<div class="list">${landed.map(rowHTML).join('')}</div>` : '<div class="sub" style="margin:6px 4px">Nothing yet</div>'}
    <div class="sec">Out of reach (${far.length})</div><div class="list">${far.map(rowHTML).join('')}</div>`;
}
function passportHTML(){
  const ids = Object.keys(S.landed).sort((a,b) => S.landed[b].at - S.landed[a].at);
  if (!ids.length) return `<div class="empty">Your passport is empty.<br>Finish your first flight and it becomes a stamp.</div>`;
  return `<div class="stamps">${ids.map(id => {
    const c = byId.get(id); if (!c) return '';
    const l = S.landed[id];
    return `<div class="stamp">${flagHTML(c)}<div class="nm">${c.en}</div>
      <div class="meta">${fmtNum(l.km)} km · ${fmtDur(l.mins)}</div>
      <div class="date">${arDate(l.at)}</div></div>`;
  }).join('')}</div>`;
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
  return { days: n, best: Math.max(S.bestStreak || 0, n), last7, restLeft };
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
function crewHTML(){
  const rows = crewStats().sort((a, b) => b.ms - a.ms);
  const st = streakInfo();
  const h = ms => ms >= 36000000 ? Math.round(ms / 3600000) : (ms / 3600000).toFixed(1);
  const list = rows.map(r => `<div class="crewrow">
      <span class="crewdot" style="background:${r.m.color}"></span>
      <div class="grow"><div class="nm">${r.m.name}${r.m.id === 'me' ? ' <em>· this phone</em>' : ''}</div>
        <div class="meta">${r.flights} flight${r.flights === 1 ? '' : 's'} · ${h(r.ms)} h</div></div>
      ${r.m.id === 'me' ? '' : `<button class="crewx" data-act="crewdel" data-id="${r.m.id}" aria-label="Remove ${r.m.name}">✕</button>`}
    </div>`).join('');
  return `<div class="notice">A crew on this device. Names are added here by hand and nothing leaves this phone. Flying together across different phones needs accounts and a server — that part is not built.</div>
    <div class="crewcols">
      <div class="colA">
        <div class="sec">Crew</div>
        ${list}
      </div>
      <div class="colB">
        <div class="sec">Add someone</div>
        <div class="crewadd"><input id="crewName" type="text" maxlength="16" placeholder="Their name" autocomplete="off">
          <button class="btn primary" data-act="crewadd">Add</button></div>
      </div>
    </div>
    <div class="sec">Crew totals</div>
    <div class="stats3">
      <div><b>${h(totalMs())}</b><span>hours together</span></div>
      <div><b>${Object.keys(S.landed).length}</b><span>flights</span></div>
      <div><b>${st.days}</b><span>day streak</span></div>
    </div>
    <div class="formula">Pick who is flying on the country card before you start.<br>Everyone here flies the same globe and the same passport, on this device.<br>Reach ${fmtNum(S.reach)} km · ${Object.keys(S.landed).length} countries landed.</div>`;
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
    { n:'7-day streak',      on: st.best >= 7 },
    { n:'30-day streak',     on: st.best >= 30 },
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
  const monthCard = `<div class="monthcard">
      <div class="mc-row mc-head"><span></span><span>hours</span><span>countries</span></div>
      <div class="mc-row"><span>This month</span><b>${hrsA.toFixed(1)}</b><b>${mc.ca}</b></div>
      <div class="mc-row"><span>Last month</span><b>${hrsB.toFixed(1)}</b><b>${mc.cb}</b></div>
      <div class="mc-delta">${deltaTxt}</div>
    </div>`;
  const bd = badges();
  const badgeGrid = `<div class="badges">${bd.map(x =>
    `<div class="badge ${x.on ? 'on' : ''}"><span>${x.n}</span></div>`).join('')}</div>`;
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
    <div class="sec">Achievements</div>
    <div class="ach">${achievements().map(x => `<div><b>${x.t}</b><span>${x.v}</span></div>`).join('')}</div>
    <div class="sec">Continents</div>
    ${rbars}
    <div class="formula">${h(totalMs())} h studied · ${S.flights} flights · ${done} countries<br>Reach ${fmtNum(S.reach)} km — every landing adds ${STEP} km.</div>`;
}
function menuHTML(){
  return `<div class="sec" style="margin-top:4px">Appearance</div>
    <div class="seg">${THEMES.map(([id,label]) => `<button data-theme-set="${id}" class="${currentTheme()===id?'on':''}">${label}</button>`).join('')}</div>
    <div class="list">
    <div class="item" data-act="passport"><div class="grow"><div class="nm">Passport</div>
      <div class="meta">Every country you landed, with dates</div></div><span class="tag">${Object.keys(S.landed).length}</span></div>
    <div class="item" data-act="profile"><div class="grow"><div class="nm">${profileName() || 'Profile'}</div>
      <div class="meta">Saved on this browser only</div></div><span class="tag">${profileName() ? 'local' : 'set name'}</span></div>
    <div class="item" data-act="journey"><div class="grow"><div class="nm">Journey</div>
      <div class="meta">The route ahead, stop by stop</div></div><span class="tag">${Object.keys(S.landed).length}</span></div>
    <div class="item" data-act="progress"><div class="grow"><div class="nm">Progress</div>
      <div class="meta">World share, continents, hours studied</div></div></div>
    <div class="item" data-act="week"><div class="grow"><div class="nm">This week</div>
      <div class="meta">Days, subjects and your best time of day</div></div></div>
    <div class="item" data-act="crew"><div class="grow"><div class="nm">Crew</div>
      <div class="meta">Fly together on this device</div></div><span class="tag">${crewList().length}</span></div>
    <div class="item" data-act="listen"><div class="grow"><div class="nm">Listen</div>
      <div class="meta">Quran and nasheeds while you fly</div></div><span class="tag">${S.listen ? 'on' : 'off'}</span></div>
    <div class="item" data-act="list"><div class="grow"><div class="nm">All countries</div>
      <div class="meta">${C.length} countries · distance and flight time</div></div></div>
    <div class="item" data-act="startinfo"><div class="grow"><div class="nm">Start</div>
      <div class="meta">${startIsChosen() ? 'Flights take off from the country you picked' : 'Flights take off from where you are'} · tap a country, then Start here</div></div><span class="tag">${origin().label}</span></div>
    <div class="item" data-act="account"><div class="grow"><div class="nm">Account</div>
      <div class="meta">${ACCOUNT.user ? (ACCOUNT.user.displayName || ACCOUNT.user.email || 'signed in') : 'Save your progress and keep it on every device'}</div></div>
      <span class="tag">${ACCOUNT.user ? (ACCOUNT.sync === 'ok' ? 'saved' : 'not saving') : 'guest'}</span></div>
    <div class="item" data-act="loc"><div class="grow"><div class="nm">Use my real location</div>
      <div class="meta">Start from where you are now (${S.home.label})</div></div></div>
    <div class="item" data-act="reset"><div class="grow"><div class="nm" style="color:var(--danger)">Reset progress</div>
      <div class="meta">Erase every flight and the passport</div></div></div>
  </div>
  <div class="formula">Great-circle distance from you to the country's capital, ÷ 850 km/h, + 30 min for taxi, climb and descent.<br>
  Flags from flagcdn, country shapes from Natural Earth.</div>`;
}



/* ============ listen: two playlists, nothing else ============ */
/* Fixed pair of playlists, both from Abdo's own Spotify account. No search, no
   browse, no radio, no link out to Spotify, and nothing loads until he turns it
   on. Swap the two ids in when the playlist links arrive. */
const LISTEN = [
  { key:'quran',   id:'', title:'Quran',    sub:'Recitation' },
  { key:'nasheed', id:'', title:'Nasheeds', sub:'Voice only' }
];
const LISTEN_NOTE = 'التطبيق بيشغّل قرآن وأناشيد فقط، لأن الموسيقى حرام.';
const playlistReady = p => /^[A-Za-z0-9]{22}$/.test(p.id || '');

function listenHTML(){
  const note = `<div style="direction:rtl;text-align:right;font-size:17px;line-height:2;
    font-weight:700;color:var(--label);background:var(--surface);border-radius:var(--radius-group);
    padding:14px 16px;margin:6px 0 0">${LISTEN_NOTE}</div>`;
  if (!S.listen) return note +
    `<div class="sec">Off</div>
     <div class="sub" style="margin:0 4px 14px">Nothing loads until you turn it on.</div>
     <button class="btn primary block" data-act="listenon">Turn on</button>
     <div class="formula">Two playlists, nothing else. No search, no browse, no radio.</div>`;
  const card = p => {
    const body = playlistReady(p)
      ? `<iframe src="https://open.spotify.com/embed/playlist/${p.id}?utm_source=generator"
           width="100%" height="152" frameborder="0" loading="lazy"
           allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
           style="border:0;border-radius:10px;display:block"></iframe>`
      : `<div style="height:152px;border-radius:10px;border:1px dashed var(--sep);
           display:flex;align-items:center;justify-content:center;color:var(--label-3);font-size:13px">Not linked yet</div>`;
    return `<div style="padding:14px">
      <div class="nm" style="font-size:16px;font-weight:700;letter-spacing:-.01em">${p.title}</div>
      <div style="font-size:13px;color:var(--label-2);margin:1px 0 10px">${p.sub}</div>${body}</div>`;
  };
  return note +
    `<div class="sec">Playlists</div>
     <div class="list" style="display:block">${LISTEN.map(card).join('<div style="height:.5px;background:var(--sep);margin:0 14px"></div>')}</div>
     <div class="row" style="margin-top:14px"><button class="btn ghost block" data-act="listenoff">Turn off</button></div>`;
}


/* ============ first open: the gate ============ */
/* No account, no entry. Everything behind this stays hidden and unusable until
   a user is signed in; progress already on this device is merged into the
   account by adoptAccount, never replaced. */
const GATE = { busy: false };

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
    if (kind === 'google') await m.signInGoogle();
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
  if (b){ e.preventDefault(); gateAction(b.dataset.g); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (!t || !t.id || (t.id !== 'gEmail' && t.id !== 'gPass')) return;
  e.preventDefault();
  gateAction('signin');
});

/* the gate goes up before anything else paints, in a neutral state until the
   session check answers */
showGate();
gateBusy(true);
gateNote('Checking your session…');
/* if the auth layer never answers (slow network, blocked module), the form still
   has to appear - a signed-in user who arrives late closes the gate anyway */
setTimeout(() => { if (!ACCOUNT.user){ gateBusy(false); gateNote(''); } }, 6000);

/* ============ account: real sign-in, guest still works ============ */
let ACCOUNT = {user: null, note: '', sync: 'none'};   // sync: none | ok | fail
let authMod = null;
const loadAuth = async () => { if (!authMod) authMod = await import('./auth.js?v=3'); return authMod; };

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
  out.landed = landed;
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
  ACCOUNT.note = '';
  ACCOUNT.sync = 'none';
  if (u){
    try{
      const m = await loadAuth();
      const remote = await m.pull(u.uid);
      S = mergeProgress(S, remote);   // never loses what is on this device
      save();
      await m.push(u.uid, S);
      ACCOUNT.sync = 'ok';            // the write went through, not just the sign-in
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
  const u = ACCOUNT.user;
  if (u){
    const ok = ACCOUNT.sync === 'ok';
    const line = ok
      ? 'Your flights, streak and passport are saved to this account, so they follow you to another device.'
      : (ACCOUNT.sync === 'fail'
          ? 'Signed in, but this account is not saving yet: ' + ACCOUNT.note + '. Your progress stays on this device and nothing is lost.'
          : 'Signed in. Checking that the account can save…');
    return `<div class="sec">Signed in</div>
    <div class="list"><div class="item"><div class="grow"><div class="nm">${u.displayName || u.email || 'Your account'}</div>
      <div class="meta">${u.email || ''}</div></div><span class="tag">${ok ? 'saving' : 'not saving'}</span></div></div>
    <div class="notice${ok ? '' : ' warn'}">${line}</div>
    <div class="row" style="margin-top:12px"><button class="btn ghost block" data-act="signout">Sign out</button></div>`;
  }
  return `<div class="sec">Save your progress</div>
    <div class="notice">Everything you have flown is stored in this browser only. Sign in and it follows you to any device.</div>
    <button class="btn primary block" data-act="google" style="margin-top:12px">Continue with Google</button>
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
    ${ACCOUNT.note ? `<div class="notice">${ACCOUNT.note}</div>` : ''}`;
}

async function accountAction(kind){
  const email = ($('aEmail') || {}).value || '';
  const pass = ($('aPass') || {}).value || '';
  try{
    const m = await loadAuth();
    if (kind === 'google') await m.signInGoogle();
    else if (kind === 'emailsignin'){
      if (!email || !pass) return toast('Enter your email and password');
      await m.signInEmail(email, pass);
    } else if (kind === 'emailsignup'){
      if (!email || !pass) return toast('Enter your email and password');
      if (pass.length < 6) return toast('Use at least 6 characters for the password');
      await m.signUpEmail(email, pass);
    } else if (kind === 'signout'){
      await m.signOutNow(); ACCOUNT.user = null; ACCOUNT.note = ''; ACCOUNT.sync = 'none';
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
function avatarHTML(size){
  size = size || 84;
  const nm = profileName().trim(), photo = profilePhoto();
  const ring = `width:${size}px;height:${size}px;border-radius:50%;overflow:hidden;flex:none;
    display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 .5px var(--sep);`;
  if (photo) return `<div style="${ring}background:var(--surface-2)">
    <img src="${photo}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"></div>`;
  const inner = nm
    ? `<span style="font-size:${Math.round(size*0.40)}px;font-weight:800;color:var(--on-accent);
        letter-spacing:-.03em;line-height:1">${nm.charAt(0).toUpperCase()}</span>`
    : `<svg width="${Math.round(size*0.42)}" height="${Math.round(size*0.42)}" viewBox="0 0 24 24"
        fill="none" stroke="var(--on-accent)" stroke-width="1.8" stroke-linejoin="round"
        stroke-linecap="round"><path d="M21 3 3 10.5l7 3 3 7L21 3Z"/></svg>`;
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
  const themeLabel = ({glass:'Glass', dark:'Dark', light:'Light'})[currentTheme()] || 'Light';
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
      <div class="item" data-act="menu"><div class="grow"><div class="nm">Appearance</div>
        <div class="meta">Glass, Dark or Light</div></div><span class="tag">${themeLabel}</span></div>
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
    ${next ? `<div class="formula">${next.en} · ${fmtDur(next.mins)} more · or stop here for today</div>` : ''}`;
  $('modal').classList.add('open');
}
if (new URLSearchParams(location.search).has('__a')){ window.__arrival = showArrival; window.__countries = C; }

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
  const actEl = e.target.closest('[data-act]');
  if (actEl){
    const a = actEl.dataset.act;
    if (a === 'pick'){ const c = byId.get(actEl.dataset.id); if (c){ sel = c; $('modal').classList.remove('open'); closeSheet(); render(); } return; }
    if (a === 'start'){ if (sel) beginFlight(sel.id); return; }
    if (a === 'daily'){ const d = dailyGet(); if (d){ sel = d; beginFlight(d.id); } return; }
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
    if (a === 'progress') return openSheet('progress');
    if (a === 'journey') return openSheet('journey');
    if (a === 'week') return openSheet('week');
    if (a === 'crew') return openSheet('crew');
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
$('btnMenu').addEventListener('click', () => openSheet('menu'));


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
const fresh = () => ({home:{...HOME0}, landed:{}, reach:BASE_REACH, flights:0, sessions:[], partial:{}, subject:'General',
                      daily:null, active:null, streak:0, lastDay:null, bestStreak:0, profile:{name:''}, exam:false, crew:null, start:null, goal:0, listMax:0, listen:false});
let S = (()=>{ try{ const r = localStorage.getItem(STORE); return r ? Object.assign(fresh(), JSON.parse(r)) : fresh(); }catch(e){ return fresh(); } })();
if (S.home && Math.abs(S.home.lat - HOME0.lat) < 0.01 && Math.abs(S.home.lon - HOME0.lon) < 0.01) S.home = {...HOME0};
const save = ()=>{ try{ localStorage.setItem(STORE, JSON.stringify(S)); }catch(e){} };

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
  for (const raw of window.WORLD_COUNTRIES){
    const bb = bbox(raw.g);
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
const prepare = () => {
  const H = origin();
  // where he really is is never a destination, even when the start is somewhere else
  const homeId = rawCountryId(S.home.lat, S.home.lon);
  C = window.WORLD_COUNTRIES.map(c => {
    const d = gc(H, {lat:c.lat, lon:c.lon});
    const area = shapeAreaKm2(c.g);
    return Object.assign({}, c, {dist: Math.round(d), mins: flightMin(d), bbox: bbox(c.g),
      area, bonus: 130 * (1 - Math.min(1, Math.sqrt(area) / 700))});
  }).filter(c => c.dist >= MIN_DIST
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
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene();
let starMat = null;
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
camera.position.set(0, 0, 3.05);
const world = new THREE.Group();
scene.add(world);

const texCanvas = document.createElement('canvas');
texCanvas.width = 2048; texCanvas.height = 1024;
const tctx = texCanvas.getContext('2d');
const tex = new THREE.CanvasTexture(texCanvas);
tex.colorSpace = THREE.SRGBColorSpace;
tex.anisotropy = 4;

const sphere = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64),
  new THREE.MeshBasicMaterial({map: tex}));
world.add(sphere);

const glow = new THREE.Mesh(new THREE.SphereGeometry(R * 1.22, 64, 48), new THREE.ShaderMaterial({
  transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false,
  uniforms: {c: {value: new THREE.Color('#2ea8d8')}},
  vertexShader: `varying vec3 vN; varying vec3 vV;
    void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0);
      vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 c; varying vec3 vN; varying vec3 vV;
    void main(){ float f = pow(clamp(1.0 - abs(dot(vN, vV)), 0.0, 1.0), 2.4);
      gl_FragColor = vec4(c, f * 0.85); }`
}));
scene.add(glow);

// stars
(() => {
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
})();

const overlays = new THREE.Group();
world.add(overlays);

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
const ray = new THREE.Raycaster();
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
  const panelH = wide ? 0 : Math.min(h * 0.58, flying ? h * 0.56 : 300), headH = wide ? 0 : 54;
  const cw = w;
  const D = Math.min(cw * (wide ? 0.78 : 0.94), Math.max(200, h * (wide ? 0.86 : (flying ? 0.46 : 0.62))));
  const half = camera.fov * Math.PI / 360;
  const tanA = (D / 2) / (h / 2) * Math.tan(half);
  baseZ = 1 / Math.sin(Math.atan(tanA));
  camera.position.z = baseZ;
  const centerY = wide ? h * 0.5 : headH + (h - panelH - headH) * 0.47;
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
  if (sel) ensureFlag(sel);   // start the flag before the texture is drawn
  wireSubjFade();
  drawEarth();
  buildOverlays();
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
  if (a){
    const c = byId.get(a.id); if (!c){ S.active = null; save(); return renderPanel(); }
    const paused = !a.running;
    panel.innerHTML = `<div class="card">
      <div class="dest">${flagHTML(c,'lg')}<div><div class="nm">${c.en}</div>
        <div class="meta">${c.sub} · ${fmtNum(c.dist)} km</div></div></div>
      ${(c.f && c.f.length) ? `<div class="factcard" id="factcard"><span class="fc-dot"></span><span class="fc-txt">${c.f[0]}</span></div>` : ''}
      <div class="state" style="margin-top:10px"><span class="dot ${paused?'amber':'green'}"></span>
        ${paused ? 'Paused' : 'In flight'}${a.exam ? ' · exam mode' : ''}</div>
      <div class="timer" id="timer">${fmtClock(a.target - elapsed())}</div>
      <div class="bar"><i id="prog" style="width:${Math.min(100, elapsed()/a.target*100).toFixed(1)}%"></i></div>
      <div class="sub" style="margin-bottom:2px">Landing at ${clock12(new Date(Date.now() + (a.target - elapsed())))}</div>
      <div class="sub" id="left">${paused ? 'Resume to land' : fmtDur(Math.ceil((a.target-elapsed())/60000)) + ' left'}</div>
      ${a.exam
        ? `<div class="row" style="margin-top:14px">
        <button class="btn ghost grow" data-act="abort">Give up this flight</button></div>
        <div class="notice warn">Exam mode: this flight cannot be paused, and if you leave the page for more than five minutes it is lost. The app cannot stop you switching apps or closing the tab — it only refuses to credit a flight you leave.</div>`
        : `<div class="row" style="margin-top:14px">
        <button class="btn ${paused?'primary':'ghost'} grow" data-act="${paused?'resume':'pause'}">
          ${paused ? 'Resume flight' : 'Pause'}</button>
        <button class="btn ghost" data-act="abort">End</button></div>
        <div class="notice">The screen stays awake and the app runs fullscreen. If you leave the page, the clock keeps the true time and picks up where it should.</div>`}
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
    <div class="row" style="margin-top:6px">
      <button class="btn ghost block" data-act="list" style="opacity:.72">All countries</button>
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
  if (now - lastArc > 1500){ lastArc = now; updateFlightArc(Math.min(1, e / a.target)); }
}

/* ============ flight ============ */
function beginFlight(id){
  const c = byId.get(id); if (!c) return;
  if (S.daily && S.daily.date === dayKey() && S.daily.state === 'lost' && S.daily.id === id){
    toast('Today\'s challenge is used — pick another country'); return;
  }
  if (S.daily && S.daily.id === id && S.daily.date === dayKey() && S.daily.state === 'open') S.daily.state = 'started';
  sel = c;
  S.active = {id, startedAt: Date.now(), base: S.partial[id] || 0, running: true, target: c.mins * 60000,
              sub: S.subject || 'General', exam: !!S.exam, hb: Date.now(), mid: crewActive().id};
  S.exam = false;   /* exam mode is per flight: a later flight must not start unpausable by surprise */
  askNotify();
  save(); requestFreeze(); render(); startFacts(c);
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
  save(); releaseFreeze(); render();
  if (c){ notify('You landed in ' + c.en, fmtDur(c.mins) + ' studied. Reach is now ' + fmtNum(S.reach) + ' km.'); showArrival(c); }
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
  try{
    if (!document.fullscreenElement && document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen({navigationUI:'hide'});
  }catch(e){}
  try{
    if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
  }catch(e){}
}
function releaseFreeze(){
  try{ wakeLock && wakeLock.release(); }catch(e){}
  wakeLock = null;
  try{ if (document.fullscreenElement) document.exitFullscreen(); }catch(e){}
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

/* ============ sheets ============ */
const sheet = $('sheet'), sheetTitle = $('sheetTitle'), sheetContent = $('sheetContent');
function closeSheet(){ sheet.classList.remove('open'); }
function openSheet(kind){
  if (kind === 'countries') sheetTitle.textContent = 'All countries';
  if (kind === 'passport')  sheetTitle.textContent = 'Passport';
  if (kind === 'progress')  sheetTitle.textContent = 'Progress';
  if (kind === 'journey')   sheetTitle.textContent = 'Journey';
  if (kind === 'profile')   sheetTitle.textContent = 'Profile';
  if (kind === 'week')      sheetTitle.textContent = 'This week';
  if (kind === 'crew')      sheetTitle.textContent = 'Crew';
  if (kind === 'menu')      sheetTitle.textContent = 'Menu';
  if (kind === 'account')   sheetTitle.textContent = 'Account';
  if (kind === 'listen')    sheetTitle.textContent = 'Listen';
  sheet.dataset.kind = kind;
  const body = kind === 'countries' ? listHTML()
    : kind === 'passport' ? passportHTML()
    : kind === 'progress' ? progressHTML()
    : kind === 'journey' ? journeyHTML()
    : kind === 'week' ? weekHTML()
    : kind === 'crew' ? crewHTML()
    : kind === 'profile' ? profileHTML()
    : kind === 'account' ? accountHTML()
    : kind === 'listen' ? listenHTML()
    : menuHTML();
  /* every section is a page: a large title that scrolls away, and the bar
     title that takes its place once the page is scrolled */
  sheetContent.innerHTML = `<h1 class="ltitle">${sheetTitle.textContent}</h1>` + body;
  sheet.classList.remove('scrolled');
  sheetContent.onscroll = () => sheet.classList.toggle('scrolled', sheetContent.scrollTop > 26);
  sheet.classList.add('open');
  sheetContent.scrollTop = 0;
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
function rowHTML(c){
  const landed = !!S.landed[c.id];
  const reachable = c.dist <= S.reach;
  const cls = landed ? 'landed' : reachable ? 'avail' : 'locked';
  const tag = landed ? 'landed' : reachable ? 'open' : 'locked';
  return `<div class="item ${cls}" data-pick="${c.id}">
    <span class="flagbox" style="width:34px;height:24px;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:4px">${flagImg(c)}</span>
    <div class="grow"><div class="nm">${c.en}</div>
      <div class="meta">${fmtNum(c.dist)} km · ${fmtDur(c.mins)}</div></div>
    <span class="tag">${tag}</span></div>`;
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
  if (!avail.length && !landed.length && !far.length)
    return seg + `<div class="empty">Nothing fits ${cap} minutes. Raise the filter or study longer.</div>`;
  return seg + `<div class="sec">In reach (${avail.length})</div><div class="list">${avail.map(rowHTML).join('')}</div>
    <div class="sec">Landed (${landed.length})</div>
    ${landed.length ? `<div class="list">${landed.map(rowHTML).join('')}</div>` : '<div class="sub" style="margin:6px 4px">Nothing yet</div>'}
    <div class="sec">Out of reach (${far.length})</div><div class="list">${far.map(rowHTML).join('')}</div>`;
}
function passportHTML(){
  const ids = Object.keys(S.landed).sort((a,b) => S.landed[b].at - S.landed[a].at);
  if (!ids.length) return `<div class="empty">Your passport is empty.<br>Finish your first flight and it becomes a stamp.</div>`;
  return `<div class="stamps">${ids.map(id => {
    const c = byId.get(id); if (!c) return '';
    const l = S.landed[id];
    return `<div class="stamp">${flagHTML(c)}<div class="nm">${c.en}</div>
      <div class="meta">${fmtNum(l.km)} km · ${fmtDur(l.mins)}</div>
      <div class="date">${arDate(l.at)}</div></div>`;
  }).join('')}</div>`;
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
  return { days: n, best: Math.max(S.bestStreak || 0, n), last7, restLeft };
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
function crewHTML(){
  const rows = crewStats().sort((a, b) => b.ms - a.ms);
  const st = streakInfo();
  const h = ms => ms >= 36000000 ? Math.round(ms / 3600000) : (ms / 3600000).toFixed(1);
  const list = rows.map(r => `<div class="crewrow">
      <span class="crewdot" style="background:${r.m.color}"></span>
      <div class="grow"><div class="nm">${r.m.name}${r.m.id === 'me' ? ' <em>· this phone</em>' : ''}</div>
        <div class="meta">${r.flights} flight${r.flights === 1 ? '' : 's'} · ${h(r.ms)} h</div></div>
      ${r.m.id === 'me' ? '' : `<button class="crewx" data-act="crewdel" data-id="${r.m.id}" aria-label="Remove ${r.m.name}">✕</button>`}
    </div>`).join('');
  return `<div class="notice">A crew on this device. Names are added here by hand and nothing leaves this phone. Flying together across different phones needs accounts and a server — that part is not built.</div>
    <div class="crewcols">
      <div class="colA">
        <div class="sec">Crew</div>
        ${list}
      </div>
      <div class="colB">
        <div class="sec">Add someone</div>
        <div class="crewadd"><input id="crewName" type="text" maxlength="16" placeholder="Their name" autocomplete="off">
          <button class="btn primary" data-act="crewadd">Add</button></div>
      </div>
    </div>
    <div class="sec">Crew totals</div>
    <div class="stats3">
      <div><b>${h(totalMs())}</b><span>hours together</span></div>
      <div><b>${Object.keys(S.landed).length}</b><span>flights</span></div>
      <div><b>${st.days}</b><span>day streak</span></div>
    </div>
    <div class="formula">Pick who is flying on the country card before you start.<br>Everyone here flies the same globe and the same passport, on this device.<br>Reach ${fmtNum(S.reach)} km · ${Object.keys(S.landed).length} countries landed.</div>`;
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
    { n:'7-day streak',      on: st.best >= 7 },
    { n:'30-day streak',     on: st.best >= 30 },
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
  const monthCard = `<div class="monthcard">
      <div class="mc-row mc-head"><span></span><span>hours</span><span>countries</span></div>
      <div class="mc-row"><span>This month</span><b>${hrsA.toFixed(1)}</b><b>${mc.ca}</b></div>
      <div class="mc-row"><span>Last month</span><b>${hrsB.toFixed(1)}</b><b>${mc.cb}</b></div>
      <div class="mc-delta">${deltaTxt}</div>
    </div>`;
  const bd = badges();
  const badgeGrid = `<div class="badges">${bd.map(x =>
    `<div class="badge ${x.on ? 'on' : ''}"><span>${x.n}</span></div>`).join('')}</div>`;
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
    <div class="sec">Achievements</div>
    <div class="ach">${achievements().map(x => `<div><b>${x.t}</b><span>${x.v}</span></div>`).join('')}</div>
    <div class="sec">Continents</div>
    ${rbars}
    <div class="formula">${h(totalMs())} h studied · ${S.flights} flights · ${done} countries<br>Reach ${fmtNum(S.reach)} km — every landing adds ${STEP} km.</div>`;
}
function menuHTML(){
  return `<div class="sec" style="margin-top:4px">Appearance</div>
    <div class="seg">${THEMES.map(([id,label]) => `<button data-theme-set="${id}" class="${currentTheme()===id?'on':''}">${label}</button>`).join('')}</div>
    <div class="list">
    <div class="item" data-act="passport"><div class="grow"><div class="nm">Passport</div>
      <div class="meta">Every country you landed, with dates</div></div><span class="tag">${Object.keys(S.landed).length}</span></div>
    <div class="item" data-act="profile"><div class="grow"><div class="nm">${profileName() || 'Profile'}</div>
      <div class="meta">Saved on this browser only</div></div><span class="tag">${profileName() ? 'local' : 'set name'}</span></div>
    <div class="item" data-act="journey"><div class="grow"><div class="nm">Journey</div>
      <div class="meta">The route ahead, stop by stop</div></div><span class="tag">${Object.keys(S.landed).length}</span></div>
    <div class="item" data-act="progress"><div class="grow"><div class="nm">Progress</div>
      <div class="meta">World share, continents, hours studied</div></div></div>
    <div class="item" data-act="week"><div class="grow"><div class="nm">This week</div>
      <div class="meta">Days, subjects and your best time of day</div></div></div>
    <div class="item" data-act="crew"><div class="grow"><div class="nm">Crew</div>
      <div class="meta">Fly together on this device</div></div><span class="tag">${crewList().length}</span></div>
    <div class="item" data-act="listen"><div class="grow"><div class="nm">Listen</div>
      <div class="meta">Quran and nasheeds while you fly</div></div><span class="tag">${S.listen ? 'on' : 'off'}</span></div>
    <div class="item" data-act="list"><div class="grow"><div class="nm">All countries</div>
      <div class="meta">${C.length} countries · distance and flight time</div></div></div>
    <div class="item" data-act="startinfo"><div class="grow"><div class="nm">Start</div>
      <div class="meta">${startIsChosen() ? 'Flights take off from the country you picked' : 'Flights take off from where you are'} · tap a country, then Start here</div></div><span class="tag">${origin().label}</span></div>
    <div class="item" data-act="account"><div class="grow"><div class="nm">Account</div>
      <div class="meta">${ACCOUNT.user ? (ACCOUNT.user.displayName || ACCOUNT.user.email || 'signed in') : 'Save your progress and keep it on every device'}</div></div>
      <span class="tag">${ACCOUNT.user ? (ACCOUNT.sync === 'ok' ? 'saved' : 'not saving') : 'guest'}</span></div>
    <div class="item" data-act="loc"><div class="grow"><div class="nm">Use my real location</div>
      <div class="meta">Start from where you are now (${S.home.label})</div></div></div>
    <div class="item" data-act="reset"><div class="grow"><div class="nm" style="color:var(--danger)">Reset progress</div>
      <div class="meta">Erase every flight and the passport</div></div></div>
  </div>
  <div class="formula">Great-circle distance from you to the country's capital, ÷ 850 km/h, + 30 min for taxi, climb and descent.<br>
  Flags from flagcdn, country shapes from Natural Earth.</div>`;
}



/* ============ listen: two playlists, nothing else ============ */
/* Fixed pair of playlists, both from Abdo's own Spotify account. No search, no
   browse, no radio, no link out to Spotify, and nothing loads until he turns it
   on. Swap the two ids in when the playlist links arrive. */
const LISTEN = [
  { key:'quran',   id:'', title:'Quran',    sub:'Recitation' },
  { key:'nasheed', id:'', title:'Nasheeds', sub:'Voice only' }
];
const LISTEN_NOTE = 'التطبيق بيشغّل قرآن وأناشيد فقط، لأن الموسيقى حرام.';
const playlistReady = p => /^[A-Za-z0-9]{22}$/.test(p.id || '');

function listenHTML(){
  const note = `<div style="direction:rtl;text-align:right;font-size:17px;line-height:2;
    font-weight:700;color:var(--label);background:var(--surface);border-radius:var(--radius-group);
    padding:14px 16px;margin:6px 0 0">${LISTEN_NOTE}</div>`;
  if (!S.listen) return note +
    `<div class="sec">Off</div>
     <div class="sub" style="margin:0 4px 14px">Nothing loads until you turn it on.</div>
     <button class="btn primary block" data-act="listenon">Turn on</button>
     <div class="formula">Two playlists, nothing else. No search, no browse, no radio.</div>`;
  const card = p => {
    const body = playlistReady(p)
      ? `<iframe src="https://open.spotify.com/embed/playlist/${p.id}?utm_source=generator"
           width="100%" height="152" frameborder="0" loading="lazy"
           allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
           style="border:0;border-radius:10px;display:block"></iframe>`
      : `<div style="height:152px;border-radius:10px;border:1px dashed var(--sep);
           display:flex;align-items:center;justify-content:center;color:var(--label-3);font-size:13px">Not linked yet</div>`;
    return `<div style="padding:14px">
      <div class="nm" style="font-size:16px;font-weight:700;letter-spacing:-.01em">${p.title}</div>
      <div style="font-size:13px;color:var(--label-2);margin:1px 0 10px">${p.sub}</div>${body}</div>`;
  };
  return note +
    `<div class="sec">Playlists</div>
     <div class="list" style="display:block">${LISTEN.map(card).join('<div style="height:.5px;background:var(--sep);margin:0 14px"></div>')}</div>
     <div class="row" style="margin-top:14px"><button class="btn ghost block" data-act="listenoff">Turn off</button></div>`;
}


/* ============ first open: the gate ============ */
/* No account, no entry. Everything behind this stays hidden and unusable until
   a user is signed in; progress already on this device is merged into the
   account by adoptAccount, never replaced. */
const GATE = { busy: false };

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
    if (kind === 'google') await m.signInGoogle();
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
  if (b){ e.preventDefault(); gateAction(b.dataset.g); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (!t || !t.id || (t.id !== 'gEmail' && t.id !== 'gPass')) return;
  e.preventDefault();
  gateAction('signin');
});

/* the gate goes up before anything else paints, in a neutral state until the
   session check answers */
showGate();
gateBusy(true);
gateNote('Checking your session…');
/* if the auth layer never answers (slow network, blocked module), the form still
   has to appear - a signed-in user who arrives late closes the gate anyway */
setTimeout(() => { if (!ACCOUNT.user){ gateBusy(false); gateNote(''); } }, 6000);

/* ============ account: real sign-in, guest still works ============ */
let ACCOUNT = {user: null, note: '', sync: 'none'};   // sync: none | ok | fail
let authMod = null;
const loadAuth = async () => { if (!authMod) authMod = await import('./auth.js?v=3'); return authMod; };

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
  out.landed = landed;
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
  ACCOUNT.note = '';
  ACCOUNT.sync = 'none';
  if (u){
    try{
      const m = await loadAuth();
      const remote = await m.pull(u.uid);
      S = mergeProgress(S, remote);   // never loses what is on this device
      save();
      await m.push(u.uid, S);
      ACCOUNT.sync = 'ok';            // the write went through, not just the sign-in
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
  const u = ACCOUNT.user;
  if (u){
    const ok = ACCOUNT.sync === 'ok';
    const line = ok
      ? 'Your flights, streak and passport are saved to this account, so they follow you to another device.'
      : (ACCOUNT.sync === 'fail'
          ? 'Signed in, but this account is not saving yet: ' + ACCOUNT.note + '. Your progress stays on this device and nothing is lost.'
          : 'Signed in. Checking that the account can save…');
    return `<div class="sec">Signed in</div>
    <div class="list"><div class="item"><div class="grow"><div class="nm">${u.displayName || u.email || 'Your account'}</div>
      <div class="meta">${u.email || ''}</div></div><span class="tag">${ok ? 'saving' : 'not saving'}</span></div></div>
    <div class="notice${ok ? '' : ' warn'}">${line}</div>
    <div class="row" style="margin-top:12px"><button class="btn ghost block" data-act="signout">Sign out</button></div>`;
  }
  return `<div class="sec">Save your progress</div>
    <div class="notice">Everything you have flown is stored in this browser only. Sign in and it follows you to any device.</div>
    <button class="btn primary block" data-act="google" style="margin-top:12px">Continue with Google</button>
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
    ${ACCOUNT.note ? `<div class="notice">${ACCOUNT.note}</div>` : ''}`;
}

async function accountAction(kind){
  const email = ($('aEmail') || {}).value || '';
  const pass = ($('aPass') || {}).value || '';
  try{
    const m = await loadAuth();
    if (kind === 'google') await m.signInGoogle();
    else if (kind === 'emailsignin'){
      if (!email || !pass) return toast('Enter your email and password');
      await m.signInEmail(email, pass);
    } else if (kind === 'emailsignup'){
      if (!email || !pass) return toast('Enter your email and password');
      if (pass.length < 6) return toast('Use at least 6 characters for the password');
      await m.signUpEmail(email, pass);
    } else if (kind === 'signout'){
      await m.signOutNow(); ACCOUNT.user = null; ACCOUNT.note = ''; ACCOUNT.sync = 'none';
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
function avatarHTML(size){
  size = size || 84;
  const nm = profileName().trim(), photo = profilePhoto();
  const ring = `width:${size}px;height:${size}px;border-radius:50%;overflow:hidden;flex:none;
    display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 .5px var(--sep);`;
  if (photo) return `<div style="${ring}background:var(--surface-2)">
    <img src="${photo}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"></div>`;
  const inner = nm
    ? `<span style="font-size:${Math.round(size*0.40)}px;font-weight:800;color:var(--on-accent);
        letter-spacing:-.03em;line-height:1">${nm.charAt(0).toUpperCase()}</span>`
    : `<svg width="${Math.round(size*0.42)}" height="${Math.round(size*0.42)}" viewBox="0 0 24 24"
        fill="none" stroke="var(--on-accent)" stroke-width="1.8" stroke-linejoin="round"
        stroke-linecap="round"><path d="M21 3 3 10.5l7 3 3 7L21 3Z"/></svg>`;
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
  const themeLabel = ({glass:'Glass', dark:'Dark', light:'Light'})[currentTheme()] || 'Light';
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
      <div class="item" data-act="menu"><div class="grow"><div class="nm">Appearance</div>
        <div class="meta">Glass, Dark or Light</div></div><span class="tag">${themeLabel}</span></div>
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
    ${next ? `<div class="formula">${next.en} · ${fmtDur(next.mins)} more · or stop here for today</div>` : ''}`;
  $('modal').classList.add('open');
}
if (new URLSearchParams(location.search).has('__a')){ window.__arrival = showArrival; window.__countries = C; }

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
  const actEl = e.target.closest('[data-act]');
  if (actEl){
    const a = actEl.dataset.act;
    if (a === 'pick'){ const c = byId.get(actEl.dataset.id); if (c){ sel = c; $('modal').classList.remove('open'); closeSheet(); render(); } return; }
    if (a === 'start'){ if (sel) beginFlight(sel.id); return; }
    if (a === 'daily'){ const d = dailyGet(); if (d){ sel = d; beginFlight(d.id); } return; }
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
    if (a === 'progress') return openSheet('progress');
    if (a === 'journey') return openSheet('journey');
    if (a === 'week') return openSheet('week');
    if (a === 'crew') return openSheet('crew');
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
$('btnMenu').addEventListener('click', () => openSheet('menu'));

/* ============ themes ============ */
const THEMES = [['glass','Glass'],['dark','Dark'],['light','Light']];
function currentTheme(){ return document.documentElement.dataset.theme || 'light'; }
function applyTheme(name, save){
  if (!THEMES.some(t => t[0] === name)) name = 'light';
  document.documentElement.dataset.theme = name;
  if (save) { try { localStorage.setItem('rehla.theme', name); } catch(e){} }
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', name === 'light' ? '#f2f2f7' : '#000000');
  TK = readTokens(); COL = TK.COL;
  try { if (glow && glow.material && glow.material.uniforms) glow.material.uniforms.c.value.set(TK.glow); } catch(e){}
  try { if (starMat) starMat.color.set(TK.star); } catch(e){}
  scheduleDraw();
  const segs = document.querySelectorAll('[data-theme-set]');
  segs.forEach(b => b.classList.toggle('on', b.dataset.themeSet === name));
}

/* ============ boot ============ */
window.__dbg = {THREE, scene, world, overlays, camera, sphere, flags: flagCache, get sel(){return sel;}, get S(){return S;}};
scrubExcluded();
prepare();
if (sel) ensureFlag(sel);
/* a link that opens one flight: ?fly=ISR or ?fly=IL or ?fly=israel */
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
faceHome();
resize();
render();
requestAnimationFrame(animate);
// accounts are loaded lazily so a blocked CDN can never stop the app from flying
loadAuth().then(m => { m.init(); m.onUser(u => {
    /* only offer the form once the auth layer has really answered, so a signed-in
       person never sees it while their session is still being restored */
    m.onReady(x => { if (!x && !ACCOUNT.user){ gateBusy(false); gateNote(''); } });
    adoptAccount(u).then(() => { if (ACCOUNT.user) hideGate(); });
  }); })
  .catch(e => gateNote('Could not reach the sign-in service. Check the connection and reload.', 'bad'));
if (S.active && S.active.exam && S.active.running && Date.now() - (S.active.hb || 0) > EXAM_GRACE_MS){
  S.active = null; save(); sel = null; render();
  setTimeout(() => toast('Exam flight lost — you left the page'), 1000);
}
else if (S.active && elapsed() >= S.active.target) land();
else if (S.active) toast('Your flight is still running — the clock is live');
