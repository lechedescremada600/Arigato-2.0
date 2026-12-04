(function initNihongoPuenteEngine() {
  const BUILD_VER = '20261204';
  const DAILY_NEW_LIMIT = 10;

  /* =========================================================
     1. PURGE STALE SERVICE WORKERS & CACHES (C.4)
  ========================================================= */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      if (regs.length > 0) {
        Promise.all(regs.map((r) => r.unregister())).then(() => {
          if ('caches' in window) {
            caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).catch(() => {});
          }
          if (!sessionStorage.getItem('sw_cleared_' + BUILD_VER)) {
            sessionStorage.setItem('sw_cleared_' + BUILD_VER, '1');
            window.location.reload();
          }
        });
      }
    }).catch(() => {});
  }

  if (!state.blockMastery) state.blockMastery = {};
  if (!Array.isArray(state.completedLessons)) state.completedLessons = [];
  if (!Array.isArray(state.practicedChars)) state.practicedChars = [];
  if (!Array.isArray(state.leeches)) state.leeches = [];
  if (!Array.isArray(state.srs)) state.srs = [];

  const todayKey = () => new Date().toISOString().slice(0, 10);
  function ensureDailyBudget() {
    const t = todayKey();
    if (!state.srsDaily || state.srsDaily.date !== t) {
      state.srsDaily = { date: t, newCount: 0 };
    }
  }
  ensureDailyBudget();

  window._freeMode = false;
  window._introRomajiOn = true;
  window._drillLessonId = null;
  window._drillIdx = 0;
  window._sovIdx = 0;
  window._sovPicked = [];
  window._sovFeedback = null;
  window._shadowIdx = 0;
  window._speakIdx = 0;
  let speakTimer = null;

  const hasDone = (reqId) => !reqId || state.completedLessons.includes(reqId);
  const isLessonUnlocked = (l) => window._freeMode || !l.prereq || hasDone(l.prereq);
  const hasDoneForSrs = (card) => Boolean(card && (card.userAdded || (card.reqLesson && state.completedLessons.includes(card.reqLesson))));

  window.toggleIntroRomaji = function () {
    window._introRomajiOn = !window._introRomajiOn;
    renderLessonWorkspace();
  };

  window.toggleFreeMode = function () {
    window._freeMode = !window._freeMode;
    const btn = document.getElementById('freeModeToggle');
    const warn = document.getElementById('freeModeWarning');
    const notice = document.getElementById('lockedUnitNotice');
    if (btn) {
      btn.textContent = window._freeMode ? '🔓 Modo libre: ON' : '🔓 Modo libre: OFF';
      btn.classList.toggle('active', window._freeMode);
    }
    if (warn) warn.style.display = window._freeMode ? 'block' : 'none';
    if (notice) notice.style.display = 'none';
    renderLessonList();
  };

  /* =========================================================
     2. CONSISTENT COLOR-CODING STYLES ("SEPARA LA ORACIÓN")
  ========================================================= */
  if (!document.getElementById('puenteKidStyles')) {
    const st = document.createElement('style');
    st.id = 'puenteKidStyles';
    st.textContent = `
      .sp-chip { display:inline-block; padding:2px 7px; border-radius:6px; font-weight:700; margin:2px; font-size:0.86rem; }
      .sp-topic { background:#ccfbf1; color:#0f766e; border:1px solid #99f6e4; }
      .sp-object { background:#fef3c7; color:#b45309; border:1px solid #fde68a; }
      .sp-place { background:#ede9fe; color:#6d28d9; border:1px solid #ddd6fe; }
      .sp-verb { background:#dcfce7; color:#15803d; border:1px solid #bbf7d0; }
      .sp-particle { background:#ffe4e6; color:#be123c; border:1px solid #fecdd3; }
      .chunk.topic { border-color:#0f766e !important; background:#f0fdfa !important; }
      .chunk.object { border-color:#b45309 !important; background:#fffbeb !important; }
      .chunk.place { border-color:#6d28d9 !important; background:#f5f3ff !important; }
      .chunk.verb { border-color:#15803d !important; background:#f0fdf4 !important; }
      .chunk.particle { border-color:#be123c !important; background:#fff1f2 !important; }
      .mini-clase-grid { display:grid; gap:6px; margin-top:6px; font-size:0.86rem; line-height:1.5; }
      .mini-formula { background:var(--surface,#fff); border:1px dashed var(--teal,#1B6B72); padding:6px 10px; border-radius:8px; font-weight:700; }
      .mini-fuentes { font-size:0.74rem; color:var(--muted,#5C636A); margin-top:6px; border-top:1px solid rgba(0,0,0,0.08); padding-top:4px; }
      .ruta-steps { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px; margin-top:12px; }
      .ruta-step { background:var(--surface-alt); border:1px solid var(--border); border-radius:10px; padding:10px; font-size:0.8rem; }
      .ruta-step.now { background:var(--teal-soft); border-color:var(--teal); }
      .srs-stats-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(110px,1fr)); gap:8px; margin-bottom:12px; }
      .srs-stat-box { background:var(--surface-alt); border:1px solid var(--border); border-radius:10px; padding:8px; text-align:center; font-size:0.78rem; }
      .srs-stat-box strong { display:block; font-size:1.1rem; color:var(--teal); }
      #strokeGuideCanvas { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; border-radius:14px; }
    `;
    document.head.appendChild(st);
  }

  const sp = {
    t: (txt) => `<span class="sp-chip sp-topic">${txt}</span>`,
    o: (txt) => `<span class="sp-chip sp-object">${txt}</span>`,
    pl: (txt) => `<span class="sp-chip sp-place">${txt}</span>`,
    v: (txt) => `<span class="sp-chip sp-verb">${txt}</span>`,
    p: (txt) => `<span class="sp-chip sp-particle">${txt}</span>`
  };
  const colorLegendHtml = `<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:0.74rem;margin:6px 0 8px;"><span style="color:var(--muted);font-weight:700;">Colores:</span>${sp.t('Tema')}${sp.p('Partícula')}${sp.pl('Lugar/Tiempo')}${sp.o('Objeto')}${sp.v('Verbo/Cierre')}</div>`;

  /* =========================================================
     3. AUDIO ENGINE (GESTURE-SAFE + VISIBLE ERRORS + "ai" -> あい)
  ========================================================= */
  let currentAudioEl = null, currentBlobUrl = null, audioSafetyTimer = null;
  let ttsBackend = 'webspeech', netlifyTtsStatus = 'Verificando /.netlify/functions/tts…', cachedJpVoice = null;

  function ensureToastTextNode() {
    const toast = document.getElementById('audioToast');
    if (!toast) return null;
    let txt = document.getElementById('audioToastText');
    if (!txt) {
      toast.innerHTML = '<span class="audio-dot"></span><span id="audioToastText"></span>';
      txt = document.getElementById('audioToastText');
    }
    return txt;
  }
  function clearAudioIndicator() {
    clearTimeout(audioSafetyTimer);
    const toast = document.getElementById('audioToast');
    if (toast) toast.classList.remove('show');
    const txt = document.getElementById('audioToastText');
    if (txt) txt.textContent = '';
  }
  clearAudioIndicator();

  function showAudioMessage(msg, durationMs = 5500) {
    try {
      const toast = document.getElementById('audioToast');
      const txt = ensureToastTextNode();
      if (txt) txt.textContent = msg;
      if (toast) toast.classList.add('show');
      clearTimeout(audioSafetyTimer);
      audioSafetyTimer = setTimeout(clearAudioIndicator, durationMs + 500);
    } catch (_) {}
  }

  function refreshJpVoice() {
    if (!('speechSynthesis' in window)) return null;
    const vs = window.speechSynthesis.getVoices() || [];
    cachedJpVoice = vs.find((v) => v.lang === 'ja-JP' && v.localService) || vs.find((v) => v.lang === 'ja-JP') || vs.find((v) => (v.lang || '').toLowerCase().startsWith('ja')) || null;
    return cachedJpVoice;
  }
  if ('speechSynthesis' in window) { refreshJpVoice(); window.speechSynthesis.onvoiceschanged = refreshJpVoice; }

  async function probeNetlifyTTS() {
    try {
      const res = await fetch('/.netlify/functions/tts?q=%E3%81%82', { method: 'GET', credentials: 'include', cache: 'no-store' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.startsWith('audio/')) {
        ttsBackend = 'netlify';
        netlifyTtsStatus = `Netlify TTS activo (HTTP ${res.status})`;
      } else {
        ttsBackend = 'webspeech';
        netlifyTtsStatus = res.status === 401
          ? 'Netlify TTS bloqueado (HTTP 401); usando voz japonesa del dispositivo.'
          : `Netlify TTS sin audio (HTTP ${res.status}); usando voz del dispositivo.`;
      }
    } catch (e) {
      ttsBackend = 'webspeech';
      netlifyTtsStatus = `Netlify TTS sin conexión (${e?.message || 'red'}); usando voz del dispositivo.`;
    }
  }
  probeNetlifyTTS();

  function normalizeJapaneseForTTS(raw) {
    const c = String(raw || '').trim();
    const map = { ai: 'あい', ie: 'いえ', ue: 'うえ', ao: 'あお', au: 'あう', oi: 'おい' };
    return map[c.toLowerCase()] || c;
  }

  function speakViaWebSpeech(cleanText, speed, label, onResult) {
    if (!('speechSynthesis' in window)) {
      const msg = '⚠️ Tu navegador no soporta síntesis de voz y Netlify TTS no está disponible.';
      showAudioMessage(msg, 7000);
      if (onResult) onResult(false, msg);
      return;
    }
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) window.speechSynthesis.cancel();
      const jpVoice = refreshJpVoice();
      const u = new SpeechSynthesisUtterance(cleanText);
      u.lang = 'ja-JP';
      if (jpVoice) u.voice = jpVoice;
      u.rate = Math.min(1.25, Math.max(0.65, speed));
      u.onstart = () => showAudioMessage(`🔊 Reproduciendo: ${label}`, 6000);
      u.onend = () => {
        clearAudioIndicator();
        if (onResult) onResult(true, `✅ Audio OK (Voz del dispositivo • ${jpVoice ? jpVoice.name : 'ja-JP'}). ${netlifyTtsStatus}`);
      };
      u.onerror = (ev) => {
        const msg = `⚠️ Falló el audio (${ev?.error || 'error'}). Revisa el volumen y la voz japonesa.`;
        showAudioMessage(msg, 7000);
        if (onResult) onResult(false, msg);
      };
      showAudioMessage(`🔊 Reproduciendo: ${label}`, 6000);
      window.speechSynthesis.speak(u);
    } catch (err) {
      const msg = `⚠️ Error de audio: ${err?.message || err}`;
      showAudioMessage(msg, 7000);
      if (onResult) onResult(false, msg);
    }
  }

  window.speakJP = function (text, rate = null, displayLabel = null, onResult = null) {
    try {
      if (!text) return;
      const cleanText = normalizeJapaneseForTTS(text);
      const speed = rate || parseFloat(document.getElementById('speedSelect')?.value || '0.88');
      const label = displayLabel || cleanText;
      if (currentAudioEl) { currentAudioEl.onended = null; currentAudioEl.onerror = null; currentAudioEl.pause(); currentAudioEl = null; }
      if (currentBlobUrl) { URL.revokeObjectURL(currentBlobUrl); currentBlobUrl = null; }
      if (ttsBackend !== 'netlify') { speakViaWebSpeech(cleanText, speed, label, onResult); return; }

      const audio = new Audio();
      currentAudioEl = audio;
      showAudioMessage(`🔊 Reproduciendo: ${label}`, 6500);
      fetch(`/.netlify/functions/tts?q=${encodeURIComponent(cleanText)}`, { credentials: 'include', cache: 'no-store' })
        .then((res) => {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok || !ct.startsWith('audio/')) throw new Error(`HTTP ${res.status}`);
          return res.blob();
        })
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          currentBlobUrl = url;
          audio.src = url;
          audio.playbackRate = Math.min(1.25, Math.max(0.65, speed));
          audio.onended = () => {
            if (currentAudioEl === audio) currentAudioEl = null;
            clearAudioIndicator();
            if (onResult) onResult(true, `✅ Audio OK (${netlifyTtsStatus})`);
          };
          audio.onerror = () => { ttsBackend = 'webspeech'; speakViaWebSpeech(cleanText, speed, label, onResult); };
          const p = audio.play();
          if (p && p.catch) p.catch(() => { ttsBackend = 'webspeech'; speakViaWebSpeech(cleanText, speed, label, onResult); });
        })
        .catch(() => { ttsBackend = 'webspeech'; speakViaWebSpeech(cleanText, speed, label, onResult); });
    } catch (err) {
      showAudioMessage(`⚠️ Error de audio: ${err?.message || err}`, 6000);
      if (onResult) onResult(false, `⚠️ Error de audio: ${err?.message || err}`);
    }
  };

  window.runAudioTest = function (targetId) {
    const out = document.getElementById(targetId);
    if (out) { out.style.color = 'var(--muted)'; out.textContent = 'Probando audio ("あい")…'; }
    window.speakJP('あい', 0.9, 'あい (prueba)', (ok, msg) => {
      if (out) { out.style.color = ok ? 'var(--green)' : 'var(--coral)'; out.textContent = msg; }
    });
  };

  /* =========================================================
     4. MONTH 1 CURRICULUM (34 UNITS) + PREREQUISITE GRAPH (B.1)
  ========================================================= */
  const mkKana = (pairs, role = 'topic') => pairs.map(([jp, romaji, noteES]) => ({ jp, romaji, role, noteES, noteEN: noteES }));

  const month1Base = [
    {
      id: 'u0', isScript: true, title: '0. Empieza aquí (Guía Cero)', tag: 'Inicio',
      stage1Label: 'Paso 1 • Cómo funciona el japonés y esta app',
      stage2Label: 'Paso 2 • Vista previa (solo reconocimiento)',
      stage3Label: 'Paso 3 • Comprueba lo básico',
      ruleES: 'En 2 minutos conocerás el mapa del curso y probarás tu audio. Todo aquí es vista previa: nunca evaluamos algo que no hayas aprendido antes.',
      ruleEN: 'A 2-minute map before your first character.',
      chunks: [
        { jp: 'Hiragana', romaji: 'ej. あ (a) • vista previa', role: 'topic', noteES: 'Sonidos nativos y gramática. Tu primer paso.', noteEN: 'Native sounds & grammar.' },
        { jp: 'Katakana', romaji: 'ej. タコス (takosu) • vista previa', role: 'object', noteES: 'Palabras extranjeras (mismos sonidos, trazos rectos).', noteEN: 'Loanwords.' },
        { jp: 'Kanji', romaji: 'ej. 一 (ichi = 1) • vista previa', role: 'verb', noteES: 'Símbolos con significado. Los verás de uno en uno.', noteEN: 'Meaning symbols.' }
      ],
      puzzlePromptES: '¿Cuál escritura se usa para palabras extranjeras (como "tacos")?',
      puzzleAnswer: ['Katakana'], puzzleDistractors: ['Hiragana', 'Kanji']
    },
    {
      id: 'u1', isScript: true, title: 'H1. Vocales Puras (あいうえお)', tag: 'Hiragana 1/7',
      stage1Label: 'Paso 1 • El Sonido', stage2Label: 'Paso 2 • Escucha las 5 vocales', stage3Label: 'Paso 3 • Lee tus primeras palabras',
      ruleES: 'Las 5 vocales japonesas son muy similares a las del español mexicano (a, i, u, e, o). En "u" (う) relaja los labios sin redondearlos.',
      ruleEN: 'Japanese vowels are close to Spanish (a, i, u, e, o); keep u unrounded.',
      chunks: mkKana([['あ','a','a limpia.'],['い','i','i limpia.'],['う','u','u relajada sin redondear labios.'],['え','e','e limpia.'],['お','o','o limpia.']]),
      puzzlePromptES: 'Escribe "ai" (amor):', puzzleAnswer: ['あ','い'], puzzleDistractors: ['う','え','お']
    },
    {
      id: 'u2', isScript: true, title: 'H2. La "R" Suave (らりるれろ)', tag: 'Hiragana 2/7',
      stage1Label: 'Paso 1 • El Sonido', stage2Label: 'Paso 2 • Fila R (らりるれろ)', stage3Label: 'Paso 3 • Combina Vocales + R',
      ruleES: 'La R japonesa es un toque suave de la lengua, similar a la "r" de "pero" o "caro" (nunca "perro").',
      ruleEN: 'Japanese R is a single soft tap.',
      chunks: mkKana([['ら','ra','r suave + a'],['り','ri','r suave + i'],['る','ru','r suave + u'],['れ','re','r suave + e'],['ろ','ro','r suave + o']]),
      puzzlePromptES: 'Escribe "iro" (color):', puzzleAnswer: ['い','ろ'], puzzleDistractors: ['ら','る','あ']
    },
    {
      id: 'h3', isScript: true, title: 'H3. Filas K y G (かきくけこ・がぎぐげご)', tag: 'Hiragana 3/7',
      stage1Label: 'Paso 1 • K y marcas de vibración (゛)', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Escribe palabras reales',
      ruleES: 'Fila K (ka–ko). Con dos comillas (゛dakuten), K vibra y se vuelve G suave (ga–go).',
      ruleEN: 'K-row and voiced G-row.',
      chunks: mkKana([['か','ka','k+a'],['き','ki','k+i'],['く','ku','k+u'],['け','ke','k+e'],['こ','ko','k+o'],['が','ga','か+゛'],['ぎ','gi','き+゛'],['ぐ','gu','く+゛'],['げ','ge','け+゛'],['ご','go','こ+゛']]),
      puzzlePromptES: 'Escribe "kore" (esto):', puzzleAnswer: ['こ','れ'], puzzleDistractors: ['か','き','ろ']
    },
    {
      id: 'h4', isScript: true, title: 'H4. Filas S y Z (さしすせそ・ざじずぜぞ)', tag: 'Hiragana 4/7',
      stage1Label: 'Paso 1 • Sonidos S y Z', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Escribe palabras reales',
      ruleES: 'Fila S: sa, shi (し), su, se, so. Con ゛ se vuelve Z/J: za, ji (じ), zu, ze, zo.',
      ruleEN: 'S-row (shi) and Z-row (ji).',
      chunks: mkKana([['さ','sa','s+a'],['し','shi','sh+i (nunca "si")'],['す','su','s+u'],['せ','se','s+e'],['そ','so','s+o'],['ざ','za','さ+゛'],['じ','ji','し+゛'],['ず','zu','す+゛'],['ぜ','ze','せ+゛'],['ぞ','zo','そ+゛']]),
      puzzlePromptES: 'Escribe "sushi" (すし):', puzzleAnswer: ['す','し'], puzzleDistractors: ['さ','せ','そ']
    },
    {
      id: 'h5', isScript: true, title: 'H5. Filas T y D (たちつてと・だぢづでど)', tag: 'Hiragana 5/7',
      stage1Label: 'Paso 1 • Sonidos T y D', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Escribe palabras reales',
      ruleES: 'Fila T: ta, chi, tsu, te, to. Con ゛: da, ji (ぢ = igual que じ), zu (づ = igual que ず), de, do.',
      ruleEN: 'T-row and D-row.',
      chunks: mkKana([['た','ta','t+a'],['ち','chi','ch+i'],['つ','tsu','ts+u'],['て','te','t+e'],['と','to','t+o'],['だ','da','た+゛'],['ぢ','ji','ち+゛ (igual que じ)'],['づ','zu','つ+゛ (igual que ず)'],['で','de','て+゛'],['ど','do','と+゛']]),
      puzzlePromptES: 'Escribe "desu" (です):', puzzleAnswer: ['で','す'], puzzleDistractors: ['て','た','と']
    },
    {
      id: 'h6', isScript: true, title: 'H6. Filas N y H/B/P (なにぬねの・はばぱ)', tag: 'Hiragana 6/7',
      stage1Label: 'Paso 1 • Filas N, H, B y P', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Escribe palabras reales',
      ruleES: 'Fila N (na–no) y Fila H (ha–ho). Comillas (゛) da B y circulito (゜) da P.',
      ruleEN: 'N-row and H/B/P rows.',
      chunks: mkKana([['な','na','n+a'],['に','ni','n+i'],['ぬ','nu','n+u'],['ね','ne','n+e'],['の','no','n+o'],['は','ha','h+a (partícula: "wa")'],['ひ','hi','h+i'],['ふ','fu','f suave'],['へ','he','h+e'],['ほ','ho','h+o'],['ば','ba','は+゛'],['び','bi','ひ+゛'],['ぶ','bu','ふ+゛'],['べ','be','へ+゛'],['ぼ','bo','ほ+゛'],['ぱ','pa','は+゜'],['ぴ','pi','ひ+゜'],['ぷ','pu','ふ+゜'],['ぺ','pe','へ+゜'],['ぽ','po','ほ+゜']]),
      puzzlePromptES: 'Escribe "taberu" (たべる = comer):', puzzleAnswer: ['た','べ','る'], puzzleDistractors: ['は','に','の']
    },
    {
      id: 'h7', isScript: true, title: 'H7. Filas M, Y, W, N y Ritmo (ま–ん)', tag: 'Hiragana 7/7',
      stage1Label: 'Paso 1 • Cierre de Hiragana + Vocales largas, っ y きゃ/しゅ/ちょ', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Escribe palabras reales',
      ruleES: 'Últimas letras de Hiragana (M, Y, W, ん) más vocales largas, pausa っ y sonidos combinados.',
      ruleEN: 'Final Hiragana rows and rhythm rules.',
      chunks: mkKana([['ま','ma','m+a'],['み','mi','m+i'],['む','mu','m+u'],['め','me','m+e'],['も','mo','m+o'],['や','ya','y+a'],['ゆ','yu','y+u'],['よ','yo','y+o'],['わ','wa','w+a'],['を','o','partícula de objeto (suena "o")'],['ん','n','n final (1 pulso)']]),
      puzzlePromptES: 'Escribe "watashi" (わたし = yo):', puzzleAnswer: ['わ','た','し'], puzzleDistractors: ['ま','も','ん']
    },
    {
      id: 'k1', isScript: true, title: 'K1. Katakana: Vocales y K/S (ア–ソ)', tag: 'Katakana 1/5',
      stage1Label: 'Paso 1 • Katakana parte 1', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Lee Katakana',
      ruleES: 'Katakana usa los mismos sonidos que Hiragana con trazos rectos para palabras extranjeras. El guion "ー" alarga la vocal.',
      ruleEN: 'Katakana vowels, K and S rows.',
      chunks: mkKana([['ア','a','a'],['イ','i','i'],['ウ','u','u'],['エ','e','e'],['オ','o','o'],['カ','ka','ka'],['キ','ki','ki'],['ク','ku','ku'],['ケ','ke','ke'],['コ','ko','ko'],['サ','sa','sa'],['シ','shi','shi (mira arriba)'],['ス','su','su'],['セ','se','se'],['ソ','so','so']], 'object'),
      puzzlePromptES: 'Escribe "aisu" (アイス = helado):', puzzleAnswer: ['ア','イ','ス'], puzzleDistractors: ['カ','コ','シ']
    },
    {
      id: 'k2', isScript: true, title: 'K2. Katakana: T, N y H (タ–ホ)', tag: 'Katakana 2/5',
      stage1Label: 'Paso 1 • Katakana parte 2', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Lee Katakana',
      ruleES: 'Filas T, N y H en Katakana para leer préstamos cotidianos como タコス y コーヒー.',
      ruleEN: 'Katakana T, N, H rows.',
      chunks: mkKana([['タ','ta','ta'],['チ','chi','chi'],['ツ','tsu','tsu (mira abajo)'],['テ','te','te'],['ト','to','to'],['ナ','na','na'],['ニ','ni','ni'],['ヌ','nu','nu'],['ネ','ne','ne'],['ノ','no','no'],['ハ','ha','ha'],['ヒ','hi','hi'],['フ','fu','fu'],['ヘ','he','he'],['ホ','ho','ho'],['フェ','fe','フ+ェ']], 'object'),
      puzzlePromptES: 'Escribe "takosu" (タコス = tacos):', puzzleAnswer: ['タ','コ','ス'], puzzleDistractors: ['テ','ト','ホ']
    },
    {
      id: 'k3', isScript: true, title: 'K3. Katakana: M, Y, R, W, N (マ–ン)', tag: 'Katakana 3/5',
      stage1Label: 'Paso 1 • 46 Katakana básicos', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Lee Katakana',
      ruleES: 'Últimas letras básicas de Katakana: M, Y, R, W (con ヲ) y ン.',
      ruleEN: 'Final basic Katakana rows.',
      chunks: mkKana([['マ','ma','ma'],['ミ','mi','mi'],['ム','mu','mu'],['メ','me','me'],['モ','mo','mo'],['ヤ','ya','ya'],['ユ','yu','yu'],['ヨ','yo','yo'],['ラ','ra','ra'],['リ','ri','ri'],['ル','ru','ru'],['レ','re','re'],['ロ','ro','ro'],['ワ','wa','wa'],['ヲ','o','wo/o'],['ン','n','n final'],['ー','—','alarga vocal']], 'object'),
      puzzlePromptES: 'Escribe "rāmen" (ラーメン):', puzzleAnswer: ['ラ','ー','メ','ン'], puzzleDistractors: ['マ','レ','ロ']
    },
    {
      id: 'k4', isScript: true, title: 'K4. Katakana Dakuten (ガ–ポ)', tag: 'Katakana 4/5',
      stage1Label: 'Paso 1 • Katakana con marcas ゛ y ゜', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Lee Katakana',
      ruleES: 'Comillas (゛) sonoriza K→G, S→Z, T→D, H→B; circulito (゜) cambia H→P.',
      ruleEN: 'Katakana dakuten and handakuten.',
      chunks: mkKana([['ガ','ga','カ+゛'],['ギ','gi','キ+゛'],['グ','gu','ク+゛'],['ゲ','ge','ケ+゛'],['ゴ','go','コ+゛'],['ザ','za','サ+゛'],['ジ','ji','シ+゛'],['ズ','zu','ス+゛'],['ゼ','ze','セ+゛'],['ゾ','zo','ソ+゛'],['ダ','da','タ+゛'],['ヂ','ji','チ+゛'],['ヅ','zu','ツ+゛'],['デ','de','テ+゛'],['ド','do','ト+゛'],['バ','ba','ハ+゛'],['ビ','bi','ヒ+゛'],['ブ','bu','フ+゛'],['ベ','be','ヘ+゛'],['ボ','bo','ホ+゛'],['パ','pa','ハ+゜'],['ピ','pi','ヒ+゜'],['プ','pu','フ+゜'],['ペ','pe','ヘ+゜'],['ポ','po','ホ+゜']], 'object'),
      puzzlePromptES: 'Escribe "terebi" (テレビ = televisión):', puzzleAnswer: ['テ','レ','ビ'], puzzleDistractors: ['ピ','ペ','デ']
    },
    {
      id: 'u3', title: 'K5. Fórmula Inglés → Katakana', tag: 'Katakana 5/5',
      stage1Label: 'Paso 1 • 4 reglas para préstamos', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Reconoce Katakana',
      ruleES: 'Adapta préstamos al japonés: consonantes solas ganan u/o, L→R, V→B.',
      ruleEN: '4 rules for Katakana loanwords.',
      chunks: [
        { jp: 'スマホ', romaji: 'sumaho', role: 'object', noteES: 'Smartphone → su-ma-ho', noteEN: 'Smartphone' },
        { jp: 'テレビ', romaji: 'terebi', role: 'object', noteES: 'Television → te-re-bi', noteEN: 'Television' },
        { jp: 'タコス', romaji: 'takosu', role: 'topic', noteES: 'Tacos → ta-ko-su', noteEN: 'Tacos' }
      ],
      puzzlePromptES: 'Selecciona en orden: "Tacos" + "Smartphone"', puzzleAnswer: ['タコス','スマホ'], puzzleDistractors: ['テレビ']
    },
    {
      id: 'm1_g1', title: 'M1-1. Presentación: A は B です', tag: 'Gramática 1',
      stage1Label: 'Paso 1 • Presentarte en japonés', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'Presenta el tema con は (suena "wa" como partícula) y cierra con です.',
      ruleEN: 'A is B with は (wa) and polite です.',
      chunks: [
        { jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Partícula de tema ("wa")', noteEN: 'Topic' },
        { jp: 'がくせい', romaji: 'gakusei', role: 'object', noteES: 'Estudiante', noteEN: 'Student' },
        { jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Soy / Es (cortés)', noteEN: 'Am / Is' }
      ],
      puzzlePromptES: 'Arma: "Yo soy estudiante"', puzzleAnswer: ['わたし','は','がくせい','です'], puzzleDistractors: ['せんせい']
    },
    {
      id: 'm1_g2', title: 'M1-2. Negación: じゃありません', tag: 'Gramática 2',
      stage1Label: 'Paso 1 • Cómo negar sustantivos', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la negación',
      ruleES: 'Para decir "no soy / no es", cambia です por じゃありません al final.',
      ruleEN: 'Negate nouns with じゃありません.',
      chunks: [
        { jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },
        { jp: 'せんせい', romaji: 'sensei', role: 'object', noteES: 'Profesor', noteEN: 'Teacher' },
        { jp: 'じゃ', romaji: 'ja', role: 'verb', noteES: 'ja', noteEN: 'ja' },
        { jp: 'あ', romaji: 'a', role: 'verb', noteES: 'a', noteEN: 'a' },
        { jp: 'り', romaji: 'ri', role: 'verb', noteES: 'ri', noteEN: 'ri' },
        { jp: 'ま', romaji: 'ma', role: 'verb', noteES: 'ma', noteEN: 'ma' },
        { jp: 'せ', romaji: 'se', role: 'verb', noteES: 'se', noteEN: 'se' },
        { jp: 'ん', romaji: 'n', role: 'verb', noteES: 'じゃありません = no soy/es', noteEN: 'n' }
      ],
      puzzlePromptES: 'Arma: "Yo no soy profesor":', puzzleAnswer: ['わたし','は','せんせい','じゃ','あ','り','ま','せ','ん'], puzzleDistractors: ['です']
    },
    {
      id: 'u4', title: 'M1-3. Orden básico (SOV) y は / を', tag: 'Gramática 3',
      stage1Label: 'Paso 1 • Sujeto-Objeto-Verbo y forma cortés', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'En oraciones básicas neutras el verbo va al final (Sujeto-Objeto-Verbo). たべる (grupo 2) → たべます.',
      ruleEN: 'Basic SOV order and polite -masu.',
      chunks: [
        { jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },
        { jp: 'タコス', romaji: 'takosu', role: 'object', noteES: 'Tacos', noteEN: 'Tacos' },
        { jp: 'を', romaji: 'o', role: 'particle', noteES: 'Objeto directo ("o")', noteEN: 'Object' },
        { jp: 'たべます', romaji: 'tabemasu', role: 'verb', noteES: 'De たべる → たべます', noteEN: 'Eat' }
      ],
      puzzlePromptES: 'Arma: "Yo como tacos"', puzzleAnswer: ['わたし','は','タコス','を','たべます'], puzzleDistractors: ['です','スマホ']
    },
    {
      id: 'u5', title: 'M1-4. Lugar estático (に) vs acción (で)', tag: 'Gramática 4',
      stage1Label: 'Paso 1 • Diferencia entre に y で', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'Usa に donde algo está y で donde ocurre una acción. のむ (grupo 1) → のみます.',
      ruleEN: 'Static に vs action で.',
      chunks: [
        { jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema', noteEN: 'Topic' },
        { jp: 'カフェ', romaji: 'kafe', role: 'place', noteES: 'Cafetería', noteEN: 'Cafe' },
        { jp: 'で', romaji: 'de', role: 'particle', noteES: 'En (acción)', noteEN: 'At' },
        { jp: 'コーヒー', romaji: 'kōhī', role: 'object', noteES: 'Café', noteEN: 'Coffee' },
        { jp: 'を', romaji: 'o', role: 'particle', noteES: 'Objeto', noteEN: 'Object' },
        { jp: 'のみます', romaji: 'nomimasu', role: 'verb', noteES: 'De のむ → のみます', noteEN: 'Drink' }
      ],
      puzzlePromptES: 'Arma: "Yo tomo café en la cafetería"', puzzleAnswer: ['わたし','は','カフェ','で','コーヒー','を','のみます'], puzzleDistractors: ['に']
    },
    {
      id: 'u6', title: 'M1-5. Adjetivos -i (y いい → よくない)', tag: 'Gramática 5',
      stage1Label: 'Paso 1 • Adjetivos -i y この vs これ', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'Adjetivos en -i cambian い → くない (たかい → たかくない). Excepción clave: いい (bueno) → よくない. この acompaña a un sustantivo; これ va solo.',
      ruleEN: 'i-adjectives negate with -kunai (いい → よくない).',
      chunks: [
        { jp: 'この', romaji: 'kono', role: 'topic', noteES: 'Este (+ sustantivo)', noteEN: 'This' },
        { jp: 'ラーメン', romaji: 'rāmen', role: 'topic', noteES: 'Ramen', noteEN: 'Ramen' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema', noteEN: 'Topic' },
        { jp: 'たかくない', romaji: 'takakunai', role: 'verb', noteES: 'No es caro', noteEN: 'Not expensive' }
      ],
      puzzlePromptES: 'Arma: "Este ramen no es caro"', puzzleAnswer: ['この','ラーメン','は','たかくない'], puzzleDistractors: ['たかい','これ']
    },
    {
      id: 'u7', title: 'M1-6. Pedir con ください y contador つ', tag: 'Gramática 6',
      stage1Label: 'Paso 1 • Cómo pedir en un café', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma el pedido',
      ruleES: 'Pide con ください al final. Contador general つ: 1 = ひとつ, 2 = ふたつ.',
      ruleEN: 'Order with ください.',
      chunks: [
        { jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema', noteEN: 'Topic' },
        { jp: 'コーヒー', romaji: 'kōhī', role: 'object', noteES: 'Café', noteEN: 'Coffee' },
        { jp: 'を', romaji: 'o', role: 'particle', noteES: 'Objeto', noteEN: 'Object' },
        { jp: 'ふたつ', romaji: 'futatsu', role: 'place', noteES: 'Dos cosas', noteEN: 'Two' },
        { jp: 'ください', romaji: 'kudasai', role: 'verb', noteES: 'Por favor deme', noteEN: 'Please' }
      ],
      puzzlePromptES: 'Pide: "Yo quiero dos cafés, por favor"', puzzleAnswer: ['わたし','は','コーヒー','を','ふたつ','ください'], puzzleDistractors: ['ひとつ','で']
    },
    {
      id: 'u8', title: 'M1-7. Omisión del sujeto y に (destino)', tag: 'Gramática 7',
      stage1Label: 'Paso 1 • Omitir "yo" y marcar destino', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'Omite わたし cuando es obvio. Aquí に marca destino ("hacia"). いく → いきます.',
      ruleEN: 'Drop obvious subjects; に marks destination.',
      chunks: [
        { jp: 'あした', romaji: 'ashita', role: 'place', noteES: 'Mañana', noteEN: 'Tomorrow' },
        { jp: 'とうきょう', romaji: 'Tōkyō', role: 'place', noteES: 'Tokio', noteEN: 'Tokyo' },
        { jp: 'に', romaji: 'ni', role: 'particle', noteES: 'Hacia (destino)', noteEN: 'To' },
        { jp: 'いきます', romaji: 'ikimasu', role: 'verb', noteES: 'De いく → いきます', noteEN: 'Go' }
      ],
      puzzlePromptES: 'Arma: "Mañana voy a Tokio"', puzzleAnswer: ['あした','とうきょう','に','いきます'], puzzleDistractors: ['で','を']
    },
    {
      id: 'm1_g3', title: 'M1-8. Preguntas con か', tag: 'Gramática 8',
      stage1Label: 'Paso 1 • Hacer preguntas', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la pregunta',
      ruleES: 'Agrega か al final de una oración cortés para volverla pregunta.',
      ruleEN: 'Add か to form questions.',
      chunks: [
        { jp: 'これ', romaji: 'kore', role: 'topic', noteES: 'Esto', noteEN: 'This' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema', noteEN: 'Topic' },
        { jp: 'ひゃくえん', romaji: 'hyakuen', role: 'object', noteES: '100 yenes', noteEN: '100 yen' },
        { jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Es', noteEN: 'Is' },
        { jp: 'か', romaji: 'ka', role: 'particle', noteES: 'Pregunta', noteEN: 'Question' }
      ],
      puzzlePromptES: 'Pregunta: "¿Esto cuesta 100 yenes?"', puzzleAnswer: ['これ','は','ひゃくえん','です','か'], puzzleDistractors: ['この']
    },
    {
      id: 'm1_g4', title: 'M1-9. Posesión con の', tag: 'Gramática 9',
      stage1Label: 'Paso 1 • Partícula の', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'の conecta [Dueño] の [Objeto]: わたし の ほん = "mi libro".',
      ruleEN: 'Possession with の.',
      chunks: [
        { jp: 'これ', romaji: 'kore', role: 'topic', noteES: 'Esto', noteEN: 'This' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema', noteEN: 'Topic' },
        { jp: 'わたし', romaji: 'watashi', role: 'object', noteES: 'Yo', noteEN: 'My' },
        { jp: 'の', romaji: 'no', role: 'particle', noteES: 'Posesión', noteEN: 'Of' },
        { jp: 'ほん', romaji: 'hon', role: 'object', noteES: 'Libro', noteEN: 'Book' },
        { jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Es', noteEN: 'Is' }
      ],
      puzzlePromptES: 'Arma: "Esto es mi libro"', puzzleAnswer: ['これ','は','わたし','の','ほん','です'], puzzleDistractors: ['を','か']
    },
    {
      id: 'm1_g5', title: 'M1-10. Demostrativos: これ・それ・あれ', tag: 'Gramática 10',
      stage1Label: 'Paso 1 • Distancias', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'これ (esto), それ (eso), あれ (aquello). Van solos, sin sustantivo después.',
      ruleEN: 'Demonstratives これ・それ・あれ.',
      chunks: [
        { jp: 'あれ', romaji: 'are', role: 'topic', noteES: 'Aquello', noteEN: 'That over there' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema', noteEN: 'Topic' },
        { jp: 'えき', romaji: 'eki', role: 'object', noteES: 'Estación', noteEN: 'Station' },
        { jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Es', noteEN: 'Is' }
      ],
      puzzlePromptES: 'Arma: "Aquello es la estación"', puzzleAnswer: ['あれ','は','えき','です'], puzzleDistractors: ['これ','この']
    },
    {
      id: 'm1_g6', title: 'M1-11. Partícula も (también)', tag: 'Gramática 11',
      stage1Label: 'Paso 1 • Partícula も', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'も significa "también" y reemplaza a は o を.',
      ruleEN: 'も means also and replaces は/を.',
      chunks: [
        { jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },
        { jp: 'も', romaji: 'mo', role: 'particle', noteES: 'También', noteEN: 'Also' },
        { jp: 'メキシコじん', romaji: 'Mekishikojin', role: 'object', noteES: 'Mexicano/a', noteEN: 'Mexican' },
        { jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Soy', noteEN: 'Am' }
      ],
      puzzlePromptES: 'Arma: "Yo también soy mexicano"', puzzleAnswer: ['わたし','も','メキシコじん','です'], puzzleDistractors: ['は','を']
    },
    {
      id: 'm1_g7', title: 'M1-12. Partícula が y gustos (すき)', tag: 'Gramática 12',
      stage1Label: 'Paso 1 • は vs が (principiante) y すき', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'は presenta el tema; が señala lo que te gusta. すき siempre usa が, nunca を.',
      ruleEN: 'すき takes が.',
      chunks: [
        { jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'A mí', noteEN: 'I' },
        { jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema', noteEN: 'Topic' },
        { jp: 'すし', romaji: 'sushi', role: 'object', noteES: 'Sushi', noteEN: 'Sushi' },
        { jp: 'が', romaji: 'ga', role: 'particle', noteES: 'Objetivo del gusto', noteEN: 'Target' },
        { jp: 'すき です', romaji: 'suki desu', role: 'verb', noteES: 'Me gusta', noteEN: 'Like' }
      ],
      puzzlePromptES: 'Arma: "Me gusta el sushi"', puzzleAnswer: ['わたし','は','すし','が','すき です'], puzzleDistractors: ['を','も']
    },
    {
      id: 'm1_g8', title: 'M1-13. Existencia: あります vs います', tag: 'Gramática 13',
      stage1Label: 'Paso 1 • Objetos vs seres vivos', stage2Label: 'Paso 2 • Escucha y repite', stage3Label: 'Paso 3 • Arma la oración',
      ruleES: 'Lugar lleva に; lo que existe lleva が. あります = objetos/lugares; います = personas/animales.',
      ruleEN: 'あります (non-living) vs います (living).',
      chunks: [
        { jp: 'こうえん', romaji: 'kōen', role: 'place', noteES: 'Parque', noteEN: 'Park' },
        { jp: 'に', romaji: 'ni', role: 'particle', noteES: 'En', noteEN: 'In' },
        { jp: 'こども', romaji: 'kodomo', role: 'object', noteES: 'Niño(s)', noteEN: 'Child(ren)' },
        { jp: 'が', romaji: 'ga', role: 'particle', noteES: 'Sujeto', noteEN: 'Subject' },
        { jp: 'います', romaji: 'imasu', role: 'verb', noteES: 'Hay (seres vivos)', noteEN: 'Exist' }
      ],
      puzzlePromptES: 'Arma: "Hay niños en el parque"', puzzleAnswer: ['こうえん','に','こども','が','います'], puzzleDistractors: ['あります','で']
    },
    ...[
      ['kj1', 'KJ1. Kanji 1/8: 一 (uno)', '一', 'いち', 'ichi', 'Uno (いち / ひとつ). 1 trazo horizontal de izquierda a derecha.', ['二', '三']],
      ['kj2', 'KJ2. Kanji 2/8: 二 (dos)', '二', 'に', 'ni', 'Dos (に / ふたつ). 2 trazos horizontales.', ['一', '三']],
      ['kj3', 'KJ3. Kanji 3/8: 三 (tres)', '三', 'さん', 'san', 'Tres (さん / みっつ). 3 trazos horizontales.', ['一', '二']],
      ['kj4', 'KJ4. Kanji 4/8: 百 (cien)', '百', 'ひゃく', 'hyaku', 'Cien (ひゃく). Ej: 百円 = 100 yenes.', ['一', '三']],
      ['kj5', 'KJ5. Kanji 5/8: 円 (yen)', '円', 'えん', 'en', 'Yen (えん). Ej: 百円.', ['百', '二']],
      ['kj6', 'KJ6. Kanji 6/8: 本 (libro)', '本', 'ほん', 'hon', 'Libro (ほん). Ej: わたしの本.', ['円', '一']],
      ['kj7', 'KJ7. Kanji 7/8: 日 (sol / día)', '日', 'に', 'ni / hi', 'Sol / día. Ej: 日本 = Japón.', ['本', '円']],
      ['kj8', 'KJ8. Kanji 8/8: 人 (persona)', '人', 'ひと', 'hito / jin', 'Persona. Ej: メキシコ人.', ['日', '本']]
    ].map(([id, title, k, furi, rom, note, dist]) => ({
      id, isScript: true, title, tag: 'Kanji N5',
      stage1Label: 'Paso 1 • Un Kanji a la vez', stage2Label: 'Paso 2 • Escucha y repite (con guía arriba)', stage3Label: 'Paso 3 • Reconoce el Kanji',
      ruleES: `Ya conoces su lectura en hiragana (${furi}). En el Paso 3 practicarás sin lectura arriba.`,
      ruleEN: `You already know its kana reading (${furi}).`,
      chunks: [{ jp: k, furigana: furi, romaji: rom, role: 'topic', noteES: note, noteEN: note }],
      puzzlePromptES: `Selecciona el kanji que se lee "${furi}":`,
      puzzleAnswer: [k], puzzleDistractors: dist
    }))
  ];

  /* =========================================================
     5. MINI-CLASE THEORY BLOCKS (AUDITED + CITED SOURCES)
  ========================================================= */
  function buildMiniClase({ badge, idea, formula, trap, example, extraHtml = '', sources }) {
    return `
      <div id="lessonTheoryBox" class="card-alt" style="margin-bottom:14px;border-left:4px solid var(--teal);">
        <span class="tag tag-teal">${badge}</span>
        <div class="mini-clase-grid">
          <div><strong>1. La Idea Clave:</strong> ${idea}</div>
          <div class="mini-formula"><strong>2. Fórmula Visual:</strong> ${formula}</div>
          <div><strong>3. ⚠️ Trampa Común:</strong> ${trap}</div>
          ${example ? `<div><strong>Ejemplo original:</strong> ${example}</div>` : ''}
          ${extraHtml}
        </div>
        <div class="mini-fuentes"><strong>Fuentes:</strong> ${sources}</div>
      </div>`;
  }

  function getTheoryBlockHtml(l) {
    if (l.id === 'u0') {
      return `
        <div id="lessonTheoryBox" class="card-alt" style="margin-bottom:14px;border-left:4px solid var(--teal);">
          <span class="tag tag-teal">Mini-Clase • Empieza aquí</span>
          <div class="mini-clase-grid">
            <div><strong>1. Las 3 escrituras:</strong> <strong>Hiragana</strong> = sonidos nativos y gramática (vista previa: あ = a); <strong>Katakana</strong> = palabras extranjeras (vista previa: タコス = takosu); <strong>Kanji</strong> = significado (vista previa: 一 = uno).</div>
            <div><strong>2. Sonidos y ritmo:</strong> 5 vocales similares a las del español mexicano (a, i, u, e, o), aunque no idénticas en todo contexto. Cada letra dura 1 <strong>pulso de ritmo (mora)</strong>; las vocales largas duran 2 pulsos y la <strong>っ chiquita</strong> es un pulso de pausa antes de la siguiente consonante.</div>
            <div class="mini-formula"><strong>Orden básico (vista previa):</strong> Español (<em>Yo como tacos</em>) → Japonés <strong>Sujeto-Objeto-Verbo (SOV)</strong>: ${sp.t('Watashi')} ${sp.p('wa')} ${sp.o('takosu')} ${sp.p('o')} ${sp.v('tabemasu')}</div>
            <div><strong>3. Cómo funciona la app (15 min/día):</strong> sigue 1 lección en <strong>Mi Ruta</strong>, practica trazos en <strong>Escritura</strong> y haz tu <strong>Repaso inteligente (SRS)</strong>. Regla: <em>enseñar antes de evaluar</em>.</div>
            <div><strong>4. ⚠️ 5 Trampas Comunes:</strong> は (partícula) = "wa", no "ja" • を (partícula) = "o", no "wo" • し = "shi", no "si" • alargar una vocal cambia el significado • っ chiquita marca 1 pulso de pausa.</div>
          </div>
          <div style="margin-top:10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <button class="btn btn-primary" onclick="runAudioTest('u0AudioTestOut')">🔊 Probar audio (あい)</button>
            <span id="u0AudioTestOut" style="font-size:0.8rem;color:var(--muted);">Toca para confirmar que el audio japonés suena en tu dispositivo.</span>
          </div>
          <div class="mini-fuentes"><strong>Fuentes:</strong> Japan Foundation (Marugoto / Irodori); Genki I (Banno et al.); NHK World Easy Japanese; A Dictionary of Basic Japanese Grammar (Makino &amp; Tsutsui).</div>
        </div>`;
    }

    const kanjiMeta = {
      kj1: ['uno', 'Radical: 一', 'On: いち / Kun: ひと(つ)', '1 solo trazo horizontal de izquierda a derecha.', '一 = いち (1) • 一つ = ひとつ (una cosa)'],
      kj2: ['dos', 'Radical: 二', 'On: に / Kun: ふた(つ)', '2 trazos horizontales, de arriba hacia abajo.', '二 = に (2) • 二つ = ふたつ (dos cosas)'],
      kj3: ['tres', 'Radical: 一', 'On: さん / Kun: みっ(つ)', '3 trazos horizontales, de arriba hacia abajo.', '三 = さん (3) • 三つ = みっつ'],
      kj4: ['cien', 'Radical: 白', 'On: ひゃく / Kun: —', 'Arriba hacia abajo, izquierda a derecha.', '百円 = ひゃくえん (100 yenes)'],
      kj5: ['yen', 'Radical: 冂', 'On: えん / Kun: まる(い)', 'Marco exterior primero, luego interior.', '百円 = ひゃくえん (100 yenes)'],
      kj6: ['libro / origen', 'Radical: 木', 'On: ほん / Kun: もと', 'Árbol primero y línea horizontal corta al final.', 'わたしの本 = mi libro'],
      kj7: ['sol / día', 'Radical: 日', 'On: に・にち / Kun: ひ', 'Marco, línea central y cierre abajo.', '日本 = にほん (Japón)'],
      kj8: ['persona', 'Radical: 人', 'On: じん / Kun: ひと', 'Trazo izquierdo primero, luego derecho.', '人 = ひと vs メキシコ人 = じん'],
      m2_kj1: ['cuatro', 'Radical: 囗', 'On: し / Kun: よん・よ', 'Marco exterior, interior y cierre.', '四時 = よじ (las 4:00)'],
      m2_kj2: ['cinco', 'Radical: 二', 'On: ご / Kun: いつ(つ)', 'Arriba hacia abajo.', '五分 = ごふん (5 min)'],
      m2_kj3: ['seis', 'Radical: 八', 'On: ろく / Kun: むっ(つ)', 'Tapa superior, luego piernas.', '六分 = ろっぷん (6 min)'],
      m2_kj4: ['siete', 'Radical: 一', 'On: しち / Kun: なな', 'Horizontal y luego gancho.', '七 = なな vs 七時 = しちじ'],
      m2_kj5: ['ocho', 'Radical: 八', 'On: はち / Kun: やっ(つ)', 'Izquierda primero, luego derecha.', '八分 = はっぷん (8 min)'],
      m2_kj6: ['nueve', 'Radical: 乙', 'On: きゅう・く / Kun: ここの(つ)', 'Curva izquierda, luego gancho.', '九時 = くじ (las 9:00)'],
      m2_kj7: ['diez', 'Radical: 十', 'On: じゅう / Kun: とお', 'Horizontal primero, vertical después.', '十分 = じゅっぷん (10 min)'],
      m2_kj8: ['hora', 'Radical: 日 + 寺', 'On: じ / Kun: とき', 'Izquierda (日), luego derecha (寺).', '七時 = しちじ (7:00)'],
      m2_kj9: ['minuto', 'Radical: 八 + 刀', 'On: ふん・ぷん / Kun: わ(ける)', 'Arriba (八), luego abajo (刀).', '五分 = ごふん (5 min)'],
      m2_kj10: ['ahora', 'Radical: 人', 'On: こん / Kun: いま', 'Techo arriba hacia abajo.', '今 = いま (ahora)']
    };
    if (kanjiMeta[l.id]) {
      const [meaning, rad, read, strokeRule, ex] = kanjiMeta[l.id];
      const kj1Note = l.id === 'kj1' ? `<div class="card-alt" style="margin-top:4px;padding:8px;font-size:0.82rem;"><strong>¿Por qué un kanji tiene 2 lecturas?</strong> <strong>Kun'yomi</strong> es la lectura japonesa nativa y <strong>On'yomi</strong> la adaptada del chino. Regla práctica: Kun suele aparecer solo (人 = ひと, 七 = なな) y On en compuestos (メキシコ人 = じん, 七時 = しちじ), con excepciones como 本 = ほん.</div>` : '';
      return buildMiniClase({
        badge: 'Mini-Clase • Kanji',
        idea: `Significado: <strong>${meaning}</strong> (${rad}). Lecturas: ${read}.`,
        formula: `${ex} &nbsp;|&nbsp; Trazo: ${strokeRule}`,
        trap: 'Memorizar listas de lecturas sueltas: apréndelo dentro de palabras ya enseñadas.',
        extraHtml: kj1Note,
        sources: "Genki I (Banno et al.); Minna no Nihongo I; Tae Kim's Guide (consulta secundaria)."
      });
    }

    const kanaMini = {
      u1: ['Las 5 vocales (あいうえお) son similares a las del español mexicano, pero en う (u) los labios quedan relajados sin redondear. Cada vocal dura 1 pulso (mora).', 'あ (a) • い (i) • う (u) • え (e) • お (o)', 'Redondear los labios en う como en español o confundir あ con お.', 'あい (amor) • いえ (casa)', 'Genki I (Intro); NHK World Easy Japanese.'],
      u2: ['La fila R (らりるれろ) es un toque suave de la lengua, como la "r" de "pero" o "caro".', 'R suave + [a, i, u, e, o] → ら り る れ ろ', 'Vibrar la lengua como "rr" de "perro".', 'いろ (color) • ある (haber)', 'Genki I (Intro); NHK World Easy Japanese.'],
      h3: ['Fila K (かきくけこ). Las comillas (゛dakuten) añaden vibración: K se vuelve G suave ("casa" vs "gasa").', 'か (ka) + ゛ → が (ga)', 'Pronunciar が/ぎ como "ja/ji" en vez de G suave.', 'これ (esto) • かお (cara)', 'Genki I (Intro); Minna no Nihongo I.'],
      h4: ['Fila S (さしすせそ) y su pareja sonora Z/J (ざじずぜぞ).', 'さ + ゛ → ざ • し (shi) + ゛ → じ (ji)', 'Pronunciar し como "si": siempre es "shi".', 'すし (sushi) • かぜ (viento)', 'Genki I (Intro); NHK World Easy Japanese.'],
      h5: ['Fila T (たちつてと) y D (だぢづでど). En japonés moderno ぢ suena igual que じ y づ igual que ず.', 'た + ゛ → だ • ち (chi) • つ (tsu)', 'Suavizar つ a "su": marca una "t" breve al inicio.', 'です (es/soy) • ちず (mapa)', 'Genki I (Intro); Makino & Tsutsui.'],
      h6: ['Fila N (なにぬねの) y Fila H (はひふへほ). ゛ da B y ゜ da P.', 'は (ha) → ば (ba) → ぱ (pa)', 'Leer は como "wa" dentro de palabras: solo suena "wa" cuando es partícula.', 'たべる (comer) • ねこ (gato)', 'Genki I (Intro); Minna no Nihongo I.'],
      h7: ['Cierre de Hiragana + 3 reglas de ritmo: <strong>vocales largas</strong> (おう en とうきょう = Tōkyō, えい en せんせい), <strong>っ chiquita</strong> (1 pulso de pausa en がっこう, いっぷん) y <strong>combinados</strong> (きゃ・しゅ・ちょ = 1 pulso en ひゃく, とうきょう, べんきょう, じゅう).', 'Vocal larga = 2 pulsos • っ = 1 pulso de pausa • きゃ/しゅ/ちょ = 1 pulso', 'Leer とうきょう como "to-u-kyo-u" o pronunciar を como "wo" (suena "o").', 'わたし (yo) • ほん (libro)', 'Genki I (Intro); NHK World Easy Japanese.'],
      k1: ['Katakana usa los mismos sonidos que Hiragana con trazos rectos para préstamos.', '[Katakana] + ー = vocal larga (2 pulsos)', 'Confundir シ (shi, mira arriba) con ソ (so).', 'アイス (helado)', 'Genki I (Intro); Japan Foundation (Marugoto).'],
      k2: ['Filas T, N y H en Katakana para leer préstamos diarios.', 'フ + ェ → フェ (fe) en カフェ', 'Confundir ツ (tsu, mira abajo) con シ (shi).', 'タコス (tacos) • コーヒー (café)', 'Genki I (Intro); NHK World Easy Japanese.'],
      k3: ['Últimas letras básicas de Katakana (M, Y, R, W con ヲ y ン).', 'ラ + ー + メ + ン → ラーメン', 'Confundir ン (n) con ソ (so).', 'ラーメン (ramen) • カメラ (cámara)', 'Genki I (Intro); Minna no Nihongo I.'],
      k4: ['Dakuten (゛) y handakuten (゜) en Katakana siguen la misma regla que Hiragana.', 'ハ → バ (ba) → パ (pa)', 'Omitir el circulito ゜ en palabras como パン (pan).', 'テレビ (televisión) • パン (pan)', 'Genki I (Intro); Japan Foundation (Irodori).'],
      u3: ['El japonés adapta palabras del inglés a sílabas (consonante+vocal), cambiando L→R y V→B.', 'Smartphone → スマホ • Television → テレビ', 'Leer el Katakana con pronunciación inglesa.', 'タコス • スマホ', 'Japan Foundation (Marugoto); NHK World Easy Japanese.']
    };
    if (kanaMini[l.id]) {
      const [idea, formula, trap, example, sources] = kanaMini[l.id];
      return buildMiniClase({ badge: 'Mini-Clase • Sonidos y Escritura', idea, formula, trap, example, sources });
    }

    const verbTables = {
      m2_g3: [['みる (-ru)', 'みます', 'みません', 'みました'], ['よむ (-u)', 'よみます', 'よみません', 'よみました'], ['かく (-u)', 'かきます', 'かきません', 'かきました'], ['かう (-u)', 'かいます', 'かいません', 'かいました'], ['きく (-u)', 'ききます', 'ききません', 'ききました']],
      m2_g4: [['おきる (-ru)', 'おきます', 'おきません', 'おきました'], ['ねる (-ru)', 'ねます', 'ねません', 'ねました'], ['かえる (-u)', 'かえります', 'かえりません', 'かえりました'], ['はなす (-u)', 'はなします', 'はなしません', 'はなしました'], ['べんきょうする (irreg.)', 'べんきょうします', 'べんきょうしません', 'べんきょうしました']],
      m2_g5: [['のむ', 'のみます', 'のみません', 'のみました'], ['たべる', 'たべます', 'たべません', 'たべました']],
      m2_g6: [['たべる', 'たべます', 'たべません', 'たべました'], ['いく', 'いきます', 'いきません', 'いきました']],
      m2_g7: [['いく', 'いきます', 'いきません', 'いきませんでした'], ['たべる', 'たべます', 'たべません', 'たべませんでした']]
    };
    if (verbTables[l.id]) {
      const cheat = `<div class="card-alt" style="padding:7px;font-size:0.8rem;"><strong>3 tipos de verbos (Diccionario → Cortés):</strong> (1) <em>Grupo 2 (-ru)</em>: quita る + ます (たべる→たべます, みる→みます); (2) <em>Grupo 1 (-u)</em>: cambia la vocal final -u a -i + ます (のむ→のみます, かく→かきます, かえる→かえります); (3) <em>Irregular</em>: する→します.</div>`;
      const tbl = `${cheat}<table style="width:100%;border-collapse:collapse;margin-top:4px;font-size:0.78rem;"><thead><tr style="text-align:left;border-bottom:1px solid var(--border);"><th>Verbo</th><th>ます (Sí)</th><th>ません (No)</th><th>ました (Pasado)</th></tr></thead><tbody>${verbTables[l.id].map((r) => `<tr><td>${r[0]}</td><td class="jp">${r[1]}</td><td class="jp">${r[2]}</td><td class="jp">${r[3]}</td></tr>`).join('')}</tbody></table>`;
      return buildMiniClase({
        badge: 'Mini-Clase • Verbos (-masu)',
        idea: 'La forma cortés <strong>〜ます</strong> es la base respetuosa para principiantes. Negación (〜ません) y pasado (〜ました) solo cambian la terminación sobre la misma raíz.',
        formula: `${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Objeto]')} ${sp.p('を')} ${sp.v('[Raíz] + ます / ません / ました')}`,
        trap: 'Memorizar cada tiempo como palabra aparte o conjugar する como verbo regular.',
        example: 'わたし は ほん を よみます (Leo un libro).',
        extraHtml: tbl,
        sources: "Genki I (L3–L4); Minna no Nihongo I; A Dictionary of Basic Japanese Grammar (Makino & Tsutsui)."
      });
    }

    const grammarMini = {
      m1_g1: ['En español usamos preposiciones antes de la palabra; en japonés las partículas van DESPUÉS como etiquetas. En <strong>です</strong> la vocal う final suele ensordecerse en habla natural (suena suave, casi "des").', `${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Sustantivo]')} ${sp.v('です')}`, 'Traducir は como "es" o leerlo "ja": marca el tema y suena "wa".', 'わたし は がくせい です (Yo soy estudiante).', 'Genki I (L1); Minna no Nihongo I; Makino & Tsutsui (p. 516).'],
      m1_g2: ['Para negar un sustantivo en forma cortés, reemplaza です por じゃありません al final.', `${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Sustantivo]')} ${sp.v('じゃありません')}`, 'Poner "no" al inicio como en español.', 'わたし は せんせい じゃありません (No soy profesor).', 'Genki I (L1); Minna no Nihongo I.'],
      u4: ['En oraciones básicas neutras el verbo va al final (orden <strong>Sujeto-Objeto-Verbo / SOV</strong>). Empezamos con la forma cortés <strong>〜ます</strong> (たべる es verbo grupo 2: quita る + ます → たべます; la う final suele ensordecerse suavemente).', `${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Objeto]')} ${sp.p('を')} ${sp.v('[Verbo-ます]')}`, 'Poner el verbo en medio como en español o leer を como "wo".', 'わたし は タコス を たべます (Yo como tacos).', 'Genki I (L3); Japan Foundation (Marugoto); Makino & Tsutsui (p. 347).'],
      u5: ['El japonés separa dos "en": <strong>に</strong> donde algo está (estático) y <strong>で</strong> donde ocurre una acción.', `${sp.pl('[Lugar]')} ${sp.p('で')} ${sp.o('[Objeto]')} ${sp.p('を')} ${sp.v('[Verbo]')}`, 'Usar に cuando hay una acción activa como comer o beber.', 'カフェ で コーヒー を のみます (Tomo café en la cafetería).', 'Genki I (L3–L4); Makino & Tsutsui (p. 105, 289).'],
      u6: ['Los adjetivos en -i niegan cambiando い → くない (たかい → たかくない). Excepción esencial: <strong>いい (bueno) → よくない</strong>. この va antes de un sustantivo; これ va solo.', `${sp.t('この [Sustantivo]')} ${sp.p('は')} ${sp.v('[Adj-くない]')}`, 'Decir "いくない" en vez de "よくない", o "これ ラーメン" en vez de "この ラーメン".', 'この ラーメン は たかくない (Este ramen no es caro).', 'Genki I (L2 & L5); Minna no Nihongo I; Makino & Tsutsui.'],
      u7: ['ください pide algo con cortesía. El contador general つ cuenta objetos (1 = ひとつ, 2 = ふたつ).', `${sp.o('[Objeto]')} ${sp.p('を')} ${sp.pl('[Cantidad]')} ${sp.v('ください')}`, 'Omitir を o poner la cantidad sin contador.', 'コーヒー を ふたつ ください (Dos cafés, por favor).', 'Genki I (L2); Japan Foundation (Irodori); NHK World Easy Japanese.'],
      u8: ['Cuando el sujeto es obvio, el japonés lo omite. Aquí <strong>に</strong> marca destino ("hacia").', `${sp.pl('[Tiempo]')} ${sp.pl('[Destino]')} ${sp.p('に')} ${sp.v('いきます')}`, 'Poner に antes del destino ("に とうきょう").', 'あした とうきょう に いきます (Mañana voy a Tokio).', 'Genki I (L3); Makino & Tsutsui (p. 295).'],
      m1_g3: ['La partícula か al final convierte una oración cortés en pregunta sin cambiar el orden.', `${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Dato]')} ${sp.v('です')} ${sp.p('か')}`, 'Cambiar el orden de las palabras como en inglés.', 'これ は ひゃくえん です か (¿Esto cuesta 100 yenes?).', 'Genki I (L1); NHK World Easy Japanese.'],
      m1_g4: ['の une dos sustantivos: el primero posee o describe al segundo.', `${sp.o('[Dueño]')} ${sp.p('の')} ${sp.o('[Objeto]')}`, 'Invertir el orden ("ほん の わたし").', 'これ は わたし の ほん です (Esto es mi libro).', 'Genki I (L1); Makino & Tsutsui (p. 312).'],
      m1_g5: ['これ (cerca de mí), それ (cerca de ti), あれ (lejos de ambos). Van solos.', `${sp.t('[これ / それ / あれ]')} ${sp.p('は')} ${sp.o('[Sustantivo]')} ${sp.v('です')}`, 'Usar これ/それ/あれ justo antes de un sustantivo.', 'あれ は えき です (Aquello es la estación).', 'Genki I (L2); Minna no Nihongo I.'],
      m1_g6: ['も significa "también" y reemplaza a は o を.', `${sp.t('[Tema]')} ${sp.p('も')} ${sp.o('[Dato]')} ${sp.v('です')}`, 'Escribir "は も" juntas.', 'わたし も メキシコじん です (Yo también soy mexicano).', 'Genki I (L2); Makino & Tsutsui (p. 247).'],
      m1_g7: ['En una misma oración, <strong>は</strong> presenta el tema y <strong>が</strong> marca el objetivo del gusto. すき exige が.', `${sp.t('わたし')} ${sp.p('は')} ${sp.o('すし')} ${sp.p('が')} ${sp.v('すき です')}`, 'Usar を con すき ("すし を すき").', 'わたし は すし が すき です (Me gusta el sushi).', 'Genki I (L5); Makino & Tsutsui (p. 118, 426).'],
      m1_g8: ['Lugar lleva に; lo que existe lleva が. あります = objetos/lugares; います = seres vivos.', `${sp.pl('[Lugar]')} ${sp.p('に')} ${sp.o('[Algo/Alguien]')} ${sp.p('が')} ${sp.v('あります / います')}`, 'Usar あります para personas o animales.', 'こうえん に こども が います (Hay niños en el parque).', 'Genki I (L4); Makino & Tsutsui (p. 73, 155).'],
      m2_g1: ['Las preguntas con palabra interrogativa conservan el orden normal. Usa なん antes de です o contadores; なに en lo demás.', `${sp.t('これ')} ${sp.p('は')} ${sp.o('[いくら / なん]')} ${sp.v('です')} ${sp.p('か')}`, 'Decir "なに です か" en vez de "なん です か".', 'これ は いくら です か (¿Cuánto cuesta esto?).', 'Genki I (L2); Minna no Nihongo I.'],
      m2_g2: ['どこ ("¿dónde?") respeta la misma regla: どこ に (ubicación) vs どこ で (acción).', `${sp.pl('どこ')} ${sp.p('[に / で]')} ${sp.v('[Verbo]')} ${sp.p('か')}`, 'Usar どこ に con verbos de acción como たべます.', 'えき は どこ に あります か (¿Dónde está la estación?).', 'Genki I (L3–L4); Japan Foundation (Irodori).'],
      m2_g8: ['<strong>に</strong> también marca horas exactas. Irregulares: 4=よじ, 7=しちじ, 9=くじ.', `${sp.pl('[Hora]')} ${sp.p('に')} ${sp.v('[Verbo]')}`, 'Decir "よんじ / ななじ / きゅうじ" o confundir las 3 caras de に.', 'しちじ に おきます (Me despierto a las 7).', 'Genki I (L1, L3–L4); Makino & Tsutsui (p. 289–302).', `<table style="width:100%;border-collapse:collapse;margin-top:4px;font-size:0.78rem;"><thead><tr style="text-align:left;border-bottom:1px solid var(--border);"><th>Las 3 caras de に</th><th>Uso</th><th>Ejemplo</th></tr></thead><tbody><tr><td>1. Lugar estático</td><td>Dónde está</td><td class="jp">カフェ に います</td></tr><tr><td>2. Destino</td><td>Hacia dónde vas</td><td class="jp">とうきょう に いきます</td></tr><tr><td>3. Hora exacta</td><td>A qué hora</td><td class="jp">しちじ に おきます</td></tr></tbody></table>`],
      m2_g9: ['Los días de la semana usan に para indicar cuándo ocurre una acción. Los minutos usan ふん/ぷん (1, 6, 8, 10 llevan pausa っ).', `${sp.pl('[Día]')} ${sp.p('に')} ${sp.v('[Verbo]')}`, 'Leer todos los minutos como "fun".', 'げつようび に べんきょうします (Estudio el lunes).', 'Genki I (L1 & L4); NHK World Easy Japanese.'],
      m2_g10: ['から (desde) y まで (hasta) marcan rangos. と une sustantivos ("y") o compañía ("con").', `${sp.pl('[Persona]')} ${sp.p('と')} ${sp.pl('[Lugar]')} ${sp.p('に')} ${sp.v('いきます')}`, 'Usar と para unir dos verbos.', 'ともだち と カフェ に いきます (Voy al café con un amigo).', 'Genki I (L4); Makino & Tsutsui (p. 176, 473).']
    };
    if (grammarMini[l.id]) {
      const [idea, formula, trap, example, sources, extraHtml = ''] = grammarMini[l.id];
      return buildMiniClase({ badge: 'Mini-Clase • Gramática', idea, formula, trap, example, extraHtml, sources });
    }
    return '';
  }

  /* =========================================================
     6. DRILLS, HINTS, AND LESSON WORKSPACE
  ========================================================= */
  const month1Drills = {
    u0: [
      { promptES: '1/3 ¿Cuál escritura se usa para palabras extranjeras (como "tacos")?', answer: ['Katakana'], distractors: ['Hiragana', 'Kanji'], hintES: 'Hiragana = sonidos nativos, Katakana = extranjeras, Kanji = significado.' },
      { promptES: '2/3 ¿Cuántas vocales tiene el japonés?', answer: ['5 vocales (a, i, u, e, o)'], distractors: ['3 vocales', '10 vocales'], hintES: 'Tiene 5 vocales puras, muy similares al español mexicano.' },
      { promptES: '3/3 En una oración básica japonesa (SOV), ¿dónde va el verbo?', answer: ['Yo + tacos + como'], distractors: ['Yo + como + tacos', 'Como + yo + tacos'], hintES: 'En oraciones básicas neutras el verbo va al final (SOV).' }
    ],
    u1: [
      { promptES: 'Escribe "ai" (amor):', answer: ['あ','い'], distractors: ['う','え','お'], hintES: 'あ = a, い = i.' },
      { promptES: 'Escribe "ie" (casa):', answer: ['い','え'], distractors: ['あ','う','お'], hintES: 'い = i, え = e.' },
      { promptES: 'Escribe "ue" (arriba):', answer: ['う','え'], distractors: ['あ','い','お'], hintES: 'う = u, え = e.' },
      { promptES: 'Escribe "ao" (azul):', answer: ['あ','お'], distractors: ['い','う','え'], hintES: 'あ = a, お = o.' },
      { promptES: 'Escribe "au" (encontrarse):', answer: ['あ','う'], distractors: ['い','え','お'], hintES: 'あ = a, う = u.' },
      { promptES: 'Escribe "oi" (oye / sobrino):', answer: ['お','い'], distractors: ['あ','う','え'], hintES: 'お = o, い = i.' }
    ],
    u2: [
      { promptES: 'Escribe "iro" (color):', answer: ['い','ろ'], distractors: ['ら','る','あ'] },
      { promptES: 'Escribe "aru" (haber):', answer: ['あ','る'], distractors: ['ら','れ','ろ'] },
      { promptES: 'Escribe "ura" (parte trasera):', answer: ['う','ら'], distractors: ['り','る','ろ'] },
      { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['る'], distractors: ['ら','り','れ','ろ'] }
    ],
    h3: [{ promptES: 'Escribe "kore" (esto):', answer: ['こ','れ'], distractors: ['か','き','ろ'] }, { promptES: 'Escribe "kao" (cara):', answer: ['か','お'], distractors: ['き','く','け'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['ぎ'], distractors: ['が','ぐ','げ','ご'] }],
    h4: [{ promptES: 'Escribe "sushi":', answer: ['す','し'], distractors: ['さ','せ','そ'] }, { promptES: 'Escribe "kasa" (paraguas):', answer: ['か','さ'], distractors: ['し','す','せ'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['ぞ'], distractors: ['ざ','じ','ず','ぜ'] }],
    h5: [{ promptES: 'Escribe "desu":', answer: ['で','す'], distractors: ['て','た','と'] }, { promptES: 'Escribe "chizu" (mapa):', answer: ['ち','ず'], distractors: ['た','つ','て'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['つ'], distractors: ['た','ち','て','と'] }],
    h6: [{ promptES: 'Escribe "taberu" (comer):', answer: ['た','べ','る'], distractors: ['は','に','の'] }, { promptES: 'Escribe "neko" (gato):', answer: ['ね','こ'], distractors: ['な','ぬ','の'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['ぴ'], distractors: ['ぱ','ぷ','ぺ','ぽ'] }],
    h7: [{ promptES: 'Escribe "watashi" (yo):', answer: ['わ','た','し'], distractors: ['ま','も','ん'] }, { promptES: 'Escribe "hon" (libro):', answer: ['ほ','ん'], distractors: ['わ','を','も'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['ん'], distractors: ['わ','を','ま','も'] }],
    k1: [{ promptES: 'Escribe "aisu" (helado):', answer: ['ア','イ','ス'], distractors: ['カ','コ','シ'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['シ'], distractors: ['サ','ス','セ','ソ'] }],
    k2: [{ promptES: 'Escribe "takosu" (tacos):', answer: ['タ','コ','ス'], distractors: ['テ','ト','ホ'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['ツ'], distractors: ['タ','チ','テ','ト'] }],
    k3: [{ promptES: 'Escribe "rāmen" (ramen):', answer: ['ラ','ー','メ','ン'], distractors: ['マ','レ','ロ'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['ン'], distractors: ['ワ','ヲ','ラ','ロ'] }],
    k4: [{ promptES: 'Escribe "terebi" (televisión):', answer: ['テ','レ','ビ'], distractors: ['ピ','ペ','デ'] }, { audioOnly: true, promptES: 'Escucha y toca la sílaba correcta:', answer: ['ポ'], distractors: ['パ','ピ','プ','ペ'] }],
    u3: [{ promptES: 'Selecciona en orden: "Tacos" + "Smartphone"', answer: ['タコス','スマホ'], distractors: ['テレビ'] }, { promptES: 'Selecciona en orden: "Televisión" + "Tacos"', answer: ['テレビ','タコス'], distractors: ['スマホ'] }],
    m1_g1: [{ promptES: 'Arma: "Yo soy estudiante"', answer: ['わたし','は','がくせい','です'], distractors: ['せんせい'] }, { promptES: 'Arma: "Esto es café"', answer: ['これ','は','コーヒー','です'], distractors: ['がくせい'] }],
    m1_g2: [{ promptES: 'Arma: "Yo no soy profesor":', answer: ['わたし','は','せんせい','じゃ','あ','り','ま','せ','ん'], distractors: ['です'] }],
    u4: [{ promptES: 'Arma: "Yo como tacos"', answer: ['わたし','は','タコス','を','たべます'], distractors: ['です'] }, { promptES: 'Arma: "Yo como sushi"', answer: ['わたし','は','すし','を','たべます'], distractors: ['です'] }],
    u5: [{ promptES: 'Arma: "Yo tomo café en la cafetería"', answer: ['わたし','は','カフェ','で','コーヒー','を','のみます'], distractors: ['に'] }],
    u6: [{ promptES: 'Arma: "Este ramen no es caro"', answer: ['この','ラーメン','は','たかくない'], distractors: ['たかい','これ'] }, { promptES: 'Negación irregular de いい (bueno): "Esto no es bueno"', answer: ['これ','は','よくない'], distractors: ['いい','この'] }],
    u7: [{ promptES: 'Pide: "Yo quiero dos cafés, por favor"', answer: ['わたし','は','コーヒー','を','ふたつ','ください'], distractors: ['ひとつ'] }],
    u8: [{ promptES: 'Arma omitiendo "yo": "Mañana voy a Tokio"', answer: ['あした','とうきょう','に','いきます'], distractors: ['で','を'] }],
    m1_g3: [{ promptES: 'Pregunta: "¿Esto cuesta 100 yenes?"', answer: ['これ','は','ひゃくえん','です','か'], distractors: ['この'] }],
    m1_g4: [{ promptES: 'Arma: "Esto es mi libro"', answer: ['これ','は','わたし','の','ほん','です'], distractors: ['を','か'] }],
    m1_g5: [{ promptES: 'Arma: "Aquello es la estación"', answer: ['あれ','は','えき','です'], distractors: ['これ','それ'] }],
    m1_g6: [{ promptES: 'Arma: "Yo también soy mexicano"', answer: ['わたし','も','メキシコじん','です'], distractors: ['は','を'] }],
    m1_g7: [{ promptES: 'Arma: "Me gusta el sushi"', answer: ['わたし','は','すし','が','すき です'], distractors: ['を','も'] }],
    m1_g8: [{ promptES: 'Arma: "Hay niños en el parque"', answer: ['こうえん','に','こども','が','います'], distractors: ['あります','で'] }],
    kj1: [{ promptES: '1/2 Reconoce el kanji de "uno":', answer: ['一'], distractors: ['二','三'] }, { promptES: '2/2 Elige la lectura de 一:', answer: ['いち'], distractors: ['に','さん'] }],
    kj2: [{ promptES: '1/2 Reconoce el kanji de "dos":', answer: ['二'], distractors: ['一','三'] }, { promptES: '2/2 Elige la lectura de 二:', answer: ['に'], distractors: ['いち','さん'] }],
    kj3: [{ promptES: '1/2 Reconoce el kanji de "tres":', answer: ['三'], distractors: ['一','二'] }, { promptES: '2/2 Elige la lectura de 三:', answer: ['さん'], distractors: ['いち','に'] }],
    kj4: [{ promptES: '1/2 Reconoce el kanji de "cien":', answer: ['百'], distractors: ['一','三'] }, { promptES: '2/2 Elige la lectura de 百:', answer: ['ひゃく'], distractors: ['いち','えん'] }],
    kj5: [{ promptES: '1/2 Reconoce el kanji de "yen":', answer: ['円'], distractors: ['百','二'] }, { promptES: '2/2 Forma "100 yenes" (百円):', answer: ['百','円'], distractors: ['一','二'] }],
    kj6: [{ promptES: '1/2 Reconoce el kanji de "libro":', answer: ['本'], distractors: ['円','一'] }, { promptES: '2/2 Elige la lectura de 本:', answer: ['ほん'], distractors: ['えん','に'] }],
    kj7: [{ promptES: '1/2 Reconoce el kanji de "sol / día":', answer: ['日'], distractors: ['本','円'] }, { promptES: '2/2 Forma "Japón" (日本):', answer: ['日','本'], distractors: ['円','一'] }],
    kj8: [{ promptES: '1/2 Reconoce el kanji de "persona":', answer: ['人'], distractors: ['日','本'] }, { promptES: '2/2 Forma "mexicano/a" (メキシコ人):', answer: ['メキシコ','人'], distractors: ['日','本'] }]
  };

  function getWrongHint(l, step) {
    if (step.hintES) return step.hintES;
    if (l.id === 'u0') return 'Revisa la Mini-Clase arriba: Katakana = extranjeras, 5 vocales y verbo al final (SOV).';
    if (step.audioOnly) return 'Escucha el audio otra vez y compáralo con el Paso 2.';
    if (l.id.startsWith('kj') || l.id.startsWith('m2_kj')) return 'Revisa el significado y la lectura en la Mini-Clase arriba.';
    if (l.isScript) return 'Revisa cada sílaba en el Paso 2: cada letra es un sonido fijo (1 mora).';
    if (step.answer.includes('で') && step.distractors.includes('に')) return 'Recuerda: で marca dónde ocurre una acción; に marca lugar estático, destino u hora exacta.';
    if (step.answer.includes('に') && step.distractors.includes('で')) return 'Recuerda: に marca destino, lugar estático u hora; で es para acciones en un lugar.';
    if (step.answer.includes('が') && step.distractors.includes('を')) return 'Recuerda: すき y あります/います usan が, nunca を.';
    if (step.answer.includes('も') && step.distractors.includes('は')) return 'Recuerda: も ("también") reemplaza a は o を.';
    return 'Recuerda: las partículas van después de la palabra que etiquetan y el verbo va al final.';
  }

  const romajiMap = {};
  const furiganaMap = {};
  function renderRuby(jp) {
    const f = furiganaMap[jp];
    if (f && (state.blockMastery[jp] || 0) < 3) return `<ruby>${jp}<rt style="font-size:0.65rem;color:var(--teal);">${f}</rt></ruby>`;
    return jp;
  }

  function getLessonQueue(l) {
    if (month1Drills[l.id]) return month1Drills[l.id];
    return [{ promptES: l.puzzlePromptES, answer: l.puzzleAnswer, distractors: l.puzzleDistractors }];
  }

  window.selectLesson = function (id) {
    const l = lessons.find((x) => x.id === id);
    if (!l) return;
    const notice = document.getElementById('lockedUnitNotice');
    if (!isLessonUnlocked(l)) {
      const prev = lessons.find((x) => x.id === l.prereq);
      if (notice) {
        notice.style.display = 'block';
        notice.innerHTML = `🔒 <strong>${l.title}</strong> está bloqueada. Se desbloquea al terminar <strong>${prev ? prev.title : l.prereq}</strong>.`;
      }
      return;
    }
    if (notice) notice.style.display = 'none';
    activeLessonId = id;
    puzzleSelected = [];
    window._drillLessonId = id;
    window._drillIdx = 0;
    window._sovPicked = [];
    window._sovFeedback = null;
    renderLessonList();
    renderLessonWorkspace();
    mountSovBuilder();
    document.getElementById('lessonWorkspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  window.renderLessonList = function () {
    const el = document.getElementById('lessonList');
    if (!el) return;
    el.innerHTML = lessons.map((l) => {
      const done = state.completedLessons.includes(l.id);
      const unlocked = isLessonUnlocked(l);
      const prev = lessons.find((x) => x.id === l.prereq);
      return `<button class="lesson-item ${l.id === activeLessonId ? 'active' : ''} ${done ? 'done' : ''} ${unlocked ? '' : 'locked'}" onclick="selectLesson('${l.id}')">
        <span class="tag tag-teal">${l.tag}</span>
        <div style="font-weight:700;margin-top:6px;">${done ? '✓ ' : unlocked ? '' : '🔒 '}${l.title}</div>
        ${!unlocked && prev ? `<div style="font-size:0.74rem;color:var(--muted);margin-top:3px;">Se desbloquea al terminar ${prev.title.split('.')[0]}</div>` : ''}
      </button>`;
    }).join('');
  };

  window.renderLessonWorkspace = function () {
    const l = lessons.find((x) => x.id === activeLessonId) || lessons[0];
    if (!l) return;
    if (window._drillLessonId !== l.id) { window._drillLessonId = l.id; window._drillIdx = 0; puzzleSelected = []; }
    const queue = getLessonQueue(l);
    const step = queue[Math.min(window._drillIdx, queue.length - 1)];
    const allTiles = [...new Set([...step.answer, ...step.distractors])].sort();
    const isIntro = l.id === 'u0' || l.id === 'u1';
    const isKanji = l.id.startsWith('kj') || l.id.startsWith('m2_kj');
    const showRom = isIntro ? window._introRomajiOn : false;

    const renderTile = (t) => {
      if (isKanji) return `<span class="jp" style="display:block;">${t}</span>`;
      const rom = romajiMap[t] || '';
      const mastered = (state.blockMastery[t] || 0) >= 3;
      return `<span class="jp" style="display:block;">${renderRuby(t)}</span>${(!step.audioOnly && showRom && rom && !mastered) ? `<span class="romaji" style="display:block;font-size:0.72rem;color:var(--muted);">${rom}</span>` : ''}`;
    };

    const theoryHtml = getTheoryBlockHtml(l);
    const ws = document.getElementById('lessonWorkspace');
    if (!ws) return;
    ws.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span class="tag tag-teal">${l.stage1Label || 'Paso 1 • Concepto'}</span>
        ${isIntro ? `<button class="pill-btn ${window._introRomajiOn ? 'active' : ''}" onclick="toggleIntroRomaji()">Romaji: ${window._introRomajiOn ? 'SÍ' : 'NO'}</button>` : ''}
      </div>
      <h2 style="margin:6px 0;">${l.title}</h2>
      ${theoryHtml}
      <p style="margin-bottom:14px;">${state.lang === 'es' ? l.ruleES : (l.ruleEN || l.ruleES)}</p>

      <span class="tag tag-amber">${l.stage2Label || 'Paso 2 • Escucha y repite'}</span>
      ${!l.isScript ? colorLegendHtml : ''}
      <div class="anatomy-row">
        ${l.chunks.map((c, idx) => `<div class="chunk ${c.role}" onclick="inspectChunk('${l.id}', ${idx})"><span class="jp jp-main">${renderRuby(c.jp)}</span>${showRom ? `<span class="romaji">${c.romaji}</span>` : ''}</div>`).join('')}
      </div>
      <div id="chunkDetail" class="card-alt" style="font-size:0.88rem;margin-bottom:16px;color:var(--muted);">Toca cada bloque arriba para escuchar y repetir.</div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <span class="tag tag-green">${l.stage3Label || 'Paso 3 • Práctica'} • Ejercicio ${window._drillIdx + 1}/${queue.length}</span>
        ${theoryHtml ? `<a href="#lessonTheoryBox" onclick="event.preventDefault(); document.getElementById('lessonTheoryBox')?.scrollIntoView({behavior:'smooth'});" style="font-size:0.8rem;color:var(--teal);font-weight:700;text-decoration:none;">Ver teoría ↑</a>` : ''}
      </div>
      <p style="font-weight:700;margin-top:6px;">${step.promptES}</p>

      <div class="drop-zone" id="puzzleZone">
        ${puzzleSelected.length === 0 ? `<span style="color:var(--muted);font-size:0.86rem;">${step.audioOnly ? 'Escucha y toca la sílaba correcta…' : 'Toca las opciones de abajo…'}</span>` :
          puzzleSelected.map((t, i) => `<button class="tile" onclick="removeTile(${i})">${renderTile(t)}</button>`).join('')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        ${allTiles.map((t) => `<button class="tile" onclick="addTile('${t}')">${renderTile(t)}</button>`).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-green" onclick="checkPuzzle('${l.id}')">Comprobar</button>
        <button class="btn btn-outline" onclick="puzzleSelected=[]; renderLessonWorkspace();">Limpiar</button>
        ${l.id !== 'u0' ? `<button class="btn btn-primary" onclick="speakJP('${step.answer.join('')}')">🔊 Escuchar</button>` : ''}
      </div>
      <div id="puzzleFeedback" style="margin-top:10px;font-weight:700;"></div>
    `;
  };

  window.checkPuzzle = function (lessonId) {
    const l = lessons.find((x) => x.id === lessonId);
    if (!l) return;
    const queue = getLessonQueue(l);
    const step = queue[Math.min(window._drillIdx, queue.length - 1)];
    const ok = JSON.stringify(puzzleSelected) === JSON.stringify(step.answer);
    const fb = document.getElementById('puzzleFeedback');

    if (ok) {
      if (l.id !== 'u0') { try { speakJP(step.answer.join('')); } catch (_) {} }
      step.answer.forEach((t) => { state.blockMastery[t] = (state.blockMastery[t] || 0) + 1; });
      if (window._drillIdx < queue.length - 1) {
        if (fb) { fb.style.color = 'var(--green)'; fb.textContent = `✅ ¡Correcto! (${window._drillIdx + 1}/${queue.length}) Siguiente…`; }
        setTimeout(() => {
          window._drillIdx++;
          puzzleSelected = [];
          renderLessonWorkspace();
          const nxt = queue[window._drillIdx];
          if (nxt && nxt.audioOnly) { try { speakJP(nxt.answer.join('')); } catch (_) {} }
        }, 800);
      } else {
        if (!state.completedLessons.includes(lessonId)) state.completedLessons.push(lessonId);
        saveLocal(true);
        refreshAll();
        const fbAfter = document.getElementById('puzzleFeedback');
        const nextL = lessons[lessons.findIndex((x) => x.id === lessonId) + 1];
        if (fbAfter) {
          fbAfter.style.color = 'var(--green)';
          fbAfter.innerHTML = `✅ ¡Correcto! (${queue.length}/${queue.length}) 🎉 ¡Lección completada!${nextL ? `<div style="margin-top:8px;"><button class="btn btn-primary" onclick="selectLesson('${nextL.id}')">Siguiente: ${nextL.title} →</button></div>` : ''}`;
        }
      }
    } else if (fb) {
      fb.style.color = 'var(--coral)';
      fb.innerHTML = `❌ Casi. ${getWrongHint(l, step)}`;
    }
  };

  /* =========================================================
     7. GUIDED HERO ("EMPEZAR" / "CONTINUAR" + "TU RUTA") (A.1–A.5)
  ========================================================= */
  function renderGuidedHero() {
    const hero = document.getElementById('guidedHeroCard');
    if (!hero || !lessons.length) return;
    const isFresh = state.completedLessons.length === 0;
    const nextL = lessons.find((l) => !state.completedLessons.includes(l.id)) || lessons[lessons.length - 1];
    const p = window.getCourseProgress();

    hero.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div style="flex:1;min-width:220px;">
          <span class="tag tag-teal">${isFresh ? 'Bienvenido • Empieza desde cero' : `Progreso: ${p.doneLessons}/${p.totalLessons} lecciones (${p.pct}%)`}</span>
          <h2 style="margin:6px 0 4px;">${isFresh ? 'Aprende japonés paso a paso, sin atajos confusos' : `Siguiente paso: ${nextL.title}`}</h2>
          <p style="font-size:0.88rem;color:var(--muted);">
            ${isFresh ? 'Sigue el camino en orden: 15 minutos al día, explicaciones en español de México y práctica solo de lo que ya aprendiste.' : 'Cada lección desbloquea la siguiente junto con sus tarjetas de repaso inteligente.'}
          </p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button class="btn btn-primary" style="font-size:0.95rem;padding:11px 18px;" onclick="selectLesson('${nextL.id}')">
            ${isFresh ? '▶ Empezar' : `▶ Continuar: ${nextL.title.split('.')[0]}`}
          </button>
          <button class="pill-btn" onclick="runAudioTest('tab1AudioTestOut')">🔊 Probar audio</button>
        </div>
      </div>
      <div id="tab1AudioTestOut" style="font-size:0.78rem;color:var(--muted);margin-top:6px;"></div>
      <div class="ruta-steps">
        <div class="ruta-step ${p.doneLessons < 2 ? 'now' : ''}"><strong>Hoy</strong><div>Conoce las 3 escrituras y lee tus primeras 6 palabras.</div></div>
        <div class="ruta-step ${p.doneLessons >= 2 && p.doneLessons < 8 ? 'now' : ''}"><strong>Esta semana</strong><div>Domina todo Hiragana y sus reglas de ritmo.</div></div>
        <div class="ruta-step ${p.doneLessons >= 8 && p.doneLessons < 34 ? 'now' : ''}"><strong>Mes 1</strong><div>Preséntate, pide en un café y lee 8 kanji base.</div></div>
        <div class="ruta-step ${p.doneLessons >= 34 ? 'now' : ''}"><strong>Mes 2</strong><div>Habla de tu rutina, el pasado, horas y 10 kanji más.</div></div>
      </div>
    `;
  }

  /* =========================================================
     8. REAL SM-2 SRS WITH PER-ITEM GATING & 10/DAY PACING (D.1–D.6)
  ========================================================= */
  const srsSeeds = [
    { id: 's_a', reqLesson: 'u1', jp: 'あ', romaji: 'a', es: 'Vocal "a" (Hiragana)' },
    { id: 's_i', reqLesson: 'u1', jp: 'い', romaji: 'i', es: 'Vocal "i" (Hiragana)' },
    { id: 's_u', reqLesson: 'u1', jp: 'う', romaji: 'u', es: 'Vocal "u" (Hiragana)' },
    { id: 's_e', reqLesson: 'u1', jp: 'え', romaji: 'e', es: 'Vocal "e" (Hiragana)' },
    { id: 's_o', reqLesson: 'u1', jp: 'お', romaji: 'o', es: 'Vocal "o" (Hiragana)' },
    { id: 's_ai', reqLesson: 'u1', jp: 'あい', romaji: 'ai', es: 'Amor (あ + い)' },
    { id: 's_ra', reqLesson: 'u2', jp: 'ら', romaji: 'ra', es: 'Sílaba "ra" (r suave)' },
    { id: 's_iro', reqLesson: 'u2', jp: 'いろ', romaji: 'iro', es: 'Color (い + ろ)' },
    { id: 's_kore', reqLesson: 'h3', jp: 'これ', romaji: 'kore', es: 'Esto' },
    { id: 's_sushi', reqLesson: 'h4', jp: 'すし', romaji: 'sushi', es: 'Sushi' },
    { id: 's_desu', reqLesson: 'h5', jp: 'です', romaji: 'desu', es: 'Es / Soy (cortés)' },
    { id: 's_taberu', reqLesson: 'h6', jp: 'たべる', romaji: 'taberu', es: 'Comer (forma diccionario)' },
    { id: 's_watashi', reqLesson: 'h7', jp: 'わたし', romaji: 'watashi', es: 'Yo' },
    { id: 's_hon', reqLesson: 'h7', jp: 'ほん', romaji: 'hon', es: 'Libro' },
    { id: 's_aisu', reqLesson: 'k1', jp: 'アイス', romaji: 'aisu', es: 'Helado / frío' },
    { id: 's_takosu', reqLesson: 'k2', jp: 'タコス', romaji: 'takosu', es: 'Tacos' },
    { id: 's_ramen', reqLesson: 'k3', jp: 'ラーメン', romaji: 'rāmen', es: 'Ramen' },
    { id: 's_terebi', reqLesson: 'k4', jp: 'テレビ', romaji: 'terebi', es: 'Televisión' },
    { id: 's_gakusei', reqLesson: 'm1_g1', jp: 'がくせい', romaji: 'gakusei', es: 'Estudiante — Ej: わたし は がくせい です。' },
    { id: 's_sensei', reqLesson: 'm1_g2', jp: 'せんせい', romaji: 'sensei', es: 'Profesor — Ej: わたし は せんせい じゃありません。' },
    { id: 's_tabemasu', reqLesson: 'u4', jp: 'たべます', romaji: 'tabemasu', es: 'Comer (cortés) — Ej: わたし は タコス を たべます。' },
    { id: 's_nomimasu', reqLesson: 'u5', jp: 'のみます', romaji: 'nomimasu', es: 'Beber (cortés) — Ej: カフェ で コーヒー を のみます。' },
    { id: 's_takakunai', reqLesson: 'u6', jp: 'たかくない', romaji: 'takakunai', es: 'No es caro — Ej: この ラーメン は たかくない。' },
    { id: 's_kudasai', reqLesson: 'u7', jp: 'ください', romaji: 'kudasai', es: 'Por favor deme — Ej: コーヒー を ふたつ ください。' },
    { id: 's_ikimasu', reqLesson: 'u8', jp: 'いきます', romaji: 'ikimasu', es: 'Ir (cortés) — Ej: あした とうきょう に いきます。' },
    { id: 's_hyakuen', reqLesson: 'm1_g3', jp: 'ひゃくえん', romaji: 'hyakuen', es: '100 yenes — Ej: これ は ひゃくえん です か。' },
    { id: 's_nohon', reqLesson: 'm1_g4', jp: 'わたし の ほん', romaji: 'watashi no hon', es: 'Mi libro — Ej: これ は わたし の ほん です。' },
    { id: 's_eki', reqLesson: 'm1_g5', jp: 'えき', romaji: 'eki', es: 'Estación — Ej: あれ は えき です。' },
    { id: 's_mex', reqLesson: 'm1_g6', jp: 'メキシコじん', romaji: 'Mekishikojin', es: 'Mexicano/a — Ej: わたし も メキシコじん です。' },
    { id: 's_suki', reqLesson: 'm1_g7', jp: 'すき です', romaji: 'suki desu', es: 'Me gusta — Ej: わたし は すし が すき です。' },
    { id: 's_imasu', reqLesson: 'm1_g8', jp: 'います', romaji: 'imasu', es: 'Hay (seres vivos) — Ej: こうえん に こども が います。' },
    { id: 's_kj1', reqLesson: 'kj1', jp: '一', romaji: 'ichi', es: 'Kanji: uno (いち)' },
    { id: 's_kj2', reqLesson: 'kj2', jp: '二', romaji: 'ni', es: 'Kanji: dos (に)' },
    { id: 's_kj3', reqLesson: 'kj3', jp: '三', romaji: 'san', es: 'Kanji: tres (さん)' },
    { id: 's_kj4', reqLesson: 'kj4', jp: '百', romaji: 'hyaku', es: 'Kanji: cien (ひゃく)' },
    { id: 's_kj5', reqLesson: 'kj5', jp: '円', romaji: 'en', es: 'Kanji: yen (えん)' },
    { id: 's_kj6', reqLesson: 'kj6', jp: '本', romaji: 'hon', es: 'Kanji: libro (ほん)' },
    { id: 's_kj7', reqLesson: 'kj7', jp: '日', romaji: 'ni / hi', es: 'Kanji: sol / día (日本 = Japón)' },
    { id: 's_kj8', reqLesson: 'kj8', jp: '人', romaji: 'hito / jin', es: 'Kanji: persona (メキシコ人)' }
  ];

  function migrateAndSeedSrs() {
    // Preserve userAdded and SM-2 fields; remove legacy ungated cards
    const existingById = new Map();
    (state.srs || []).forEach((c) => {
      if (!c) return;
      if (c.userAdded || c.reqLesson) existingById.set(c.id, c);
    });
    srsSeeds.forEach((seed) => {
      const prev = existingById.get(seed.id);
      if (prev) {
        prev.reqLesson = seed.reqLesson;
        prev.es = seed.es;
        if (typeof prev.repetitions !== 'number') prev.repetitions = 0;
        if (typeof prev.easeFactor !== 'number') prev.easeFactor = 2.5;
        if (typeof prev.interval !== 'number') prev.interval = 1;
      } else {
        existingById.set(seed.id, { ...seed, repetitions: 0, easeFactor: 2.5, interval: 1, nextDue: 0 });
      }
    });
    state.srs = Array.from(existingById.values());
  }
  migrateAndSeedSrs();

  function computeSm2(card, quality) {
    const reps = card.repetitions || 0;
    const ef = card.easeFactor || 2.5;
    const prevInt = card.interval || 1;
    if (quality < 3) {
      return { repetitions: 0, easeFactor: Number(Math.max(1.3, ef - 0.2).toFixed(2)), interval: 1, delayMs: 60000, label: '1 min' };
    }
    let newInt = prevInt;
    let newEf = ef;
    if (quality === 3) {
      newInt = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(1, Math.round(prevInt * 1.2));
      newEf = Math.max(1.3, ef - 0.15);
    } else if (quality === 4) {
      newInt = reps === 0 ? 1 : reps === 1 ? 6 : Math.round(prevInt * ef);
      newEf = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    } else {
      newInt = reps === 0 ? 4 : reps === 1 ? 6 : Math.round(prevInt * ef * 1.3);
      newEf = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    }
    return { repetitions: reps + 1, easeFactor: Number(newEf.toFixed(2)), interval: newInt, delayMs: newInt * 86400000, label: `${newInt}d` };
  }

  function getSrsStats() {
    ensureDailyBudget();
    const now = Date.now();
    const unlocked = state.srs.filter((c) => hasDoneForSrs(c));
    const dueReviews = unlocked.filter((c) => (c.repetitions || 0) > 0 && (c.nextDue || 0) <= now);
    const availableNew = unlocked.filter((c) => (c.repetitions || 0) === 0 && (c.nextDue || 0) <= now);
    const newQuotaLeft = Math.max(0, DAILY_NEW_LIMIT - (state.srsDaily.newCount || 0));
    const newQueue = availableNew.slice(0, newQuotaLeft);
    const activeQueue = [...dueReviews, ...newQueue];
    const mastered = unlocked.filter((c) => (c.repetitions || 0) >= 2 && (c.interval || 1) >= 3);
    return { unlocked, dueReviews, newQueue, activeQueue, mastered, newQuotaLeft };
  }

  window.revealSRS = function (jp) {
    srsRevealed = true;
    renderSRS();
    try { speakJP(jp); } catch (_) {}
  };

  window.rateSRS = function (id, quality) {
    ensureDailyBudget();
    const c = state.srs.find((x) => x.id === id);
    if (c) {
      const wasNew = (c.repetitions || 0) === 0;
      const next = computeSm2(c, quality);
      c.repetitions = next.repetitions;
      c.easeFactor = next.easeFactor;
      c.interval = next.interval;
      c.nextDue = Date.now() + next.delayMs;
      if (wasNew) state.srsDaily.newCount = (state.srsDaily.newCount || 0) + 1;
    }
    srsRevealed = false;
    saveLocal(true);
    renderSRS();
    renderRoadmapStats();
  };

  window.addToSRS = function (jp, romaji, es, btnEl = null) {
    if (!state.srs.some((c) => c.jp === jp)) {
      state.srs.push({ id: 'c' + Date.now(), jp, romaji, es, userAdded: true, repetitions: 0, easeFactor: 2.5, interval: 1, nextDue: 0 });
      saveLocal(true);
      renderSRS();
      renderRoadmapStats();
    }
    if (btnEl) { btnEl.textContent = '✓ En Repaso'; btnEl.classList.remove('green'); btnEl.classList.add('saved'); btnEl.disabled = true; }
  };

  window.updateSrsBadges = function () {
    const s = getSrsStats();
    const dTab = document.getElementById('desktopSrsTab');
    const mTab = document.getElementById('mobileSrsTab');
    if (dTab) dTab.textContent = `4. Repaso (${s.activeQueue.length})`;
    if (mTab) mTab.innerHTML = `<span class="ico">🔁</span>Repaso (${s.activeQueue.length})`;
  };

  window.renderSRS = function () {
    const tabSrs = document.getElementById('tab-srs');
    if (tabSrs && !document.getElementById('srsExplainerCard')) {
      const box = document.createElement('div');
      box.id = 'srsExplainerCard';
      box.className = 'card-alt';
      box.style.marginBottom = '12px';
      box.style.fontSize = '0.86rem';
      box.innerHTML = `<strong>¿Qué es el Repaso inteligente (SRS)?</strong> Te muestra cada tarjeta justo antes de olvidarla (algoritmo SM-2). Límite recomendado: máximo <strong>${DAILY_NEW_LIMIT} tarjetas nuevas por día</strong> para evitar saturarte.`;
      tabSrs.insertBefore(box, tabSrs.firstChild);
    }

    const s = getSrsStats();
    const el = document.getElementById('srsContainer');
    if (el) {
      const statsHtml = `
        <div class="srs-stats-grid">
          <div class="srs-stat-box"><strong>${s.newQueue.length}</strong>Nuevas hoy</div>
          <div class="srs-stat-box"><strong>${s.dueReviews.length}</strong>Repasos pendientes</div>
          <div class="srs-stat-box"><strong>${s.unlocked.length}</strong>Desbloqueadas</div>
          <div class="srs-stat-box"><strong>${s.mastered.length}</strong>Dominadas</div>
        </div>`;
      if (!s.unlocked.length) {
        el.innerHTML = `${statsHtml}<div class="card-alt">🔒 Completa <strong>H1. Vocales Puras</strong> para desbloquear tus primeras 6 tarjetas.</div>`;
      } else if (!s.activeQueue.length) {
        el.innerHTML = `${statsHtml}<div class="card-alt">🎉 ¡Todo al día! Ya completaste tus repasos y tarjetas nuevas de hoy.</div>`;
      } else {
        const card = s.activeQueue[0];
        const p1 = computeSm2(card, 1).label, p3 = computeSm2(card, 3).label, p4 = computeSm2(card, 4).label, p5 = computeSm2(card, 5).label;
        el.innerHTML = `${statsHtml}<div class="card-alt" style="text-align:center;">
          <small style="color:var(--muted);">Reps: ${card.repetitions || 0} • Facilidad: ${(card.easeFactor || 2.5).toFixed(2)}</small>
          <div style="font-size:1.1rem;font-weight:700;margin:12px 0;">"${card.es}"</div>
          ${srsRevealed ? `
            <div class="jp" style="font-size:1.35rem;font-weight:700;color:var(--teal);">${card.jp}</div>
            <div class="romaji" style="color:var(--muted);margin-bottom:12px;">${card.romaji}</div>
            <div style="display:flex;justify-content:center;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-coral" onclick="rateSRS('${card.id}', 1)">Otra vez (${p1})</button>
              <button class="btn btn-amber" onclick="rateSRS('${card.id}', 3)">Difícil (${p3})</button>
              <button class="btn btn-primary" onclick="rateSRS('${card.id}', 4)">Bien (${p4})</button>
              <button class="btn btn-green" onclick="rateSRS('${card.id}', 5)">Fácil (${p5})</button>
            </div>
          ` : `<button class="btn btn-primary" onclick="revealSRS('${card.jp}')">Mostrar Respuesta + Audio</button>`}
        </div>`;
      }
    }
    renderGatedOralChallenge();
    window.updateSrsBadges();
  };

  /* =========================================================
     9. GATED 5-SECOND ORAL CHALLENGE (B.5 — ZERO FORWARD LEAKS)
  ========================================================= */
  const oralChallengeBank = [
    { reqLesson: 'u1', es: 'Amor (solo vocales)', jp: 'あい' },
    { reqLesson: 'u1', es: 'Casa (solo vocales)', jp: 'いえ' },
    { reqLesson: 'u2', es: 'Color', jp: 'いろ' },
    { reqLesson: 'm1_g1', es: 'Yo soy estudiante.', jp: 'わたし は がくせい です' },
    { reqLesson: 'u4', es: 'Yo como tacos.', jp: 'わたし は タコス を たべます' },
    { reqLesson: 'u5', es: 'Tomo café en la cafetería.', jp: 'カフェ で コーヒー を のみます' },
    { reqLesson: 'u7', es: 'Dos cafés, por favor.', jp: 'コーヒー を ふたつ ください' },
    { reqLesson: 'u8', es: 'Mañana voy a Tokio.', jp: 'あした とうきょう に いきます' }
  ];

  function renderGatedOralChallenge() {
    const box = document.getElementById('speakingCardBody');
    if (!box) return;
    const avail = oralChallengeBank.filter((p) => hasDone(p.reqLesson));
    if (!avail.length) {
      box.innerHTML = `<div class="card-alt">🔒 Completa <strong>H1. Vocales Puras</strong> para desbloquear el reto oral de 5 segundos (solo preguntamos palabras ya enseñadas).</div>`;
      return;
    }
    const p = avail[window._speakIdx % avail.length];
    box.innerHTML = `
      <p style="font-size:0.86rem;color:var(--muted);margin-bottom:10px;">Di la respuesta en japonés en voz alta antes de que termine el contador.</p>
      <div class="card-alt" style="text-align:center;">
        <div style="font-size:1.05rem;font-weight:700;">"${p.es}"</div>
        <div id="speakCountdown" style="font-size:1.9rem;font-weight:800;color:var(--amber);margin:6px 0;">5</div>
        <div id="speakAnswer" class="jp" style="font-size:1.2rem;font-weight:700;color:var(--teal);min-height:30px;"></div>
        <div style="display:flex;justify-content:center;gap:8px;margin-top:10px;flex-wrap:wrap;">
          <button class="btn btn-amber" onclick="startGatedSpeaking()">▶ Iniciar 5s</button>
          <button class="btn btn-outline" onclick="nextGatedSpeaking()">Siguiente →</button>
        </div>
      </div>`;
  }

  window.startGatedSpeaking = function () {
    clearInterval(speakTimer);
    const avail = oralChallengeBank.filter((p) => hasDone(p.reqLesson));
    if (!avail.length) return;
    const p = avail[window._speakIdx % avail.length];
    let sec = 5;
    const cd = document.getElementById('speakCountdown');
    const ans = document.getElementById('speakAnswer');
    if (ans) ans.textContent = '';
    if (cd) cd.textContent = sec;
    speakTimer = setInterval(() => {
      sec--;
      if (cd) cd.textContent = sec;
      if (sec <= 0) {
        clearInterval(speakTimer);
        if (ans) ans.textContent = p.jp;
        try { speakJP(p.jp); } catch (_) {}
      }
    }, 1000);
  };
  window.nextGatedSpeaking = function () { clearInterval(speakTimer); window._speakIdx++; renderGatedOralChallenge(); };

  /* =========================================================
     10. TAB 2 STORIES (1 UNLOCKED SAMPLE) & MONTHLY DIALOGUES
  ========================================================= */
  const mes1Stories = [
    {
      id: 'm1_st0', reqLesson: null, title: '🌱 Muestra Gratis • Primeros Sonidos',
      level: 'Desbloqueada desde el Día 1 • Solo vocales y vista previa',
      lines: [
        { jp: 'あい', romaji: 'ai', es: 'Amor (あ + い).' },
        { jp: 'いえ', romaji: 'ie', es: 'Casa (い + え).' },
        { jp: 'あお', romaji: 'ao', es: 'Azul (あ + お).' },
        { jp: 'うえ', romaji: 'ue', es: 'Arriba (う + え).' }
      ]
    },
    {
      id: 'm1_st1', reqLesson: 'm1_g7', title: '🏫 Mes 1 • En clase (i+1)',
      level: 'Mes 1 • i+1 (1 palabra nueva: どうぞ = adelante)',
      lines: [
        { jp: 'こんにちは。わたし は カルロス です。', romaji: 'Konnichiwa. Watashi wa Karurosu desu.', es: 'Hola. Yo soy Carlos.' },
        { jp: 'わたし は メキシコじん です。がくせい です。', romaji: 'Watashi wa Mekishikojin desu. Gakusei desu.', es: 'Soy mexicano. Soy estudiante.' },
        { jp: 'わたし は すし が すき です。ラーメン も すき です。', romaji: 'Watashi wa sushi ga suki desu. Rāmen mo suki desu.', es: 'Me gusta el sushi. También me gusta el ramen.' },
        { jp: 'これ は わたし の ほん です。どうぞ。', romaji: 'Kore wa watashi no hon desu. Dōzo.', es: 'Este es mi libro. Adelante.' }
      ]
    },
    {
      id: 'm1_st2', reqLesson: 'm1_g8', title: '☕ Mes 1 • En el Café (i+1)',
      level: 'Mes 1 • i+1 (1 palabra nueva: いくら = ¿cuánto cuesta?)',
      lines: [
        { jp: 'すみません、この コーヒー は いくら です か。', romaji: 'Sumimasen, kono kōhī wa ikura desu ka.', es: 'Disculpe, ¿cuánto cuesta este café?' },
        { jp: 'それ は ひゃくえん です。', romaji: 'Sore wa hyakuen desu.', es: 'Ese cuesta 100 yenes.' },
        { jp: 'わたし は コーヒー を ふたつ ください。', romaji: 'Watashi wa kōhī o futatsu kudasai.', es: 'Deme dos cafés por favor.' },
        { jp: 'カフェ に ともだち が います。カフェ で コーヒー を のみます。', romaji: 'Kafe ni tomodachi ga imasu. Kafe de kōhī o nomimasu.', es: 'Mi amigo está en el café. Tomo café en el café.' }
      ]
    }
  ];

  const monthlyDialogues = [
    {
      id: 'dlg_m1', reqLesson: 'm1_g7', title: '💬 Diálogo Mes 1 • Saludo y Café',
      lines: [
        { spk: 'A', jp: 'こんにちは。わたし は がくせい です。', es: 'Hola. Yo soy estudiante.' },
        { spk: 'B', jp: 'わたし も がくせい です。すし が すき です か。', es: 'Yo también soy estudiante. ¿Te gusta el sushi?' },
        { spk: 'A', jp: 'はい、すし が すき です。コーヒー も すき です。', es: 'Sí, me gusta el sushi. También me gusta el café.' },
        { spk: 'B', jp: 'カフェ で コーヒー を のみます か。', es: '¿Tomamos café en la cafetería?' }
      ]
    },
    {
      id: 'dlg_m2', reqLesson: 'm2_g10', title: '💬 Diálogo Mes 2 • En la Escuela',
      lines: [
        { spk: 'A', jp: 'きのう どこ に いきました か。', es: '¿A dónde fuiste ayer?' },
        { spk: 'B', jp: 'ともだち と カフェ に いきました。', es: 'Fui a la cafetería con un amigo.' },
        { spk: 'A', jp: 'まいにち なんじ に べんきょうします か。', es: '¿A qué hora estudias todos los días?' },
        { spk: 'B', jp: 'くじ から よじ まで がっこう で べんきょうします。', es: 'Estudio en la escuela de 9 a 4.' }
      ]
    }
  ];

  window.renderStory = function () {
    const sel = document.getElementById('storySelector');
    const cont = document.getElementById('storyContainer');
    if (!sel || !cont || !stories.length) return;
    sel.innerHTML = stories.map((s) => `<button class="pill-btn ${s.id === activeStoryId ? 'active' : ''}" onclick="activeStoryId='${s.id}'; renderStory();">${hasDone(s.reqLesson) ? '' : '🔒 '}${s.title}</button>`).join('');
    const st = stories.find((s) => s.id === activeStoryId) || stories[0];
    if (!hasDone(st.reqLesson)) {
      const reqL = lessons.find((l) => l.id === st.reqLesson);
      cont.innerHTML = `<div class="card-alt">🔒 Se desbloquea al terminar <strong>${reqL ? reqL.title : st.reqLesson}</strong>.</div>`;
    } else {
      cont.innerHTML = `<div style="font-size:0.82rem;color:var(--teal);font-weight:700;margin-bottom:8px;">${st.level}</div>` +
        st.lines.map((line) => `<div class="card-alt" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;"><div class="blind-text ${blindMode ? 'hidden-text' : ''}" style="flex:1;" onclick="this.classList.remove('hidden-text')"><div class="jp" style="font-size:1.1rem;font-weight:700;">${line.jp}</div><div class="romaji" style="font-size:0.84rem;color:var(--muted);">${line.romaji}</div><div style="font-size:0.88rem;margin-top:4px;">${line.es}</div></div><button class="pill-btn" onclick="speakJP('${line.jp}')">🔊</button></div>`).join('');
    }
    const tabR = document.getElementById('tab-reading');
    if (!tabR) return;
    let card = document.getElementById('monthlyDialoguesCard');
    if (!card) { card = document.createElement('div'); card.id = 'monthlyDialoguesCard'; card.className = 'card'; tabR.appendChild(card); }
    card.innerHTML = `<span class="tag tag-amber">Diálogos Cortos (1 por Mes)</span><h3 style="margin:6px 0 10px;">Conversaciones con Audio</h3>` +
      monthlyDialogues.map((d) => {
        if (!hasDone(d.reqLesson)) {
          const reqL = lessons.find((l) => l.id === d.reqLesson);
          return `<div class="card-alt" style="margin-bottom:10px;">🔒 <strong>${d.title}</strong> — Se desbloquea al terminar <strong>${reqL ? reqL.title : d.reqLesson}</strong>.</div>`;
        }
        return `<div class="card-alt" style="margin-bottom:10px;"><div style="font-weight:700;color:var(--teal);margin-bottom:6px;">${d.title}</div>${d.lines.map((ln) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid rgba(0,0,0,0.06);"><div><strong style="color:var(--teal);">${ln.spk}:</strong> <span class="jp" style="font-weight:700;">${ln.jp}</span><div style="font-size:0.82rem;color:var(--muted);">${ln.es}</div></div><button class="pill-btn" onclick="speakJP('${ln.jp}')">🔊</button></div>`).join('')}</div>`;
      }).join('');
  };

  /* =========================================================
     11. TAB 3 WRITING CANVAS & STROKE ANIMATION
  ========================================================= */
  const gatedDrawPool = [
    { char: 'あ', reqLesson: 'u1', romaji: 'a', hint: '3 trazos: horizontal, curva vertical, lazo final.', strokes: [[[85,95],[235,95]], [[160,55],[150,255]], [[195,140],[115,220],[230,235]]] },
    { char: 'い', reqLesson: 'u1', romaji: 'i', hint: '2 trazos: izquierdo más largo, derecho corto.', strokes: [[[105,85],[105,225],[135,200]], [[210,105],[225,205]]] },
    { char: 'う', reqLesson: 'u1', romaji: 'u', hint: '2 trazos: tilde arriba + curva derecha.', strokes: [[[140,65],[185,85]], [[110,135],[215,130],[150,255]]] },
    { char: 'え', reqLesson: 'u1', romaji: 'e', hint: '2 trazos: tilde arriba + trazo en Z.', strokes: [[[135,65],[185,80]], [[95,130],[215,125],[105,235],[230,235]]] },
    { char: 'お', reqLesson: 'u1', romaji: 'o', hint: '3 trazos: horizontal, lazo vertical, punto derecho.', strokes: [[[85,105],[195,105]], [[140,60],[140,235],[215,200]], [[225,95],[245,115]]] },
    { char: 'ら', reqLesson: 'u2', romaji: 'ra', hint: '2 trazos: tilde arriba + curva.', strokes: [[[135,65],[185,85]], [[115,115],[115,175],[215,180],[145,255]]] },
    { char: 'シ', reqLesson: 'k1', romaji: 'shi', hint: '3 trazos: dos gotas horizontales + trazo que sube.', strokes: [[[85,95],[125,115]], [[75,155],[115,175]], [[95,245],[235,115]]] },
    { char: 'ツ', reqLesson: 'k2', romaji: 'tsu', hint: '3 trazos: dos gotas verticales + trazo que baja.', strokes: [[[95,85],[115,130]], [[155,75],[175,120]], [[235,95],[125,245]]] },
    { char: '一', reqLesson: 'kj1', romaji: 'ichi • uno', hint: '1 trazo horizontal (izquierda → derecha).', strokes: [[[60,160],[260,160]]] },
    { char: '二', reqLesson: 'kj2', romaji: 'ni • dos', hint: '2 trazos horizontales.', strokes: [[[85,115],[235,115]], [[60,210],[260,210]]] },
    { char: '三', reqLesson: 'kj3', romaji: 'san • tres', hint: '3 trazos horizontales.', strokes: [[[85,85],[235,85]], [[100,155],[220,155]], [[60,230],[260,230]]] },
    { char: '百', reqLesson: 'kj4', romaji: 'hyaku • cien', hint: '6 trazos: arriba → abajo.' },
    { char: '円', reqLesson: 'kj5', romaji: 'en • yen', hint: '4 trazos.' },
    { char: '本', reqLesson: 'kj6', romaji: 'hon • libro', hint: '5 trazos.' },
    { char: '日', reqLesson: 'kj7', romaji: 'nichi • sol/día', hint: '4 trazos.' },
    { char: '人', reqLesson: 'kj8', romaji: 'hito • persona', hint: '2 trazos.', strokes: [[[165,65],[85,255]], [[155,135],[240,255]]] }
  ];

  window.animateStrokeOrder = function () {
    const wrap = document.querySelector('.canvas-wrap');
    if (!wrap || !currentDrawChar) return;
    let guide = document.getElementById('strokeGuideCanvas');
    if (!guide) { guide = document.createElement('canvas'); guide.id = 'strokeGuideCanvas'; guide.width = 320; guide.height = 320; wrap.appendChild(guide); }
    const gctx = guide.getContext('2d');
    gctx.clearRect(0, 0, 320, 320);
    const strokes = currentDrawChar.strokes || [[[80,100],[240,100]], [[160,70],[160,250]]];
    let i = 0;
    function step() {
      if (i >= strokes.length) { setTimeout(() => gctx.clearRect(0, 0, 320, 320), 1200); return; }
      const pts = strokes[i];
      gctx.strokeStyle = '#C44D34'; gctx.lineWidth = 6; gctx.lineCap = 'round';
      gctx.beginPath(); gctx.moveTo(pts[0][0], pts[0][1]);
      for (let j = 1; j < pts.length; j++) gctx.lineTo(pts[j][0], pts[j][1]);
      gctx.stroke();
      gctx.fillStyle = '#C44D34'; gctx.font = 'bold 16px sans-serif'; gctx.fillText(String(i + 1), pts[0][0] - 10, pts[0][1] - 8);
      i++; setTimeout(step, 550);
    }
    step();
  };

  window.renderCharButtons = function () {
    const unlocked = gatedDrawPool.filter((c) => hasDone(c.reqLesson));
    const el = document.getElementById('charButtons');
    if (!el) return;
    if (!unlocked.length) {
      el.innerHTML = `<div class="card-alt" style="width:100%;font-size:0.86rem;">🔒 Completa <strong>H1. Vocales Puras</strong> para desbloquear tus primeros trazos.</div>`;
      document.getElementById('ghostChar').textContent = '🔒';
      document.getElementById('drawHint').textContent = 'Los trazos se desbloquean al completar cada lección.';
      return;
    }
    if (!unlocked.some((u) => u.char === currentDrawChar?.char)) currentDrawChar = unlocked[0];
    el.innerHTML = unlocked.map((c) => `<button class="pill-btn jp ${c.char === currentDrawChar.char ? 'active' : ''}" onclick="selectGatedChar('${c.char}')">${state.practicedChars.includes(c.char) ? '✓ ' : ''}${c.char}</button>`).join('');
    document.getElementById('ghostChar').textContent = currentDrawChar.char;
    document.getElementById('drawHint').textContent = `${currentDrawChar.char} (${currentDrawChar.romaji}): ${currentDrawChar.hint}`;
    const btnRow = document.querySelector('#tab-writing .btn-green')?.parentElement;
    if (btnRow && !document.getElementById('btnAnimateStroke')) {
      const b = document.createElement('button'); b.id = 'btnAnimateStroke'; b.className = 'btn btn-amber'; b.textContent = '▶ Ver trazos'; b.onclick = window.animateStrokeOrder;
      btnRow.insertBefore(b, btnRow.firstChild);
    }
  };
  window.selectGatedChar = function (ch) { currentDrawChar = gatedDrawPool.find((c) => c.char === ch) || gatedDrawPool[0]; clearCanvas(); renderCharButtons(); };

  /* =========================================================
     12. GATED SOV BUILDER, THEMED VOCAB & GATED WEEKLY VOCAB (B.4, B.6)
  ========================================================= */
  const sovBuilderBank = [
    { reqLesson: 'm1_g1', es: 'Esto es café (4 piezas)', pieces: [['これ','topic'], ['は','particle'], ['コーヒー','object'], ['です','verb']] },
    { reqLesson: 'u4', es: 'Como sushi (3 piezas)', pieces: [['すし','object'], ['を','particle'], ['たべます','verb']] },
    { reqLesson: 'u5', es: 'Tomo café (3 piezas)', pieces: [['コーヒー','object'], ['を','particle'], ['のみます','verb']] },
    { reqLesson: 'u8', es: 'Voy a Tokio (3 piezas)', pieces: [['とうきょう','place'], ['に','particle'], ['いきます','verb']] },
    { reqLesson: 'm2_g8', es: 'Despierto a las 7 (3 piezas)', pieces: [['しちじ','place'], ['に','particle'], ['おきます','verb']] },
    { reqLesson: 'm2_g6', es: 'Ayer comí ramen (4 piezas)', pieces: [['きのう','place'], ['ラーメン','object'], ['を','particle'], ['たべました','verb']] }
  ];

  window.pickSovPiece = (txt) => { window._sovPicked.push(txt); window._sovFeedback = null; mountSovBuilder(); };
  window.removeSovPiece = (i) => { window._sovPicked.splice(i, 1); window._sovFeedback = null; mountSovBuilder(); };
  window.nextSovBuilder = () => { window._sovIdx++; window._sovPicked = []; window._sovFeedback = null; mountSovBuilder(); };
  window.checkSovBuilder = function () {
    const unlocked = sovBuilderBank.filter((b) => hasDone(b.reqLesson));
    if (!unlocked.length) return;
    const item = unlocked[window._sovIdx % unlocked.length];
    const expected = item.pieces.map((p) => p[0]);
    const ok = JSON.stringify(window._sovPicked) === JSON.stringify(expected);
    if (ok) {
      try { speakJP(expected.join('')); } catch (_) {}
      window._sovFeedback = { ok: true, msg: '✅ ¡Excelente orden SOV! El verbo quedó al final.' };
    } else {
      window._sovFeedback = { ok: false, msg: '❌ Recuerda el orden de colores: Tema/Lugar/Objeto → Partícula → Verbo al final.' };
    }
    mountSovBuilder();
  };

  function mountSovBuilder() {
    const tabR = document.getElementById('tab-roadmap');
    if (!tabR) return;
    let card = document.getElementById('sovBuilderCard');
    if (!card) { card = document.createElement('div'); card.id = 'sovBuilderCard'; card.className = 'card'; tabR.appendChild(card); }
    const unlocked = sovBuilderBank.filter((b) => hasDone(b.reqLesson));
    if (!unlocked.length) {
      card.innerHTML = `<span class="tag tag-green">Arma y Separa la Oración (SOV)</span><div class="card-alt" style="margin-top:8px;">🔒 Se desbloquea al terminar <strong>M1-1. Presentación: A は B です</strong>.</div>`;
      return;
    }
    const item = unlocked[window._sovIdx % unlocked.length];
    const roleOf = Object.fromEntries(item.pieces);
    const shuffled = [...item.pieces].sort((a, b) => a[0].localeCompare(b[0]));
    card.innerHTML = `
      <span class="tag tag-green">Arma y Separa la Oración (SOV)</span>
      <h3 style="margin:6px 0 4px;">Arma la oración con colores</h3>
      ${colorLegendHtml}
      <div style="font-weight:700;margin-bottom:8px;">Meta: "${item.es}"</div>
      <div class="drop-zone" style="margin-bottom:10px;">${window._sovPicked.length === 0 ? '<span style="color:var(--muted);font-size:0.84rem;">Toca las piezas en orden SOV…</span>' : window._sovPicked.map((t, i) => `<button class="sp-chip sp-${roleOf[t] || 'topic'}" style="cursor:pointer;" onclick="removeSovPiece(${i})">${t}</button>`).join('')}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">${shuffled.map(([txt, role]) => `<button class="sp-chip sp-${role}" style="cursor:pointer;padding:6px 10px;" onclick="pickSovPiece('${txt}')">${txt}</button>`).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-green" onclick="checkSovBuilder()">Comprobar</button>
        <button class="btn btn-outline" onclick="window._sovPicked=[]; window._sovFeedback=null; mountSovBuilder();">Limpiar</button>
        <button class="btn btn-primary" onclick="speakJP('${item.pieces.map((p) => p[0]).join('')}')">🔊 Escuchar</button>
        <button class="btn btn-outline" onclick="nextSovBuilder()">Siguiente →</button>
      </div>
      <div style="margin-top:8px;font-weight:700;font-size:0.88rem;color:${window._sovFeedback ? (window._sovFeedback.ok ? 'var(--green)' : 'var(--coral)') : 'inherit'};">${window._sovFeedback ? window._sovFeedback.msg : ''}</div>`;
  }

  const themedVocabSets = [
    { name: 'Colores', reqLesson: 'h7', words: [['あか','rojo'],['あお','azul'],['きいろ','amarillo'],['みどり','verde'],['しろ','blanco'],['くろ','negro']] },
    { name: 'Números (1–10)', reqLesson: 'h7', words: [['いち','1'],['に','2'],['さん','3'],['よん','4'],['ご','5'],['ろく','6'],['なな','7'],['はち','8'],['きゅう','9'],['じゅう','10']] },
    { name: 'Familia', reqLesson: 'h7', words: [['ちち','papá (mío)'],['はは','mamá (mía)'],['あに','hermano mayor'],['あね','hermana mayor'],['おとうと','hermano menor'],['いもうと','hermana menor']] },
    { name: 'Animales', reqLesson: 'h7', words: [['いぬ','perro'],['ねこ','gato'],['とり','pájaro'],['さかな','pez'],['くま','oso']] },
    { name: 'Comida', reqLesson: 'k4', words: [['すし','sushi'],['ラーメン','ramen'],['タコス','tacos'],['コーヒー','café'],['パン','pan'],['みず','agua']] },
    { name: 'Partes del cuerpo', reqLesson: 'h7', words: [['め','ojo'],['みみ','oreja'],['くち','boca'],['て','mano'],['あし','pie'],['かお','cara']] },
    { name: 'Días de la semana', reqLesson: 'm2_g9', words: [['げつようび','lunes'],['かようび','martes'],['すいようび','miércoles'],['もくようび','jueves'],['きんようび','viernes'],['どようび','sábado'],['にちようび','domingo']] }
  ];

  function mountThemedVocab() {
    const tabR = document.getElementById('tab-roadmap');
    if (!tabR) return;
    let card = document.getElementById('themedVocabCard');
    if (!card) { card = document.createElement('div'); card.id = 'themedVocabCard'; card.className = 'card'; tabR.appendChild(card); }
    const prevIdx = parseInt(document.getElementById('themedVocabSelect')?.value || '0', 10);
    card.innerHTML = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;"><div><span class="tag tag-teal">Vocabulario por Tema</span><h3 style="margin-top:4px;">Palabras con Audio</h3></div><select id="themedVocabSelect">${themedVocabSets.map((s, i) => `<option value="${i}" ${i === prevIdx ? 'selected' : ''}>${hasDone(s.reqLesson) ? '' : '🔒 '}${s.name} (${s.words.length})</option>`).join('')}</select></div><div id="themedVocabGrid"></div>`;
    const renderT = (idx) => {
      const set = themedVocabSets[idx] || themedVocabSets[0];
      const grid = document.getElementById('themedVocabGrid');
      if (!hasDone(set.reqLesson)) {
        const reqL = lessons.find((l) => l.id === set.reqLesson);
        grid.innerHTML = `<div class="card-alt">🔒 Se desbloquea al terminar <strong>${reqL ? reqL.title : set.reqLesson}</strong>.</div>`;
        return;
      }
      grid.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:8px;">` +
        set.words.map(([jp, es]) => `<div class="card-alt" style="padding:10px;display:flex;justify-content:space-between;align-items:center;gap:6px;"><div><strong class="jp" style="font-size:1.05rem;">${jp}</strong><div style="font-size:0.84rem;font-weight:700;">${es}</div></div><button class="pill-btn" onclick="speakJP('${jp}')">🔊</button></div>`).join('') + `</div>`;
    };
    document.getElementById('themedVocabSelect').addEventListener('change', (e) => renderT(parseInt(e.target.value, 10)));
    renderT(Math.min(prevIdx, themedVocabSets.length - 1));
  }

  // Strictly gated weekly vocabulary (no untaught grammar leaks)
  const gatedWeeklyVocab = [
    { label: 'Etapa 1 — Primeras palabras (Hiragana)', reqLesson: 'u1', words: [['あい','ai','amor','あい'],['いえ','ie','casa','いえ'],['うえ','ue','arriba','うえ'],['あお','ao','azul','あお']] },
    { label: 'Etapa 2 — Presentación (M1-1 a M1-2)', reqLesson: 'm1_g2', words: [['わたし','watashi','yo','わたし は がくせい です。'],['がくせい','gakusei','estudiante','わたし は がくせい です。'],['せんせい','sensei','profesor','わたし は せんせい じゃありません。']] },
    { label: 'Etapa 3 — Comida y acciones (M1-3 a M1-6)', reqLesson: 'u7', words: [['タコス','takosu','tacos','わたし は タコス を たべます。'],['コーヒー','kōhī','café','カフェ で コーヒー を のみます。'],['ラーメン','rāmen','ramen','この ラーメン は たかくない。']] },
    { label: 'Etapa 4 — Lugares y gustos (M1-7 a M1-13)', reqLesson: 'm1_g8', words: [['とうきょう','Tōkyō','Tokio','あした とうきょう に いきます。'],['すし','sushi','sushi','わたし は すし が すき です。'],['こうえん','kōen','parque','こうえん に こども が います。']] }
  ];

  function mountVocabBrowser() {
    const tabR = document.getElementById('tab-roadmap');
    if (!tabR) return;
    let card = document.getElementById('mes1VocabCard');
    if (!card) { card = document.createElement('div'); card.id = 'mes1VocabCard'; card.className = 'card'; tabR.appendChild(card); }
    const prevIdx = parseInt(document.getElementById('vocabWeekSelect')?.value || '0', 10);
    card.innerHTML = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;"><div><span class="tag tag-amber">Vocabulario Progresivo (Solo Gramática Enseñada)</span><h3 style="margin-top:4px;">Vocabulario por Etapa</h3></div><select id="vocabWeekSelect">${gatedWeeklyVocab.map((w, i) => `<option value="${i}" ${i === prevIdx ? 'selected' : ''}>${hasDone(w.reqLesson) ? '' : '🔒 '}${w.label}</option>`).join('')}</select></div><div id="vocabWeekGrid"></div>`;
    const renderW = (idx) => {
      const w = gatedWeeklyVocab[idx] || gatedWeeklyVocab[0];
      const grid = document.getElementById('vocabWeekGrid');
      if (!hasDone(w.reqLesson)) {
        const reqL = lessons.find((l) => l.id === w.reqLesson);
        grid.innerHTML = `<div class="card-alt">🔒 Se desbloquea al terminar <strong>${reqL ? reqL.title : w.reqLesson}</strong>.</div>`;
        return;
      }
      grid.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;">` +
        w.words.map(([jp, rom, es, ex]) => `<div class="card-alt" style="padding:10px;"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px;"><strong class="jp" style="font-size:1.05rem;">${jp}</strong><button class="pill-btn" onclick="speakJP('${jp}')">🔊</button></div><div class="romaji" style="font-size:0.78rem;color:var(--muted);">${rom}</div><div style="font-weight:700;font-size:0.86rem;margin-top:2px;">${es}</div><div class="jp" style="font-size:0.78rem;color:var(--muted);margin-top:4px;cursor:pointer;" onclick="speakJP('${ex}')">🔊 ${ex}</div></div>`).join('') + `</div>`;
    };
    document.getElementById('vocabWeekSelect').addEventListener('change', (e) => renderW(parseInt(e.target.value, 10)));
    renderW(Math.min(prevIdx, gatedWeeklyVocab.length - 1));
  }

  /* =========================================================
     13. PROGRESS MATH & MASTER REFRESH (C.5)
  ========================================================= */
  window.getCourseProgress = function () {
    const totalLessons = lessons.length || 54;
    const doneLessons = state.completedLessons.filter((id) => lessons.some((l) => l.id === id)).length;
    const s = getSrsStats();
    const pct = Math.round((doneLessons / totalLessons) * 100);
    return { pct, doneLessons, totalLessons, masteredSrs: s.mastered.length, totalSrs: s.unlocked.length };
  };

  window.renderRoadmapStats = function () {
    const hours = state.totalMinutes / 60;
    const p = window.getCourseProgress();
    const lbl = document.getElementById('loggedHoursLabel');
    if (lbl) lbl.textContent = `${hours.toFixed(1)} h (${state.totalMinutes} min)`;
    const badge = document.getElementById('overallProgressBadge');
    if (badge) badge.textContent = `${p.pct}% (${p.doneLessons}/${p.totalLessons})`;
    const bar = document.getElementById('hoursProgressBar');
    if (bar) bar.style.width = `${p.pct}%`;

    const plan = document.getElementById('sixMonthPlan');
    if (plan) {
      plan.innerHTML = sixMonthOutline.map((m) => `<div class="month-card ${m.label.includes('ACTIVO') ? 'current' : ''}"><div style="font-size:0.74rem;font-weight:700;color:var(--teal);">${m.label}</div><div style="font-weight:700;margin:2px 0;">${m.title}</div><div style="color:var(--muted);font-size:0.8rem;">${m.detail}</div></div>`).join('');
    }
    const msRow = document.getElementById('milestonesRow');
    if (msRow) {
      const pace = parseFloat(document.getElementById('paceSelect')?.value || '0.25');
      msRow.innerHTML = [{ name: 'Kana', t: 15 }, { name: 'Supervivencia', t: 60 }, { name: 'Nivel básico N5', t: 250 }].map((m) => {
        const days = Math.ceil(Math.max(0, m.t - hours) / pace);
        return `<div class="card-alt"><strong>${hours >= m.t ? '✅' : '🎯'} ${m.name} (${m.t}h)</strong><div style="color:var(--muted);">${hours >= m.t ? 'Completado' : `~${days} días`}</div></div>`;
      }).join('');
    }
    renderGuidedHero();
    mountSovBuilder();
    mountThemedVocab();
    mountVocabBrowser();
    window.updateSrsBadges();
  };

  window.refreshAll = function () {
    updateHeaderToggles();
    renderRoadmapStats();
    renderLessonList();
    renderLessonWorkspace();
    renderStory();
    renderCharButtons();
    renderLeeches();
    renderSRS();
  };

  /* =========================================================
     14. SINGLE STABLE 54-UNIT BOOT (C.1–C.3)
  ========================================================= */
  function fetchJsonStrict(url, retries = 1) {
    return fetch(`${url}?v=${BUILD_VER}&_t=${Date.now()}`, { cache: 'no-store', credentials: 'include' })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .catch((err) => (retries > 0 ? fetchJsonStrict(url, retries - 1) : Promise.reject(err)));
  }

  window.bootCourse = function () {
    const loader = document.getElementById('courseBootLoader');
    const main = document.getElementById('courseMainContent');
    if (loader) {
      loader.style.display = 'block';
      loader.innerHTML = `<span class="tag tag-teal">Cargando curso completo</span><h2 style="margin:10px 0 6px;">Preparando tu ruta de japonés…</h2><p style="color:var(--muted);font-size:0.9rem;">Cargando Mes 1 y Mes 2 (54 lecciones progresivas).</p>`;
    }
    if (main) main.style.display = 'none';

    Promise.all([fetchJsonStrict('/data/mes1.json'), fetchJsonStrict('/data/mes2.json')])
      .then(([, mes2]) => {
        lessons.length = 0;
        month1Base.forEach((l) => lessons.push(l));

        const addM2 = (u) => {
          if (!u || !u.id || lessons.some((l) => l.id === u.id)) return;
          lessons.push(u);
        };
        (mes2.grammar || []).forEach(addM2);
        (mes2.kanji || []).forEach((k) => { if (k && k.id && Array.isArray(k.chunks)) addM2(k); });

        // Build explicit linear prerequisite graph across all 54 units
        lessons.forEach((l, idx) => {
          l.prereq = idx === 0 ? null : lessons[idx - 1].id;
          (l.chunks || []).forEach((c) => {
            if (c.jp) romajiMap[c.jp] = c.romaji || '';
            if (c.jp && c.furigana) furiganaMap[c.jp] = c.furigana;
          });
        });

        // Register Month 2 Kanji in Tab 3 drawing pool
        (mes2.kanji || []).forEach((k) => {
          const ch = k.char || k.chunks?.[0]?.jp;
          if (!ch || gatedDrawPool.some((d) => d.char === ch)) return;
          gatedDrawPool.push({ char: ch, reqLesson: k.id || 'm2_kj1', romaji: k.romaji || k.chunks?.[0]?.romaji || '', hint: k.hint || k.ruleES || 'Arriba → abajo.' });
        });

        // Stories: 1 unlocked sample + Month 1 + Month 2
        stories.length = 0;
        mes1Stories.forEach((s) => stories.push(s));
        (mes2.stories || []).forEach((st) => { if (!stories.some((s) => s.id === st.id)) stories.push(st); });
        activeStoryId = stories[0].id;
        const rTag = document.getElementById('readingTag');
        if (rTag) rTag.textContent = `Lecturas progresivas (${stories.length} historias • i+1: casi todo conocido + 1 palabra nueva)`;

        // 6-Month Outline with Mes 2 ACTIVO on first paint
        sixMonthOutline.length = 0;
        sixMonthOutline.push(
          { label: 'Mes 1 • Semanas 1–4 (ACTIVO)', title: 'Sonidos + Frases Básicas', detail: 'Hiragana, Katakana, partículas base y 8 Kanji.' },
          { label: 'Mes 2 • Semanas 5–8 (ACTIVO)', title: 'Verbos + Pasado + Tiempo', detail: 'Preguntas, 10 verbos diarios, pasado, horas y 10 Kanji.' },
          { label: 'Mes 3 • Próximamente', title: 'Adjetivos y Forma -te', detail: 'Descripciones completas y conectar acciones.' },
          { label: 'Mes 4 • Próximamente', title: 'Peticiones y Planes', detail: 'Pedir favores, permisos y hablar del futuro.' },
          { label: 'Mes 5 • Próximamente', title: 'Comparaciones y Opiniones', detail: 'Preferencias, razones y experiencias.' },
          { label: 'Mes 6 • Próximamente', title: 'Integración Nivel Básico N5', detail: 'Lectura fluida y consolidación completa.' }
        );

        // Land fresh users on Lesson 0; returning users on their next unlocked lesson
        const nextL = lessons.find((l) => !state.completedLessons.includes(l.id)) || lessons[0];
        activeLessonId = state.completedLessons.length === 0 ? 'u0' : nextL.id;

        if (loader) loader.style.display = 'none';
        if (main) main.style.display = 'block';
        refreshAll();
        if (localStorage.getItem(PIN_KEY)) pullFromNetlify();
      })
      .catch((err) => {
        if (loader) {
          loader.innerHTML = `<span class="tag tag-coral">Error de carga</span><h2 style="margin:10px 0 6px;">No se pudieron cargar los datos del curso</h2><p style="color:var(--muted);font-size:0.88rem;margin-bottom:12px;">Detalle: ${err?.message || 'Error de red'}. No mostramos un curso incompleto para proteger tu progreso.</p><button class="btn btn-primary" onclick="bootCourse()">↻ Reintentar carga</button>`;
        }
      });
  };

  bootCourse();
})();