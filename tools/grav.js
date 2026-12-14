/* ================= GRAVADOR ASIO (isolado) ================= */
(function(){
'use strict';

const $ = s => document.querySelector(s);   // local: não mexe no $ do Router
const MIN_DB = -60;
const TICKS = [-60,-48,-36,-24,-18,-12,-6,0];
let S = null, busy = false, lastFilesKey = '', lastDevKey = '', newName = null;
const meter = { L:{disp:MIN_DB, hold:MIN_DB, holdT:0, raw:0}, R:{disp:MIN_DB, hold:MIN_DB, holdT:0, raw:0} };

const pos = db => Math.max(0, Math.min(1, (db - MIN_DB) / -MIN_DB));
const toDb = v => v > 0 ? Math.max(MIN_DB, 20*Math.log10(v)) : MIN_DB;
$('#scale').innerHTML = TICKS.map(t => `<span style="left:${pos(t)*100}%">${t}</span>`).join('');

async function api(path, body){
  const r = await fetch(path, body === undefined ? {} :
    {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
  const j = await r.json();
  if (j && j.ok === false) throw new Error(j.error || 'erro');
  return j;
}
function toast(msg, ms=2600){ const t=$('#toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove('show'),ms); }
function getProc(){ return {limiter:$('#limOn').checked, thr:+$('#limThr').value, normalize:$('#normOn').checked, target:+$('#normT').value}; }
function procReport(f){
  const p = f.proc || {}, parts = [`Salvo: ${f.name}`];
  if (p.gr && p.gr < -0.05) parts.push(`limitador ${p.gr.toFixed(1)} dB`);
  if (p.norm != null) parts.push(`normalizado ${p.norm >= 0 ? '+' : ''}${p.norm.toFixed(1)} dB`);
  if (p.skipped_limiter) parts.push('limitador pulado (gravação > 30 min)');
  if (p.clips) parts.push(`⚠ ${p.clips} clipe(s) NA FONTE — regrave com menos ganho`);
  if (p.error) parts.push('⚠ processamento falhou, salvo sem processar');
  return parts.join(' · ');
}
// preferências de processamento (padrão: limitador −1 dB + normalizar 0 dBFS)
(function(){
  let o = {limiter:true, thr:-1, normalize:true, target:0};
  try{ o = Object.assign(o, JSON.parse(localStorage.getItem('proc')||'{}')); }catch(_){}
  $('#limOn').checked=o.limiter; $('#limThr').value=String(o.thr); $('#normOn').checked=o.normalize; $('#normT').value=String(o.target);
  ['#limOn','#limThr','#normOn','#normT'].forEach(q => $(q).addEventListener('change', () => { try{ localStorage.setItem('proc', JSON.stringify(getProc())); }catch(_){} }));
})();
const fmtSize = b => b > 1e9 ? (b/1e9).toFixed(2)+' GB' : (b/1e6).toFixed(1)+' MB';
const fmtDur = s => { const m=Math.floor(s/60), r=(s%60); return m ? `${m}:${String(Math.floor(r)).padStart(2,'0')}` : r.toFixed(1)+' s'; };
const esc = s => s.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function render(){
  const rec = S.state === 'recording';
  const dot = $('#dot');
  dot.className = 'dot ' + (rec ? 'rec' : S.state === 'error' ? 'err' : 'ok');
  $('#pill').textContent = S.deviceName
    ? `${S.deviceName} · ASIO · ${(S.samplerate/1000).toFixed(1)} kHz · ${S.bits}-bit${S.demo?' · DEMO':''}`
    : 'nenhum dispositivo ASIO';

  // dispositivos / pares (só reconstrói se mudou)
  const devKey = JSON.stringify([S.devices, S.device, S.pair, S.pairs]);
  if (devKey !== lastDevKey){
    lastDevKey = devKey;
    $('#dev').innerHTML = S.devices.map(d => `<option value="${d.id}" ${d.id===S.device?'selected':''}>${esc(d.name)}</option>`).join('')
      || '<option>—</option>';
    let o=''; for (let i=0;i<S.pairs;i++) o += `<option value="${i}" ${i===S.pair?'selected':''}>${pairLabel(i).full}</option>`;
    $('#pair').innerHTML = o || '<option>—</option>';
    buildMap();
  }
  $('#dev').disabled = $('#pair').disabled = $('#prefix').disabled = rec || busy;
  ['#limOn','#limThr','#normOn','#normT'].forEach(q => $(q).disabled = rec || busy);

  const e = $('#err');
  e.classList.toggle('show', !!S.error);
  $('#errtxt').textContent = S.error || '';
  $('#errraw').textContent = S.rawError ? 'Detalhe do driver: ' + S.rawError : '';
  document.querySelectorAll('#rx .tile').forEach(b => b.disabled = rec || busy);

  const btn = $('#rec');
  btn.classList.toggle('on', rec);
  btn.disabled = busy || (!rec && S.state === 'error');

  const secs = S.frames / S.samplerate;
  const m = Math.floor(secs/60), s = Math.floor(secs%60), d = Math.floor((secs*10)%10);
  const h = Math.floor(m/60);
  $('#time').innerHTML = (h ? `${h}:${String(m%60).padStart(2,'0')}` : String(m).padStart(2,'0')) + ':' + String(s).padStart(2,'0') + `<small>.${d}</small>`;
  $('#sub').innerHTML = rec
    ? `● ${esc(S.recName)} · ${fmtSize(S.frames*6)}` + (S.xruns ? ` · <span class="w">⚠ ${S.xruns} falha(s) de buffer — aumente o buffer ASIO no iD Mixer</span>` : '')
    : '&nbsp;';

  $('#kL').classList.toggle('on', S.clip[0]);
  $('#kR').classList.toggle('on', S.clip[1]);
  $('#folder').textContent = S.folder; $('#folder').title = S.folder;

  const fk = JSON.stringify(S.files);
  if (fk !== lastFilesKey){
    lastFilesKey = fk;
    $('#list').innerHTML = S.files.length
      ? S.files.map(f => `<li data-name="${esc(f.name)}" title="Ouvir" class="${f.name===newName?'new':''} ${f.name===GP.name?'cur':''}"><span>${esc(f.name)}</span><span>${f.proc && f.proc.clips ? '<b style="color:var(--rec)">⚠ clipe</b> · ' : ''}${f.proc && f.proc.norm != null ? 'norm · ' : ''}${fmtDur(f.dur)} · ${fmtSize(f.size)}</span></li>`).join('')
      : '<div class="g-empty">Nenhuma gravação ainda.</div>';
  }
}

// polling do motor (~30 Hz)
let offline = false;
async function poll(){
  try{
    S = await api('/api/status');
    meter.L.raw = Math.max(meter.L.raw, S.peak[0]);
    meter.R.raw = Math.max(meter.R.raw, S.peak[1]);
    (S.allPeak||[]).forEach((v,i) => { allRaw[i] = Math.max(allRaw[i]||0, v); });
    if (offline){ offline=false; }
    render();
    if (gpFirst && S.files && S.files.length){ gpFirst = false; gpLoad(S.files[0].name, false); }
    else if (gpFirst && S.files) gpFirst = false;
  }catch(err){
    offline = true;
    $('#dot').className='dot err';
    $('#pill').textContent= location.protocol === 'file:' ? 'gravador indisponível: abra pelo "Iniciar Gravador.bat"' : 'motor desligado — rode "Iniciar Gravador.bat"';
    $('#rec').disabled = true;
  }
  setTimeout(poll, offline ? 1000 : 33);
}

// ---- mapa de entradas
let allRaw = [], allDisp = [], allLast = [];
function pairLabel(i){
  const aud = S && S.deviceName && /audient/i.test(S.deviceName) && S.pairs >= 5;
  if (aud){
    if (i === 0) return {lb:'Analógica', ty:'Ent. 1–2', full:'Analógica'};
    if (i <= 4)  return {lb:`${2*i-1} – ${2*i}`, ty:'ADAT', full:`${2*i-1} – ${2*i}`};
    if (i === 5 && S.pairs === 6) return {lb:'Loopback', ty:'PC', full:'Loopback (áudio do PC)'};
  }
  return {lb:`${2*i+1} – ${2*i+2}`, ty:'Entradas', full:`${2*i+1} – ${2*i+2}`};
}
function buildMap(){
  let h=''; for (let i=0;i<(S?S.pairs:0);i++){ const L=pairLabel(i);
    h += `<button class="tile ${i===S.pair?'sel':''}" data-p="${i}"><div class="ty">${L.ty}</div><div class="lb">${L.lb}</div>
          <div class="mini"><div><i id="m${2*i}"></i></div><div><i id="m${2*i+1}"></i></div></div></button>`; }
  $('#map').innerHTML = h;
  $('#map').style.setProperty('--np', Math.max(1, S ? S.pairs : 1));
  document.querySelectorAll('#rx .tile').forEach(b => b.onclick = () => selectPair(+b.dataset.p));
}
function selectPair(i){
  if (!S || S.state === 'recording') return;
  api('/api/config', {pair:i}).catch(x => toast(x.message));
}
function animMap(t, dt){
  if (!S) return;
  const live = [];
  for (let c=0;c<S.pairs*2;c++){
    const db = toDb(allRaw[c]||0); allRaw[c]=0;
    allDisp[c] = db >= (allDisp[c]??MIN_DB) ? db : Math.max(db, allDisp[c] - 24*dt);
    if (db > SIG_DB) allLast[c] = t;
    const el = document.getElementById('m'+c);
    if (el){ el.style.width = (pos(allDisp[c])*100)+'%';
      el.style.background = allDisp[c] > -1 ? 'var(--rec)' : allDisp[c] > -6 ? 'var(--warn)' : 'var(--ok)'; }
    live[c] = t - (allLast[c]||-1e9) < 600;
  }
  const withSig = [];
  document.querySelectorAll('#rx .tile').forEach(b => { const i=+b.dataset.p, on = live[2*i]||live[2*i+1];
    b.classList.toggle('live', on); b.classList.toggle('sel', i===S.pair); if (on) withSig.push(i); });
  if (t - (animMap._t||0) > 200){ animMap._t = t;
    const cur = withSig.includes(S.pair);
    $('#maphint').innerHTML = !withSig.length ? 'Nenhuma entrada com sinal no momento.'
      : cur ? `Entrada selecionada: <b>${pairLabel(S.pair).full}</b>.`
      : `Sinal chegando em <b>${withSig.map(i=>pairLabel(i).full).join(', ')}</b> — clique no par para selecioná-lo.`;
  }
}

// ---- indicador "tem sinal chegando?"
const SIG_DB = -54;           // acima disso = há sinal (ruído de fundo da iD14 fica bem abaixo)
let silentSince = performance.now(), sigTxtT = 0;
function updateSignal(t){
  if (t - sigTxtT < 100) return; sigTxtT = t;
  const live = k => t - (meter[k].lastSig||-1e9) < 400;
  const L = live('L'), R = live('R');
  const top = Math.max(meter.L.hold, meter.R.hold);
  const rec = S && S.state === 'recording';
  const el = $('#sig');
  let cls, T, D;
  if (!S || S.state === 'error' || offline){ cls='low'; T='SEM ENTRADA'; D='Motor ou driver ASIO não conectado.'; }
  else if (!L && !R){
    const secs = (t - silentSince)/1000;
    cls = 'low' + (rec && secs > 3 ? ' alert' : '');
    T = 'SEM SINAL';
    D = rec && secs > 3 ? `Gravando silêncio há ${Math.floor(secs)} s — confira cabo, ganho e o par de entradas.`
                        : `Nada chegando nas entradas ${$('#pair').selectedOptions[0]?.text || ''}. Confira cabo, ganho e o par selecionado.`;
  } else {
    silentSince = t;
    const lado = L && R ? 'L e R' : L ? 'só no L (canal R mudo)' : 'só no R (canal L mudo)';
    if (top > -1){ cls='over'; T='SINAL ESTOURANDO'; D=`Pico ${top.toFixed(1)} dBFS — reduza o ganho na iD14.`; }
    else if (top > -6){ cls='hot'; T='SINAL ALTO'; D=`Pico ${top.toFixed(1)} dBFS em ${lado} — pouca folga, considere baixar o ganho.`; }
    else if (top < -30){ cls='on'; T='SINAL FRACO'; D=`Pico ${top.toFixed(1)} dBFS em ${lado} — dá para subir o ganho (ideal: picos entre −18 e −6).`; }
    else { cls='on'; T='SINAL OK'; D=`Chegando em ${lado} · pico ${top.toFixed(1)} dBFS.`; }
  }
  el.className = 'sig ' + cls; $('#sigT').textContent = T; $('#sigD').textContent = D;
}

// animação dos medidores (balística: subida instantânea, queda ~24 dB/s, hold 1,5 s)
let lastT = performance.now();
function anim(t){
  const dt = (t - lastT)/1000; lastT = t;
  for (const k of ['L','R']){
    const m = meter[k], db = toDb(m.raw); m.raw = 0;
    m.disp = db >= m.disp ? db : Math.max(db, m.disp - 24*dt);
    if (db >= m.hold){ m.hold = db; m.holdT = t; }
    else if (t - m.holdT > 1500){ m.hold = Math.max(MIN_DB, m.hold - 30*dt); }
    $('#c'+k).style.width = ((1 - pos(m.disp))*100) + '%';
    const hEl = $('#h'+k);
    hEl.style.left = `calc(${pos(m.hold)*100}% - 2px)`;
    hEl.style.opacity = m.hold > MIN_DB + 0.5 ? 1 : 0;
    // LED de presença + leitura numérica (valor de pico segurado, atualizado ~8x/s)
    if (db > SIG_DB) m.lastSig = t;
    const live = t - (m.lastSig||-1e9) < 250;
    $('#s'+k).className = 'gled' + (!live ? '' : m.disp > -1 ? ' over' : m.disp > -6 ? ' hot' : ' on');
    if (t - (m.txtT||0) > 120){ m.txtT = t; $('#d'+k).textContent = m.hold <= MIN_DB + 0.5 ? '−∞' : m.hold.toFixed(1); }
  }
  updateSignal(t);
  animMap(t, dt);
  requestAnimationFrame(anim);
}

async function toggle(){
  if (busy || !S) return;
  busy = true; render();
  try{
    if (S.state === 'recording'){
      toast('Processando e salvando…');
      const r = await api('/api/stop', {});
      if (r.file){ newName = r.file.name; toast(procReport(r.file), r.file.proc && r.file.proc.clips ? 7000 : 3500);
        lastFilesKey = ''; S.files = [r.file].concat((S.files||[]).filter(f => f.name !== r.file.name)); render(); gpLoad(r.file.name, false); }
    } else {
      GP.au.pause();   // não deixar o player vazar para a gravação (ex.: Loopback)
      await api('/api/start', {prefix: $('#prefix').value, proc: getProc()});
    }
  }catch(e){ toast(e.message); }
  busy = false;
}

$('#rec').onclick = toggle;
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.repeat) return;
  const a = document.activeElement, tag = a ? a.tagName : '';
  if (tag === 'INPUT' && a.type === 'text') return;            // digitando o nome do arquivo
  e.preventDefault(); if (a && a.blur && a !== document.body) a.blur(); toggle();
});
$('#prefix').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
$('#dev').onchange = e => api('/api/config', {device: +e.target.value}).catch(x => toast(x.message));
$('#pair').onchange = e => api('/api/config', {pair: +e.target.value}).catch(x => toast(x.message));
$('#rescan').onclick = () => api('/api/rescan', {}).then(()=>toast('Reconectado')).catch(x => toast(x.message));
$('#open').onclick = () => api('/api/open-folder', {});
$('#kL').onclick = $('#kR').onclick = () => api('/api/clip-reset', {});
window.addEventListener('beforeunload', e => { if (S && S.state==='recording'){ e.preventDefault(); e.returnValue=''; } });

try{ const p = localStorage.getItem('prefix'); if (p) $('#prefix').value = p; }catch(_){}
$('#prefix').addEventListener('change', e => { try{ localStorage.setItem('prefix', e.target.value); }catch(_){} });


// ---- player de conferência
const GP = { name:null, au:new Audio(), peaks:null, dur:0, loadId:0 };
GP.au.preload = 'auto';
const fmtT = s => { s = Math.max(0, s||0); return Math.floor(s/60) + ':' + String(Math.floor(s%60)).padStart(2,'0') + '.' + Math.floor((s*10)%10); };
function gpLoad(name, autoplay){
  if (!name) return;
  const id = ++GP.loadId;
  GP.au.pause(); GP.name = name; GP.peaks = null; GP.dur = 0;
  GP.au.src = '/api/audio/' + encodeURIComponent(name) + '?v=' + Date.now();
  const f = (S && S.files || []).find(x => x.name === name);
  $('#gpName').innerHTML = esc(name) + `<small>${f ? fmtDur(f.dur) + ' · ' + fmtSize(f.size) : ''}${f && f.proc && f.proc.clips ? ' · ⚠ clipe na fonte' : ''}</small>`;
  $('#gpBtn').disabled = false;
  document.querySelectorAll('#rx .g-list li').forEach(li => li.classList.toggle('cur', li.dataset.name === name));
  gpDraw();
  if (autoplay) GP.au.play().catch(()=>{});
  if (f && f.size > 120e6) { GP.peaks = 'grande'; gpDraw(); return; }   // muito longo: sem forma de onda
  fetch('/api/audio/' + encodeURIComponent(name) + '?w=' + Date.now()).then(r => r.arrayBuffer())
    .then(buf => new OfflineAudioContext(2, 44100, 44100).decodeAudioData(buf))
    .then(ab => {
      if (id !== GP.loadId) return;
      const N = 1200, n = ab.length, step = Math.max(1, Math.floor(n / N));
      const chs = [...Array(ab.numberOfChannels).keys()].map(c => ab.getChannelData(c));
      const pk = new Float32Array(N * 2);
      for (let i = 0; i < N; i++){
        let mn = 0, mx = 0; const a = i * step, b = Math.min(n, a + step);
        for (const d of chs) for (let j = a; j < b; j++){ const v = d[j]; if (v < mn) mn = v; else if (v > mx) mx = v; }
        pk[2*i] = mn; pk[2*i+1] = mx;
      }
      GP.peaks = pk; GP.dur = ab.duration; gpDraw();
    }).catch(() => { if (id === GP.loadId){ GP.peaks = 'erro'; gpDraw(); } });
}
function gpDraw(){
  const c = $('#gpWave'), dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  if (!W) return;
  if (c.width !== Math.round(W*dpr)) { c.width = Math.round(W*dpr); c.height = Math.round(H*dpr); }
  const g = c.getContext('2d'); g.setTransform(dpr,0,0,dpr,0,0); g.clearRect(0,0,W,H);
  const dur = GP.au.duration || GP.dur || 0, frac = dur ? GP.au.currentTime / dur : 0, mid = H/2;
  g.fillStyle = '#1c2128'; g.fillRect(0, mid-0.5, W, 1);
  if (GP.peaks instanceof Float32Array){
    const N = GP.peaks.length/2;
    for (let x = 0; x < W; x++){
      const i = Math.min(N-1, Math.floor(x / W * N));
      const mn = GP.peaks[2*i], mx = GP.peaks[2*i+1];
      g.fillStyle = x / W <= frac ? '#5ef0b8' : '#3b4552';
      const top = mid - mx * (mid-2), bot = mid - mn * (mid-2);
      g.fillRect(x, top, 1, Math.max(1, bot - top));
    }
  } else {
    g.fillStyle = '#6c7584'; g.font = '12px system-ui'; g.textAlign = 'center';
    g.fillText(!GP.name ? 'sem gravação' : GP.peaks === 'grande' ? 'gravação longa — forma de onda omitida' : GP.peaks === 'erro' ? 'não foi possível desenhar a forma de onda' : 'carregando…', W/2, mid+4);
  }
  if (GP.name && dur){ g.fillStyle = '#fff'; g.fillRect(Math.round(frac*W)-1, 0, 2, H); }
  $('#gpT').textContent = `${fmtT(GP.au.currentTime)} / ${fmtT(dur)}`;
  $('#gpIcPlay').style.display = GP.au.paused ? '' : 'none'; $('#gpIcPause').style.display = GP.au.paused ? 'none' : '';
}
function gpToggle(){ if (!GP.name) return; GP.au.paused ? GP.au.play().catch(e => toast('Não foi possível tocar: ' + e.message)) : GP.au.pause(); }
(function gpLoop(){ if (!GP.au.paused) gpDraw(); requestAnimationFrame(gpLoop); })();
['play','pause','ended','loadedmetadata','seeked'].forEach(ev => GP.au.addEventListener(ev, gpDraw));
$('#gpBtn').onclick = gpToggle;
$('#gpWave').addEventListener('click', e => {
  const dur = GP.au.duration || GP.dur; if (!GP.name || !dur) return;
  const r = e.currentTarget.getBoundingClientRect();
  GP.au.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur;
  if (GP.au.paused) GP.au.play().catch(()=>{});
});
$('#list').addEventListener('click', e => { const li = e.target.closest('li[data-name]'); if (li) gpLoad(li.dataset.name, true); });
document.addEventListener('keydown', e => {
  if (e.code !== 'KeyL' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const a = document.activeElement; if (a && a.tagName === 'INPUT' && a.type === 'text') return;
  e.preventDefault(); gpToggle();
});
new ResizeObserver(gpDraw).observe($('#gpWave'));
let gpFirst = true;

// interface usada pelo Player MIDI (REC sincronizado)
window.GRAV = {
  isRec: () => !!S && S.state === 'recording',
  async start(prefix){
    if (!S || offline) throw new Error('motor do gravador desligado');
    if (S.state === 'error') throw new Error(S.error || 'sem entrada de áudio');
    if (S.state === 'recording') return;
    busy = true; GP.au.pause();
    try { await api('/api/start', {prefix: prefix || $('#prefix').value, proc: getProc()}); S.state = 'recording'; }
    finally { busy = false; }
  },
  stop(){ if (S && S.state === 'recording' && !busy) return toggle(); }
};
// sinal de vida para o motor (Worker: não é freado com a aba em segundo plano) e aviso ao fechar
if (location.protocol.startsWith('http')) {
  try {
    const src = `setInterval(()=>fetch(${JSON.stringify(location.origin + '/api/ping')},{cache:'no-store'}).catch(()=>{}),2000)`;
    new Worker(URL.createObjectURL(new Blob([src], {type:'text/javascript'})));
  } catch(_) { setInterval(() => fetch('/api/ping', {cache:'no-store'}).catch(()=>{}), 2000); }
  window.addEventListener('pagehide', () => { try { navigator.sendBeacon('/api/bye'); } catch(_){} });
}
poll(); requestAnimationFrame(anim);

})();
