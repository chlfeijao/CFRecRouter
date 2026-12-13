import base64, os
B = os.path.dirname(os.path.abspath(__file__))
rd = lambda n: open(os.path.join(B, n), encoding='utf-8').read()
b64 = lambda n: base64.b64encode(open(os.path.join(B, n), 'rb').read()).decode()

def rep(s, a, b, cnt=1):
    assert a in s, 'não achei: ' + a[:90]
    return s.replace(a, b, cnt)

# ====================================================================== ROUTER (Rev 2.0 original)
r = rd('router.js')
# P toca/pausa (Espaço é do gravador)
r = rep(r, "if (e.code === 'Space' && !typing && P.ev.length && !e.repeat) { e.preventDefault(); P.playing ? plPause() : plPlay(); }",
           "if (e.code === 'KeyP' && !typing && P.ev.length && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); P.playing ? plPause() : plPlay(); }")
r = rep(r, "document.title = n ? `MIDI Router · ${n}` : 'MIDI Router';", "document.title = 'CFRecRouter';")
# cabo com peso (curva que cede para baixo)
r = rep(r, """function curve(a, b){
  const dx = Math.max(50, Math.abs(b.x - a.x) * .5);
  return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
}""", """function sagOf(a, b){ return 34 + Math.abs(b.x - a.x) * .12 + Math.abs(b.y - a.y) * .1; }
function curve(a, b){
  const dx = Math.max(60, Math.abs(b.x - a.x) * .38), s = sagOf(a, b);
  return `M${a.x},${a.y} C${a.x + dx},${a.y + s} ${b.x - dx},${b.y + s} ${b.x},${b.y}`;
}""")
r = rep(r, "  W.textContent = ''; T.textContent = ''; wireEls.clear();",
           "  W.innerHTML = '<defs><filter id=\"csh\" x=\"-20%\" y=\"-30%\" width=\"140%\" height=\"170%\"><feGaussianBlur stdDeviation=\"5\"/></filter></defs>'; T.textContent = ''; wireEls.clear();")
r = rep(r, """    const hit = svg('path', { d, class:'hit' });
    const w = svg('path', { d, class:'w' + (loop ? ' loop' : '') + (popKey === k ? ' sel' : '') });
    hit.addEventListener('click', e => openPop(k, e.clientX, e.clientY));
    g.append(hit, w); W.append(g); wireEls.set(k, w);""",
"""    const hit = svg('path', { d, class:'hit' });
    const sh = svg('path', { d, class:'s', transform:'translate(0,12)' });
    const o = svg('path', { d, class:'o' });
    const w = svg('path', { d, class:'w' + (loop ? ' loop' : '') + (popKey === k ? ' sel' : '') });
    const hl = svg('path', { d, class:'hl', transform:'translate(0,-2.5)' });
    hit.addEventListener('click', e => openPop(k, e.clientX, e.clientY));
    g.append(sh, o, w, hl, hit); W.append(g); wireEls.set(k, w);""")
r = rep(r, "      tag.style.left = (a.x + b.x) / 2 + 'px'; tag.style.top = (a.y + b.y) / 2 + 'px';",
           "      tag.style.left = (a.x + b.x) / 2 + 'px'; tag.style.top = ((a.y + b.y) / 2 + .75 * sagOf(a, b)) + 'px';")
# indicador SysEx agora é um LED
r = rep(r, "  $('sx').classList.toggle('ok', S.sysex);", "  $('sx').className = 'led' + (S.sysex ? ' a' : '');")
# fader de andamento
r = rep(r, "  $('plTempo').textContent = Math.round(P.tempo * 100) + '%';",
           "  $('plTempo').textContent = Math.round(P.tempo * 100) + '%';\n  if (document.activeElement !== $('plTempoF')) $('plTempoF').value = Math.round(P.tempo * 100);")
r = rep(r, "$('plTempo').ondblclick = () => setTempo(1);",
           "$('plTempo').ondblclick = () => setTempo(1);\n$('plTempoF').addEventListener('input', e => setTempo(+e.target.value / 100));\n$('plTempoF').addEventListener('dblclick', () => setTempo(1));")
r = rep(r, "  $('plPreL').classList.toggle('dis', !SX.msgs.length);", "  $('plPreL').classList.toggle('dis', !SX.msgs.length);")
r = rep(r, "  for (const id of ['plPlay','plStop','plRew']) $(id).disabled = !has;",
           "  for (const id of ['plPlay','plStop','plRew']) $(id).disabled = !has;\n  $('plName').textContent = P.name || 'nenhum arquivo';")
# a barra do SysEx guarda o fim (100%) ao concluir: igual ao original
# ====================================================================== GRAVADOR
g = rd('grav.js')
# LED de áudio no cabeçalho
g = rep(g, """  const dot = $('#dot');
  dot.className = 'dot ' + (rec ? 'rec' : S.state === 'error' ? 'err' : 'ok');""",
           """  $('#dot').className = 'led ' + (rec ? 'r blink' : S.state === 'error' ? 'r' : 'g');
  $('#vst').innerHTML = rec ? '<span class="r">● REC</span>' : S.state === 'error' ? '<span class="r">SEM ENTRADA</span>' : 'PRONTO';
  $('#vpair').textContent = S.pairs ? pairLabel(S.pair).full.toUpperCase() : '—';
  { const p = getProc(); $('#vproc').textContent = (p.limiter ? 'LIM ' + String(p.thr).replace('.', ',') : 'LIM OFF') + ' · ' + (p.normalize ? 'NORM ' + Number(p.target).toFixed(1).replace('.', ',') : 'NORM OFF'); }""")
g = rep(g, "    $('#dot').className='dot err';", "    $('#dot').className='led r'; $('#vst').innerHTML='<span class=\"r\">MOTOR DESLIGADO</span>';")
g = rep(g, """    $('#pill').textContent= location.protocol === 'file:' ? 'gravador indisponível: abra pelo "Iniciar Gravador.bat"' : 'motor desligado — rode "Iniciar Gravador.bat"';""",
           """    $('#pill').textContent= 'motor de áudio desligado — abra o CFRecRouter.exe';""")
g = rep(g, "    ? `${S.deviceName} · ASIO · ${(S.samplerate/1000).toFixed(1)} kHz · ${S.bits}-bit${S.demo?' · DEMO':''}`",
           "    ? `${S.deviceName.toUpperCase()} · ASIO · ${(S.samplerate/1000).toFixed(1)} kHz · ${S.bits}-BIT${S.demo?' · DEMO':''}`")
# nome do arquivo no display principal
g = rep(g, """  $('#sub').innerHTML = rec
    ? `● ${esc(S.recName)} · ${fmtSize(S.frames*6)}` + (S.xruns ? ` · <span class="w">⚠ ${S.xruns} falha(s) de buffer — aumente o buffer ASIO no iD Mixer</span>` : '')
    : '&nbsp;';""", """  $('#sub').innerHTML = rec
    ? `${esc(S.recName)} <span class="dim">· ${fmtSize(S.frames*6)}</span>` + (S.xruns ? ` <span class="w">⚠ ${S.xruns} falha(s) de buffer</span>` : '')
    : (S.files && S.files[0] ? `<span class="dim">ÚLTIMA:</span> ${esc(S.files[0].name)}` : '<span class="dim">44,1 kHz · 24-bit · estéreo · WAV</span>');""")
# lista de arquivos (VFD)
g = g.replace("'<b style=\"color:var(--rec)\">⚠ clipe</b> · '", "'<span class=\"amb\">⚠ CLIPE</span> · '")
# medidores de LED (escada)
g = rep(g, "$('#scale').innerHTML = TICKS.map(t => `<span style=\"left:${pos(t)*100}%\">${t}</span>`).join('');",
"""$('#scale').innerHTML = TICKS.map(t => `<span style="left:${pos(t)*100}%">${t}</span>`).join('');
const NSEG = 44, ladEl = {}, ladState = {};
for (const k of ['L','R']){
  let h=''; for (let i=0;i<NSEG;i++){ const db = MIN_DB + (i+1)*(-MIN_DB)/NSEG; h += `<i class="${db > -3 ? 'rr' : db > -12 ? 'y' : ''}"></i>`; }
  $('#l'+k).innerHTML = h; ladEl[k] = [...$('#l'+k).children]; ladState[k] = {n:-1, pk:-1};
}
function setLadder(k, dispDb, holdDb){
  const n = Math.round(pos(dispDb) * NSEG), pk = holdDb > MIN_DB + .5 ? Math.min(NSEG-1, Math.max(0, Math.round(pos(holdDb) * NSEG) - 1)) : -1, st = ladState[k];
  if (n === st.n && pk === st.pk) return;
  const a = ladEl[k];
  for (let i=0;i<NSEG;i++){ const on = i < n; if (a[i].classList.contains('on') !== on) a[i].classList.toggle('on', on); }
  if (st.pk >= 0 && st.pk !== pk) a[st.pk].classList.remove('pk');
  if (pk >= n && pk >= 0) a[pk].classList.add('pk'); else if (pk >= 0) a[pk].classList.remove('pk');
  st.n = n; st.pk = pk;
}""")
g = rep(g, """    $('#c'+k).style.width = ((1 - pos(m.disp))*100) + '%';
    const hEl = $('#h'+k);
    hEl.style.left = `calc(${pos(m.hold)*100}% - 2px)`;
    hEl.style.opacity = m.hold > MIN_DB + 0.5 ? 1 : 0;""", "    setLadder(k, m.disp, m.hold);")
g = rep(g, "$('#s'+k).className = 'gled' + (!live ? '' : m.disp > -1 ? ' over' : m.disp > -6 ? ' hot' : ' on');",
           "$('#s'+k).className = 'led' + (!live ? '' : m.disp > -1 ? ' r' : m.disp > -6 ? ' a' : ' g');")
# mini medidores nos botões de entrada: cor fixa verde (o amarelo/vermelho só no medidor principal)
g = rep(g, "      el.style.background = allDisp[c] > -1 ? 'var(--rec)' : allDisp[c] > -6 ? 'var(--warn)' : 'var(--ok)'; }",
           "      el.style.background = allDisp[c] > -1 ? 'var(--rd)' : allDisp[c] > -6 ? 'var(--ye)' : 'var(--gr)'; }")
g = g.replace("$('#maphint').innerHTML = !withSig.length ? 'Nenhuma entrada com sinal no momento.'", "$('#maphint').innerHTML = !withSig.length ? 'NENHUMA ENTRADA COM SINAL NO MOMENTO.'")
# forma de onda em cor de VFD
g = rep(g, "  g.fillStyle = '#1c2128'; g.fillRect(0, mid-0.5, W, 1);", "  g.fillStyle = 'rgba(127,243,255,.15)'; g.fillRect(0, mid-0.5, W, 1);")
g = rep(g, "      g.fillStyle = x / W <= frac ? '#5ef0b8' : '#3b4552';", "      g.fillStyle = x / W <= frac ? '#7ff3ff' : 'rgba(127,243,255,.28)';")
g = rep(g, "    g.fillStyle = '#6c7584'; g.font = '12px system-ui'; g.textAlign = 'center';", "    g.fillStyle = 'rgba(127,243,255,.5)'; g.font = '11px Consolas, monospace'; g.textAlign = 'center';")
g = rep(g, "  if (GP.name && dur){ g.fillStyle = '#fff'; g.fillRect(Math.round(frac*W)-1, 0, 2, H); }",
           "  if (GP.name && dur){ g.fillStyle = '#ffffff'; g.shadowColor = '#7ff3ff'; g.shadowBlur = 6; g.fillRect(Math.round(frac*W)-1, 0, 2, H); g.shadowBlur = 0; }")
g = rep(g, "  $('#gpName').innerHTML = esc(name) + `<small>${f ? fmtDur(f.dur) + ' · ' + fmtSize(f.size) : ''}${f && f.proc && f.proc.clips ? ' · ⚠ clipe na fonte' : ''}</small>`;",
           "  $('#gpName').innerHTML = 'Conferência' + `<small>${esc(name)}${f && f.proc && f.proc.clips ? ' · ⚠ clipe' : ''}</small>`;")
g = rep(g, "  document.querySelectorAll('#rx .g-list li').forEach(li => li.classList.toggle('cur', li.dataset.name === name));",
           "  document.querySelectorAll('#list li').forEach(li => li.classList.toggle('cur', li.dataset.name === name));")
# remover a interface usada pelo "Gravar junto"
a = g.index("// interface usada pelo Player MIDI (REC sincronizado)")
b = g.index("// sinal de vida para o motor")
g = g[:a] + g[b:]
g = rep(g, "    busy = true; GP.au.pause();\n", "", 1) if "    busy = true; GP.au.pause();\n" in g else g
# knobs (controlam os <select> escondidos)
g = rep(g, "// sinal de vida para o motor", r"""// ---- knobs: arrastar na vertical, roda do mouse, setas do teclado ou clique (±)
function knobify(el){
  const sel = document.getElementById(el.dataset.for), rev = el.dataset.rev === '1';
  el.innerHTML = '<svg class="sc" viewBox="0 0 104 96"></svg><div class="sk"></div><div class="cap"></div><div class="ptr"></div><div class="val"></div>';
  const n = sel.options.length; let s = '';
  for (let i = 0; i < n; i++){ const t = (-135 + 270 * i / (n - 1)) * Math.PI / 180, big = i === 0 || i === n - 1;
    const r1 = 36, r2 = big ? 43 : 40; s += `<line x1="${52 + r1*Math.sin(t)}" y1="${48 - r1*Math.cos(t)}" x2="${52 + r2*Math.sin(t)}" y2="${48 - r2*Math.cos(t)}" stroke="#1a1c1f" stroke-width="${big ? 2.2 : 1.5}" stroke-linecap="round"/>`; }
  el.querySelector('.sc').innerHTML = s;
  const idx = () => { const i = sel.selectedIndex < 0 ? 0 : sel.selectedIndex; return rev ? n - 1 - i : i; };
  const setIdx = j => { j = Math.max(0, Math.min(n - 1, j)); const i = rev ? n - 1 - j : j; if (i !== sel.selectedIndex){ sel.selectedIndex = i; sel.dispatchEvent(new Event('change')); } paint(); };
  const paint = () => { el.querySelector('.ptr').style.setProperty('--a', (-135 + 270 * idx() / (n - 1)) + 'deg');
    el.querySelector('.val').textContent = sel.options[sel.selectedIndex]?.text || ''; el.classList.toggle('dis', sel.disabled); };
  let drag = null;
  el.addEventListener('pointerdown', e => { if (sel.disabled) return; el.setPointerCapture(e.pointerId); drag = { y:e.clientY, j:idx(), moved:false, x:e.clientX }; });
  el.addEventListener('pointermove', e => { if (!drag) return; const d = Math.round((drag.y - e.clientY) / 18); if (d) drag.moved = true; setIdx(drag.j + d); });
  el.addEventListener('pointerup', e => { if (!drag) return;
    if (!drag.moved){ const r = el.getBoundingClientRect(); setIdx(idx() + (e.clientX < r.left + r.width/2 ? -1 : 1)); } drag = null; });
  el.addEventListener('wheel', e => { if (sel.disabled) return; e.preventDefault(); setIdx(idx() + (e.deltaY < 0 ? 1 : -1)); }, {passive:false});
  el.addEventListener('keydown', e => { if (sel.disabled) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight'){ e.preventDefault(); setIdx(idx() + 1); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft'){ e.preventDefault(); setIdx(idx() - 1); } });
  sel.addEventListener('change', paint);
  setInterval(paint, 300);               // acompanha o bloqueio durante a gravação
  paint();
}
document.querySelectorAll('.knob[data-for]').forEach(knobify);

// sinal de vida para o motor""")
# barra de espaço não deve acionar quando o foco estiver num knob? (knob não é campo de texto: grava normalmente)

# ====================================================================== montagem
t = rd('template.html')
t = t.replace('{{FAVICON}}', b64('fav.png')).replace('{{LOGO}}', b64('logo.jpg')).replace('{{ICON}}', b64('icon256.png'))
t = t.replace('{{POPUPS}}', rd('popups.html')).replace('{{ROUTER_JS}}', r).replace('{{GRAV_JS}}', g)
out = os.path.join(B, '..', 'src', 'cfrecrouter.html')
open(out, 'w', encoding='utf-8').write(t)
print('ok', len(t))
