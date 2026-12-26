// Pantalla «Acordes»: tocar en vivo, escuchar una canción por el micro y analizar archivos.
import { chordName, keyName, chordNotes, chromaFromDb, chordScores, bestChord, preferSimple, sameChord, sameFamily, analyzeSong, ANALYSIS_VERSION, detectKey, keyFromChords, keySignature, chordShare, ChordTracker, tuningOf, tuningCents, templateIndex } from './chords.js?v=19';
import { guitarSvg, pianoSvg } from './chordshapes.js?v=19';

export function initChords({ $, engine, settings, saveSettings, toast, db, esc, startMic, isActive, onPractice = () => {} }) {
  const notation = () => settings.notation;
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let mode = settings.chMode || 'live';

  // ---------- Modo ----------
  const modeBtns = document.querySelectorAll('[data-chmode]');
  function setMode(m) {
    mode = m;
    settings.chMode = m;
    saveSettings();
    modeBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.chmode === m)));
    $('#chLive').hidden = m !== 'live';
    $('#chListen').hidden = m !== 'listen';
    $('#chSong').hidden = m !== 'song';
    if (m === 'live') startMic();
    else if (m === 'listen') paintListen();
    else { renderLibrary(); }
  }
  modeBtns.forEach((b) => (b.onclick = () => setMode(b.dataset.chmode)));

  const instrument = () => document.querySelector('input[name=chInst]:checked')?.value || 'guitar';
  const diagram = (ch, size) => (instrument() === 'piano' ? pianoSvg(chordNotes(ch), ch.root, { size: size * 1.4 }) : guitarSvg(ch, { size }));

  // ---------- En vivo (Tocar) ----------
  // Afinación estimada sobre la marcha (con olvido lento) para instrumentos o grabaciones no afinados a La 440
  const decayTune = (acc) => { acc.x *= 0.985; acc.y *= 0.985; return acc; };
  const lv = { chroma: null, bass: null, tracker: new ChordTracker({ switchCost: 8, minHold: 0.45 }), tune: { x: 0, y: 0 },
    current: null, runnerUp: null, history: [], lastEval: 0, quietSince: 0 };
  function liveFrame(now) {
    if (now - lv.lastEval < 90) return;
    lv.lastEval = now;
    const db = engine.getSpectrum();
    if (!db) return;
    const fr = chromaFromDb(db, engine.ctx.sampleRate, tuningCents(lv.tune));
    const a = 0.35;
    lv.chroma = lv.chroma ? lv.chroma.map((v, i) => v * (1 - a) + fr.chroma[i] * a) : fr.chroma;
    lv.bass = lv.bass ? lv.bass.map((v, i) => v * (1 - a) + fr.bass[i] * a) : fr.bass;
    if (!engine.gateOpen) {
      if (!lv.quietSince) lv.quietSince = now;
      if (now - lv.quietSince > 1100 && lv.current) { lv.current = null; lv.runnerUp = null; lv.tracker.reset(); paintLive(); }
      return;
    }
    lv.quietSince = 0;
    tuningOf(fr.peaks, decayTune(lv.tune));
    const r = lv.tracker.update(chordScores({ chroma: lv.chroma, bass: lv.bass }), now / 1000);
    const runner = r.margin < 0.35 ? r.runnerUp : null; // duda real: enseñar la alternativa
    if (r.changed || !sameChord(runner, lv.runnerUp)) {
      if (r.changed) {
        // mismo acorde con otro matiz (Lam → Lam7): se corrige, no cuenta como cambio
        // en orden de aparición: cada acorde nuevo se añade al final
        if (sameFamily(r.chord, lv.current) && lv.history.length) lv.history[lv.history.length - 1] = r.chord;
        else { lv.history.push(r.chord); if (lv.history.length > 60) lv.history.shift(); }
        lv.current = r.chord;
      }
      lv.runnerUp = runner;
      paintLive();
    }
  }
  $('#chClear').onclick = () => { lv.history = []; paintLive(); };
  function paintLive() {
    const ch = lv.current;
    $('#chNow').textContent = ch ? chordName(ch, notation()) : '–';
    $('#chNow').classList.toggle('idle', !ch);
    $('#chNowSub').textContent = ch
      ? `${chordNotes(ch).map((pc) => chordName({ root: pc, type: 'maj' }, notation())).join(' · ')}${lv.runnerUp ? ` · o ${chordName(lv.runnerUp, notation())}` : ''}`
      : engine.running ? 'Escuchando… toca o canta un acorde' : 'Activa el micro y toca un acorde';
    $('#chDiagram').innerHTML = ch ? diagram(ch, 120) : '';
    $('#chHistory').innerHTML = lv.history.length
      ? lv.history.map((c, i) => `<span class="chord-chip${i === lv.history.length - 1 && lv.current ? ' now' : ''}">${chordName(c, notation())}</span>`).join('')
      : '<span class="muted">Aún no hay acordes</span>';
  }

  // ---------- Canción ----------
  let song = null; // { id, name, result, audio(Blob) }
  let url = null;
  const audio = $('#chAudio');
  const capoSel = $('#chCapo');
  capoSel.innerHTML = Array.from({ length: 10 }, (_, i) => `<option value="${i}">${i === 0 ? 'No' : 'Traste ' + i}</option>`).join('');
  const shift = () => (song?.transpose || 0);
  const capo = () => (song?.capo || 0);
  // acorde que suena (transpuesto) y forma a tocar con cejilla
  const sounding = (ch) => (ch ? { ...ch, root: (ch.root + shift() + 120) % 12 } : null);
  const shape = (ch) => (ch ? { ...ch, root: (ch.root + shift() - capo() + 120) % 12 } : null);
  const label = (ch) => (ch ? (capo() ? `${chordName(shape(ch), notation())}` : chordName(sounding(ch), notation())) : 'N.C.');

  async function renderLibrary() {
    const list = (await db.all('chordsongs')).sort((a, b) => b.date - a.date);
    $('#chLibrary').innerHTML = list.length
      ? list.map((s) => `<button class="row-item" data-chsong="${s.id}">
          <span class="row-text"><span class="row-title">${esc(s.name)}</span>
          <span class="row-sub">${keyName(s.result.key, notation())}${s.result.bpm ? ` · ${s.result.bpm} BPM` : ''} · ${fmt(s.result.duration)} · ${new Set(s.result.chords.filter((c) => c.chord).map((c) => chordName(c.chord))).size} acordes</span></span></button>`).join('')
      : '<div class="empty"><b>Sin canciones todavía</b>Elige un archivo y verás sus acordes, tonalidad y tempo.</div>';
    document.querySelectorAll('[data-chsong]').forEach((b) => (b.onclick = async () => openSong(await db.get('chordsongs', b.dataset.chsong))));
  }

  /** Interfaz de progreso a partir de una caja con barra y texto. */
  const progressUI = (box, bar, text) => ({
    start() { box.hidden = false; bar.style.width = '0%'; },
    status(t) { text.textContent = t; },
    progress(p) { bar.style.width = `${Math.round(p * 100)}%`; },
    done() { box.hidden = true; },
  });

  /** Decodifica y analiza un audio (archivo o grabación). Devuelve el resultado del análisis. */
  async function analyzeBlob(blob, ui) {
    ui.start();
    ui.status('Leyendo el audio…');
    const ctx = await engine.ensureContext();
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    // mezcla a mono y reduce a ~22 kHz (suficiente para acordes y el doble de rápido)
    const factor = buf.sampleRate >= 44100 ? 2 : 1;
    const len = Math.floor(buf.length / factor);
    const mono = new Float32Array(len);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        let sum = 0;
        for (let k = 0; k < factor; k++) sum += d[i * factor + k];
        mono[i] += sum / factor / buf.numberOfChannels;
      }
    }
    ui.status('Buscando acordes, tonalidad y tempo…');
    const result = await analyzeSong(mono, buf.sampleRate / factor, (p) => ui.progress(p));
    ui.done();
    return result;
  }

  /** Analiza y guarda en la biblioteca un audio nuevo. */
  async function analyzeAudio(blob, name, ui) {
    const result = await analyzeBlob(blob, ui);
    const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, date: Date.now(), result, audio: blob, transpose: 0, capo: 0 };
    await db.put('chordsongs', rec);
    return rec;
  }

  $('#chFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const ui = progressUI($('#chProgress'), $('#chProgressBar'), $('#chProgressText'));
    try {
      openSong(await analyzeAudio(file, file.name.replace(/\.[^.]+$/, ''), ui));
    } catch (err) {
      console.error(err);
      ui.done();
      toast('No se pudo leer ese archivo de audio.');
    }
  };

  // ---------- Escuchar canción (micro) ----------
  // Ventana más larga que en «Tocar» y preferencia por la tonalidad: una mezcla con voz,
  // bajo y batería necesita más contexto para decidir el acorde.
  const newListenTracker = () => new ChordTracker({ switchCost: 11, minHold: 0.9, decide: 0.65 });
  const ls = { on: false, t0: 0, chroma: null, bass: null, keyChroma: new Float64Array(12), key: null, keyAt: 0,
    tracker: newListenTracker(), tune: { x: 0, y: 0 }, current: null, runnerUp: null, log: [], lastEval: 0, quietSince: 0 };

  function paintListen() {
    const ch = ls.current;
    $('#lsNow').textContent = ch ? chordName(ch, notation()) : '–';
    $('#lsNow').classList.toggle('idle', !ch);
    $('#lsSub').textContent = ls.on
      ? (ch ? chordNotes(ch).map((pc) => chordName({ root: pc, type: 'maj' }, notation())).join(' · ') + (ls.runnerUp ? ` · o ${chordName(ls.runnerUp, notation())}` : '') : 'Escuchando…')
      : 'Pon una canción cerca del móvil y pulsa Escuchar';
    $('#lsDiagram').innerHTML = ch ? diagram(ch, 120) : '';
    $('#lsKey').innerHTML = ls.key ? `Tonalidad: <b>${keyName(ls.key, notation())}</b>` : 'Tonalidad: —';
    $('#lsLog').innerHTML = ls.log.length
      ? ls.log.map((e, i) => `<span class="ll${i === ls.log.length - 1 && ls.on ? ' now' : ''}"><small>${fmt(e.t)}</small>${chordName(e.ch, notation())}</span>`).join('')
      : '<span class="muted">Aún no hay acordes</span>';
  }

  function listenFrame(now) {
    if (!ls.on) return;
    $('#lsTimer').textContent = fmt((now - ls.t0) / 1000);
    if (now - ls.lastEval < 120) return;
    ls.lastEval = now;
    const db = engine.getSpectrum();
    if (!db) return;
    const fr = chromaFromDb(db, engine.ctx.sampleRate, tuningCents(ls.tune));
    const a = 0.25;
    ls.chroma = ls.chroma ? ls.chroma.map((v, i) => v * (1 - a) + fr.chroma[i] * a) : fr.chroma;
    ls.bass = ls.bass ? ls.bass.map((v, i) => v * (1 - a) + fr.bass[i] * a) : fr.bass;
    if (!engine.gateOpen) {
      if (!ls.quietSince) ls.quietSince = now;
      if (now - ls.quietSince > 1500 && ls.current) { ls.current = null; ls.runnerUp = null; ls.tracker.reset(); paintListen(); }
      return;
    }
    ls.quietSince = 0;
    tuningOf(fr.peaks, ls.tune); // en una canción la afinación es fija: se acumula sin olvido
    for (let i = 0; i < 12; i++) ls.keyChroma[i] += fr.chroma[i];
    // la tonalidad se estima a partir de los 6 s y se revisa cada 2 s
    if (now - ls.t0 > 6000 && now - ls.keyAt > 2000) {
      ls.keyAt = now;
      // tonalidad: cromagrama afinado con los acordes ya escuchados (duración de cada uno)
      const segs = ls.log.map((e, i) => ({ start: e.t, end: ls.log[i + 1]?.t ?? (now - ls.t0) / 1000, chord: e.ch }));
      const k = keyFromChords(segs, detectKey(ls.keyChroma)) || detectKey(ls.keyChroma);
      if (!ls.key || k.root !== ls.key.root || k.mode !== ls.key.mode) { ls.key = k; paintListen(); }
    }
    const raw = bestChord({ chroma: ls.chroma, bass: ls.bass }, ls.key);
    const sc = raw.scores;
    // «séptimas fantasma» en los cambios: si la triada puntúa casi igual, la cuatriada no puede ganarle
    const simple = preferSimple(raw, 0.05);
    if (simple.type !== raw.type) sc[templateIndex(raw.root, raw.type)] = simple.score - 0.001;
    const r = ls.tracker.update(sc, now / 1000);
    const runner = r.margin < 0.35 ? r.runnerUp : null;
    if (r.changed || !sameChord(runner, ls.runnerUp)) {
      if (r.changed) {
        // mismo acorde con otro matiz (Lam → Lam7): se corrige la entrada, no se añade otra
        if (sameFamily(r.chord, ls.current) && ls.log.length) ls.log[ls.log.length - 1].ch = r.chord;
        else { ls.log.push({ t: (now - ls.t0) / 1000, ch: r.chord }); if (ls.log.length > 200) ls.log.shift(); }
        ls.current = r.chord;
      }
      ls.runnerUp = runner;
      paintListen();
    }
  }

  async function startListening() {
    if (!(await startMic())) return;
    if (engine.rec) { toast('Hay otra grabación en marcha.'); return; }
    Object.assign(ls, { on: true, t0: performance.now(), chroma: null, bass: null, keyChroma: new Float64Array(12), key: null, keyAt: 0,
      tracker: newListenTracker(), tune: { x: 0, y: 0 }, current: null, runnerUp: null, log: [], quietSince: 0 });
    engine.startRecording(true);
    $('#lsRec').classList.add('recording');
    $('#lsRec').setAttribute('aria-label', 'Parar y analizar');
    paintListen();
  }

  async function stopListening() {
    ls.on = false;
    $('#lsRec').classList.remove('recording');
    $('#lsRec').setAttribute('aria-label', 'Escuchar canción');
    const res = await engine.stopRecording();
    const secs = (performance.now() - ls.t0) / 1000;
    paintListen();
    if (!res?.blob || secs < 8) {
      if (secs < 8) toast('Escucha al menos 8 segundos para analizar la canción.');
      return;
    }
    const ui = progressUI($('#lsProgress'), $('#lsProgressBar'), $('#lsProgressText'));
    try {
      const d = new Date();
      const rec = await analyzeAudio(res.blob, `Escucha · ${d.toLocaleDateString('es', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`, ui);
      setMode('song');
      openSong(rec);
      toast('Canción analizada y guardada en Archivo.');
    } catch (err) {
      console.error(err);
      ui.done();
      toast('No se pudo analizar la grabación; arriba tienes los acordes escuchados.');
    }
  }
  $('#lsRec').onclick = () => (ls.on ? stopListening() : startListening());

  async function reanalyze() {
    if (!song?.audio) return toast('Esta canción no tiene audio guardado.');
    const btns = [$('#chReanalyze'), $('#chOldBtn')];
    btns.forEach((b) => (b.disabled = true));
    const label = $('#chReanalyze span');
    label.textContent = 'Analizando…';
    const ui = { start() {}, done() {}, status() {}, progress(p) { label.textContent = `Analizando… ${Math.round(p * 100)} %`; } };
    try {
      const result = await analyzeBlob(song.audio, ui);
      const rec = { ...song, result, date: Date.now() }; // conserva tono, cejilla y nombre
      await db.put('chordsongs', rec);
      openSong(rec);
      toast('Acordes actualizados.');
    } catch (err) {
      console.error(err);
      toast('No se pudo volver a analizar.');
    } finally {
      $('#chReanalyze span').textContent = 'Volver a analizar';
      btns.forEach((b) => (b.disabled = false));
    }
  }
  $('#chReanalyze').onclick = reanalyze;
  $('#chOldBtn').onclick = reanalyze;

  function openSong(rec) {
    song = rec;
    $('#chOld').hidden = (rec.result?.version || 1) >= ANALYSIS_VERSION;
    $('#chPick').hidden = true;
    $('#chPlayer').hidden = false;
    $('#chTitle').textContent = rec.name;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(rec.audio);
    audio.src = url;
    paintTransport();
    audio.playbackRate = 1;
    $('#chSpeed').value = '1';
    capoSel.value = String(rec.capo || 0);
    loop = null;
    $('#chLoop').setAttribute('aria-pressed', 'false');
    paintSong(true);
    window.scrollTo(0, 0);
  }
  $('#chClose').onclick = () => {
    audio.pause();
    song = null;
    $('#chPlayer').hidden = true;
    $('#chPick').hidden = false;
    renderLibrary();
  };
  $('#chDelete').onclick = async () => {
    if (!song || !confirm(`¿Eliminar «${song.name}» de la biblioteca?`)) return;
    await db.del('chordsongs', song.id);
    $('#chClose').onclick();
  };
  const persist = () => song && db.put('chordsongs', song);
  $('#chTrUp').onclick = () => { song.transpose = Math.min(6, (song.transpose || 0) + 1); persist(); paintSong(true); };
  $('#chTrDown').onclick = () => { song.transpose = Math.max(-6, (song.transpose || 0) - 1); persist(); paintSong(true); };
  capoSel.onchange = () => { song.capo = +capoSel.value; persist(); paintSong(true); };
  $('#chSpeed').onchange = (e) => { audio.playbackRate = +e.target.value; if (song) paintInfo(); };
  document.querySelectorAll('input[name=chInst]').forEach((r) => (r.onchange = () => { paintSong(true); paintLive(); }));

  let loop = null;
  $('#chLoop').onclick = () => {
    if (loop) { loop = null; }
    else {
      const segs = song.result.chords;
      const i = currentIndex(audio.currentTime);
      const a = segs[Math.max(0, i)], b = segs[Math.min(segs.length - 1, i + 3)];
      loop = { start: a.start, end: b.end };
    }
    $('#chLoop').setAttribute('aria-pressed', String(!!loop));
    paintSong(true);
  };

  function currentIndex(t) {
    const segs = song.result.chords;
    let i = segs.findIndex((s) => t >= s.start && t < s.end);
    if (i < 0) i = t >= (segs[segs.length - 1]?.end ?? 0) ? segs.length - 1 : 0;
    return i;
  }

  // ---------- Tonalidad, armadura, acordes principales y tempo ----------
  const bpmOf = () => (song?.result?.bpm ? song.result.bpm * (song.bpmFactor || 1) : null);
  function paintInfo() {
    const r = song.result, tr = song.transpose || 0, n = notation();
    const sig = keySignature(r.key, n, tr);
    const sigText = sig.count === 0 ? 'Sin alteraciones' : `${sig.count} ${sig.accidental === '#' ? '♯' : '♭'}`;
    const share = chordShare(r.chords).slice(0, 5);
    const bpm = bpmOf(), rate = audio.playbackRate || 1, practice = bpm ? Math.round(bpm * rate) : null;
    // línea compacta arriba (siempre a la vista) y panel completo debajo del reproductor
    $('#chMeta').innerHTML = `<span class="chip">${keyName(r.key, n, tr)}</span><span class="chip">${sig.count ? `${sig.count}${sig.accidental === '#' ? '♯' : '♭'}` : 'Sin alteraciones'}</span>${bpm ? `<span class="chip">${Math.round(bpm)} BPM</span>` : ''}<span class="chip">${fmt(r.duration)}</span>${capo() ? `<span class="chip">Cejilla ${capo()}: formas mostradas</span>` : ''}`;
    $('#chInfo').innerHTML = `
      <div class="si-box"><span>Tonalidad</span><b>${keyName(r.key, n, tr)}</b>
        <small>Gira en torno a <b>${chordName(sig.tonic, n)}</b> · relativa: ${keyName(sig.relative, n)}</small></div>
      <div class="si-box"><span>Armadura</span><b>${sigText}</b><small>${sig.notes.length ? sig.notes.join(' · ') : 'Ni sostenidos ni bemoles'}</small></div>
      <div class="si-box si-tempo-box"><span>Tempo</span><b>${bpm ? `${Math.round(bpm)} BPM` : '—'}</b>
        ${bpm ? `<div class="si-tempo-row" role="group" aria-label="Corregir tempo detectado">
          <button data-f="0.5" aria-pressed="${song.bpmFactor === 0.5}">½×</button><button data-f="1" aria-pressed="${!song.bpmFactor || song.bpmFactor === 1}">Tal cual</button><button data-f="2" aria-pressed="${song.bpmFactor === 2}">2×</button></div>` : '<small>No se ha podido detectar</small>'}</div>
      ${share.length ? `<div class="si-box si-wide"><span>Acordes principales</span><div class="si-share">${share.map((x) => `<span>${label(x.chord)}<small>${Math.round(x.share * 100)} %</small></span>`).join('')}</div></div>` : ''}
      ${bpm ? `<button id="chPractice" class="btn btn-light practice-btn si-wide">Practicar con el metrónomo a ${practice} BPM${rate !== 1 ? ` (velocidad ${String(rate).replace('.', ',')}×)` : ''}</button>` : ''}`;
    $('#chInfo').querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { song.bpmFactor = +b.dataset.f; persist(); paintInfo(); }));
    $('#chPractice')?.addEventListener('click', () => { audio.pause(); onPractice(practice); });
  }

  let lastIdx = -1;
  function paintSong(full = false) {
    if (!song) return;
    const r = song.result;
    const segs = r.chords;
    const t = smoothTime();
    const i = currentIndex(t);
    if (full) {
      const tr = song.transpose || 0;
      $('#chTr').textContent = tr > 0 ? `+${tr}` : String(tr);
      paintInfo();
      buildTimeline(segs, r.duration);
      const uniq = [];
      for (const s of segs) if (s.chord && !uniq.some((u) => sameChord(u, s.chord))) uniq.push(s.chord);
      $('#chAll').innerHTML = uniq.map((c) => `<div class="chord-card"><b>${label(c)}</b>${diagram(shape(c), 84)}</div>`).join('') || '<span class="muted">No se detectaron acordes claros.</span>';
      lastIdx = -1;
    }
    if (i !== lastIdx) {
      lastIdx = i;
      const cur = segs[i]?.chord ?? null;
      const next = segs.slice(i + 1).find((s) => s.chord)?.chord ?? null;
      $('#chSongNow').textContent = label(cur);
      $('#chSongNext').textContent = next ? label(next) : '–';
      $('#chSongDiagram').innerHTML = cur ? diagram(shape(cur), 120) : '';
      const tl = $('#chTimeline');
      tl.querySelectorAll('.tl-chord.on').forEach((b) => b.classList.remove('on'));
      tl.querySelector(`[data-k="${i}"]`)?.classList.add('on');
    }
    placeHead(t);
    $('#chTime').textContent = fmt(t);
  }

  // ---------- Controles propios: reproducir/pausa, ±5 s y tiempo ----------
  // (el reproductor del navegador no siempre cambia su símbolo; este sí, siempre)
  const playBtn = $('#chPlay');
  function paintTransport() {
    const playing = !audio.paused;
    playBtn.innerHTML = `<svg><use href="#i-${playing ? 'pause' : 'play'}"/></svg>`;
    playBtn.classList.toggle('is-play', !playing);
    playBtn.setAttribute('aria-label', playing ? 'Pausa' : 'Reproducir');
    $('#chDur').textContent = fmt(song?.result?.duration || audio.duration || 0);
  }
  playBtn.onclick = () => { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); };
  const skip = (d) => {
    const dur = song?.result?.duration || audio.duration || 0;
    audio.currentTime = Math.max(0, Math.min(dur - 0.05, (audio.currentTime || 0) + d));
    Object.assign(clock, { raw: audio.currentTime, base: audio.currentTime, at: performance.now(), shown: audio.currentTime });
    userUntil = 0;
    paintSong();
  };
  $('#chBack').onclick = () => skip(-5);
  $('#chFwd').onclick = () => skip(5);
  for (const ev of ['play', 'pause', 'ended', 'loadedmetadata']) audio.addEventListener(ev, paintTransport);

  // ---------- Reloj suave de reproducción ----------
  // audio.currentTime se actualiza a trompicones (en Safari ~4 veces/s). En cada fotograma se
  // estima la posición con el reloj de alta precisión y se corrige suavemente con la real.
  const clock = { raw: -1, base: 0, at: 0, shown: 0 };
  function smoothTime() {
    const raw = audio.currentTime || 0, now = performance.now();
    if (audio.paused) { Object.assign(clock, { raw, base: raw, at: now, shown: raw }); return raw; }
    if (raw !== clock.raw) { clock.raw = raw; clock.base = raw; clock.at = now; }
    const est = clock.base + ((now - clock.at) / 1000) * (audio.playbackRate || 1);
    // nunca ir hacia atrás por una corrección pequeña; los saltos grandes (buscar) se aplican tal cual
    clock.shown = Math.abs(est - clock.shown) > 0.5 || est >= clock.shown ? est : clock.shown;
    return clock.shown;
  }

  // ---------- Línea de acordes con cabezal ----------
  // Bloques a escala de tiempo (PX píxeles por segundo) y un cabezal que avanza con la música.
  // Se puede desplazar con el dedo, la rueda/trackpad o arrastrando; tocar salta a ese momento.
  const PX = 40, PAD = 16;
  const tl = $('#chTimeline');
  let userUntil = 0; // mientras el usuario mira otra parte, no se recoloca sola
  let drag = null;

  function buildTimeline(segs, dur) {
    const ticks = [];
    for (let t = 0; t <= dur; t += 5) {
      ticks.push(`<span class="tl-tick${t % 10 === 0 ? ' major' : ''}" style="left:${PAD + t * PX}px">${t % 10 === 0 ? fmt(t) : ''}</span>`);
    }
    tl.innerHTML = `<div class="tl-track" style="width:${PAD * 2 + dur * PX}px">
      ${segs.map((s, k) => `<button class="tl-chord${s.chord ? '' : ' nc'}${loop && s.start >= loop.start && s.end <= loop.end ? ' loop' : ''}" role="listitem" data-k="${k}"
        style="left:${PAD + s.start * PX}px;width:${Math.max(2, (s.end - s.start) * PX - 3)}px" aria-label="${s.chord ? label(s.chord) : 'Sin acorde'} en ${fmt(s.start)}" tabindex="-1">${s.chord ? label(s.chord) : ''}</button>`).join('')}
      <div class="tl-ruler">${ticks.join('')}</div>
      <div class="tl-head" id="chHead"></div>
    </div>`;
    lastIdx = -1;
    placeHead(audio.currentTime || 0, true);
  }

  function placeHead(t, force = false) {
    const head = $('#chHead');
    if (!head) return;
    const x = PAD + t * PX;
    head.style.transform = `translate3d(${x}px,0,0)`;
    if (force || performance.now() > userUntil) {
      // desplazamiento continuo (con decimales) para que la línea avance sin saltos
      const want = Math.max(0, x - tl.clientWidth * 0.35);
      if (force || Math.abs(tl.scrollLeft - want) > 0.25) tl.scrollLeft = want;
    }
  }

  const seekTo = (clientX) => {
    const track = tl.querySelector('.tl-track');
    if (!track || !song) return;
    const t = Math.max(0, Math.min(song.result.duration - 0.05, (clientX - track.getBoundingClientRect().left - PAD) / PX));
    audio.currentTime = t;
    userUntil = 0;
    Object.assign(clock, { raw: t, base: t, at: performance.now(), shown: t });
    paintSong();
    placeHead(t, true);
  };
  const userIsLooking = () => { userUntil = performance.now() + 3500; };
  tl.addEventListener('wheel', (e) => {
    userIsLooking();
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { tl.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
  tl.addEventListener('touchstart', userIsLooking, { passive: true });
  tl.addEventListener('scroll', () => { if (drag || performance.now() < userUntil) userIsLooking(); }, { passive: true });
  tl.addEventListener('pointerdown', (e) => {
    userIsLooking();
    drag = { x: e.clientX, left: tl.scrollLeft, moved: false, mouse: e.pointerType === 'mouse' };
    if (drag.mouse) tl.setPointerCapture(e.pointerId);
  });
  tl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 5) drag.moved = true;
    if (drag.mouse && drag.moved) { tl.scrollLeft = drag.left - dx; userIsLooking(); }
  });
  const endDrag = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved && e.type === 'pointerup') seekTo(e.clientX); // un toque sin arrastrar: saltar ahí
  };
  tl.addEventListener('pointerup', endDrag);
  tl.addEventListener('pointercancel', endDrag);

  audio.addEventListener('seeked', () => paintSong());
  audio.addEventListener('timeupdate', () => { if (audio.paused) paintSong(); });

  return {
    onShow() {
      modeBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.chmode === mode)));
      $('#chLive').hidden = mode !== 'live';
      $('#chListen').hidden = mode !== 'listen';
      $('#chSong').hidden = mode !== 'song';
      if (mode === 'song') { if (!song) renderLibrary(); else paintSong(true); }
      else if (mode === 'listen') paintListen();
      else paintLive();
    },
    onFrame(now) {
      if (mode === 'live' && engine.running) liveFrame(now);
      if (mode === 'listen') listenFrame(now);
      if (mode === 'song' && song && !audio.paused) {
        if (loop && audio.currentTime >= loop.end) audio.currentTime = loop.start;
        paintSong();
      }
    },
    onLeave() { audio.pause(); },
    repaint() { paintLive(); paintListen(); if (song) paintSong(true); },
  };
}
