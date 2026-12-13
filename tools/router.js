
'use strict';
const SEP = '␟', STORE = 'midirouter.v2', PSTORE = 'midirouter.prof.v1', OSTORE = 'midirouter.opts.v1';
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const COLORS = ['#5ef0b8','#ffb547','#6cc4ff','#c6f25a','#ff9466','#5fe3e3','#f2d35a','#9fe08a'];
const PL = 'Player MIDI', SXL = 'Envio SysEx';
const VIRTUAL = { [PL]:{ color:'#ff8fcf', icon:'▶' }, [SXL]:{ color:'#b69cff', icon:'⧉' } };
const LA = 150;                 // antecipação do agendador (ms)
const BYTE_MS = 0.32;           // 1 byte MIDI = 10 bits a 31.250 bps
const S = { access:null, sysex:false, active:false, routes:{}, prof:{} };
const label = new Map();
const inColor = new Map();
const inLeds = new Map(), outLeds = new Map(), wireEls = new Map();
const held = new Map();         // conexão -> Set(canal*128+nota) tocando na saída

/* ---------- perfis de envio por teclado ---------- */
const PROFILES = {
  gen:  { name:'Genérico', short:'', gap:0, rate:100,
          tip:'Sem pausa extra: as mensagens saem na velocidade normal do MIDI. Bom para aparelhos modernos.' },
  d50:  { name:'Roland D-50 / D-550', short:'D-50', gap:40, rate:100,
          tip:'A Roland pede pelo menos 20 ms entre pacotes no envio sem handshake; aqui são 40 ms de margem. No D-50, ligue a recepção de Exclusive e desligue o Memory Protect antes de enviar.' },
  jv:   { name:'Roland linha JV / XP', short:'JV', gap:30, rate:100,
          tip:'Vale para JV-80, JV-880, JV-90, JV-1000, JV-1010, JV-1080, JV-2080 e XP. A Roland pede cerca de 20 ms entre pacotes DT1; aqui são 30 ms. Deixe Receive Exclusive (System) ligado.' },
  mq:   { name:'Waldorf microQ', short:'microQ', gap:60, rate:100,
          tip:'Valor inicial conservador: a Waldorf não publica um intervalo. Para a atualização de firmware em .mid, use o Player: ele segue o tempo do arquivo e espera cada envio terminar.' },
  k3:   { name:'Kawai K3 / K3M', short:'K3', gap:120, rate:50,
          tip:'Aparelho de 1986 com pouca memória de recepção: começa devagar (50% e 120 ms). Ligue a recepção de SysEx e desligue a proteção de memória.' },
  an1x: { name:'Yamaha AN1x', short:'AN1x', gap:100, rate:100,
          tip:'Valor inicial conservador. O Device Number do AN1x precisa bater com o do arquivo (ou estar em All).' },
  ion:  { name:'Alesis Ion', short:'Ion', gap:100, rate:100,
          tip:'Valor inicial conservador. Se o Ion acusar erro ou perder programas, aumente a pausa.' },
};
const GUESS = [[/d-?5?50\b/i,'d50'],[/\b(jv|xp)[- ]?\d/i,'jv'],[/micro ?q|\bmq\b/i,'mq'],[/\bk3m?\b/i,'k3'],[/an-?1x/i,'an1x'],[/\bion\b/i,'ion']];
function prof(OL){
  let p = S.prof[OL];
  if (!p) {
    const g = GUESS.find(([re]) => re.test(OL));
    const id = g ? g[1] : 'gen';
    p = { p:id, gap:PROFILES[id].gap, rate:PROFILES[id].rate };
    if (g) { S.prof[OL] = p; saveProf(); }
  }
  return p;
}
function saveProf(){ try { localStorage.setItem(PSTORE, JSON.stringify(S.prof)); } catch {} }

/* ---------- persistência ---------- */
const DEFBLK = () => ({ clk:false, sx:false, at:false, pc:false, pb:false });
const newRoute = () => ({ ch:0, tr:0, blk:DEFBLK() });
try {
  let r = JSON.parse(localStorage.getItem(STORE));
  if (!r) {
    const old = JSON.parse(localStorage.getItem('midirouter.v1')) || {};
    r = {};
    for (const [k, v] of Object.entries(old)) if (v && v.on) r[k] = { ch:v.ch||0, tr:v.tr||0, blk:{ ...DEFBLK(), ...(v.blk||{}) } };
  }
  S.routes = r || {};
} catch { S.routes = {}; }
try { S.prof = JSON.parse(localStorage.getItem(PSTORE)) || {}; } catch { S.prof = {}; }
function save(){ try { localStorage.setItem(STORE, JSON.stringify(S.routes)); } catch {} }

/* ---------- portas ---------- */
const connected = kind => S.access ? [...S.access[kind].values()].filter(p => p.state === 'connected') : [];
function buildLabels(){
  label.clear();
  for (const kind of ['inputs','outputs']) {
    const n = {};
    for (const p of S.access[kind].values()) {
      const base = (p.name || 'Sem nome').trim();
      n[base] = (n[base] || 0) + 1;
      label.set(p.id, n[base] > 1 ? `${base} #${n[base]}` : base);
    }
  }
}
const outByLabel = L => connected('outputs').find(o => label.get(o.id) === L);
const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
const key = (i, o) => i + SEP + o;
const split = k => k.split(SEP);
const targets = src => Object.keys(S.routes).map(split).filter(([i, o]) => i === src && outByLabel(o)).map(([, o]) => o);

/* ---------- fila por saída: mantém a ordem e espaça o SysEx ---------- */
const Q = new Map();
const q = OL => { let x = Q.get(OL); if (!x) Q.set(OL, x = { busy:0 }); return x; };
let sendErrors = 0;
function qSend(out, OL, m, ts){
  const now = performance.now(), x = q(OL), p = prof(OL);
  let t = Math.max(ts ?? now, now);
  if (x.busy > t) t = x.busy;                      // nada passa à frente de um SysEx em andamento
  const wire = m.length * BYTE_MS;
  if (m[0] === 0xF0) x.busy = t + wire * 100 / p.rate + p.gap;
  else if (x.busy > now) x.busy = t + wire;
  try { if (t - now < 1) out.send(m); else out.send(m, t); return true; }
  catch (e) { sendErrors++; lastSendError = e && e.message || String(e); return false; }
}
let lastSendError = '';
function maxBusy(src){ let b = 0; for (const o of targets(src)) b = Math.max(b, q(o).busy); return b; }

/* ---------- roteamento ---------- */
function heldSet(k){ let s = held.get(k); if (!s) held.set(k, s = new Set()); return s; }
function sendOffs(k, notes){
  const OL = split(k)[1], out = outByLabel(OL); if (!out || !notes.length) return;
  const chs = new Set();
  for (const v of notes) { chs.add(v >> 7); qSend(out, OL, new Uint8Array([0x80 | (v >> 7), v & 127, 0])); }
  for (const ch of chs) qSend(out, OL, new Uint8Array([0xB0 | ch, 64, 0]));
}
function releaseHeld(k){ const s = held.get(k); if (!s || !s.size) return; const a = [...s]; s.clear(); sendOffs(k, a); }
// solta, depois da janela de antecipação, as notas de uma fonte que já estavam agendadas
function releaseSrcLater(src){
  const snap = [];
  for (const [k, s] of held) if (split(k)[0] === src && s.size) { snap.push([k, [...s]]); s.clear(); }
  if (snap.length) setTimeout(() => snap.forEach(([k, a]) => sendOffs(k, a)), LA + 40);
}
function transform(d, r, k){
  const st = d[0];
  if (st >= 0xF8) return (r.blk.clk && st !== 0xFE) ? null : d;
  if (st === 0xF0 || st === 0xF7) return r.blk.sx ? null : d;
  if (st > 0xF0) return (r.blk.clk && (st === 0xF2 || st === 0xF3)) ? null : d;
  const t = st & 0xF0; let ch = st & 0x0F;
  if (r.blk.at && (t === 0xA0 || t === 0xD0)) return null;
  if (r.blk.pc && t === 0xC0) return null;
  if (r.blk.pb && t === 0xE0) return null;
  if (r.ch) ch = r.ch - 1;
  if (!r.ch && !r.tr && t !== 0x80 && t !== 0x90) return d;
  const m = Uint8Array.from(d); m[0] = t | ch;
  if (t === 0x80 || t === 0x90 || t === 0xA0) {
    if (r.tr) { const n = d[1] + r.tr; if (n < 0 || n > 127) return null; m[1] = n; }
    if (t === 0x90 && d[2] > 0) heldSet(k).add(ch * 128 + m[1]);
    else if (t !== 0xA0) heldSet(k).delete(ch * 128 + m[1]);
  }
  return m;
}
function dispatch(L, d, ts){
  if (!S.access) return 0;
  const rt = d[0] === 0xF8 || d[0] === 0xFE;
  let n = 0;
  for (const out of S.access.outputs.values()) {
    if (out.state !== 'connected') continue;
    const OL = label.get(out.id), k = key(L, OL), r = S.routes[k];
    if (!r) continue;
    const m = transform(d, r, k);
    if (!m) continue;
    if (qSend(out, OL, m, ts)) {
      n++;
      if (!rt) { flash(outLeds.get(OL)); flash(wireEls.get(k), 'hot', 90); }
    }
  }
  return n;
}
function onMsg(inp, e){
  if (!S.active) return;
  const d = e.data, st = d[0], rt = st === 0xF8 || st === 0xFE;
  const L = label.get(inp.id);
  if (st === 0xF8) clockTick(e.timeStamp);
  if (!rt) flash(inLeds.get(L));
  const n = dispatch(L, d);
  if (!rt) monitor(L, d, n);
}
function attach(){
  for (const i of S.access.inputs.values()) i.onmidimessage = S.active ? (e => onMsg(i, e)) : null;
}

/* ---------- interface do painel ---------- */
function flash(el, cls = 'on', ms = 70){
  if (!el) return;
  el.classList.add(cls); clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove(cls), ms);
}
function tagText(r){
  const p = [];
  if (r.ch) p.push('CH' + r.ch);
  if (r.tr) p.push((r.tr > 0 ? '+' : '') + r.tr);
  if (Object.values(r.blk).some(Boolean)) p.push('⊘');
  return p.join(' ');
}
let sel = null;
function makePort(side, L, color){
  const v = VIRTUAL[L] && side === 'in';
  const p = document.createElement('div');
  p.className = 'port' + (v ? ' virt' : ''); p.dataset.side = side; p.dataset.label = L; p.title = L;
  if (color) p.style.setProperty('--c', color);
  const led = document.createElement('span'); led.className = 'led';
  const name = document.createElement('span'); name.className = 'name'; name.textContent = L;
  const cnt = document.createElement('span'); cnt.className = 'cnt';
  const jack = document.createElement('span'); jack.className = 'jack';
  if (side === 'in') {
    if (v) { const ic = document.createElement('span'); ic.className = 'vic'; ic.textContent = VIRTUAL[L].icon; p.append(ic, name, cnt, jack); }
    else p.append(led, name, cnt, jack);
  } else {
    const pb = document.createElement('button'); pb.className = 'prof'; pb.type = 'button';
    p.append(jack, cnt, name, pb, led);
  }
  (side === 'in' ? inLeds : outLeds).set(L, led);
  return p;
}
function paintProf(p){
  const L = p.dataset.label, b = p.querySelector('.prof'); if (!b) return;
  const pr = prof(L), def = PROFILES[pr.p] || PROFILES.gen;
  const custom = pr.gap !== def.gap || pr.rate !== def.rate;
  b.textContent = (def.short || 'perfil') + (custom ? '*' : '');
  b.classList.toggle('set', pr.p !== 'gen' || custom);
  b.title = `Perfil de envio: ${def.name} · pausa ${pr.gap} ms · velocidade ${pr.rate}%`;
}
function render(){
  closePop(); closeProf();
  const ins = connected('inputs'), outs = connected('outputs');
  const insEl = $('ins'), outsEl = $('outs');
  insEl.textContent = ''; outsEl.textContent = '';
  inLeds.clear(); outLeds.clear(); inColor.clear();
  ins.forEach((p, i) => inColor.set(label.get(p.id), COLORS[i % COLORS.length]));
  for (const v in VIRTUAL) inColor.set(v, VIRTUAL[v].color);
  if (!ins.length) insEl.insertAdjacentHTML('beforeend', '<div class="empty">Nenhum controlador MIDI.<br>Conecte o teclado.</div>');
  for (const p of ins) { const L = label.get(p.id); insEl.append(makePort('in', L, inColor.get(L))); }
  if (S.access) {
    insEl.insertAdjacentHTML('beforeend', '<div class="vsep">INTERNOS</div>');
    for (const v in VIRTUAL) insEl.append(makePort('in', v, VIRTUAL[v].color));
  }
  if (!outs.length) outsEl.innerHTML = '<div class="empty">Nenhuma saída MIDI.<br>Ligue os aparelhos.</div>';
  for (const p of outs) { const el = makePort('out', label.get(p.id)); outsEl.append(el); paintProf(el); }
  if (sel && !portEl(sel.side, sel.label)) sel = null;
  if (sel) portEl(sel.side, sel.label).classList.add('sel');
  drawWires();
}
const portEl = (side, L) => [...document.querySelectorAll(`.col.${side} .port`)].find(p => p.dataset.label === L);
function jackPos(el){
  const b = $('board').getBoundingClientRect(), j = el.querySelector('.jack').getBoundingClientRect();
  return { x: j.left + j.width / 2 - b.left, y: j.top + j.height / 2 - b.top };
}
function curve(a, b){
  const dx = Math.max(50, Math.abs(b.x - a.x) * .5);
  return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
}
function svg(tag, attrs){ const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

function drawWires(){
  const W = $('wires'), T = $('labels');
  W.textContent = ''; T.textContent = ''; wireEls.clear();
  const ins = new Map([...document.querySelectorAll('.col.in .port')].map(p => [p.dataset.label, p]));
  const outs = new Map([...document.querySelectorAll('.col.out .port')].map(p => [p.dataset.label, p]));
  const cIn = {}, cOut = {};
  let n = 0;
  for (const [k, r] of Object.entries(S.routes)) {
    const [iL, oL] = split(k), pi = ins.get(iL), po = outs.get(oL);
    if (!pi || !po) continue;
    n++; cIn[iL] = (cIn[iL] || 0) + 1; cOut[oL] = (cOut[oL] || 0) + 1;
    const a = jackPos(pi), b = jackPos(po), d = curve(a, b), c = inColor.get(iL);
    const loop = !VIRTUAL[iL] && norm(iL) === norm(oL);
    const g = svg('g', {}); g.style.setProperty('--c', c);
    const hit = svg('path', { d, class:'hit' });
    const w = svg('path', { d, class:'w' + (loop ? ' loop' : '') + (popKey === k ? ' sel' : '') });
    hit.addEventListener('click', e => openPop(k, e.clientX, e.clientY));
    g.append(hit, w); W.append(g); wireEls.set(k, w);
    const t = tagText(r) || (loop ? '⟲' : '');
    if (t) {
      const tag = document.createElement('div'); tag.className = 'tag'; tag.textContent = t;
      tag.style.setProperty('--c', c);
      tag.style.left = (a.x + b.x) / 2 + 'px'; tag.style.top = (a.y + b.y) / 2 + 'px';
      if (t === '⟲') tag.title = 'Mesmo aparelho: se ele tiver MIDI Thru/eco ligado, pode criar realimentação.';
      tag.onclick = e => openPop(k, e.clientX, e.clientY);
      T.append(tag);
    }
  }
  for (const [L, p] of ins) { const c = cIn[L] || 0; p.classList.toggle('linked', c > 0); p.querySelector('.cnt').textContent = c || ''; }
  for (const [L, p] of outs) { const c = cOut[L] || 0; p.classList.toggle('linked', c > 0); p.querySelector('.cnt').textContent = c || '';
    const first = Object.keys(S.routes).find(k => split(k)[1] === L && ins.has(split(k)[0]));
    p.style.setProperty('--c', first ? inColor.get(split(first)[0]) : ''); }
  const ni = connected('inputs').length, no = outs.size;
  $('summary').textContent = `${ni} entrada${ni !== 1 ? 's' : ''} · ${no} saída${no !== 1 ? 's' : ''} · ${n} ${n !== 1 ? 'conexões' : 'conexão'}`;
  document.title = n ? `MIDI Router · ${n}` : 'MIDI Router';
  refreshDeck();
}

/* ---------- ligar cabos ---------- */
function connect(iL, oL){
  const k = key(iL, oL);
  if (!S.routes[k]) { S.routes[k] = newRoute(); save(); }
  drawWires();
}
function removeRoute(k){ releaseHeld(k); delete S.routes[k]; save(); closePop(); drawWires(); }
function setSel(s){
  document.querySelectorAll('.port.sel').forEach(p => p.classList.remove('sel'));
  sel = s; if (s) portEl(s.side, s.label)?.classList.add('sel');
}
let drag = null, tmp = null, tgt = null;
$('board').addEventListener('pointerdown', e => {
  if (e.target.closest('.prof')) return;
  const p = e.target.closest('.port'); if (!p || e.button !== 0) return;
  e.preventDefault(); closePop(); closeProf();
  drag = { side:p.dataset.side, label:p.dataset.label, el:p, x0:e.clientX, y0:e.clientY, moved:false };
});
$('board').addEventListener('click', e => {
  const b = e.target.closest('.prof'); if (!b) return;
  const r = b.getBoundingClientRect();
  openProf(b.closest('.port').dataset.label, r.left + r.width / 2, r.bottom);
});
window.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) {
    drag.moved = true; $('board').classList.add('dragging');
    tmp = svg('path', { class:'tmp' }); $('wires').append(tmp);
  }
  if (!drag.moved) return;
  const b = $('board').getBoundingClientRect(), pt = { x:e.clientX - b.left, y:e.clientY - b.top };
  const j = jackPos(drag.el);
  tmp.setAttribute('d', drag.side === 'in' ? curve(j, pt) : curve(pt, j));
  const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.port');
  const ok = t && t.dataset.side !== drag.side ? t : null;
  if (ok !== tgt) { tgt?.classList.remove('target'); tgt = ok; tgt?.classList.add('target'); }
});
window.addEventListener('pointerup', e => {
  if (!drag) return;
  const d = drag; drag = null;
  $('board').classList.remove('dragging'); tmp?.remove(); tmp = null;
  tgt?.classList.remove('target'); tgt = null;
  const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.port');
  if (d.moved) {
    if (t && t.dataset.side !== d.side) d.side === 'in' ? connect(d.label, t.dataset.label) : connect(t.dataset.label, d.label);
    setSel(null);
    return;
  }
  if (sel && sel.side !== d.side) {
    const [iL, oL] = d.side === 'in' ? [d.label, sel.label] : [sel.label, d.label];
    const k = key(iL, oL);
    S.routes[k] ? removeRoute(k) : connect(iL, oL);
    setSel(null);
  } else setSel(sel && sel.label === d.label && sel.side === d.side ? null : { side:d.side, label:d.label });
});
new ResizeObserver(() => drawWires()).observe($('board'));

/* ---------- opções do cabo ---------- */
let popKey = null;
const pop = $('pop');
(() => {
  const s = $('popCh');
  s.add(new Option('Igual à entrada', 0));
  for (let i = 1; i <= 16; i++) s.add(new Option('Canal ' + i, i));
})();
function placePop(el, x, y){
  el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.min(Math.max(10, x - w / 2), innerWidth - w - 10) + 'px';
  el.style.top = (y + 14 + h > innerHeight - 10 ? Math.max(10, y - h - 14) : y + 14) + 'px';
}
function fillPop(){
  const r = S.routes[popKey]; if (!r) return closePop();
  const [a, b] = split(popKey);
  pop.style.setProperty('--c', inColor.get(a) || 'var(--acc)');
  $('popIn').textContent = a; $('popOut').textContent = b;
  $('popCh').value = r.ch;
  $('popTr').textContent = (r.tr > 0 ? '+' : '') + r.tr;
  for (const btn of $('popBlk').children) {
    btn.classList.toggle('on', !!r.blk[btn.dataset.b]);
    if (btn.dataset.b === 'sx') { btn.disabled = !S.sysex; if (!S.sysex) btn.title = 'SysEx não foi permitido pelo navegador'; }
  }
}
function openPop(k, x, y){ setSel(null); closeProf(); popKey = k; fillPop(); placePop(pop, x, y); drawWires(); }
function closePop(){
  if (pop.hidden) return;
  pop.hidden = true; popKey = null;
  wireEls.forEach(w => w.classList.remove('sel'));
}
function editRoute(fn, releases){
  const r = S.routes[popKey]; if (!r) return;
  if (releases) releaseHeld(popKey);
  fn(r); save(); fillPop(); drawWires();
}
$('popCh').onchange = e => editRoute(r => r.ch = +e.target.value, true);
pop.querySelectorAll('.step button').forEach(b => b.onclick = () =>
  editRoute(r => r.tr = Math.max(-48, Math.min(48, r.tr + +b.dataset.d)), true));
$('popBlk').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return;
  editRoute(r => r.blk[b.dataset.b] = !r.blk[b.dataset.b], b.dataset.b === 'pb'); };
$('popReset').onclick = () => editRoute(r => Object.assign(r, newRoute()), true);
$('popDel').onclick = () => removeRoute(popKey);

/* ---------- perfil de envio da saída ---------- */
let profKey = null;
const pfPop = $('pfPop');
for (const [id, p] of Object.entries(PROFILES)) $('pfSel').add(new Option(p.name, id));
function fillProf(){
  const pr = prof(profKey), def = PROFILES[pr.p];
  $('pfOut').textContent = profKey;
  $('pfSel').value = pr.p;
  $('pfGap').textContent = pr.gap + ' ms';
  if (![...$('pfRate').options].some(o => +o.value === pr.rate)) $('pfRate').add(new Option(pr.rate + '%', pr.rate));
  $('pfRate').value = pr.rate;
  $('pfTip').textContent = def.tip + (pr.rate < 100 ? ` A velocidade de ${pr.rate}% não muda o MIDI em si: acrescenta, depois de cada SysEx, a pausa que ele levaria para chegar nessa velocidade.` : '');
  $('pfEst').textContent = SX.msgs.length ? `${SX.name}: ≈ ${fmtSec(estimate(SX.msgs, profKey))}` : '';
}
function openProf(L, x, y){ closePop(); profKey = L; prof(L); fillProf(); placePop(pfPop, x, y); }
function closeProf(){ pfPop.hidden = true; profKey = null; }
function editProf(fn){
  const pr = { ...prof(profKey) }; fn(pr); S.prof[profKey] = pr; saveProf(); fillProf();
  const el = portEl('out', profKey); if (el) paintProf(el);
  refreshDeck();
}
$('pfSel').onchange = e => editProf(p => { const d = PROFILES[e.target.value]; p.p = e.target.value; p.gap = d.gap; p.rate = d.rate; });
pfPop.querySelectorAll('[data-g]').forEach(b => b.onclick = () => editProf(p => p.gap = Math.max(0, Math.min(1000, p.gap + +b.dataset.g))));
$('pfRate').onchange = e => editProf(p => p.rate = +e.target.value);
$('pfReset').onclick = () => editProf(p => { const d = PROFILES[p.p]; p.gap = d.gap; p.rate = d.rate; });

document.addEventListener('pointerdown', e => {
  if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('.hit,.tag')) closePop();
  if (!pfPop.hidden && !pfPop.contains(e.target) && !e.target.closest('.prof')) closeProf();
});
document.addEventListener('keydown', e => {
  const typing = /SELECT|INPUT/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox';
  if (e.key === 'Escape') { closePop(); closeProf(); setSel(null); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && popKey && !typing) removeRoute(popKey);
  if (e.code === 'Space' && !typing && P.ev.length && !e.repeat) { e.preventDefault(); P.playing ? plPause() : plPlay(); }
});

/* ---------- leitura de arquivos ---------- */
function parseSMF(buf){
  let d = new Uint8Array(buf), p = 0;
  const tag = at => String.fromCharCode(d[at], d[at+1], d[at+2], d[at+3]);
  if (tag(0) === 'RIFF') {                                   // .rmi
    let o = 12; while (o + 8 <= d.length && tag(o) !== 'data') o += 8 + (d[o+4] | d[o+5]<<8 | d[o+6]<<16 | d[o+7]<<24);
    if (o + 8 > d.length) throw new Error('arquivo RMI sem dados MIDI');
    d = d.subarray(o + 8);
  }
  if (tag(0) !== 'MThd') throw new Error('não é um arquivo MIDI padrão');
  const u32 = () => { const v = (d[p]<<24 | d[p+1]<<16 | d[p+2]<<8 | d[p+3]) >>> 0; p += 4; return v; };
  const u16 = () => { const v = d[p]<<8 | d[p+1]; p += 2; return v; };
  p = 4; const hl = u32(); const fmt = u16(), ntr = u16(), div = u16(); p = 8 + hl;
  const raw = []; let order = 0, names = [];
  for (let t = 0; t < ntr && p + 8 <= d.length; t++) {
    while (p + 8 <= d.length && tag(p) !== 'MTrk') { p += 4; p += 4 + u32() - 4; }
    if (p + 8 > d.length) break;
    p += 4; const len = u32(), end = Math.min(d.length, p + len);
    let tick = 0, rs = 0, pend = null;
    const vlq = () => { let v = 0, b; do { b = d[p++]; v = (v << 7) | (b & 127); } while (b & 128 && p < end); return v; };
    while (p < end) {
      tick += vlq();
      let st = d[p];
      if (st & 0x80) p++; else st = rs;
      if (st === 0xFF) {
        const ty = d[p++], l = vlq(), data = d.subarray(p, p + l); p += l;
        if (ty === 0x51 && l === 3) raw.push({ tick, tempo:(data[0]<<16 | data[1]<<8 | data[2]), o:order++ });
        else if (ty === 0x2F) raw.push({ tick, eot:true, o:order++ });
        else if (ty === 0x03 && !names[t]) names[t] = new TextDecoder('latin1').decode(data).trim();
      } else if (st === 0xF0 || st === 0xF7) {
        const l = vlq(), data = d.slice(p, p + l); p += l; rs = 0;
        if (st === 0xF0) {
          const m = new Uint8Array(l + 1); m[0] = 0xF0; m.set(data, 1);
          if (data[l - 1] === 0xF7) raw.push({ tick, d:m, sx:true, o:order++ }); else pend = { tick, parts:[m] };
        } else if (pend) {
          pend.parts.push(data);
          if (data[l - 1] === 0xF7) {
            const tot = pend.parts.reduce((a, b) => a + b.length, 0), m = new Uint8Array(tot); let o = 0;
            for (const x of pend.parts) { m.set(x, o); o += x.length; }
            raw.push({ tick:pend.tick, d:m, sx:true, o:order++ }); pend = null;
          }
        } else if (l && (data[0] >= 0xF8 || data[0] === 0xF0)) raw.push({ tick, d:data, sx:data[0] === 0xF0, o:order++ });
      } else if (st >= 0x80 && st < 0xF0) {
        rs = st;
        const n = (st & 0xF0) === 0xC0 || (st & 0xF0) === 0xD0 ? 1 : 2;
        const m = new Uint8Array(n + 1); m[0] = st; for (let i = 1; i <= n; i++) m[i] = d[p++] & 127;
        raw.push({ tick, d:m, o:order++ });
      } else { p = end; }   // byte inválido: abandona a trilha
    }
    p = end;
  }
  raw.sort((a, b) => a.tick - b.tick || a.o - b.o);
  // mapa de andamento -> milissegundos
  let ev = [], tempo = 500000, lt = 0, lms = 0, firstTempo = null, maxMs = 0;
  const smpte = div & 0x8000;
  const msPerTick = smpte ? 1000 / ((256 - (div >> 8)) * (div & 255)) : null;
  for (const r of raw) {
    const ms = smpte ? r.tick * msPerTick : lms + (r.tick - lt) * tempo / 1000 / div;
    if (!smpte) { lms = ms; lt = r.tick; }
    maxMs = Math.max(maxMs, ms);
    if (r.tempo) { tempo = r.tempo; if (firstTempo === null) firstTempo = tempo; continue; }
    if (r.eot) continue;
    ev.push({ ms, d:r.d, sx:!!r.sx });
  }
  return { ev, dur:maxMs, fmt, ntr, bpm: 60000000 / (firstTempo || 500000), names:names.filter(Boolean) };
}
function parseSyx(buf){
  const d = new Uint8Array(buf), out = []; let s = -1;
  for (let i = 0; i < d.length; i++) {
    const b = d[i];
    if (b === 0xF0) s = i;
    else if (b === 0xF7 && s >= 0) { out.push(d.slice(s, i + 1)); s = -1; }
    else if (b & 0x80 && b < 0xF8) s = -1;          // status no meio: mensagem quebrada, descarta
  }
  return out;
}
function detect(msgs){
  const m = msgs.find(x => x.length > 4); if (!m) return '';
  const id = m[1];
  if (id === 0x41) return ({0x14:'Roland D-50 / D-550', 0x46:'Roland JV-80 / 880 / 90 / 1000', 0x6A:'Roland JV-1080 / 2080 / 1010 · XP'})[m[3]] || 'Roland';
  if (id === 0x3E) return m[2] === 0x10 ? 'Waldorf Q / microQ' : 'Waldorf';
  if (id === 0x40) return 'Kawai';
  if (id === 0x43) return 'Yamaha';
  if (id === 0 && m[2] === 0 && m[3] === 0x0E) return 'Alesis';
  if (id === 0x7E || id === 0x7F) return 'Universal (padrão MIDI)';
  return '';
}
const DET2PROF = { 'Roland D-50 / D-550':'d50', 'Roland JV-80 / 880 / 90 / 1000':'jv', 'Roland JV-1080 / 2080 / 1010 · XP':'jv', 'Waldorf Q / microQ':'mq' };
const fmtTime = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtSec = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits:1 }) + ' s';
const fmtN = n => n.toLocaleString('pt-BR');
function estimate(msgs, OL){
  const p = prof(OL); let t = 0;
  for (const m of msgs) t += m.length * BYTE_MS * 100 / p.rate + p.gap;
  return t;
}

/* ---------- player ---------- */
const P = { ev:[], dur:0, name:'', nsx:0, playing:false, waiting:false, pos:0, aPerf:0, aPos:0, idx:0, tempo:1, loop:false, sendSx:true, pre:false, last:0 };
try { Object.assign(P, JSON.parse(localStorage.getItem(OSTORE)) || {}); } catch {}
P.playing = false; P.waiting = false;
const saveOpts = () => { try { localStorage.setItem(OSTORE, JSON.stringify({ loop:P.loop, sendSx:P.sendSx, pre:P.pre, tempo:P.tempo })); } catch {} };
const songNow = t => P.aPos + (t - P.aPerf) * P.tempo;
const plPos = () => P.playing && !P.waiting ? Math.max(0, Math.min(songNow(performance.now()), P.dur)) : P.pos;
function idxAt(ms){ let lo = 0, hi = P.ev.length; while (lo < hi) { const m = (lo + hi) >> 1; P.ev[m].ms < ms ? lo = m + 1 : hi = m; } return lo; }
function plStatus(t, cls = ''){ const e = $('plSt'); e.textContent = t; e.className = 'st' + (cls ? ' ' + cls : ''); }

async function loadMid(file){
  try {
    const r = parseSMF(await file.arrayBuffer());
    plStop(true);
    Object.assign(P, { ev:r.ev, dur:r.dur, name:file.name, nsx:r.ev.filter(e => e.sx).length, pos:0, idx:0 });
    $('plName').textContent = file.name; $('plName').title = file.name;
    const notes = r.ev.filter(e => (e.d[0] & 0xF0) === 0x90).length;
    $('plInfo').innerHTML = `Formato ${r.fmt} · ${r.ntr} trilha${r.ntr !== 1 ? 's' : ''} · <b>${Math.round(r.bpm * 10) / 10} BPM</b> · ${fmtN(r.ev.length)} eventos · ${fmtN(notes)} notas` +
      (r.names.length ? `<br>${r.names.slice(0, 4).map(esc).join(' · ')}${r.names.length > 4 ? ' …' : ''}` : '');
    plStatus(targets(PL).length ? '' : 'Ligue o Player MIDI a um destino para ouvir.');
    refreshDeck();
  } catch (e) { plStatus('Não foi possível ler o arquivo: ' + e.message, 'err'); }
}
function chase(pos){
  if (pos <= 0) return;
  const st = {};           // último Program, CCs e Pitch Bend de cada canal até a posição
  for (let i = 0, n = idxAt(pos); i < n; i++) {
    const d = P.ev[i].d, t = d[0] & 0xF0, ch = d[0] & 15;
    if (t === 0xC0 || t === 0xB0 || t === 0xE0) { const c = st[ch] ||= { cc:{} };
      if (t === 0xC0) c.pc = d; else if (t === 0xE0) c.pb = d; else if (d[1] !== 123 && d[1] !== 120) c.cc[d[1]] = d; }
  }
  for (const c of Object.values(st)) {
    if (c.cc[0]) dispatch(PL, c.cc[0]); if (c.cc[32]) dispatch(PL, c.cc[32]);
    if (c.pc) dispatch(PL, c.pc);
    for (const [n, d] of Object.entries(c.cc)) if (n !== '0' && n !== '32') dispatch(PL, d);
    if (c.pb) dispatch(PL, c.pb);
  }
}
function startFrom(pos, delay = 0){
  chase(pos);
  P.idx = idxAt(pos); P.aPos = pos; P.aPerf = performance.now() + delay; P.last = 0;
}
function plPlay(){
  if (!P.ev.length || !S.active || P.playing) return;
  if (!targets(PL).length) { plStatus('Ligue um cabo do Player MIDI até um destino.', 'err'); return; }
  if (P.pos >= P.dur) P.pos = 0;
  P.playing = true; plStatus('');
  if (P.pre && SX.msgs.length && P.pos === 0) {
    if (J) { P.playing = false; plStatus('Espere o envio de SysEx em andamento terminar.', 'err'); return; }
    P.waiting = true; plStatus(`Enviando ${SX.name} antes de tocar…`);
    startJob(PL, SX.msgs, 'pre', ok => {
      P.waiting = false;
      if (!ok || !P.playing) { P.playing = false; plStatus('Envio do SysEx interrompido; nada foi tocado.', 'err'); refreshDeck(); return; }
      plStatus(''); startFrom(0, 150);
    });
  } else startFrom(P.pos);
  refreshDeck();
}
function plPause(){
  if (!P.playing) return;
  if (P.waiting) { cancelJob(); }
  P.pos = plPos(); P.playing = false; P.waiting = false;
  releaseSrcLater(PL); refreshDeck();
}
function plStop(quiet){
  if (P.waiting) cancelJob();
  const was = P.playing; P.playing = false; P.waiting = false; P.pos = 0; P.idx = 0;
  if (was) releaseSrcLater(PL);
  if (!quiet) plStatus('');
  refreshDeck();
}
function plSeek(ms){
  ms = Math.max(0, Math.min(P.dur, ms));
  if (P.playing && !P.waiting) { releaseSrcLater(PL); startFrom(ms); }
  else P.pos = ms;
  refreshDeck();
}
function plTick(){
  if (!P.playing || P.waiting) return;
  const now = performance.now();
  // se um destino ainda está recebendo SysEx, o arquivo espera (atualizações de firmware em .mid dependem disso)
  if (P.last && maxBusy(PL) > now + LA) { P.aPerf += now - P.last; P.last = now; return; }
  P.last = now;
  const hz = songNow(now + LA);
  let mon = null;
  while (P.idx < P.ev.length && P.ev[P.idx].ms <= hz) {
    const e = P.ev[P.idx++];
    if (e.sx && !P.sendSx) continue;
    const n = dispatch(PL, e.d, P.aPerf + (e.ms - P.aPos) / P.tempo);
    if (e.d[0] < 0xF8) mon = [e.d, n];
    if (e.sx && maxBusy(PL) > now + LA) break;
  }
  if (mon) monitor(PL, mon[0], mon[1]);
  if (P.idx >= P.ev.length && songNow(now) >= P.dur) {
    if (P.loop) { releaseSrcLater(PL); startFrom(0, 30); }
    else { P.playing = false; P.pos = 0; releaseSrcLater(PL); refreshDeck(); }
  }
}
function setTempo(f){
  f = Math.max(.25, Math.min(2, Math.round(f * 100) / 100));
  if (P.playing && !P.waiting) { const now = performance.now(); P.aPos = songNow(now); P.aPerf = now; }
  P.tempo = f; saveOpts(); refreshDeck();
}

/* ---------- envio de SysEx ---------- */
const SX = { msgs:[], name:'', bytes:0, det:'' };
let J = null, lastJob = null;
async function loadSyx(file){
  try {
    const buf = await file.arrayBuffer(), h = new Uint8Array(buf, 0, 4);
    const isMid = String.fromCharCode(...h) === 'MThd' || String.fromCharCode(...h) === 'RIFF';
    const msgs = isMid ? parseSMF(buf).ev.filter(e => e.sx).map(e => e.d) : parseSyx(buf);
    if (!msgs.length) throw new Error('nenhuma mensagem SysEx completa (F0 … F7) encontrada');
    if (J) cancelJob();
    Object.assign(SX, { msgs, name:file.name, bytes:msgs.reduce((a, m) => a + m.length, 0), det:detect(msgs) });
    $('sxName').textContent = file.name; $('sxName').title = file.name;
    $('sxBar').style.width = '0';
    sxStatus(isMid ? 'SysEx extraído do .mid; o tempo do arquivo é ignorado aqui (use o Player para seguir o tempo).' : '');
    refreshDeck();
  } catch (e) { sxStatus('Não foi possível ler o arquivo: ' + e.message, 'err'); }
}
function sxStatus(t, cls = ''){ const e = $('sxSt'); e.textContent = t; e.className = 'st' + (cls ? ' ' + cls : ''); }
function startJob(src, msgs, kind, done){
  sendErrors = 0;
  J = { src, msgs, kind, done, i:0, t0:performance.now(), n:msgs.length };
}
function cancelJob(){
  if (!J) return;
  const j = J; J = null;
  for (const o of targets(j.src)) q(o).busy = Math.min(q(o).busy, performance.now() + LA);
  if (j.kind === 'sx') sxStatus(`Cancelado depois de ${j.i} de ${j.n} mensagens.`, 'err');
  j.done && j.done(false);
  refreshDeck();
}
function jobTick(){
  if (!J) return;
  const now = performance.now();
  if (!targets(J.src).length) { const j = J; cancelJob(); if (j.kind === 'sx') sxStatus('Envio parado: o cabo do Envio SysEx foi desligado.', 'err'); return; }
  let mb = maxBusy(J.src);
  while (J.i < J.n && mb <= now + LA) { dispatch(J.src, J.msgs[J.i++]); mb = maxBusy(J.src); }
  if (J.i >= J.n && mb <= now) {
    const j = J; J = null; lastJob = j;
    const dt = performance.now() - j.t0;
    if (sendErrors) { const msg = `${sendErrors} mensagem${sendErrors > 1 ? 's' : ''} recusada${sendErrors > 1 ? 's' : ''} pelo Chrome (${lastSendError}).`;
      j.kind === 'sx' ? sxStatus(msg, 'err') : plStatus(msg, 'err'); }
    else if (j.kind === 'sx') sxStatus(`Enviado: ${j.n} mensage${j.n !== 1 ? 'ns' : 'm'} em ${fmtSec(dt)}.`, 'ok');
    j.done && j.done(!sendErrors);
    refreshDeck();
  }
}
$('sxSend').onclick = () => {
  if (!SX.msgs.length || J) return;
  if (!S.sysex) { sxStatus('O Chrome não liberou SysEx. Permita “Dispositivos MIDI” com controle total e recarregue.', 'err'); return; }
  if (!targets(SXL).length) { sxStatus('Ligue um cabo do Envio SysEx até o teclado de destino.', 'err'); return; }
  startJob(SXL, SX.msgs, 'sx'); sxStatus('Enviando…'); refreshDeck();
};
$('sxCancel').onclick = cancelJob;

/* ---------- estado dos painéis ---------- */
function esc(s){ return String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]); }
function refreshDeck(){
  const has = P.ev.length > 0;
  for (const id of ['plPlay','plStop','plRew']) $(id).disabled = !has;
  $('plSeek').disabled = !has;
  $('icPlay').style.display = P.playing ? 'none' : ''; $('icPause').style.display = P.playing ? '' : 'none';
  $('plLoop').classList.toggle('on', P.loop);
  $('plTempo').textContent = Math.round(P.tempo * 100) + '%';
  $('plSendSx').checked = P.sendSx; $('plPre').checked = P.pre;
  $('plSxN').textContent = has ? `(${P.nsx})` : '';
  $('plPreL').classList.toggle('dis', !SX.msgs.length);
  $('plPre').disabled = !SX.msgs.length;
  $('plPreL').title = SX.msgs.length ? `Envia ${SX.name} pelos cabos do Player, com o perfil de cada destino, e só então toca.` : 'Abra um .syx no painel Envio SysEx para usar esta opção.';
  // sysex
  const tg = targets(SXL);
  $('sxSend').disabled = !SX.msgs.length || !!J;
  $('sxCancel').disabled = !J || J.kind !== 'sx';
  if (SX.msgs.length) {
    const sug = DET2PROF[SX.det];
    $('sxInfo').innerHTML = `<b>${fmtN(SX.msgs.length)}</b> mensage${SX.msgs.length !== 1 ? 'ns' : 'm'} · ${fmtN(SX.bytes)} bytes` +
      (SX.det ? ` · detectado: <b>${esc(SX.det)}</b>` : '');
    const box = $('sxDests'); box.textContent = '';
    if (!tg.length) box.innerHTML = '<div class="meta">Sem destino: arraste um cabo de <b>Envio SysEx</b> até o teclado.</div>';
    for (const o of tg) {
      const pr = prof(o), d = document.createElement('div'); d.className = 'dest';
      const warn = sug && pr.p !== sug ? ` title="O arquivo parece ser de ${esc(SX.det)}, mas este destino usa o perfil ${esc(PROFILES[pr.p].name)}."` : '';
      d.innerHTML = `<span class="n">${esc(o)}</span><span class="p"${warn}>${esc(PROFILES[pr.p].short || 'Genérico')}${warn ? ' ⚠' : ''}</span><span class="e">≈ ${fmtSec(estimate(SX.msgs, o))}</span>`;
      box.append(d);
    }
  } else $('sxDests').textContent = '';
  if (profKey) fillProf();
}
function uiTick(){
  const now = performance.now();
  if (P.ev.length) {
    const pos = plPos();
    $('plTime').innerHTML = `${fmtTime(pos)} <small>/ ${fmtTime(P.dur)}</small>`;
    if (!seeking) $('plSeek').value = P.dur ? Math.round(pos / P.dur * 1000) : 0;
  }
  if (J) {
    const pct = J.n ? J.i / J.n : 1;
    if (J.kind === 'sx') { $('sxBar').style.width = (pct * 100).toFixed(1) + '%'; sxStatus(`Enviando ${J.i} de ${J.n}…`); }
    else plStatus(`Enviando ${SX.name} antes de tocar… ${Math.round(pct * 100)}%`);
  } else if (lastJob && lastJob.kind === 'sx') { $('sxBar').style.width = '100%'; lastJob = null; }
  document.querySelectorAll('.col.out .port').forEach(p => p.classList.toggle('busy', (Q.get(p.dataset.label)?.busy || 0) > now + 30));
}
setInterval(uiTick, 100);

/* controles do player */
let seeking = false;
$('plOpen').onclick = () => $('plFile').click();
$('plFile').onchange = e => { const f = e.target.files[0]; if (f) loadMid(f); e.target.value = ''; };
$('sxOpen').onclick = () => $('sxFile').click();
$('sxFile').onchange = e => { const f = e.target.files[0]; if (f) loadSyx(f); e.target.value = ''; };
$('plPlay').onclick = () => P.playing ? plPause() : plPlay();
$('plStop').onclick = () => plStop();
$('plRew').onclick = () => plSeek(0);
$('plLoop').onclick = () => { P.loop = !P.loop; saveOpts(); refreshDeck(); };
$('plSeek').addEventListener('input', () => { seeking = true; $('plTime').innerHTML = `${fmtTime(+$('plSeek').value / 1000 * P.dur)} <small>/ ${fmtTime(P.dur)}</small>`; });
$('plSeek').addEventListener('change', () => { seeking = false; plSeek(+$('plSeek').value / 1000 * P.dur); });
document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => setTempo(P.tempo + +b.dataset.t / 100));
$('plTempo').ondblclick = () => setTempo(1);
$('plSendSx').onchange = e => { P.sendSx = e.target.checked; saveOpts(); };
$('plPre').onchange = e => { P.pre = e.target.checked; saveOpts(); };

/* arrastar arquivos para a janela */
for (const [card, fn] of [['plCard', loadMid], ['sxCard', loadSyx]]) {
  const c = $(card);
  c.addEventListener('dragover', e => { e.preventDefault(); c.classList.add('drop'); });
  c.addEventListener('dragleave', () => c.classList.remove('drop'));
  c.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); c.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (f) fn(f); });
}
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault(); const f = e.dataTransfer.files[0]; if (!f) return;
  /\.syx$|\.bin$/i.test(f.name) ? loadSyx(f) : loadMid(f);
});

/* ---------- temporizador (Worker: continua preciso com a aba em segundo plano) ---------- */
function tick(){ if (S.active) { jobTick(); plTick(); } }
(function startClock(){
  let fallback = false;
  const useInterval = () => { if (!fallback) { fallback = true; setInterval(tick, 20); } };
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),20)'], { type:'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = tick; w.onerror = useInterval;
  } catch { useInterval(); }
})();

/* ---------- monitor e clock ---------- */
const NN = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const note = n => NN[n % 12] + (Math.floor(n / 12) - 1);
function describe(d){
  const st = d[0];
  if (st === 0xF0) return `SysEx · ${d.length} bytes`;
  if (st >= 0xF0) return ({0xF2:'Song Position',0xF3:'Song Select',0xF6:'Tune Request',0xFA:'▶ Start',0xFB:'▶ Continue',0xFC:'■ Stop',0xFF:'Reset'})[st] || 'Sistema ' + st.toString(16).toUpperCase();
  const t = st & 0xF0, ch = (st & 15) + 1;
  const m = {
    0x90: d[2] ? `Note On  ${note(d[1])}  vel ${d[2]}` : `Note Off ${note(d[1])}`,
    0x80: `Note Off ${note(d[1])}`,
    0xA0: `Poly AT  ${note(d[1])}  ${d[2]}`,
    0xB0: `CC ${d[1]} = ${d[2]}`,
    0xC0: `Program ${d[1] + 1}`,
    0xD0: `Aftertouch ${d[1]}`,
    0xE0: `Pitch Bend ${((d[2] << 7) | d[1]) - 8192}`,
  }[t];
  return `${m}  · ch ${ch}`;
}
let monPending = null;
function monitor(L, d, n){
  const first = !monPending;
  monPending = { L, d, n };
  flash($('monLed'));
  if (first) requestAnimationFrame(() => {
    const { L, d, n } = monPending; monPending = null;
    const t = $('monTxt'); t.textContent = '';
    const s = document.createElement('span'); s.className = 'src'; s.textContent = L + ' › ';
    t.append(s, describe(d) + (n ? `  → ${n} saída${n > 1 ? 's' : ''}` : '  → sem conexão'));
  });
}
const clk = []; let lastClk = -1e9;
function clockTick(ts){ clk.push(ts); if (clk.length > 49) clk.shift(); lastClk = ts; }
setInterval(() => {
  const el = $('bpm');
  if (clk.length >= 13 && performance.now() - lastClk < 800) {
    const per = (clk[clk.length - 1] - clk[0]) / (clk.length - 1);
    el.textContent = '♩ ' + (60000 / (per * 24)).toFixed(1);
  } else { el.textContent = ''; if (performance.now() - lastClk > 800) clk.length = 0; }
}, 250);

/* ---------- pânico, desligar tudo ---------- */
function allOff(){
  for (const out of connected('outputs')) {
    try { for (let ch = 0; ch < 16; ch++) { out.send([0xB0|ch, 64, 0]); out.send([0xB0|ch, 123, 0]); out.send([0xB0|ch, 120, 0]); } } catch {}
  }
}
$('panic').onclick = () => {
  if (J) cancelJob();
  P.playing = false; P.waiting = false; P.pos = plPos();
  Q.forEach(x => x.busy = 0); held.clear();
  allOff(); setTimeout(allOff, LA + 60);           // repete depois do que já estava agendado
  refreshDeck();
  const b = $('panic'); b.classList.add('fired'); setTimeout(() => b.classList.remove('fired'), 220);
};
$('clear').onclick = () => {
  if (!Object.keys(S.routes).length || !confirm('Desligar todos os cabos?')) return;
  if (J) cancelJob(); if (P.playing) plPause();
  for (const k of Object.keys(S.routes)) releaseHeld(k);
  S.routes = {}; save(); closePop(); drawWires();
};

/* ---------- uma janela ativa por vez ---------- */
const ME = Math.random().toString(36).slice(2);
let bc = null; try { bc = new BroadcastChannel('midi-router'); } catch {}
function claim(){
  S.active = true; $('idle').hidden = true;
  if (S.access) attach();
  bc && bc.postMessage({ t:'claim', id:ME });
}
function goIdle(){
  if (J) cancelJob(); if (P.playing) plPause();
  S.active = false; $('idle').hidden = false;
  if (S.access) { for (const k of Object.keys(S.routes)) releaseHeld(k); attach(); }
}
if (bc) bc.onmessage = e => { if (e.data?.t === 'claim' && e.data.id !== ME && S.active) goIdle(); };
$('claim').onclick = claim;
$('popout').onclick = () => window.open(location.href, 'midirouter', 'width=1040,height=860');

/* ---------- início ---------- */
let sig = '', stT;
const portSig = () => [...connected('inputs'), ...connected('outputs')].map(p => p.id).join('|');
function onState(){
  clearTimeout(stT);
  stT = setTimeout(() => {
    const now = portSig(); if (now === sig) return; sig = now;
    buildLabels();
    for (const k of [...held.keys()]) if (!outByLabel(split(k)[1])) held.delete(k);
    if (S.active) attach();
    render();
  }, 120);
}
const showNote = html => { $('msg').innerHTML = `<div class="note">${html}</div>`; };
async function init(){
  refreshDeck();
  if (!navigator.requestMIDIAccess) { showNote('Este navegador não tem Web MIDI. Abra o arquivo no <b>Google Chrome</b> ou no Edge.'); $('summary').textContent = 'sem Web MIDI'; render(); return; }
  try { S.access = await navigator.requestMIDIAccess({ sysex:true }); S.sysex = true; }
  catch {
    try { S.access = await navigator.requestMIDIAccess(); }
    catch { showNote('Acesso MIDI negado. Clique no ícone à esquerda do endereço, permita <b>Dispositivos MIDI</b> e recarregue a página.'); $('summary').textContent = 'acesso negado'; render(); return; }
  }
  $('sx').classList.toggle('ok', S.sysex);
  $('sx').title = S.sysex ? 'SysEx liberado' : 'SysEx não permitido — o resto funciona normalmente';
  if (!S.sysex) showNote('O Chrome não liberou <b>SysEx</b>: o Player toca notas e controles, mas o envio de SysEx fica desativado. Permita “Dispositivos MIDI” com controle total e recarregue.');
  S.access.onstatechange = onState;
  sig = portSig(); buildLabels(); render(); claim();
}
init();
