import * as THREE from './three.module.min.js?v=3';

/* ============ constants ============ */
const RAD = Math.PI/180, DEG = 180/Math.PI, R = 1;
const HOME0 = {lat:27.1809, lon:31.1837, label:'أسيوط، مصر'};
const CRUISE = 850, TAXI = 30, BASE_REACH = 1600, STEP = 400, MIN_DIST = 250;
const STORE = 'rehla.v1';

/* ============ state ============ */
const fresh = () => ({home:{...HOME0}, landed:{}, reach:BASE_REACH, flights:0, sessions:[], partial:{},
                      daily:null, active:null, streak:0, lastDay:null});
let S = (()=>{ try{ const r = localStorage.getItem(STORE); return r ? Object.assign(fresh(), JSON.parse(r)) : fresh(); }catch(e){ return fresh(); } })();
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
  return h ? (mm ? `${h} س ${mm} د` : `${h} س`) : `${mm} د`; };
const fmtClock = ms => { ms = Math.max(0, ms); const t = Math.floor(ms/1000);
  const h = Math.floor(t/3600), m = Math.floor((t%3600)/60), s = t%60;
  return [h,m,s].map(v => String(v).padStart(2,'0')).join(':'); };
const fmtNum = n => Number(n).toLocaleString('en-US');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const arDate = ts => { const d = new Date(ts);
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`; };

/* ============ countries ============ */
let C = [], byId = new Map();
const bbox = g => { let x0=180,x1=-180,y0=90,y1=-90;
  for (const poly of g) for (const ring of poly) for (let i=0;i<ring.length;i+=2){
    const x=ring[i], y=ring[i+1];
    if (x<x0) x0=x; if (x>x1) x1=x; if (y<y0) y0=y; if (y>y1) y1=y;
  } return {x0,x1,y0,y1}; };
const prepare = () => {
  const H = S.home;
  C = window.WORLD_COUNTRIES.map(c => {
    const d = gc(H, {lat:c.lat, lon:c.lon});
    return Object.assign({}, c, {dist: Math.round(d), mins: flightMin(d), bbox: bbox(c.g)});
  }).filter(c => c.dist >= MIN_DIST);
  C.sort((a,b) => a.dist - b.dist);
  byId = new Map(C.map(c => [c.id, c]));
};
const inRing = (lon, lat, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2){
    const xi = ring[i], yi = ring[i+1], xj = ring[j], yj = ring[j+1];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
};
const countryAt = (lat, lon) => {
  for (const c of C){
    const b = c.bbox;
    if (lon < b.x0 - 1 || lon > b.x1 + 1 || lat < b.y0 - 1 || lat > b.y1 + 1) continue;
    for (const poly of c.g){
      if (!inRing(lon, lat, poly[0])) continue;
      let hole = false;
      for (let k = 1; k < poly.length; k++) if (inRing(lon, lat, poly[k])) { hole = true; break; }
      if (!hole) return c;
    }
  }
  return null;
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
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({color:0xbcd9ef, size:0.09, sizeAttenuation:true, transparent:true, opacity:0.75})));
})();

const overlays = new THREE.Group();
world.add(overlays);

/* ---------- texture ---------- */
let sel = null, hover = null;
const stateOf = c => S.landed[c.id] ? 'landed' : (sel && c.id === sel.id) ? 'sel'
                    : (c.dist <= S.reach) ? 'avail' : 'locked';
const COL = {
  locked: {fill:'rgba(18,52,72,0.95)', line:'rgba(74,168,198,0.38)'},
  avail:  {fill:'rgba(30,124,152,0.97)', line:'rgba(130,240,255,0.62)'},
  landed: {fill:'rgba(206,138,44,0.97)', line:'rgba(255,201,116,0.85)'},
  sel:    {fill:'rgba(140,248,255,1)',  line:'rgba(220,255,255,1)'}
};
const px = (lon) => (lon + 180) / 360 * texCanvas.width;
const py = (lat) => (90 - lat) / 180 * texCanvas.height;

function drawEarth(){
  const W = texCanvas.width, H = texCanvas.height;
  tctx.clearRect(0, 0, W, H);
  const og = tctx.createLinearGradient(0, 0, 0, H);
  og.addColorStop(0, '#04121f'); og.addColorStop(.5, '#051a2b'); og.addColorStop(1, '#04121f');
  tctx.fillStyle = og; tctx.fillRect(0, 0, W, H);

  tctx.strokeStyle = 'rgba(80,190,220,0.08)'; tctx.lineWidth = 1.5;
  for (let lon = -180; lon <= 180; lon += 30){
    tctx.beginPath(); tctx.moveTo(px(lon), 0); tctx.lineTo(px(lon), H); tctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30){
    tctx.beginPath(); tctx.moveTo(0, py(lat)); tctx.lineTo(W, py(lat)); tctx.stroke();
  }

  const order = {locked:0, avail:1, landed:2, sel:3};
  const draw = (c, st) => {
    tctx.beginPath();
    for (const poly of c.g) for (const ring of poly){
      tctx.moveTo(px(ring[0]), py(ring[1]));
      for (let i = 2; i < ring.length; i += 2) tctx.lineTo(px(ring[i]), py(ring[i+1]));
      tctx.closePath();
    }
    tctx.fillStyle = COL[st].fill;
    if (st === 'sel'){ tctx.shadowColor = 'rgba(90,240,255,0.95)'; tctx.shadowBlur = 22; }
    tctx.fill('evenodd');
    tctx.shadowBlur = 0;
    tctx.strokeStyle = COL[st].line; tctx.lineWidth = st === 'sel' ? 3 : 1.6;
    tctx.stroke();
  };
  const buckets = {locked:[], avail:[], landed:[], sel:[]};
  for (const c of C) buckets[stateOf(c)].push(c);
  for (const st of ['locked','avail','landed','sel']) for (const c of buckets[st]) draw(c, st);
  tex.needsUpdate = true;
}

/* ---------- overlays: ring, arcs, pins ---------- */
const V = (lat, lon, r = R * 1.004) => toVec(lat, lon, r);
const lineMat = (color, opacity, w = 1) => new THREE.LineBasicMaterial({color, transparent:true, opacity, linewidth:w});

function clearOverlays(){
  while (overlays.children.length){
    const o = overlays.children.pop();
    o.geometry && o.geometry.dispose();
    o.material && o.material.dispose && o.material.dispose();
  }
}
function addRing(){
  const pts = [];
  for (let i = 0; i <= 160; i++){
    const p = destPoint(S.home.lat, S.home.lon, i / 160 * 360, S.reach);
    pts.push(V(p.lat, p.lon, R * 1.002));
  }
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  overlays.add(new THREE.Line(g, lineMat(0x35e0ff, 0.28)));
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
    addArc(S.home.lat, S.home.lon, c.lat, c.lon, 0xffb547, 0.30, 0.16);
    addPin(c.lat, c.lon, 0xffb547);
  }
  addPin(S.home.lat, S.home.lon, 0x54e08a, 0.014);
  if (sel){
    addArc(S.home.lat, S.home.lon, sel.lat, sel.lon, 0x35e0ff, 0.85, 0.2);
    addPin(sel.lat, sel.lon, 0x9df6ff, 0.012);
  }
}

/* ============ interaction ============ */
let ry = 0, rx = 0, vy = 0, vx = 0, dragging = false, moved = 0, downT = 0;
let pointers = new Map(), pinchStart = 0, zoomStart = 0;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function faceHome(){
  const v = toVec(S.home.lat, S.home.lon);
  ry = -Math.atan2(v.x, v.z);
  rx = Math.atan2(v.y, v.z);
  vy = vx = 0;
}
const ndc = (e) => {
  const r = canvas.getBoundingClientRect();
  return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
};
const ray = new THREE.Raycaster();
function pick(e){
  ray.setFromCamera(ndc(e), camera);
  const hit = ray.intersectObject(sphere, false)[0];
  if (!hit) return null;
  const local = sphere.worldToLocal(hit.point.clone());
  const {lat, lon} = toLatLon(local);
  return countryAt(lat, lon);
}
canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if (pointers.size === 1){ dragging = true; moved = 0; downT = Date.now(); vy = vx = 0; }
  if (pointers.size === 2){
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
  if (!dragging) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  moved += Math.abs(dx) + Math.abs(dy);
  ry += dx * 0.0055; rx = clamp(rx + dy * 0.0055, -1.15, 1.15);
  vy = dx * 0.0016; vx = dy * 0.0016;
});
canvas.addEventListener('pointerup', e => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStart = 0;
  if (dragging && pointers.size === 0){
    dragging = false;
    if (moved < 9 && Date.now() - downT < 600){
      const c = pick(e);
      if (c){ sel = c; render(); }
    }
  }
});
canvas.addEventListener('pointercancel', () => { pointers.clear(); dragging = false; pinchStart = 0; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  camera.position.z = clamp(camera.position.z + e.deltaY * 0.004, baseZ*0.55, baseZ*1.8);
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
  renderer.render(scene, camera);
  tickTimer();
}
let baseZ = 6;
function resize(){
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = 38;
  camera.updateProjectionMatrix();
  const panelH = Math.min(320, h * 0.4), headH = 72;
  const D = Math.min(w * 0.88, Math.max(180, (h - panelH - headH) * 0.96));
  const half = camera.fov * Math.PI / 360;
  const tanA = (D / 2) / (h / 2) * Math.tan(half);
  baseZ = 1 / Math.sin(Math.atan(tanA));
  camera.position.z = baseZ;
  const centerY = headH + (h - panelH - headH) / 2;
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
const landedCount = () => Object.keys(S.landed).length;

function renderChips(){
  chipsEl.innerHTML =
    `<span class="chip">مدى <b>${fmtNum(S.reach)}</b> كم</span>
     <span class="chip">مذاكرة <b>${Math.floor(totalMs()/3600000)}</b> س</span>`;
}
function render(){
  renderChips();
  renderPanel();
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
      <div class="dest">${flagHTML(c,'lg')}<div><div class="nm">${c.ar}</div>
        <div class="meta">${c.sub} · ${fmtNum(c.dist)} كم</div></div></div>
      <div class="state" style="margin-top:10px"><span class="dot ${paused?'amber':'green'}"></span>
        ${paused ? 'الرحلة متوقفة' : 'في الطريق'}</div>
      <div class="timer" id="timer">${fmtClock(a.target - elapsed())}</div>
      <div class="bar"><i id="prog" style="width:${Math.min(100, elapsed()/a.target*100).toFixed(1)}%"></i></div>
      <div class="sub" id="left">${paused ? 'كمّل عشان توصل' : 'فاضل ' + fmtDur(Math.ceil((a.target-elapsed())/60000))}</div>
      <div class="row" style="margin-top:14px">
        <button class="btn ${paused?'primary':'ghost'} grow" data-act="${paused?'resume':'pause'}">
          ${paused ? 'كمّل الرحلة' : 'إيقاف مؤقت'}</button>
        <button class="btn ghost" data-act="abort">إلغاء</button>
      </div>
      <div class="notice">الشاشة مش هتقفل طول الرحلة، والتطبيق في وضع ملء الشاشة. لو خرجت من الصفحة، الوقت بيكمل صح وانت راجع.</div>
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
      <div class="dest">${flagHTML(c,'lg')}<div><div class="nm">${c.ar}</div>
        <div class="meta">${c.sub} · ${fmtNum(c.dist)} كم من ${S.home.label}</div></div></div>
      <div class="timer small">${fmtDur(c.mins)}</div>
      ${part > 0 && !isLanded ? `<div class="bar"><i style="width:${Math.min(100, part/(c.mins*60000)*100).toFixed(1)}%"></i></div>` : ''}
      <div class="sub">${isLanded ? 'وصلت البلد دي قبل كده' : reachable ? 'وقت المذاكرة المطلوب' : 'لسه بعيدة عن مداك'}</div>
      <div class="row" style="margin-top:14px">
        ${isLanded
          ? `<button class="btn ghost grow" data-act="close">اختار بلد تانية</button>`
          : reachable
            ? `<button class="btn primary grow" data-act="start">ابدأ الرحلة</button><button class="btn ghost" data-act="close">✕</button>`
            : `<button class="btn ghost grow" data-act="close">لسه مقفولة — كبّر مداك</button>`}
      </div>
      <div class="formula">وقت الرحلة = المسافة الجوية ÷ 850 كم/س + 30 دقيقة إقلاع وهبوط</div>
    </div>`;
    hintEl.style.opacity = 0;
    return;
  }
  const d = dailyGet();
  panel.innerHTML = `<div class="card">
    <div class="state"><span class="dot"></span> ${availCount()} بلد في متناولك · ${landedCount()} وصلتها</div>
    <div class="sub" style="margin-top:10px">دوس على أي بلد على الكرة.<br>وقت الطيران هو وقت مذاكرتك.</div>
    <div class="row" style="margin-top:14px">
      ${d ? `<button class="btn amber block" data-act="daily">تحدي اليوم · ${d.ar} · ${fmtDur(d.mins)}</button>`
          : `<button class="btn ghost block" data-act="list">شوف البلدان</button>`}
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn ghost grow" data-act="list">كل البلدان</button>
      <button class="btn ghost grow" data-act="loc">استخدم موقعي</button>
    </div>
    <div class="formula">وقت الرحلة = المسافة الجوية ÷ 850 كم/س + 30 دقيقة إقلاع وهبوط</div>
  </div>`;
  hintEl.style.opacity = 1;
}

/* ============ timer ============ */
function elapsed(){
  const a = S.active; if (!a) return 0;
  return (a.base || 0) + (a.running ? Date.now() - a.startedAt : 0);
}
let lastTick = 0;
function tickTimer(){
  const a = S.active; if (!a) return;
  const now = performance.now();
  if (now - lastTick < 200) return;
  lastTick = now;
  const e = elapsed();
  if (e >= a.target) return land();
  const t = document.getElementById('timer');
  const p = document.getElementById('prog');
  const l = document.getElementById('left');
  if (t) t.textContent = fmtClock(a.target - e);
  if (p) p.style.width = Math.min(100, e / a.target * 100).toFixed(1) + '%';
  if (l && a.running) l.textContent = 'فاضل ' + fmtDur(Math.ceil((a.target - e) / 60000));
}

/* ============ flight ============ */
function beginFlight(id){
  const c = byId.get(id); if (!c) return;
  if (S.daily && S.daily.date === dayKey() && S.daily.state === 'lost' && S.daily.id === id){
    toast('تحدي النهاردة محروق، جرب بلد تانية'); return;
  }
  if (S.daily && S.daily.id === id && S.daily.date === dayKey() && S.daily.state === 'open') S.daily.state = 'started';
  sel = c;
  S.active = {id, startedAt: Date.now(), base: S.partial[id] || 0, running: true, target: c.mins * 60000};
  save(); requestFreeze(); render();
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
    S.sessions.push({t: Date.now(), ms: delta, id: a.id});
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
  commit(a);
  S.active = null; save(); releaseFreeze(); render(); toast('الرحلة اتلغت');
}
function land(){
  const a = S.active; if (!a) return;
  const c = byId.get(a.id);
  commit(a);
  S.active = null;
  if (c){
    S.landed[c.id] = {at: Date.now(), mins: c.mins, km: c.dist};
    delete S.partial[c.id];
    S.reach += STEP; S.flights++;
    if (S.daily && S.daily.id === c.id && S.daily.date === dayKey()){ S.streak++; S.daily.state = 'done'; }
    sel = c;
  }
  save(); releaseFreeze(); render();
  if (c) showArrival(c);
  if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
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
  if (kind === 'countries') sheetTitle.textContent = 'كل البلدان';
  if (kind === 'passport')  sheetTitle.textContent = 'جواز السفر';
  if (kind === 'progress')  sheetTitle.textContent = 'التقدم';
  if (kind === 'menu')      sheetTitle.textContent = 'القائمة';
  sheetContent.innerHTML = kind === 'countries' ? listHTML()
    : kind === 'passport' ? passportHTML()
    : kind === 'progress' ? progressHTML()
    : menuHTML();
  sheet.classList.add('open');
  sheetContent.scrollTop = 0;
}
function rowHTML(c){
  const landed = !!S.landed[c.id];
  const reachable = c.dist <= S.reach;
  const cls = landed ? 'landed' : reachable ? 'avail' : 'locked';
  const tag = landed ? 'وصلت' : reachable ? 'متاح' : 'بعيد';
  return `<div class="item ${cls}" data-pick="${c.id}">
    <span class="flagbox emoji" style="width:34px;height:24px;font-size:18px">${flagEmoji(c)}</span>
    <div class="grow"><div class="nm">${c.ar}</div>
      <div class="meta">${fmtNum(c.dist)} كم · ${fmtDur(c.mins)}</div></div>
    <span class="tag">${tag}</span></div>`;
}
function listHTML(){
  const avail = C.filter(c => !S.landed[c.id] && c.dist <= S.reach);
  const landed = C.filter(c => S.landed[c.id]);
  const far = C.filter(c => !S.landed[c.id] && c.dist > S.reach);
  return `<div class="sec">في متناولك (${avail.length})</div><div class="list">${avail.map(rowHTML).join('')}</div>
    <div class="sec">وصلتها (${landed.length})</div>
    ${landed.length ? `<div class="list">${landed.map(rowHTML).join('')}</div>` : '<div class="sub" style="margin:6px 4px">لسه مفيش</div>'}
    <div class="sec">لسه بعيدة (${far.length})</div><div class="list">${far.map(rowHTML).join('')}</div>`;
}
function passportHTML(){
  const ids = Object.keys(S.landed).sort((a,b) => S.landed[b].at - S.landed[a].at);
  if (!ids.length) return `<div class="empty">جوازك فاضي لسه.<br>أول رحلة تخلصها هنا هتتحول لختم.</div>`;
  return `<div class="stamps">${ids.map(id => {
    const c = byId.get(id); if (!c) return '';
    const l = S.landed[id];
    return `<div class="stamp">${flagHTML(c)}<div class="nm">${c.ar}</div>
      <div class="meta">${fmtNum(l.km)} كم · ${fmtDur(l.mins)}</div>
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
function progressHTML(){
  const map = dayMap(), today = new Date(), todayK = dayKey(today);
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
  return `<div class="big"><b>${(done / total * 100).toFixed(1)}%</b><span>من بلاد العالم</span></div>
    <div class="stats3">
      <div><b>${h(map[todayK] || 0)}</b><span>ساعات النهاردة</span></div>
      <div><b>${h(sum(wk))}</b><span>آخر ٧ أيام</span></div>
      <div><b>${h(monthMs)}</b><span>الشهر ده</span></div>
    </div>
    <div class="sec">آخر ١٤ يوم</div>
    <div class="chart">${bars}</div>
    <div class="sec">القارات</div>
    ${rbars}
    <div class="formula">إجمالي ${h(totalMs())} ساعة مذاكرة · ${S.flights} رحلة · ${done} بلد<br>المدى الحالي ${fmtNum(S.reach)} كم — كل رحلة بتزوده ${STEP} كم.</div>`;
}
function menuHTML(){
  return `<div class="list">
    <div class="item" data-act="passport"><div class="grow"><div class="nm">جواز السفر</div>
      <div class="meta">كل بلد وصلتها وتاريخ الوصول</div></div><span class="tag">${Object.keys(S.landed).length}</span></div>
    <div class="item" data-act="progress"><div class="grow"><div class="nm">التقدم</div>
      <div class="meta">نسبة العالم والقارات</div></div></div>
    <div class="item" data-act="list"><div class="grow"><div class="nm">كل البلدان</div>
      <div class="meta">${C.length} بلد · المسافة ووقت الرحلة</div></div></div>
    <div class="item" data-act="loc"><div class="grow"><div class="nm">استخدم موقعي</div>
      <div class="meta">يحسب المسافات من مكانك الحالي (${S.home.label})</div></div></div>
    <div class="item" data-act="reset"><div class="grow"><div class="nm" style="color:#ff8f8f">تصفير التقدم</div>
      <div class="meta">يمسح كل الرحلات والجواز</div></div></div>
  </div>
  <div class="formula">المسافة الجوية بين موقعك ووسط البلد، ÷ 850 كم/س، + 30 دقيقة إقلاع وهبوط.<br>
  الأعلام من flagcdn، والخرايط من Natural Earth.</div>`;
}

/* ============ arrival ============ */
function showArrival(c){
  const facts = (c.f || []).slice(0, 5);
  const next = C.find(x => !S.landed[x.id] && x.dist <= S.reach);
  $('modalBox').innerHTML = `
    <div class="row center" style="gap:14px">${flagHTML(c,'lg')}
      <div><h3>وصلت ${c.ar}</h3><div class="sub" style="text-align:right">${c.sub} · ${fmtNum(c.dist)} كم</div></div></div>
    ${facts.length ? `<ul class="facts">${facts.map(f => `<li>${f}</li>`).join('')}</ul>`
      : `<div class="sub" style="margin-top:14px">مفيش معلومات كفاية عن البلد دي.</div>`}
    <div class="notice">مداك كبر ${STEP} كم. بقى ${fmtNum(S.reach)} كم.</div>
    <div class="row" style="margin-top:16px">
      <button class="btn primary grow" data-close="1">تمام</button>
      ${next ? `<button class="btn ghost" data-act="pick" data-id="${next.id}">جرب ${next.ar}</button>` : ''}
    </div>
    ${next ? `<div class="formula">اللي بعده: ${next.ar} · ${fmtDur(next.mins)}</div>` : ''}`;
  $('modal').classList.add('open');
}

/* ============ location & reset ============ */
function useLocation(){
  if (!navigator.geolocation) return toast('المتصفح مش بيدعم تحديد الموقع');
  toast('بحدد موقعك...');
  navigator.geolocation.getCurrentPosition(p => {
    S.home = {lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4), label: 'موقعك'};
    save(); prepare(); faceHome(); sel = null; render();
    toast('المسافات اتحسبت من موقعك الحالي');
  }, () => toast('مقدرتش أجيب موقعك — لسه على أسيوط'), {enableHighAccuracy:true, timeout:9000, maximumAge:60000});
}
function resetAll(){
  if (!confirm('هتمسح كل الرحلات والجواز؟ مفيش رجوع.')) return;
  S = fresh(); save(); sel = null; closeSheet(); prepare(); faceHome(); render(); toast('اتصفّر');
}

/* ============ events ============ */
document.addEventListener('click', e => {
  const actEl = e.target.closest('[data-act]');
  if (actEl){
    const a = actEl.dataset.act;
    if (a === 'pick'){ const c = byId.get(actEl.dataset.id); if (c){ sel = c; $('modal').classList.remove('open'); closeSheet(); render(); } return; }
    if (a === 'start'){ if (sel) beginFlight(sel.id); return; }
    if (a === 'daily'){ const d = dailyGet(); if (d){ sel = d; beginFlight(d.id); } return; }
    if (a === 'pause') return pauseFlight();
    if (a === 'resume') return resumeFlight();
    if (a === 'abort') return abortFlight();
    if (a === 'close'){ sel = null; render(); return; }
    if (a === 'list') return openSheet('countries');
    if (a === 'passport') return openSheet('passport');
    if (a === 'progress') return openSheet('progress');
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

/* ============ boot ============ */
prepare();
faceHome();
resize();
render();
requestAnimationFrame(animate);
if (S.active && elapsed() >= S.active.target) land();
else if (S.active) toast('رحلتك شغالة، الوقت بيكمل صح');
