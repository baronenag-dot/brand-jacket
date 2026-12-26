import { CONFIG } from './config.js';
{
const $ = id => document.getElementById(id);
const S = { file: null, info: null, fmt: 'auto', lang: '', pack: '', frames: [], packs: [], out: null, outName: '', conv: null, lastVid: null, queue: [], batchItem: null };
const SIZES = { p: [1080, 1920], l: [1920, 1080] };
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let engine = null;
const loadEngine = () => engine || (engine = import('./engine.js'));

// ---------- tiny IndexedDB store (frames, packets, finished videos stay on this phone) ----------
const DB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('brand-jacket', 1);
    r.onupgradeneeded = () => { for (const s of ['frames', 'packs', 'videos']) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (s, m, f) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(s, m); const q = f(t.objectStore(s)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { all: s => tx(s, 'readonly', o => o.getAll()).catch(() => []), put: (s, v) => tx(s, 'readwrite', o => o.put(v)), del: (s, k) => tx(s, 'readwrite', o => o.delete(k)) };
})();

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmtMB = b => (b / 1048576).toFixed(b > 104857600 ? 0 : 1) + ' MB';
const fmtTime = s => { s = Math.max(0, Math.round(s)); return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s'; };
const today = () => { const d = new Date(); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0'); };
const clean = s => (s || '').replace(/[\\/:*?"<>|_]+/g, ' ').replace(/\s+/g, ' ').trim();
const imgFrom = blob => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); });

// ---------- sample frame (a stand-in until the official PNGs are added; it has no logo on purpose) ----------
function drawSample(ctx, W, H) {
  const portrait = H > W, fb = Math.round(H * (portrait ? 0.0484 : 0.129));
  const red = '#c8102e', dark = '#9e0b23';
  ctx.fillStyle = red; ctx.fillRect(0, H - fb, W, fb);
  ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(W * 0.17, H); ctx.lineTo(W * 0.2, H - fb); ctx.lineTo(W * 0.8, H - fb); ctx.lineTo(W * 0.77, H); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `600 ${Math.round(fb * 0.42)}px "Noto Sans Devanagari",system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('सबसे विश्वसनीय बीज, हमेशा।', W * 0.485, H - fb / 2);
  ctx.fillRect(W * 0.81, H - fb * 0.88, W * 0.17, fb * 0.76);
  ctx.fillStyle = red; ctx.font = `700 ${Math.round(fb * 0.26)}px "Noto Sans Devanagari",system-ui,sans-serif`;
  ctx.fillText('समाधान', W * 0.895, H - fb * 0.62); ctx.fillStyle = '#222'; ctx.font = `700 ${Math.round(fb * 0.22)}px system-ui,sans-serif`; ctx.fillText('1800-572-3630', W * 0.895, H - fb * 0.3);
  const cw = Math.round((portrait ? W : H) * 0.26), ch = Math.round(cw * 0.78), x = W - cw;
  ctx.fillStyle = red; ctx.fillRect(x - cw * 0.06, 0, cw * 1.06, ch * 1.08);
  ctx.fillStyle = '#fff'; ctx.fillRect(x, 0, cw, ch);
  ctx.strokeStyle = '#c9c9c9'; ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeRect(x + cw * 0.1, ch * 0.12, cw * 0.8, ch * 0.66); ctx.setLineDash([]);
  ctx.fillStyle = '#777'; ctx.font = `600 ${Math.round(cw * 0.085)}px system-ui,sans-serif`;
  ctx.fillText('Official logo', x + cw / 2, ch * 0.38); ctx.fillText('frame PNG se aayega', x + cw / 2, ch * 0.52);
  ctx.fillStyle = red; ctx.font = `700 ${Math.round(cw * 0.075)}px system-ui,sans-serif`; ctx.fillText('SAMPLE FRAME', x + cw / 2, ch * 0.9);
  return fb;
}

// ---------- overlay: frame + packet + farmer strip, painted once, reused for every video frame ----------
function outSize() {
  let o = S.fmt;
  if (o === 'auto') o = S.info && S.info.w > S.info.h ? 'l' : 'p';
  return SIZES[o];
}
function currentFrame(W, H) {
  const o = W > H ? 'l' : 'p';
  return S.frames.find(f => f.lang === S.lang && f.orient === o) || null;
}
async function buildOverlay(W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const fr = currentFrame(W, H);
  const portrait = H > W;
  let fb;
  ctx.imageSmoothingQuality = 'high';
  if (fr) { ctx.drawImage(fr.img, 0, 0, W, H); fb = Math.round(H * (portrait ? 0.0484 : 0.129)); }
  else fb = drawSample(ctx, W, H);
  const pk = S.packs.find(p => p.id === S.pack);
  if (pk) {
    const ph = Math.round(H * (portrait ? 0.15 : 0.3)), pw = Math.round(ph * pk.img.width / pk.img.height);
    ctx.drawImage(pk.img, Math.round(W * 0.03), H - fb - ph - Math.round(H * 0.008), pw, ph);
  }
  const f = ['fName', 'fVillage', 'fBlock', 'fDist'].map(i => $(i).value.trim());
  if (f.some(Boolean)) {
    const base = Math.round((portrait ? W : H) * 0.042), pad = Math.round(base * 0.6);
    const l1 = f[0], l2 = f.slice(1).filter(Boolean).join(', ');
    ctx.font = `700 ${base}px "Noto Sans Devanagari",system-ui,sans-serif`; const w1 = l1 ? ctx.measureText(l1).width : 0;
    ctx.font = `500 ${Math.round(base * 0.78)}px "Noto Sans Devanagari",system-ui,sans-serif`; const w2 = l2 ? ctx.measureText(l2).width : 0;
    const bw = Math.min(W * 0.62, Math.max(w1, w2) + pad * 2), bh = pad * 2 + (l1 ? base * 1.2 : 0) + (l2 ? base : 0);
    const x = Math.round(W * 0.03), y = Math.round(H * (portrait ? 0.03 : 0.05));
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x, y, bw, bh); ctx.fillStyle = '#c8102e'; ctx.fillRect(x, y, Math.round(base * 0.18), bh);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; let ty = y + pad;
    if (l1) { ctx.font = `700 ${base}px "Noto Sans Devanagari",system-ui,sans-serif`; ctx.fillText(l1, x + pad, ty, bw - pad * 1.5); ty += base * 1.2; }
    if (l2) { ctx.font = `500 ${Math.round(base * 0.78)}px "Noto Sans Devanagari",system-ui,sans-serif`; ctx.fillText(l2, x + pad, ty, bw - pad * 1.5); }
  }
  return c;
}

// ---------- preview ----------
let pvTimer = 0;
function schedulePreview() { clearTimeout(pvTimer); pvTimer = setTimeout(preview, 120); }
async function preview() {
  const [W, H] = outSize();
  const st = $('stage');
  st.style.aspectRatio = W + ' / ' + H; st.style.width = H > W ? 'min(100%, calc(62vh * 9 / 16))' : '100%';
  const ov = await buildOverlay(W, H), c = $('ov');
  c.width = W; c.height = H; c.getContext('2d').drawImage(ov, 0, 0);
  const fr = currentFrame(W, H);
  $('frameNote').textContent = fr ? 'Official frame: ' + fr.lang + (H > W ? ' portrait' : ' landscape') : 'Is bhasha aur format ka official frame abhi add nahi hua, isliye sample frame dikh raha hai.';
  $('go').disabled = !S.file;
}

// ---------- frames ----------
function renderLangs() {
  const langs = [...new Set(S.frames.map(f => f.lang))];
  if (!langs.length) langs.push('Hindi');
  if (!langs.includes(S.lang)) S.lang = langs[0];
  $('lang').innerHTML = langs.map(l => `<option>${l.replace(/[&<>"']/g, '')}</option>`).join('');
  $('lang').value = S.lang;
  $('langRow').classList.toggle('hide', langs.length < 2);
}
let pendingFrames = [];
$('addFrame').onclick = () => $('framePick').click();
$('framePick').onchange = async e => {
  pendingFrames = [...e.target.files]; e.target.value = '';
  if (!pendingFrames.length) return;
  $('frameDlgInfo').textContent = pendingFrames.length + ' frame chune gaye. Portrait ya landscape apne aap pehchaan liya jaayega.';
  $('frameLang').value = S.lang || 'Hindi'; $('frameDlg').showModal();
};
$('frameCancel').onclick = () => $('frameDlg').close();
$('frameOk').onclick = async () => {
  const lang = clean($('frameLang').value) || 'Hindi';
  for (const f of pendingFrames) {
    const img = await imgFrom(f).catch(() => null); if (!img) continue;
    const orient = img.width > img.height ? 'l' : 'p';
    const old = S.frames.find(x => x.lang === lang && x.orient === orient);
    const rec = { id: old ? old.id : uid(), lang, orient, blob: f };
    await DB.put('frames', rec).catch(() => {});
    S.frames = S.frames.filter(x => x.id !== rec.id).concat({ ...rec, img });
  }
  S.lang = lang; $('frameDlg').close(); renderLangs(); schedulePreview();
};
$('lang').onchange = e => { S.lang = e.target.value; schedulePreview(); };

// ---------- packets ----------
function renderPacks() {
  const chips = [`<button type="button" class="chip" data-id="" aria-pressed="${!S.pack}">Koi packet nahi</button>`]
    .concat(S.packs.map(p => `<button type="button" class="chip" data-id="${p.id}" aria-pressed="${S.pack === p.id}"><img alt="" src="${p.url}">${p.name.replace(/[&<>"']/g, '')}</button>`))
    .concat(`<button type="button" class="chip add" data-add="1">+ Packet photo add karein</button>`);
  $('packs').innerHTML = chips.join('');
}
$('packs').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.add) return $('packPick').click();
  S.pack = b.dataset.id; renderPacks(); schedulePreview();
};
$('packPick').onchange = async e => {
  for (const f of e.target.files) {
    const img = await imgFrom(f).catch(() => null); if (!img) continue;
    const rec = { id: uid(), name: clean(f.name.replace(/\.[^.]+$/, '')) || 'Packet', blob: f };
    await DB.put('packs', rec).catch(() => {});
    S.packs.push({ ...rec, img, url: img.src }); S.pack = rec.id;
  }
  e.target.value = ''; renderPacks(); schedulePreview();
};

// ---------- format + farmer fields ----------
$('fmt').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.fmt = b.dataset.v; for (const x of $('fmt').children) x.setAttribute('aria-pressed', x === b); schedulePreview(); };
for (const i of ['fName', 'fVillage', 'fBlock', 'fDist']) $(i).addEventListener('input', schedulePreview);

// ---------- picking a video ----------
$('pickBtn').onclick = () => $('pick').click();
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('installBox').classList.remove('hide'); });
$('installBtn').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('installBox').classList.add('hide'); };
$('camBtn').onclick = () => $('cam').click();
async function takeVideo(f, keepQueue) {
  if (!f) return;
  if (!keepQueue) { S.queue = []; renderQueue(); }
  S.file = f; $('done').classList.add('hide');
  const v = $('pv'); if (v.src) URL.revokeObjectURL(v.src);
  v.src = URL.createObjectURL(f);
  await new Promise(r => { v.onloadedmetadata = r; v.onerror = r; });
  S.info = { w: v.videoWidth || 1080, h: v.videoHeight || 1920, dur: v.duration || 0 };
  v.play().catch(() => {});
  $('vidInfo').textContent = S.queue.length > 1 ? `${S.queue.length} video chune gaye. Preview pehle video ka hai; frame, packet aur settings sab par same lagenge. Farmer ka naam sab par same lagega, isliye alag naam ke liye ek-ek video karein.` : `${clean(f.name) || 'Video'} · ${fmtMB(f.size)} · ${S.info.w}×${S.info.h} · ${fmtTime(S.info.dur)}`;
  preview();
}
function takeVideos(list) {
  list = [...list].filter(f => f && f.size);
  if (list.length < 2) return takeVideo(list[0]);
  S.queue = list.map(file => ({ file, state: 'wait', pct: 0, msg: '' }));
  takeVideo(list[0], true).then(() => { S.queue[0].info = S.info; });
  renderQueue();
}
$('pick').onchange = e => { takeVideos(e.target.files); e.target.value = ''; };
$('cam').onchange = e => { takeVideo(e.target.files[0]); e.target.value = ''; };

// ---------- keep the phone awake while working ----------
// A web app can't keep working once the phone puts it in the background, so the screen is kept on while
// branding or a Drive upload runs, and work picks itself back up when the app comes to the front again.
let wakeLock = null, busyCount = 0;
async function wake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
const busyStart = () => { busyCount++; wake(true); };
const busyEnd = () => { busyCount = Math.max(0, busyCount - 1); if (!busyCount) wake(false); };
const whenVisible = () => document.visibilityState === 'visible' ? Promise.resolve() : new Promise(r => {
  const f = () => { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', f); r(); } };
  document.addEventListener('visibilitychange', f);
});
let hiddenDuringRun = false, running = false;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { if (busyCount) wake(true); resumeDrive(); }
  else if (running) hiddenDuringRun = true;
});
addEventListener('online', () => resumeDrive());

// ---------- the jacketing itself: decode → paint → encode, all on the phone ----------
// The original is read in small pieces straight from the file (never copied or loaded whole).
// The result is written piece by piece to the phone's private app storage, not kept in memory,
// so 500 MB – 1 GB+ 4K videos work too.
const even = n => Math.max(2, Math.round(n / 2) * 2);
let opfsDir = null;
const getDir = async () => opfsDir || (opfsDir = await navigator.storage.getDirectory());
async function removeOpfs(name) { if (!name) return; try { await (await getDir()).removeEntry(name); } catch {} }
async function getBlob(rec) {
  if (rec.blob) return rec.blob;
  if (rec.opfs) { try { return await (await (await getDir()).getFileHandle(rec.opfs)).getFile(); } catch {} }
  return null;
}
function workerWriter(name) {
  const w = new Worker('opfs-writer.js'); let n = 0; const wait = new Map();
  w.onmessage = e => { const p = wait.get(e.data.id); if (!p) return; wait.delete(e.data.id); e.data.ok ? p.res() : p.rej(new Error(e.data.err)); };
  w.onerror = e => { for (const p of wait.values()) p.rej(new Error('writer ' + (e.message || 'error'))); wait.clear(); };
  const call = (m, tr) => new Promise((res, rej) => { m.id = ++n; wait.set(m.id, { res, rej }); w.postMessage(m, tr || []); });
  return {
    open: () => call({ t: 'open', name }),
    stream: new WritableStream({
      write: async ch => { const b = ch.data.slice(); await call({ t: 'w', buf: b.buffer, pos: ch.position }, [b.buffer]); },
      close: async () => { await call({ t: 'close' }); w.terminate(); },
      abort: () => w.terminate(),
    }),
  };
}
// The finished video is written piece by piece into the phone's private app storage, never held whole in memory.
async function makeTarget(E) {
  const dir = await getDir().catch(() => null);
  const opfsName = 'bj-' + uid() + '.mp4';
  if (dir) {
    try {
      const fh = await dir.getFileHandle(opfsName, { create: true });
      if (typeof fh.createWritable === 'function') {
        return { opfsName, fh, target: new E.StreamTarget(await fh.createWritable(), { chunked: true, chunkSize: 8 * 1048576 }) };
      }
      if (typeof Worker !== 'undefined') {
        const ww = workerWriter(opfsName); await ww.open();
        return { opfsName, fh, target: new E.StreamTarget(ww.stream, { chunked: true, chunkSize: 8 * 1048576 }) };
      }
    } catch {}
    await removeOpfs(opfsName);
  }
  return { opfsName: null, fh: null, target: new E.BufferTarget() };
}
function setProg(p, t0, extra) {
  const pc = Math.min(99, Math.max(0, Math.round(p * 100))); $('pct').textContent = pc + '%'; $('barI').style.width = pc + '%';
  const it = S.batchItem; if (it && it.pct !== pc) { it.pct = pc; renderQueue(); }
  const el = (performance.now() - t0) / 1000;
  const pos = S.batchItem ? `Video ${S.queue.indexOf(S.batchItem) + 1}/${S.queue.length} · ` : '';
  $('eta').textContent = pos + (p > 0.03 ? 'Bacha samay ~' + fmtTime(el / p - el) : 'Shuru ho raha hai…') + (extra ? ' · ' + extra : '');
}
const isDecodeErr = e => e && e.name !== 'ConversionCanceledError' && !/quota/i.test(String(e.name) + String(e.message))
  && /decod|codec|unsupported|not supported|INVALID|EncodingError|NotSupported|OperationError/i.test(String(e.name) + ' ' + String(e.message));
let cancelFlag = false;

// Fast way: the phone's video chip decodes and encodes, usually faster than the video's length.
async function jacketFast(E, job) {
  const { W, H, bitrate, ov, sameShape, t0 } = job;
  const input = new E.Input({ source: new E.BlobSource(S.file), formats: [E.MP4, E.QTFF, E.WEBM] });
  const vt = await input.getPrimaryVideoTrack();
  if (!vt) throw new Error('Video mein picture track nahi mila');
  if (!(await vt.canDecode().catch(() => false))) { const e = new Error('decoder unsupported ' + vt.codec); e.name = 'NotSupportedError'; throw e; }
  let fps = 0; try { fps = (await vt.computePacketStats(120)).averagePacketRate; } catch {}
  const { opfsName, fh, target } = await makeTarget(E);
  job.opfsName = opfsName;
  const output = new E.Output({ format: new E.Mp4OutputFormat({ fastStart: false }), target });
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = cv.getContext('2d', { alpha: false });
  const aac = await E.canEncodeAudio('aac').catch(() => false);
  const conv = await E.Conversion.init({
    input, output,
    video: {
      codec: 'avc', bitrate, forceTranscode: true, allowTransformationMetadata: false,
      processedWidth: W, processedHeight: H,
      // 60 fps camera videos are made at 30 fps: half the work, same look on WhatsApp and YouTube
      ...(fps > 31 ? { frameRate: 30 } : {}),
      process: s => {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        s.drawWithFit(ctx, { fit: sameShape ? 'cover' : 'contain' });
        ctx.drawImage(ov, 0, 0);
        return cv;
      },
    },
    audio: aac ? { codec: 'aac' } : {},
    showWarnings: false,
  });
  if (!conv.isValid) throw new Error('INVALID');
  S.conv = conv;
  const hasAudio = !!(await input.getPrimaryAudioTrack().catch(() => null));
  job.lostAudio = hasAudio && conv.discardedTracks.some(d => d.track.isAudioTrack && d.track.isAudioTrack());
  let lastP = -1, lastPT = performance.now(), stalled = false;
  conv.onProgress = p => { if (p !== lastP) { lastP = p; lastPT = performance.now(); } setProg(p, t0); };
  const dog = setInterval(() => {
    if (document.visibilityState !== 'visible') { lastPT = performance.now(); return; }
    if (performance.now() - lastPT > 40000) { stalled = true; conv.cancel(); }
  }, 3000);
  try { await conv.execute(); }
  catch (e) { if (stalled) { const er = new Error('stalled'); er.name = 'NotSupportedError'; throw er; } throw e; }
  finally { clearInterval(dog); }
  S.conv = null;
  return opfsName ? await fh.getFile() : new Blob([output.target.buffer], { type: 'video/mp4' });
}

// Sure way, for videos the fast way can't read (for example iPhone HEVC / HDR videos in Safari):
// the phone plays the video silently and each frame gets the jacket; the sound is copied as it is.
async function jacketByPlayback(E, job) {
  const { W, H, bitrate, ov, sameShape, t0 } = job;
  const input = new E.Input({ source: new E.BlobSource(S.file), formats: [E.MP4, E.QTFF, E.WEBM] });
  let at = await input.getPrimaryAudioTrack().catch(() => null);
  if (at && at.codec !== 'aac') { job.lostAudio = true; at = null; }
  let fps = 30, vdur = 0;
  try { const vt = await input.getPrimaryVideoTrack(); fps = (await vt.computePacketStats(120)).averagePacketRate || 30; vdur = await vt.computeDuration(); } catch {}
  const step = fps > 31 ? 1 / 30 : 0; if (step) fps = 30; // 60 fps videos are made at 30 fps
  const { opfsName, fh, target } = await makeTarget(E);
  job.opfsName = opfsName;
  const output = new E.Output({ format: new E.Mp4OutputFormat({ fastStart: false }), target });
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { alpha: false });
  const vsrc = new E.CanvasSource(cv, { codec: 'avc', bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(vsrc, { frameRate: Math.round(fps) || 30 });
  let asrc = null; if (at) { asrc = new E.EncodedAudioPacketSource('aac'); output.addAudioTrack(asrc); }
  await output.start();
  const audioJob = (async () => {
    if (!asrc) return;
    const dc = await at.getDecoderConfig(); const sink = new E.EncodedPacketSink(at); let first = true;
    for await (const p of sink.packets()) { if (cancelFlag) break; await asrc.add(p, first && dc ? { decoderConfig: dc } : undefined); first = false; }
    asrc.close();
  })();
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
  v.src = URL.createObjectURL(S.file);
  try {
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('Ye video phone ka player bhi nahi chala paaya')); });
    const dur = (vdur > 0 && v.duration ? Math.min(vdur, v.duration) : vdur || v.duration) || (S.info && S.info.dur) || 1;
    const endAt = dur - 1.5 / fps;
    const vw = v.videoWidth, vh = v.videoHeight;
    const k = sameShape ? Math.max(W / vw, H / vh) : Math.min(W / vw, H / vh);
    const dw = vw * k, dh = vh * k, dx = (W - dw) / 2, dy = (H - dh) / 2;
    let inflight = 0, lastT = -1, nextT = 0, drops = 0, seen = 0, rate = 2, waitDrain = null, failed = null, ended = false, poll = 0, lastCT = -1, lastCTAt = performance.now();
    const pending = new Set();
    v.playbackRate = rate;
    await new Promise((res, rej) => {
      const fin = () => { if (!ended) { ended = true; clearInterval(poll); res(); } };
      v.onended = fin;
      v.onerror = () => { ended = true; clearInterval(poll); rej(new Error('Video beech mein ruk gaya')); };
      // watchdog: finish if the player reached the end, restart it if it got stuck
      poll = setInterval(() => {
        if (cancelFlag || failed || v.ended) return fin();
        if (v.paused || waitDrain || document.visibilityState !== 'visible') { lastCTAt = performance.now(); return; }
        if (v.currentTime !== lastCT) { lastCT = v.currentTime; lastCTAt = performance.now(); return; }
        if (performance.now() - lastCTAt > 4000) {
          if (lastT >= endAt - 0.6 || v.currentTime >= dur - 0.6) return fin();
          lastCTAt = performance.now(); v.play().catch(() => {});
        }
      }, 400);
      const cb = (now, md) => {
        if (cancelFlag || failed) return fin();
        const t = md.mediaTime;
        if (t > lastT + 0.0005 && (!step || t >= nextT - 0.002)) {
          nextT = t + step;
          if (lastT >= 0) { seen++; if (t - lastT > 1.6 / fps) drops++; }
          // if this phone drops frames at double speed, slow down to normal speed for a smooth video
          // speed ladder: faster while the phone keeps every frame, slower as soon as it starts dropping
          if (seen >= 45) {
            const dr = drops / seen, R = [1, 1.5, 2, 3], i = R.indexOf(rate);
            if (dr > 0.06 && i > 0) rate = R[i - 1]; else if (dr < 0.01 && i < R.length - 1 && seen >= 90) rate = R[i + 1];
            else if (dr >= 0.01) { seen = 0; drops = 0; }
            if (v.playbackRate !== rate) { v.playbackRate = rate; seen = 0; drops = 0; }
          }
          lastT = t;
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
          ctx.drawImage(v, dx, dy, dw, dh); ctx.drawImage(ov, 0, 0);
          inflight++;
          const p = vsrc.add(t, 1 / fps).catch(e => { failed = failed || e; }).finally(() => {
            inflight--; pending.delete(p);
            if (waitDrain && inflight < 3) { const w = waitDrain; waitDrain = null; w(); }
          });
          pending.add(p);
          if (inflight > 6 && !v.paused) {
            v.pause();
            waitDrain = () => { if (!cancelFlag && !failed) v.play().catch(() => {}); };
          }
          setProg(t / dur, t0, 'video play karke');
        }
        if (t >= endAt) return fin();
        if (!ended) v.requestVideoFrameCallback(cb);
      };
      if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return rej(new Error('Ye browser purana hai, Safari ya Chrome update karein'));
      v.requestVideoFrameCallback(cb);
      // Safari stops videos in the background; carry on as soon as the app is open again
      const onVis = () => { if (document.visibilityState === 'visible' && !ended && !waitDrain) v.play().catch(() => {}); };
      document.addEventListener('visibilitychange', onVis);
      v.play().catch(e => rej(e));
    });
    await Promise.all(pending);
    if (failed) throw failed;
    if (cancelFlag) { const e = new Error('cancel'); e.name = 'ConversionCanceledError'; throw e; }
    vsrc.close(); await audioJob; await output.finalize();
  } catch (e) { cancelFlag = true; try { await output.cancel(); } catch {} throw e; }
  finally { v.pause(); URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); }
  return opfsName ? await fh.getFile() : new Blob([output.target.buffer], { type: 'video/mp4' });
}

async function jacketCore(tries = 0) {
  let [W, H] = outSize();
  $('pct').textContent = '0%'; $('barI').style.width = '0%'; $('eta').textContent = 'Taiyaari… Jab tak jacket lag raha hai, app khula rakhein.';
  const t0 = performance.now();
  const job = { opfsName: null, t0, lostAudio: false };
  let note = '';
  cancelFlag = false; hiddenDuringRun = false; running = true; busyStart();
  try {
    const E = await loadEngine();
    if (!('VideoEncoder' in window)) throw new Error('NOENC');
    const light = $('qual').value === 'med';
    const rate = (w, h) => Math.min(40e6, (light ? 4e6 : 8e6) * Math.pow(w * h / (1920 * 1080), 0.9));
    if ($('res').value === 'orig' && S.info) {
      const k = Math.max(S.info.w, S.info.h) / Math.max(W, H);
      if (k > 1.05) {
        const W2 = even(W * k), H2 = even(H * k);
        if (await E.canEncodeVideo('avc', { width: W2, height: H2, bitrate: rate(W2, H2) })) { W = W2; H = H2; }
        else note = 'Is phone mein 4K banane ki shakti nahi mili, isliye 1080p mein bana.';
      }
    }
    const bitrate = rate(W, H);
    if (!(await E.canEncodeVideo('avc', { width: W, height: H, bitrate }))) throw new Error('NOENC');
    Object.assign(job, { W, H, bitrate, ov: await buildOverlay(W, H), sameShape: S.info && (S.info.w > S.info.h) === (W > H) });
    let blob, slow = false;
    try { blob = await jacketFast(E, job); }
    catch (e) {
      S.conv = null;
      if (!isDecodeErr(e) || cancelFlag || hiddenDuringRun) throw e;
      await removeOpfs(job.opfsName); job.opfsName = null;
      slow = true;
      $('eta').textContent = 'Is video ke liye phone ka sure tareeka: video play karke jacket lag raha hai…';
      blob = await jacketByPlayback(E, job);
    }
    const secs = (performance.now() - t0) / 1000;
    return { ok: true, blob, secs, W, H, opfsName: job.opfsName, note: [note, slow ? 'Ye video phone ke player se bana (iPhone ke HEVC/HDR video ke liye).' : '', job.lostAudio ? 'Video ki awaaz is phone par nahi jud paayi.' : ''].filter(Boolean).join(' ') };
  } catch (err) {
    S.conv = null;
    await removeOpfs(job.opfsName);
    if (err && err.name === 'ConversionCanceledError' && !hiddenDuringRun) return { cancel: true };
    // The phone pauses or stops a web app in the background. Start again by itself once the app is open.
    if (hiddenDuringRun && tries < 2) {
      $('eta').textContent = 'App band/minimise hone se phone ne kaam rok diya. App kholte hi dobara shuru hoga.';
      running = false; busyEnd();
      await whenVisible();
      return await jacketCore(tries + 1);
    }
    const quota = err && /quota/i.test(String(err.name) + String(err.message));
    return { error: err && err.message === 'NOENC'
      ? 'Is browser mein fast video banane ka feature nahi mila. Android par Chrome, ya iPhone par Safari (iOS 17 ya naya) update karke try karein.'
      : quota ? 'Phone mein jagah kam hai. "My videos" mein "Phone ki jagah khaali karein" dabayein ya "1080p" chun kar dobara try karein.'
      : 'Ye video process nahi ho paaya. (' + ((err && err.message) || err) + ')' };
  } finally { if (running) { running = false; busyEnd(); } }
}

// One video, or a batch: many videos picked at once get the same frame, packet and settings,
// made one after another (one at a time is fastest and safest on a phone), each saved as it finishes.
const autoDriveOn = () => !inClaude && !!CONFIG.googleClientId && $('autoDrive').checked;
let batchStop = false;
async function runJobs() {
  if (!S.file) return;
  const autoDrive = autoDriveOn();
  $('go').disabled = true;
  if (autoDrive) { try { await getToken(); } catch { showNote('Google sign-in nahi hua, isliye videos Drive mein apne aap nahi jayenge. Baad mein "Drive" dabakar bhej sakte hain.'); } }
  $('prog').classList.remove('hide'); $('done').classList.add('hide');
  batchStop = false;
  if (S.queue.length < 2) {
    const r = await jacketCore(0);
    $('prog').classList.add('hide'); $('go').disabled = false;
    if (r.ok) { const rec = await finish(r.blob, r.secs, r); if (autoDrive && token) queueDrive(rec, t => { $('drive').textContent = t; }); }
    else if (r.error) showNote(r.error);
    return;
  }
  const made = new Map((await DB.all('videos')).filter(v => v.src).map(v => [v.src, v]));
  for (let i = 0; i < S.queue.length; i++) {
    const it = S.queue[i];
    if (it.state === 'done') continue;
    const old = made.get(srcKey(it.file));
    if (old) { it.state = 'done'; it.rec = old; it.msg = old.drive && old.drive.link ? 'pehle ban chuka, Drive mein hai' : 'pehle ban chuka'; renderQueue(); continue; }
    if (batchStop) break;
    it.state = 'run'; it.pct = 0; it.msg = ''; S.file = it.file; S.info = it.info || await probe(it.file); it.info = S.info; S.batchItem = it;
    renderQueue();
    const r = await jacketCore(0);
    if (r.ok) {
      const rec = await finish(r.blob, r.secs, r, it, i + 1);
      it.state = 'done'; it.rec = rec; it.msg = fmtMB(r.blob.size) + ' · ' + fmtTime(r.secs);
      if (autoDrive && token) queueDrive(rec, t => { it.msg = t; renderQueue(); });
      await sleep(400);
    } else if (r.cancel) { it.state = 'wait'; break; }
    else { it.state = 'fail'; it.msg = r.error.replace(/^Ye video process nahi ho paaya\. /, ''); }
    renderQueue();
  }
  S.batchItem = null; $('prog').classList.add('hide'); $('go').disabled = false;
  const done = S.queue.filter(x => x.state === 'done').length, bad = S.queue.filter(x => x.state === 'fail').length;
  alertBox(`${done} video taiyaar${bad ? ', ' + bad + ' nahi bane' : ''}. Sab "My videos" mein bhi hain.`);
  renderQueue();
}
function probe(f) {
  return new Promise(res => {
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = URL.createObjectURL(f);
    const done = () => { const i = { w: v.videoWidth || 1080, h: v.videoHeight || 1920, dur: v.duration || 0 }; URL.revokeObjectURL(v.src); res(i); };
    v.onloadedmetadata = done; v.onerror = done;
  });
}
const qState = it => it.state === 'run' ? (it.pct || 0) + '%' : it.state === 'done' ? (it.msg && /Drive|%/.test(it.msg) ? it.msg : '✓ ' + (it.msg || 'taiyaar')) : it.state === 'fail' ? 'Nahi bana: ' + (it.msg || '') : 'Line mein';
function renderQueue() {
  const q = $('queue');
  if (S.queue.length < 2) { q.classList.add('hide'); $('go').textContent = 'Brand jacket lagao'; return; }
  q.classList.remove('hide');
  const left = S.queue.filter(x => x.state !== 'done').length;
  $('go').textContent = left ? `${left} video par brand jacket lagao` : 'Sab video taiyaar';
  const ready = S.queue.filter(x => x.state === 'done' && x.rec && (x.rec.blob || x.rec.opfs)).length;
  q.innerHTML = S.queue.map((it, i) => `<div class="q"><b>${i + 1}. ${clean(it.file.name).replace(/[&<>"']/g, '') || 'Video'}</b><span class="${it.state === 'done' ? 'ok' : it.state === 'fail' ? 'bad' : ''}">${qState(it).replace(/[&<>"']/g, '')}</span>${it.state !== 'run' && !running ? `<button type="button" data-qdel="${i}" aria-label="Hatayein">✕</button>` : ''}</div>`).join('')
    + (ready ? `<div class="q"><button type="button" id="saveAll" class="btn ghost" style="font-size:16px;min-height:48px;color:var(--ink)">${ready} video phone mein save / share karein</button></div>` : '');
}
$('queue').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'saveAll') return saveAll();
  if (b.dataset.qdel) {
    S.queue.splice(+b.dataset.qdel, 1);
    if (!S.queue.length) { S.file = null; preview(); }
    else if (!S.queue.some(x => x.file === S.file)) takeVideo(S.queue[0].file, true);
    renderQueue();
  }
};
// All finished videos at once: on iPhone one share sheet ("Save videos" puts them in Photos),
// on Android a download for each.
async function saveAll() {
  const recs = S.queue.filter(x => x.state === 'done' && x.rec && (x.rec.blob || x.rec.opfs)).map(x => x.rec);
  const files = [];
  for (const r of recs) { const b = await getBlob(r); if (b) files.push(new File([b], r.name, { type: 'video/mp4' })); }
  if (!files.length) return;
  let shared = false;
  try { if (isIOS && navigator.canShare && navigator.canShare({ files })) { await navigator.share({ files }); shared = true; } } catch (e) { if (e && e.name === 'AbortError') return; }
  if (!shared) for (const f of files) { await saveBlob(f, f.name); await sleep(700); }
  for (const r of recs) await dropCopy(r);
  alertBox(isIOS ? 'iPhone par "Save Videos" dabane se sab Photos mein chale jaate hain.' : files.length + ' video save ho gaye.');
  renderQueue();
}
$('go').onclick = () => runJobs();
$('cancel').onclick = () => { batchStop = true; cancelFlag = true; hiddenDuringRun = false; if (S.conv) S.conv.cancel(); };

function fileName(n) {
  const pk = S.packs.find(p => p.id === S.pack);
  return clean([$('fName').value, pk && pk.name, S.lang, today(), n ? String(n) : ''].filter(Boolean).join(' ')) + '.mp4';
}
const srcKey = f => [f.name, f.size, f.lastModified, S.lang, S.pack, S.fmt, $('res').value, $('qual').value].join('|');
async function finish(blob, secs, o, item, n) {
  if (item) {
    const rec = { id: uid(), name: fileName(n), size: blob.size, date: Date.now(), lang: S.lang, opfs: o.opfsName, blob: o.opfsName ? null : blob, drive: null, src: srcKey(item.file) };
    await DB.put('videos', rec).catch(() => {}); refreshCount(); return rec;
  }
  $('prog').classList.add('hide'); $('go').disabled = false;
  S.out = blob; S.outName = fileName();
  const ov = $('outV'); if (ov.src) URL.revokeObjectURL(ov.src); ov.src = URL.createObjectURL(blob);
  const d = S.info ? S.info.dur : 0;
  const speed = d && secs ? d / secs : 0;
  $('outInfo').textContent = `${S.outName} · ${fmtMB(blob.size)} · ${o.W}×${o.H} · ${fmtTime(secs)} mein bana` + (speed >= 1.1 ? ` (video ki lambai se ${speed.toFixed(1)} guna tez)` : '') + (o.note ? '. ' + o.note : '');
  $('done').classList.remove('hide'); $('actNote').classList.add('hide');
  $('done').scrollIntoView({ behavior: 'smooth', block: 'start' });
  const rec = { id: uid(), name: S.outName, size: blob.size, date: Date.now(), lang: S.lang, opfs: o.opfsName, blob: o.opfsName ? null : blob, drive: null, src: S.file ? srcKey(S.file) : '' };
  S.lastVid = rec;
  await DB.put('videos', rec).catch(() => {});
  refreshCount();
  setupActions();
  return rec;
}

// ---------- save / share / Drive ----------
let claudeDl = null;
const inClaude = typeof window.claude?.use === 'function';
if (inClaude) window.claude.use('downloads').then(d => { claudeDl = d; }).catch(() => {});
function showNote(t, html) { const n = $('actNote'); n.classList.remove('hide'); if (html) n.innerHTML = t; else n.textContent = t; $('done').classList.contains('hide') && alertBox(t); }
function alertBox(t) { const n = $('vidInfo'); n.textContent = t; n.style.color = '#a15c00'; setTimeout(() => { n.style.color = ''; }, 8000); }
const canShareFile = f => { try { return !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch { return false; } };
function setupActions() {
  const f = new File([S.out], S.outName, { type: 'video/mp4' });
  $('share').classList.toggle('hide', !canShareFile(f));
  $('drive').textContent = 'Google Drive mein save karein';
}
async function saveBlob(blob, name) {
  const done = () => { showNote('Save ho gaya: "' + name + '" (phone ke Downloads ya Files mein). App ki apni copy hata di gayi, jagah bachane ke liye.'); return true; };
  if (inClaude) {
    if (!claudeDl) { showNote('Is preview mein download abhi taiyaar nahi hua. Ek pal ruk kar dobara dabayein.'); return; }
    try { await claudeDl.save({ filename: name, data: blob }); return done(); }
    catch (e) { showNote(e && e.code === 'host_unavailable' ? 'Claude app yahan file save nahi kar paa raha. Ye link phone ke Chrome ya Safari mein kholein.' : 'Download ruk gaya ya mana kar diya gaya. Dobara dabayein.'); }
    return;
  }
  if (isIOS && canShareFile(new File([blob], name, { type: 'video/mp4' }))) {
    const ok = await navigator.share({ files: [new File([blob], name, { type: 'video/mp4' })] }).then(() => true, () => false);
    showNote('iPhone par share menu mein "Save Video" dabayein, video Photos mein chala jaayega.');
    return ok;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return done();
}
// The app keeps its own copy of a finished video only until it is saved to the phone or to Drive.
async function dropCopy(rec) {
  if (!rec || !(rec.blob || rec.opfs)) return;
  await removeOpfs(rec.opfs);
  rec.blob = null; rec.opfs = null; rec.cleared = true;
  await DB.put('videos', rec).catch(() => {});
  renderVids();
}
async function shareBlob(blob, name) {
  const f = new File([blob], name, { type: 'video/mp4' });
  try { await navigator.share({ files: [f], title: name }); }
  catch (e) { if (e && e.name !== 'AbortError') showNote('Share nahi ho paaya. "Phone mein save karein" se save karke WhatsApp se bhejein.'); }
}
$('save').onclick = async () => { if (S.out && await saveBlob(S.out, S.outName)) dropCopy(S.lastVid); };
$('share').onclick = () => S.out && shareBlob(S.out, S.outName);
$('drive').onclick = () => S.lastVid && driveSave(S.lastVid, t => { $('drive').textContent = t; });
// Any Google account works: Google shows its account chooser at sign-in. This switches to another account.
$('driveSwitch').onclick = () => {
  if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
  token = null; tokenExp = 0; try { localStorage.removeItem('bj-folder'); } catch {}
  showNote('Agli baar "Google Drive mein save karein" dabane par Google account chunne ka option aayega.');
};

// Google Drive: sign in once, then a resumable upload in 1 MB pieces that picks up where it stopped.
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
let token = null, tokenExp = 0;
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => rej(new Error('Google sign-in load nahi hua (network?)')); document.head.appendChild(s); });
}
async function getToken() {
  if (token && Date.now() < tokenExp - 60000) return token;
  await loadGis();
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.googleClientId, scope: DRIVE_SCOPE,
      callback: r => { if (r.error) return rej(new Error(r.error)); token = r.access_token; tokenExp = Date.now() + (r.expires_in || 3600) * 1000; res(token); },
      error_callback: e => rej(new Error((e && e.type) || 'sign-in band kiya gaya')),
    });
    c.requestAccessToken({ prompt: token ? '' : 'select_account' });
  });
}
const gfetch = async (url, opt = {}) => { const t = await getToken(); return fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + t, ...(opt.headers || {}) } }); };
async function folderId() {
  const k = 'bj-folder'; let id = null; try { id = localStorage.getItem(k); } catch {}
  if (id) { const r = await gfetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,trashed`); if (r.ok && !(await r.json()).trashed) return id; }
  const q = encodeURIComponent(`name='${CONFIG.driveFolderName.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  let r = await gfetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`);
  let j = r.ok ? await r.json() : { files: [] };
  if (j.files && j.files[0]) id = j.files[0].id;
  else {
    r = await gfetch('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: CONFIG.driveFolderName, mimeType: 'application/vnd.google-apps.folder' }) });
    if (!r.ok) throw new Error('Drive folder nahi bana (' + r.status + ')');
    id = (await r.json()).id;
  }
  try { localStorage.setItem(k, id); } catch {}
  return id;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Sends the whole rest of the file in one go (fastest), with live % and speed. If the network or the phone
// breaks it, it asks Google how much arrived and carries on from there, by itself, as soon as the app is open.
function putRest(url, blob, start, total, onProg) {
  return new Promise(res => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('Content-Range', `bytes ${start}-${total - 1}/${total}`);
    // if the network goes quiet (often right at 97–100%), stop waiting and ask Google how much arrived
    let quiet = 0;
    const arm = ms => { clearTimeout(quiet); quiet = setTimeout(() => x.abort(), ms); };
    x.upload.onprogress = e => { onProg(start + e.loaded); arm(e.loaded >= e.total ? 60000 : 45000); };
    x.onload = () => { clearTimeout(quiet); res({ status: x.status, text: x.responseText, range: x.getResponseHeader('Range') }); };
    x.onerror = x.onabort = x.ontimeout = () => { clearTimeout(quiet); res(null); };
    arm(45000);
    x.send(blob.slice(start, total));
  });
}
const driveBusy = new Set();
const drivePending = new Map();
function resumeDrive() {
  if (navigator.onLine === false) return;
  for (const p of drivePending.values()) if (!driveBusy.has(p.rec.id)) driveSave(p.rec, p.say, true);
}
// Several finished videos go to Drive one after another, so each gets the full network speed.
let driveChain = Promise.resolve();
function queueDrive(rec, say) {
  say('Drive ke liye line mein');
  driveChain = driveChain.then(() => driveSave(rec, say)).catch(() => {});
}
async function driveSave(rec, say, auto) {
  if (inClaude) { showNote('Drive mein seedha save app ke apne link par chalega. Is preview mein abhi "Phone mein save karein" use karein.'); return; }
  if (!CONFIG.googleClientId) { showNote('Drive save ke liye Google ki ek baar ki setup baaki hai (Client ID). Tab tak Android par "WhatsApp / share" dabakar "Drive" chun sakte hain.'); return; }
  if (rec.drive && rec.drive.link) { showNote(`Ye video pehle se Drive mein hai: <a href="${rec.drive.link}" target="_blank" rel="noopener">Drive mein kholein</a>`, true); return; }
  if (driveBusy.has(rec.id)) return;
  const blob = await getBlob(rec) || (S.lastVid && S.lastVid.id === rec.id ? S.out : null);
  if (!blob) { showNote('Is video ki copy app mein ab nahi hai (phone mein save ho chuka). Drive ke liye phone se dobara upload karke jacket lagayein.'); return; }
  const total = blob.size;
  driveBusy.add(rec.id); drivePending.set(rec.id, { rec, say }); busyStart();
  try {
    let url = rec.drive && rec.drive.uploadUrl;
    let ask = !!(auto || url);
    if (!url) {
      say('Google se jud rahe hain…');
      const parent = await folderId();
      const r = await gfetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink', {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(total) },
        body: JSON.stringify({ name: rec.name, parents: [parent] }),
      });
      url = r.headers.get('Location');
      if (!r.ok || !url) throw new Error('Upload shuru nahi hua (' + r.status + ')');
      rec.drive = { uploadUrl: url }; DB.put('videos', rec).catch(() => {});
    }
    let fails = 0;
    while (true) {
      const start = ask ? await uploadedSoFar(url, total) : 0;
      ask = true;
      if (start === null) {
        if (document.visibilityState !== 'visible') { await whenVisible(); continue; }
        if (++fails > 8) throw new Error('Network bahut kamzor hai');
        say(`Network ruka, phir se koshish… (${fails})`); await sleep(Math.min(20000, 1000 * 2 ** fails)); continue;
      }
      if (start === -404) { rec.drive = null; DB.put('videos', rec).catch(() => {}); throw new Error('Upload ki muddat khatam, dobara dabayein'); }
      if (start >= total) {
        const r = await fetch(url, { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } });
        if (r.ok) return driveDone(rec, await r.json(), say);
        throw new Error('Upload poora nahi hua (' + r.status + ')');
      }
      const tA = performance.now(), from = Math.max(0, start);
      let lastShow = 0;
      const r = await putRest(url, blob, from, total, sent => {
        const now = performance.now(); if (now - lastShow < 400) return; lastShow = now;
        const mbps = (sent - from) / 1048576 / ((now - tA) / 1000);
        const left = mbps > 0 ? (total - sent) / 1048576 / mbps : 0;
        say(`Drive par ja raha hai ${Math.round(sent / total * 100)}% · ${mbps.toFixed(1)} MB/s${left > 2 ? ' · ~' + fmtTime(left) : ''}`);
      });
      if (r && (r.status === 200 || r.status === 201)) { drivePending.delete(rec.id); return driveDone(rec, JSON.parse(r.text), say); }
      if (r && r.status === 404) { rec.drive = null; DB.put('videos', rec).catch(() => {}); throw new Error('Upload ki muddat khatam, dobara dabayein'); }
      if (r && r.status === 308) { fails = 0; continue; }
      // Broken off. In the background the phone stops it: wait for the app to be open again, then carry on.
      if (document.visibilityState !== 'visible') { say('App minimise hai, upload ruka. App kholte hi wahi se aage badhega.'); await whenVisible(); fails = 0; continue; }
      fails++;
      if (fails > 8) throw new Error('Network bahut kamzor hai');
      say(`Network ruka, phir se koshish… (${fails})`);
      await sleep(Math.min(20000, 1000 * 2 ** fails));
    }
  } catch (e) {
    say('Google Drive mein save karein');
    showNote('Drive save ruk gaya: ' + e.message + '. Dobara dabane par wahi se aage badhega.');
    if (/muddat/.test(e.message)) drivePending.delete(rec.id);
  } finally { driveBusy.delete(rec.id); busyEnd(); }
}
async function uploadedSoFar(url, total) {
  try {
    const r = await fetch(url, { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } });
    if (r.status === 308) { const rg = r.headers.get('Range'); return rg ? +rg.split('-')[1] + 1 : 0; }
    if (r.ok) return total;
    if (r.status === 404) return -404;
  } catch {}
  return null;
}
function driveDone(rec, j, say) {
  drivePending.delete(rec.id);
  rec.drive = { id: j.id, link: j.webViewLink || `https://drive.google.com/file/d/${j.id}/view` };
  removeOpfs(rec.opfs); rec.blob = null; rec.opfs = null; rec.cleared = true;
  DB.put('videos', rec).catch(() => {});
  say('Drive mein save ho gaya ✓');
  showNote(`Drive ke "${CONFIG.driveFolderName}" folder mein save ho gaya, aur phone se app ki copy hata di gayi. <a href="${rec.drive.link}" target="_blank" rel="noopener">Drive mein kholein</a>`, true);
  renderVids();
}

// ---------- My videos ----------
async function refreshCount() { const v = await DB.all('videos'); $('vidCount').textContent = v.length; return v; }
async function renderVids() {
  const v = (await DB.all('videos')).sort((a, b) => b.date - a.date);
  $('vids').innerHTML = v.length ? v.map(x => `<div class="vid"><div style="flex:1"><b>${x.name.replace(/[&<>"']/g, '')}${x.drive && x.drive.link ? '<span class="tag">Drive ✓</span>' : ''}</b><small>${x.blob || x.opfs ? fmtMB(x.size) + ' app mein · ' : ''} ${new Date(x.date).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</small><div class="mini">${x.blob || x.opfs ? `<button type="button" data-a="save" data-id="${x.id}">Save</button>${canShareFile(new File([''], 'a.mp4', { type: 'video/mp4' })) ? `<button type="button" data-a="share" data-id="${x.id}">Share</button>` : ''}<button type="button" data-a="drive" data-id="${x.id}">Drive</button>` : (x.drive && x.drive.link ? `<a href="${x.drive.link}" target="_blank" rel="noopener" style="font-size:13px;padding:7px 0">Drive mein kholein</a>` : '<small>Phone mein save ho chuka</small>')}<button type="button" data-a="del" data-id="${x.id}">Hatayein</button></div></div></div>`).join('') : '<p class="small">Abhi koi video nahi.</p>';
  $('vidCount').textContent = v.length;
}
$('vids').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  const rec = (await DB.all('videos')).find(x => x.id === b.dataset.id); if (!rec) return;
  if (b.dataset.a === 'save') { const bl = await getBlob(rec); if (bl && await saveBlob(bl, rec.name)) dropCopy(rec); }
  if (b.dataset.a === 'share') { const bl = await getBlob(rec); if (bl) shareBlob(bl, rec.name); }
  if (b.dataset.a === 'drive') { $('vidsDlg').close(); S.lastVid = rec; $('done').classList.remove('hide'); driveSave(rec, t => { $('drive').textContent = t; }); }
  if (b.dataset.a === 'del') { await removeOpfs(rec.opfs); await DB.del('videos', rec.id).catch(() => {}); renderVids(); }
};
$('openVids').onclick = async () => { await renderVids(); $('vidsDlg').showModal(); };
$('closeVids').onclick = () => $('vidsDlg').close();
$('freeSpace').onclick = async () => {
  const v = await DB.all('videos'); let freed = 0;
  for (const x of v) if (x.blob || x.opfs) { freed += x.size; await removeOpfs(x.opfs); x.blob = null; x.opfs = null; x.cleared = true; await DB.put('videos', x).catch(() => {}); }
  try { for await (const n of (await getDir()).keys()) if (n.startsWith('bj-') && !v.some(x => x.opfs === n)) await removeOpfs(n); } catch {}
  renderVids(); $('freeNote').textContent = freed ? fmtMB(freed) + ' jagah khaali ho gayi.' : 'App mein koi video copy nahi bachi thi.';
};

// ---------- start ----------
(async () => {
  const [fr, pk] = await Promise.all([DB.all('frames'), DB.all('packs')]);
  try {
    const list = await (await fetch('frames.json')).json();
    for (const b of list) {
      if (fr.some(f => f.lang === b.lang && f.orient === b.orient)) continue;
      const blob = await (await fetch(b.file)).blob();
      fr.push({ id: 'builtin-' + b.lang + b.orient, lang: b.lang, orient: b.orient, blob, builtin: true });
    }
  } catch {}
  for (const f of fr) { const img = await imgFrom(f.blob).catch(() => null); if (img) S.frames.push({ ...f, img }); }
  try {
    const list = await (await fetch('packets.json')).json();
    for (const b of list) {
      const blob = await (await fetch(b.file)).blob();
      pk.push({ id: 'builtin-' + b.name, name: b.name, crop: b.crop || '', blob, builtin: true });
    }
  } catch {}
  for (const p of pk) { const img = await imgFrom(p.blob).catch(() => null); if (img) S.packs.push({ ...p, img, url: img.src }); }
  if (S.packs[0]) S.pack = S.packs[0].id;
  renderLangs(); renderPacks(); preview(); refreshCount();
  if (inClaude || !CONFIG.googleClientId) $('autoDriveRow').classList.add('hide');
  else { try { $('autoDrive').checked = localStorage.getItem('bj-autodrive') === '1'; } catch {} setTimeout(() => loadGis().catch(() => {}), 800); }
  $('autoDrive').onchange = e => { try { localStorage.setItem('bj-autodrive', e.target.checked ? '1' : '0'); } catch {} };
  setTimeout(loadEngine, 300);
  try {
    if (!inClaude && CONFIG.googleClientId) for (const v of await DB.all('videos')) {
      if (v.drive && v.drive.uploadUrl && !v.drive.link && (v.blob || v.opfs)) drivePending.set(v.id, { rec: v, say: t => { $('vidCount').title = t; alertBox(t); } });
    }
    if (drivePending.size) setTimeout(resumeDrive, 1500);
  } catch {}
  // A video shared from WhatsApp, VN, Gallery etc. (Android, after "Install app")
  if (new URLSearchParams(location.search).has('shared') && 'caches' in window) {
    try {
      const c = await caches.open('bj-share'), files = [];
      for (const req of await c.keys()) {
        const r = await c.match(req); if (!r) continue;
        const name = decodeURIComponent(r.headers.get('x-name') || 'Shared video.mp4');
        const blob = await r.blob();
        files.push({ i: +(r.headers.get('x-i') || 0), f: new File([blob], name, { type: blob.type || 'video/mp4' }) });
      }
      if (files.length) takeVideos(files.sort((a, b) => a.i - b.i).map(x => x.f));
    } catch {}
    history.replaceState(null, '', location.pathname);
  } else if ('caches' in window) caches.delete('bj-share').catch(() => {});
  // remove leftovers of any run that was interrupted
  try { const v = await DB.all('videos'); for await (const n of (await getDir()).keys()) if (n.startsWith('bj-') && !v.some(x => x.opfs === n)) await removeOpfs(n); } catch {}
  if ('serviceWorker' in navigator && !inClaude) {
    // pick up a new version of the app by itself, when nothing is in progress
    const had = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded && !busyCount && !S.file) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
}
