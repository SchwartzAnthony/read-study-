/* Built-in voice for Vorleser: Piper "Thorsten" (German) run on the device with ONNX Runtime Web. */
importScripts('piper_phonemize.js', 'ort.wasm.min.js');
const PHON = { 'piper_phonemize.wasm': 635212, 'phon-data.bin': 18077249 }, ORT_WASM = 14848852, CH = 20000000;
const VOICES = { thorsten: { size: 63149190, chunk: 21049730, n: 3, rate: 22050 }, thq: { size: 113847300, chunk: 20000000, n: 6, rate: 22050 } };
const ST = { dp: 3700147, te: 36416150, ve: 78400833, vo: 25991073, uidx: 262144, voice: 517168 };
const ST_LANGS = ' ar bg cs da de el en es et fi fr hi hr hu id it ja ko lt lv nl pl pt ro ru sk sl sv tr uk vi ';
let sess = null, voice = null, phon = null, phonOut = null, floor = 0, busy = false, loaded = 0, total = 0, ortUp = false, st = null;
const queue = [];
let THREADS = 1;
async function pullOnce(name, out, at) {
  const ac = new AbortController(); let timer = 0;
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => ac.abort(), 25000); };
  arm();
  try {
    const r = await fetch(name, { signal: ac.signal }); if (!r.ok) throw new Error('load ' + name + ' ' + r.status);
    let o = at || 0;
    const tick = n => { loaded += n; self.postMessage({ type: 'progress', loaded, total }); arm(); };
    if (r.body && r.body.getReader) { const rd = r.body.getReader(); for (;;) { const x = await rd.read(); if (x.done) break; out.set(x.value, o); o += x.value.length; tick(x.value.length); } }
    else { const b = new Uint8Array(await r.arrayBuffer()); out.set(b, o); tick(b.length); }
    return out;
  } finally { clearTimeout(timer); }
}
async function pull(name, out, at) {
  const before = loaded; let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await pullOnce(name, out, at); }
    catch (e) { last = e; loaded = before; self.postMessage({ type: 'progress', loaded, total, retry: attempt + 1 }); await new Promise(r => setTimeout(r, 1500)); }
  }
  throw new Error('stalled ' + (last && last.message || last));
}
async function pullParts(base, size) { const out = new Uint8Array(size); for (let i = 0; i * CH < size; i++) await pull(base + '.' + i + '.bin', out, i * CH); return out; }
async function ensureOrt() {
  if (ortUp) return;
  const ow = await pull('ort-wasm-simd-threaded.wasm', new Uint8Array(ORT_WASM));
  ort.env.wasm.numThreads = THREADS; ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = new URL('./', self.location.href).href; ort.env.wasm.wasmBinary = ow.buffer;
  ortUp = true;
}
async function dropAll() {
  if (sess) { const o = sess; sess = null; voice = null; try { await o.release(); } catch (e) {} }
  if (st) { const o = st; st = null; for (const k of ['dp', 'te', 've', 'vo']) { try { await o[k].release(); } catch (e) {} } }
}
async function ensure(name) {
  try {
    if (name === 'st') {
      if (st) return;
      loaded = 0; total = ST.dp + ST.te + ST.ve + ST.vo + ST.uidx + ST.voice + (ortUp ? 0 : ORT_WASM);
      await ensureOrt(); await dropAll();
      const o = {};
      o.idx = new Int32Array((await pull('st-uidx.bin', new Uint8Array(ST.uidx))).buffer);
      o.vf = new Float32Array((await pull('st-voice.bin', new Uint8Array(ST.voice))).buffer, 48);
      for (const k of ['dp', 'te', 'vo', 've']) { let m = await pullParts('st-' + k, ST[k]); if (k === 've') self.postMessage({ type: 'progress', loaded: total, total, stage: 'start' }); o[k] = await ort.InferenceSession.create(m, { executionProviders: ['wasm'] }); m = null; }
      st = o; self.postMessage({ type: 'loaded' }); return;
    }
    if (voice === name && sess) return;
    const v = VOICES[name]; if (!v) throw new Error('unknown voice');
    loaded = 0; total = (v.buf ? 0 : v.size) + (ortUp ? 0 : ORT_WASM) + (phon ? 0 : PHON['piper_phonemize.wasm'] + PHON['phon-data.bin']);
    if (!phon) {
      const pw = await pull('piper_phonemize.wasm', new Uint8Array(PHON['piper_phonemize.wasm'])), pd = await pull('phon-data.bin', new Uint8Array(PHON['phon-data.bin']));
      phon = await createPiperPhonemize({ print: s => { try { phonOut = JSON.parse(s); } catch (e) {} }, printErr: () => {}, wasmBinary: pw, getPreloadedPackage: () => pd.buffer, noInitialRun: true, noExitRuntime: true });
    }
    await ensureOrt(); await dropAll();
    let model = v.buf || new Uint8Array(v.size);
    if (!v.buf) for (let i = 0; i < v.n; i++) await pull(name + '.' + i + '.bin', model, i * v.chunk);
    self.postMessage({ type: 'progress', loaded: total, total, stage: 'start' });
    sess = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    model = null; voice = name;
    self.postMessage({ type: 'loaded' });
  } catch (e) { throw new Error('load ' + (e && e.message || e)); }
}
function wavOf(parts, n, RATE) {
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44; for (const a of parts) for (let i = 0; i < a.length; i++, o += 2) v.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(a[i] * 32767))), true);
  return buf;
}
function randn(n) { const a = new Float32Array(n); for (let i = 0; i < n; i += 2) { const u = 1 - Math.random(), v = Math.random(), r = Math.sqrt(-2 * Math.log(u)); a[i] = r * Math.cos(6.283185307 * v); if (i + 1 < n) a[i + 1] = r * Math.sin(6.283185307 * v); } return a; }
function stPrep(text, lang) {
  text = text.normalize('NFKD').replace(/[\u{1f300}-\u{1faff}\u2600-\u27bf\u{1f1e6}-\u{1f1ff}]/gu, '').replace(/[\u2013\u2011\u2014]/g, '-').replace(/[\u201c\u201d\u201e\u00ab\u00bb]/g, '"').replace(/[\u2018\u2019\u201a\u00b4`]/g, "'")
    .replace(/[\[\]|\/#\u2192\u2190_\u00af]/g, ' ').replace(/[\u2665\u2606\u2661\u00a9\\]/g, '').replace(/ ([,.!?;:'])/g, '$1').replace(/(["'`])\1+/g, '$1').replace(/\s+/g, ' ').trim();
  if (!/[.!?;:,'")\]}\u2026]$/.test(text)) text += '.';
  return '<' + lang + '>' + text + '</' + lang + '>';
}
async function synthSt(text, job) {
  const SR = 44100, CHUNK = 3072, LD = 144, TTL = 12800, DP = 128, sid = Math.max(0, Math.min(9, job.sid | 0)), steps = job.steps || 5;
  const lang = ST_LANGS.includes(' ' + job.lang + ' ') ? job.lang : 'na';
  const ttl = new ort.Tensor('float32', st.vf.slice(sid * TTL, (sid + 1) * TTL), [1, 50, 256]), sdp = new ort.Tensor('float32', st.vf.slice(10 * TTL + sid * DP, 10 * TTL + (sid + 1) * DP), [1, 8, 16]);
  const parts = []; let n = 0;
  for (const piece of pieces(text, 260)) {
    const ids = []; for (const ch of stPrep(piece, lang)) { const c = ch.codePointAt(0), id = c < 65536 ? st.idx[c] : -1; if (id >= 0) ids.push(id); }
    if (ids.length < 12) continue;
    const L0 = ids.length, text_ids = new ort.Tensor('int64', BigInt64Array.from(ids, x => BigInt(x)), [1, L0]), text_mask = new ort.Tensor('float32', new Float32Array(L0).fill(1), [1, 1, L0]);
    const dur = (await st.dp.run({ text_ids, style_dp: sdp, text_mask })).duration.data[0] / 1.05;
    const emb = (await st.te.run({ text_ids, style_ttl: ttl, text_mask })).text_emb;
    const L = Math.max(1, Math.floor((dur * SR + CHUNK - 1) / CHUNK));
    let xt = new ort.Tensor('float32', randn(LD * L), [1, LD, L]); const latent_mask = new ort.Tensor('float32', new Float32Array(L).fill(1), [1, 1, L]);
    for (let k = 0; k < steps; k++) xt = (await st.ve.run({ noisy_latent: xt, text_emb: emb, style_ttl: ttl, text_mask, latent_mask, current_step: new ort.Tensor('float32', Float32Array.from([k]), [1]), total_step: new ort.Tensor('float32', Float32Array.from([steps]), [1]) })).denoised_latent;
    const wav = (await st.vo.run({ latent: xt })).wav_tts.data, keep = Math.min(wav.length, Math.floor(dur * SR));
    parts.push(wav.subarray(0, keep)); n += keep;
    const gap = new Float32Array(SR * 0.12 | 0); parts.push(gap); n += gap.length;
  }
  if (!n) { parts.push(new Float32Array(SR / 5)); n = SR / 5; }
  return wavOf(parts, n, SR);
}
function pieces(text, max) {
  max = max || 320; const out = []; let t = text.trim();
  while (t.length > max) {
    let cut = Math.max(t.lastIndexOf(', ', max - 20), t.lastIndexOf('; ', max - 20), t.lastIndexOf(': ', max - 20)); if (cut < 80) cut = t.lastIndexOf(' ', max - 20); if (cut < 80) cut = max - 20;
    out.push(t.slice(0, cut + 1)); t = t.slice(cut + 1).trim();
  }
  if (t) out.push(t); return out;
}
async function synth(text, job) {
  const V = VOICES[voice], RATE = V.rate;
  const parts = []; let n = 0;
  for (const piece of pieces(text)) {
    phonOut = null;
    try { phon.callMain(['-l', V.lang || 'de', '--input', JSON.stringify([{ text: piece }]), '--espeak_data', '/espeak-ng-data']); } catch (e) {}
    let ids = phonOut && phonOut.phoneme_ids; if (!ids || ids.length < 4) continue;
    if (V.max) { const keep = []; for (let i = 0; i < ids.length; i++) { if (ids[i] > V.max) { if (ids[i + 1] === 0) i++; continue; } keep.push(ids[i]); } ids = keep; }
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, x => BigInt(x)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([job.ns || 0.667, 1, job.nw || 0.8]), [3])
    };
    if (V.sid) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(job.sid || 0)]), [1]);
    const res = await sess.run(feeds);
    const a = res.output.data; parts.push(a); n += a.length;
  }
  if (!n) { parts.push(new Float32Array(RATE / 5)); n = RATE / 5; }
  return wavOf(parts, n, RATE);
}
async function drain() {
  if (busy) return; busy = true;
  while (queue.length) {
    const job = queue.shift();
    if (job.seq < floor) { self.postMessage({ type: 'skip', seq: job.seq }); continue; }
    try { await ensure(job.voice); if (job.seq < floor) { self.postMessage({ type: 'skip', seq: job.seq }); continue; } const wav = job.voice === 'st' ? await synthSt(job.text, job) : await synth(job.text, job); self.postMessage({ type: 'audio', seq: job.seq, wav }, [wav]); }
    catch (e) { self.postMessage({ type: 'error', seq: job.seq, message: String(e && e.message || e) }); }
    await new Promise(r => setTimeout(r, 0));
  }
  busy = false;
}
self.onmessage = e => {
  const m = e.data;
  if (m.type === 'flush') floor = m.floor;
  else if (m.type === 'config') THREADS = m.threads || 1;
  else if (m.type === 'custom') { VOICES[m.id] = { size: m.model.byteLength, rate: m.cfg.rate || 22050, max: m.cfg.max || 0, lang: m.cfg.lang || 'de', sid: !!m.cfg.multi, buf: new Uint8Array(m.model) }; if (voice === m.id && sess) { const o = sess; sess = null; voice = null; o.release().catch(() => {}); } }
  else if (m.type === 'synth') { queue.push(m); drain(); }
};
