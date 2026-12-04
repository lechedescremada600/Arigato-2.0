(function initPedagogicalEngine() {

/* =========================================================

PURGE STALE SERVICE WORKERS & CACHE STORAGE (P0-2)
========================================================= */

if ('serviceWorker' in navigator) {

navigator.serviceWorker.getRegistrations().then((regs) => {

if (regs.length > 0) {

Promise.all(regs.map((r) => r.unregister())).then(() => {

if ('caches' in window) {

caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {});

}

if (!sessionStorage.getItem('sw_cleared_v20261202')) {

sessionStorage.setItem('sw_cleared_v20261202', '1');

window.location.reload();

}

});

}

}).catch(() => {});

}



if (!state.blockMastery) state.blockMastery = {};

const hasDone = (reqId) => !reqId || state.completedLessons.includes(reqId);

const hasDoneForSrs = (card) => {

if (card.userAdded) return true;

return Boolean(card.reqLesson && state.completedLessons.includes(card.reqLesson));

};



// Romaji toggle ONLY for Lesson 0 & Lesson 1 (default SÍ)

window._introRomajiOn = true;

window.toggleIntroRomaji = function () {

window._introRomajiOn = !window._introRomajiOn;

renderLessonWorkspace();

};



/* =========================================================

2. CONSISTENT "SEPARA LA ORACIÓN" COLOR STYLES

========================================================= */

if (!document.getElementById('puenteKidStyles')) {

const st = document.createElement('style');

st.id = 'puenteKidStyles';

st.textContent = `

.sp-chip { display:inline-block; padding:2px 7px; border-radius:6px; font-weight:700; margin:2px 2px; font-size:0.86rem; }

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

.mini-formula { background:var(--surface, #fff); border:1px dashed var(--teal, #0f766e); padding:6px 10px; border-radius:8px; font-weight:700; }

.mini-fuentes { font-size:0.74rem; color:var(--muted, #64748b); margin-top:6px; border-top:1px solid rgba(0,0,0,0.08); padding-top:4px; }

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



const colorLegendHtml = `

<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:0.74rem;margin:6px 0 8px;">

<span style="color:var(--muted);font-weight:700;">Colores:</span>

${sp.t('Tema')} ${sp.p('Partícula')} ${sp.pl('Lugar/Tiempo')} ${sp.o('Objeto')} ${sp.v('Verbo/Cierre')}

</div>`;



/* =========================================================

3. END-TO-END AUDIO ENGINE (P0-1 & P1-7 FIX)

CRITICAL FIX: NEVER wipe #audioToast.textContent (which

destroyed #audioToastText and crashed speakJP on every tap).

========================================================= */

let currentAudioEl = null;

let currentBlobUrl = null;

let audioSafetyTimer = null;

let ttsBackend = 'webspeech';

let netlifyTtsStatus = 'Verificando /.netlify/functions/tts...';

let cachedJpVoice = null;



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

if (typeof hideAudioToast === 'function') hideAudioToast();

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

const voices = window.speechSynthesis.getVoices() || [];

cachedJpVoice =

voices.find((v) => v.lang === 'ja-JP' && v.localService) ||

voices.find((v) => v.lang === 'ja-JP') ||

voices.find((v) => (v.lang || '').toLowerCase().startsWith('ja')) ||

null;

return cachedJpVoice;

}

if ('speechSynthesis' in window) {

refreshJpVoice();

window.speechSynthesis.onvoiceschanged = refreshJpVoice;

}



// Silent reachability probe on load (NO audio played on load)

async function probeNetlifyTTS() {

try {

const res = await fetch('/.netlify/functions/tts?q=%E3%81%82', {

method: 'GET',

credentials: 'include',

cache: 'no-store'

});

const ct = (res.headers.get('content-type') || '').toLowerCase();

if (res.ok && ct.startsWith('audio/')) {

ttsBackend = 'netlify';

netlifyTtsStatus = `Netlify TTS activo (HTTP ${res.status}, ${ct})`;

} else {

ttsBackend = 'webspeech';

netlifyTtsStatus = res.status === 401

? 'Netlify TTS bloqueado (HTTP 401 por protección del sitio); usando voz japonesa del dispositivo.'

: `Netlify TTS no devolvió audio (HTTP ${res.status}); usando voz del dispositivo.`;

}

} catch (err) {

ttsBackend = 'webspeech';

netlifyTtsStatus = `Netlify TTS no alcanzable (${err?.message || 'red'}); usando voz del dispositivo.`;

}

}

probeNetlifyTTS();



function normalizeJapaneseForTTS(raw) {

const clean = String(raw || '').trim();

if (/^ai(\s+ai)?$/i.test(clean)) return 'あい';

if (/^ie$/i.test(clean)) return 'いえ';

if (/^ue$/i.test(clean)) return 'うえ';

if (/^ao$/i.test(clean)) return 'あお';

if (/^au$/i.test(clean)) return 'あう';

if (/^oi$/i.test(clean)) return 'おい';

return clean;

}



function speakViaWebSpeech(cleanText, speed, displayLabel, onResult) {

if (!('speechSynthesis' in window)) {

const errMsg = '⚠️ Tu navegador no soporta voz (Web Speech API) y Netlify TTS no está disponible.';

showAudioMessage(errMsg, 7000);

if (onResult) onResult(false, errMsg);

return;

}

try {

if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {

window.speechSynthesis.cancel();

}

const jpVoice = refreshJpVoice();

const u = new SpeechSynthesisUtterance(cleanText);

u.lang = 'ja-JP';

if (jpVoice) u.voice = jpVoice;

u.rate = Math.min(1.25, Math.max(0.65, speed));

u.onstart = () => showAudioMessage(`🔊 Reproduciendo: ${displayLabel}`, 6000);

u.onend = () => {

clearAudioIndicator();

if (onResult) {

const vInfo = jpVoice ? `${jpVoice.name} (${jpVoice.lang})` : 'voz predeterminada ja-JP';

onResult(true, `✅ Audio OK (Web Speech API • ${vInfo}). ${netlifyTtsStatus}`);

}

};

u.onerror = (ev) => {

const reason = ev?.error || 'error desconocido';

const errMsg = `⚠️ Falló Web Speech API (${reason}). Verifica el volumen y la voz japonesa (ja-JP).`;

showAudioMessage(errMsg, 7000);

if (onResult) onResult(false, errMsg);

};

showAudioMessage(`🔊 Reproduciendo: ${displayLabel}`, 6000);

window.speechSynthesis.speak(u);

} catch (err) {

const errMsg = `⚠️ Error al iniciar audio: ${err?.message || err}`;

showAudioMessage(errMsg, 7000);

if (onResult) onResult(false, errMsg);

}

}



window.speakJP = function (text, rate = null, displayLabel = null, onResult = null) {

try {

if (!text) return;

const cleanText = normalizeJapaneseForTTS(text);

const speed = rate || parseFloat(document.getElementById('speedSelect')?.value || '0.92');

const label = displayLabel || cleanText;



if (currentAudioEl) {

currentAudioEl.onended = null;

currentAudioEl.onerror = null;

currentAudioEl.pause();

currentAudioEl = null;

}

if (currentBlobUrl) {

URL.revokeObjectURL(currentBlobUrl);

currentBlobUrl = null;

}



if (ttsBackend !== 'netlify') {

speakViaWebSpeech(cleanText, speed, label, onResult);

return;

}



const audio = new Audio();

currentAudioEl = audio;

showAudioMessage(`🔊 Reproduciendo: ${label}`, 6500);



fetch(`/.netlify/functions/tts?q=${encodeURIComponent(cleanText)}`, {

credentials: 'include',

cache: 'no-store'

})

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

audio.onerror = () => {

ttsBackend = 'webspeech';

netlifyTtsStatus = 'Netlify TTS falló al decodificar; usando voz del dispositivo.';

speakViaWebSpeech(cleanText, speed, label, onResult);

};

const p = audio.play();

if (p && p.catch) {

p.catch((err) => {

showAudioMessage(`⚠️ Bloqueo de audio (${err?.name || 'Error'}). Usando voz del dispositivo...`, 6000);

ttsBackend = 'webspeech';

speakViaWebSpeech(cleanText, speed, label, onResult);

});

}

})

.catch((err) => {

ttsBackend = 'webspeech';

netlifyTtsStatus = `Netlify TTS error (${err?.message || 'red'}); usando voz del dispositivo.`;

speakViaWebSpeech(cleanText, speed, label, onResult);

});

} catch (err) {

showAudioMessage(`⚠️ Error de audio: ${err?.message || err}`, 6000);

if (onResult) onResult(false, `⚠️ Error de audio: ${err?.message || err}`);

}

};



window.runAudioTest = function (targetId) {

const out = document.getElementById(targetId);

if (out) {

out.style.color = 'var(--muted)';

out.textContent = 'Probando audio japonés ("あい")...';

}

window.speakJP('あい', 0.9, 'あい (prueba)', (ok, msg) => {

if (out) {

out.style.color = ok ? 'var(--green)' : 'var(--coral)';

out.textContent = msg;

}

});

};



/* =========================================================

4. UNIFIED MONTH 1 CURRICULUM (34 UNITS, NO "(60s)", CLEAN NUMBERING)

========================================================= */

const mkKana = (pairs, role = 'topic') =>

pairs.map(([jp, romaji, noteES]) => ({ jp, romaji, role, noteES, noteEN: noteES }));



const fullCurriculum = [

{

id: 'u0', isScript: true, title: '0. Empieza aquí (Guía Cero)', tag: 'Inicio',

stage1Label: 'Etapa 1 • Cómo Funciona el Japonés y Esta App',

stage2Label: 'Etapa 2 • Vista Previa (Solo Reconocimiento)',

stage3Label: 'Etapa 3 • Comprueba lo Básico',

ruleES: 'Antes de tu primera letra, revisa el mapa completo y prueba tu audio. Todo aquí es vista previa: nunca evaluamos algo que no hayas aprendido antes.',

ruleEN: 'A 2-minute beginner map before your first character.',

chunks: [

{ jp: 'Hiragana', romaji: 'ej. あ (a) • preview', role: 'topic', noteES: 'Sonidos nativos y gramática. Es tu primer objetivo.', noteEN: 'Native sounds & grammar.' },

{ jp: 'Katakana', romaji: 'ej. タコス (takosu) • preview', role: 'object', noteES: 'Palabras extranjeras (mismos sonidos, trazos rectos).', noteEN: 'Loanwords.' },

{ jp: 'Kanji', romaji: 'ej. 一 (ichi = 1) • preview', role: 'verb', noteES: 'Símbolos con significado. Los verás de uno en uno.', noteEN: 'Meaning symbols.' }

],

puzzlePromptES: '¿Cuál escritura se usa para palabras extranjeras (como "tacos")?',

puzzlePromptEN: 'Which script is used for foreign words?',

puzzleAnswer: ['Katakana'], puzzleDistractors: ['Hiragana', 'Kanji']

},

{

id: 'u1', isScript: true, title: 'H1. Vocales Puras (あいうえお)', tag: 'Hiragana 1/7',

stage1Label: 'Etapa 1 • El Sonido', stage2Label: 'Etapa 2 • Conoce las 5 Vocales (Individuales)', stage3Label: 'Etapa 3 • Decodifica tus Primeras Palabras',

ruleES: 'Desbloquea 5 formas que suenan igual que en español mexicano (a, i, u, e, o). En "u" (う) relaja los labios sin redondearlos.',

ruleEN: 'Unlock 5 shapes that sound like Spanish vowels (a, i, u, e, o).',

chunks: mkKana([

['あ','a','Suena "a" limpia. Gancho: una "a" con cruz arriba.'],

['い','i','Suena "i" limpia. Gancho: dos palitos "i"guales.'],

['う','u','Suena "u" relajada sin trompita.'],

['え','e','Suena "e" limpia.'],

['お','o','Suena "o" limpia.']

]),

puzzlePromptES: 'Escribe "ai" (amor):', puzzlePromptEN: 'Spell "ai":',

puzzleAnswer: ['あ','い'], puzzleDistractors: ['う','え','お']

},

{

id: 'u2', isScript: true, title: 'H2. La "R" Suave (らりるれろ)', tag: 'Hiragana 2/7',

stage1Label: 'Etapa 1 • El Sonido', stage2Label: 'Etapa 2 • La Fila R (らりるれろ)', stage3Label: 'Etapa 3 • Combina Vocales + Fila R',

ruleES: 'La R japonesa es tu "r" suave de "pero" o "caro" (nunca "perro"). Combínala con las 5 vocales.',

ruleEN: 'Japanese R is a single soft tap like Spanish "pero".',

chunks: mkKana([

['ら','ra','r suave + a.'],['り','ri','r suave + i.'],['る','ru','r suave + u.'],['れ','re','r suave + e.'],['ろ','ro','r suave + o.']

]),

puzzlePromptES: 'Escribe "iro" (color):', puzzlePromptEN: 'Spell "iro":',

puzzleAnswer: ['い','ろ'], puzzleDistractors: ['ら','る','あ']

},

{

id: 'h3', isScript: true, title: 'H3. Filas K y G (かきくけこ・がぎぐげご)', tag: 'Hiragana 3/7',

stage1Label: 'Etapa 1 • Sonidos K y Dakuten (゛)', stage2Label: 'Etapa 2 • Escucha y Repite (K / G)', stage3Label: 'Etapa 3 • Escribe Palabras Reales',

ruleES: 'Fila K (ka, ki, ku, ke, ko). Con dakuten (゛), K se sonoriza a G suave (ga, gi, gu, ge, go).',

ruleEN: 'K-row and voiced G-row.',

chunks: mkKana([

['か','ka','k+a'],['き','ki','k+i'],['く','ku','k+u'],['け','ke','k+e'],['こ','ko','k+o'],

['が','ga','か+゛'],['ぎ','gi','き+゛'],['ぐ','gu','く+゛'],['げ','ge','け+゛'],['ご','go','こ+゛']

]),

puzzlePromptES: 'Escribe "kore" (esto):', puzzlePromptEN: 'Spell "kore":',

puzzleAnswer: ['こ','れ'], puzzleDistractors: ['か','き','ろ']

},

{

id: 'h4', isScript: true, title: 'H4. Filas S y Z (さしすせそ・ざじずぜぞ)', tag: 'Hiragana 4/7',

stage1Label: 'Etapa 1 • Sonidos S y Z', stage2Label: 'Etapa 2 • Escucha y Repite (S / Z)', stage3Label: 'Etapa 3 • Escribe Palabras Reales',

ruleES: 'Fila S: sa, shi, su, se, so. Con dakuten (゛) se sonoriza a Z/J: za, ji, zu, ze, zo.',

ruleEN: 'S-row (shi) and dakuten Z-row (ji).',

chunks: mkKana([

['さ','sa','s+a'],['し','shi','sh+i (nunca "si")'],['す','su','s+u'],['せ','se','s+e'],['そ','so','s+o'],

['ざ','za','さ+゛'],['じ','ji','し+゛'],['ず','zu','す+゛'],['ぜ','ze','せ+゛'],['ぞ','zo','そ+゛']

]),

puzzlePromptES: 'Escribe "sushi" (すし):', puzzlePromptEN: 'Spell "sushi":',

puzzleAnswer: ['す','し'], puzzleDistractors: ['さ','せ','そ']

},

{

id: 'h5', isScript: true, title: 'H5. Filas T y D (たちつてと・だぢづでど)', tag: 'Hiragana 5/7',

stage1Label: 'Etapa 1 • Sonidos T y D', stage2Label: 'Etapa 2 • Escucha y Repite (T / D)', stage3Label: 'Etapa 3 • Escribe Palabras Reales',

ruleES: 'Fila T: ta, chi, tsu, te, to. Con dakuten (゛): da, ji (ぢ = igual que じ), zu (づ = igual que ず), de, do.',

ruleEN: 'T-row (chi, tsu) and full dakuten D-row.',

chunks: mkKana([

['た','ta','t+a'],['ち','chi','ch+i'],['つ','tsu','ts+u'],['て','te','t+e'],['と','to','t+o'],

['だ','da','た+゛'],['ぢ','ji','ち+゛ (suena igual que じ)'],['づ','zu','つ+゛ (suena igual que ず)'],['で','de','て+゛'],['ど','do','と+゛']

]),

puzzlePromptES: 'Escribe "desu" (です = es/soy):', puzzlePromptEN: 'Spell "desu":',

puzzleAnswer: ['で','す'], puzzleDistractors: ['て','た','と']

},

{

id: 'h6', isScript: true, title: 'H6. Filas N y H/B/P (なにぬねの・はばぱ)', tag: 'Hiragana 6/7',

stage1Label: 'Etapa 1 • Filas N, H, B y P', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Escribe Palabras Reales',

ruleES: 'Fila N (na–no) y Fila H (ha–ho). Dakuten (゛) da B completa (ba–bo) y handakuten (゜) da P completa (pa–po).',

ruleEN: 'N-row and full H/B/P rows.',

chunks: mkKana([

['な','na','n+a'],['に','ni','n+i'],['ぬ','nu','n+u'],['ね','ne','n+e'],['の','no','n+o'],

['は','ha','h+a (partícula: "wa")'],['ひ','hi','h+i'],['ふ','fu','f suave entre labios'],['へ','he','h+e'],['ほ','ho','h+o'],

['ば','ba','は+゛'],['び','bi','ひ+゛'],['ぶ','bu','ふ+゛'],['べ','be','へ+゛'],['ぼ','bo','ほ+゛'],

['ぱ','pa','は+゜'],['ぴ','pi','ひ+゜'],['ぷ','pu','ふ+゜'],['ぺ','pe','へ+゜'],['ぽ','po','ほ+゜']

]),

puzzlePromptES: 'Escribe "taberu" (たべる = comer):', puzzlePromptEN: 'Spell "taberu":',

puzzleAnswer: ['た','べ','る'], puzzleDistractors: ['は','に','の']

},

{

id: 'h7', isScript: true, title: 'H7. Filas M, Y, W, N y Sonidos Especiales (ま–ん)', tag: 'Hiragana 7/7',

stage1Label: 'Etapa 1 • Cierre de Hiragana + Vocales Largas, っ y きゃ/しゅ/ちょ', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Escribe Palabras Reales',

ruleES: 'Últimas letras de Hiragana (M, Y, W, ん) + las 3 reglas de ritmo: vocales largas (おう/えい), pausa っ chiquita y combinados (きゃ・しゅ・ちょ).',

ruleEN: 'Final Hiragana rows plus long vowels, small っ, and combined sounds.',

chunks: mkKana([

['ま','ma','m+a'],['み','mi','m+i'],['む','mu','m+u'],['め','me','m+e'],['も','mo','m+o'],

['や','ya','y+a'],['ゆ','yu','y+u'],['よ','yo','y+o'],

['わ','wa','w+a'],['を','o','solo partícula de objeto (suena "o")'],['ん','n','n final (1 mora)']

]),

puzzlePromptES: 'Escribe "watashi" (わたし = yo):', puzzlePromptEN: 'Spell "watashi":',

puzzleAnswer: ['わ','た','し'], puzzleDistractors: ['ま','も','ん']

},

{

id: 'k1', isScript: true, title: 'K1. Katakana: Vocales y K/S (ア–ソ)', tag: 'Katakana 1/5',

stage1Label: 'Etapa 1 • ¿Por qué existe Katakana?', stage2Label: 'Etapa 2 • Escucha y Repite (ア–ソ)', stage3Label: 'Etapa 3 • Lee Katakana',

ruleES: 'Katakana tiene los mismos sonidos que Hiragana, con trazos rectos para palabras extranjeras. El guion "ー" alarga la vocal anterior.',

ruleEN: 'Katakana uses angular shapes for loanwords. "ー" extends the vowel.',

chunks: mkKana([

['ア','a','a'],['イ','i','i'],['ウ','u','u'],['エ','e','e'],['オ','o','o'],

['カ','ka','ka'],['キ','ki','ki'],['ク','ku','ku'],['ケ','ke','ke'],['コ','ko','ko'],

['サ','sa','sa'],['シ','shi','shi (mira arriba)'],['ス','su','su'],['セ','se','se'],['ソ','so','so']

], 'object'),

puzzlePromptES: 'Escribe "aisu" (アイス = helado/frío):', puzzlePromptEN: 'Spell "aisu":',

puzzleAnswer: ['ア','イ','ス'], puzzleDistractors: ['カ','コ','シ']

},

{

id: 'k2', isScript: true, title: 'K2. Katakana: T, N y H (タ–ホ)', tag: 'Katakana 2/5',

stage1Label: 'Etapa 1 • Katakana T, N y H', stage2Label: 'Etapa 2 • Escucha y Repite (タ–ホ)', stage3Label: 'Etapa 3 • Lee Katakana',

ruleES: 'Domina las filas T, N y H en Katakana. Ya puedes leer "タコス" (tacos) y "コーヒー" (café).',

ruleEN: 'Katakana T, N, and H rows.',

chunks: mkKana([

['タ','ta','ta'],['チ','chi','chi'],['ツ','tsu','tsu (mira abajo)'],['テ','te','te'],['ト','to','to'],

['ナ','na','na'],['ニ','ni','ni'],['ヌ','nu','nu'],['ネ','ne','ne'],['ノ','no','no'],

['ハ','ha','ha'],['ヒ','hi','hi'],['フ','fu','fu'],['ヘ','he','he'],['ホ','ho','ho'],['フェ','fe','フ+ェ']

], 'object'),

puzzlePromptES: 'Escribe "takosu" (タコス = tacos):', puzzlePromptEN: 'Spell "takosu":',

puzzleAnswer: ['タ','コ','ス'], puzzleDistractors: ['テ','ト','ホ']

},

{

id: 'k3', isScript: true, title: 'K3. Katakana: M, Y, R, W, N (マ–ン)', tag: 'Katakana 3/5',

stage1Label: 'Etapa 1 • 46 Katakana Básicos Completos', stage2Label: 'Etapa 2 • Escucha y Repite (マ–ン)', stage3Label: 'Etapa 3 • Lee Katakana',

ruleES: 'Últimas letras básicas de Katakana: M, Y, R, W (incluyendo ヲ) y ン (n).',

ruleEN: 'Final basic Katakana rows including ヲ and ン.',

chunks: mkKana([

['マ','ma','ma'],['ミ','mi','mi'],['ム','mu','mu'],['メ','me','me'],['モ','mo','mo'],

['ヤ','ya','ya'],['ユ','yu','yu'],['ヨ','yo','yo'],

['ラ','ra','ra'],['リ','ri','ri'],['ル','ru','ru'],['レ','re','re'],['ロ','ro','ro'],

['ワ','wa','wa'],['ヲ','o','wo/o'],['ン','n','n final'],['ー','—','alarga vocal 1 mora']

], 'object'),

puzzlePromptES: 'Escribe "ramen" (ラーメン):', puzzlePromptEN: 'Spell "rāmen":',

puzzleAnswer: ['ラ','ー','メ','ン'], puzzleDistractors: ['マ','レ','ロ']

},

{

id: 'k4', isScript: true, title: 'K4. Katakana Dakuten (ガ–ポ)', tag: 'Katakana 4/5',

stage1Label: 'Etapa 1 • Cierre de Katakana', stage2Label: 'Etapa 2 • Escucha y Repite (G, Z, D, B, P)', stage3Label: 'Etapa 3 • Lee Katakana con Dakuten',

ruleES: 'Dakuten (゛) convierte K→G, S→Z, T→D, H→B; handakuten (゜) convierte H→P. ¡Dominas todo Katakana!',

ruleEN: 'All 25 Katakana dakuten/handakuten.',

chunks: mkKana([

['ガ','ga','カ+゛'],['ギ','gi','キ+゛'],['グ','gu','ク+゛'],['ゲ','ge','ケ+゛'],['ゴ','go','コ+゛'],

['ザ','za','サ+゛'],['ジ','ji','シ+゛'],['ズ','zu','ス+゛'],['ゼ','ze','セ+゛'],['ゾ','zo','ソ+゛'],

['ダ','da','タ+゛'],['ヂ','ji','チ+゛'],['ヅ','zu','ツ+゛'],['デ','de','テ+゛'],['ド','do','ト+゛'],

['バ','ba','ハ+゛'],['ビ','bi','ヒ+゛'],['ブ','bu','フ+゛'],['ベ','be','ヘ+゛'],['ボ','bo','ホ+゛'],

['パ','pa','ハ+゜'],['ピ','pi','ヒ+゜'],['プ','pu','フ+゜'],['ペ','pe','ヘ+゜'],['ポ','po','ホ+゜']

], 'object'),

puzzlePromptES: 'Escribe "terebi" (テレビ = televisión):', puzzlePromptEN: 'Spell "terebi":',

puzzleAnswer: ['テ','レ','ビ'], puzzleDistractors: ['ピ','ペ','デ']

},

{

id: 'u3', title: 'K5. Fórmula Inglés → Katakana', tag: 'Katakana 5/5',

stage1Label: 'Etapa 1 • Fórmula de 4 Reglas', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Reconocimiento Katakana',

ruleES: 'Usa estas 4 reglas para decodificar miles de préstamos: 1) Sin consonantes solas (añade u/o), 2) L→R, 3) V→B, 4) Finales mudos ganan u/o.',

ruleEN: '4 rules unlock Katakana loanwords.',

chunks: [

{ jp: 'スマホ', romaji: 'sumaho', role: 'object', noteES: 'Smartphone → su-ma-ho', noteEN: 'Smartphone' },

{ jp: 'テレビ', romaji: 'terebi', role: 'object', noteES: 'Television → te-re-bi', noteEN: 'Television' },

{ jp: 'タコス', romaji: 'takosu', role: 'topic', noteES: 'Tacos → ta-ko-su', noteEN: 'Tacos' }

],

puzzlePromptES: 'Selecciona en orden: "Tacos" + "Smartphone"', puzzlePromptEN: 'Select in order:',

puzzleAnswer: ['タコス','スマホ'], puzzleDistractors: ['テレビ']

},

{

id: 'm1_g1', title: 'M1-1. Presentación: A は B です', tag: 'Gramática 1',

stage1Label: 'Etapa 1 • Estructura Base y Postposiciones', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'Presenta un tema con は (se escribe ha, suena "wa" como partícula) y cierra con です (suena casi "des" por vocal muda).',

ruleEN: 'Say "A is B" with は (wa) and polite です.',

chunks: [

{ jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Partícula de tema (suena "wa")', noteEN: 'Topic (wa)' },

{ jp: 'がくせい', romaji: 'gakusei', role: 'object', noteES: 'Estudiante (えい = vocal larga)', noteEN: 'Student' },

{ jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Soy / Es (cortés; う casi muda)', noteEN: 'Am / Is' }

],

puzzlePromptES: 'Arma: "Yo soy estudiante"', puzzlePromptEN: 'Build: "I am a student"',

puzzleAnswer: ['わたし','は','がくせい','です'], puzzleDistractors: ['せんせい']

},

{

id: 'm1_g2', title: 'M1-2. Negación: じゃありません', tag: 'Gramática 2',

stage1Label: 'Etapa 1 • Cómo Negar', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Negación',

ruleES: 'Para decir "no soy / no es", reemplaza です por じゃありません (ja + a + ri + ma + se + n).',

ruleEN: 'Replace です with じゃありません.',

chunks: [

{ jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'せんせい', romaji: 'sensei', role: 'object', noteES: 'Profesor', noteEN: 'Teacher' },

{ jp: 'じゃ', romaji: 'ja', role: 'verb', noteES: 'ja', noteEN: 'ja' },

{ jp: 'あ', romaji: 'a', role: 'verb', noteES: 'a', noteEN: 'a' },

{ jp: 'り', romaji: 'ri', role: 'verb', noteES: 'ri', noteEN: 'ri' },

{ jp: 'ま', romaji: 'ma', role: 'verb', noteES: 'ma', noteEN: 'ma' },

{ jp: 'せ', romaji: 'se', role: 'verb', noteES: 'se', noteEN: 'se' },

{ jp: 'ん', romaji: 'n', role: 'verb', noteES: 'n (じゃありません = no soy/es)', noteEN: 'n' }

],

puzzlePromptES: 'Arma: "Yo no soy profesor" (deletreando じゃありません):', puzzlePromptEN: 'Build: "I am not a teacher"',

puzzleAnswer: ['わたし','は','せんせい','じゃ','あ','り','ま','せ','ん'], puzzleDistractors: ['です']

},

{

id: 'u4', title: 'M1-3. El Verbo Va Al Final (SOV) y は / を', tag: 'Gramática 3',

stage1Label: 'Etapa 1 • Orden SOV (Sujeto-Objeto-Verbo) y Forma Cortés', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'El verbo va SIEMPRE al final (orden SOV = Sujeto-Objeto-Verbo): Tema [は] Objeto [を] Verbo. Forma diccionario たべる → forma cortés たべます.',

ruleEN: 'Verb always goes last (SOV). たべる → たべます.',

chunks: [

{ jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'タコス', romaji: 'takosu', role: 'object', noteES: 'Tacos', noteEN: 'Tacos' },

{ jp: 'を', romaji: 'o', role: 'particle', noteES: 'Objeto directo (suena "o")', noteEN: 'Object' },

{ jp: 'たべます', romaji: 'tabemasu', role: 'verb', noteES: 'De たべる → たべます (cortés)', noteEN: 'Eat' }

],

puzzlePromptES: 'Arma poniendo el verbo al final: "Yo como tacos"', puzzlePromptEN: 'Build: "I eat tacos"',

puzzleAnswer: ['わたし','は','タコス','を','たべます'], puzzleDistractors: ['です','スマホ']

},

{

id: 'u5', title: 'M1-4. Lugar Estático (に) vs Acción (で)', tag: 'Gramática 4',

stage1Label: 'Etapa 1 • に vs で', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'Usa に para estar en un lugar, y で donde OCURRE una acción. Verbo: のむ → のみます.',

ruleEN: 'Use に for static location and で for actions.',

chunks: [

{ jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'カフェ', romaji: 'kafe', role: 'place', noteES: 'Cafetería (lugar)', noteEN: 'Cafe' },

{ jp: 'で', romaji: 'de', role: 'particle', noteES: 'En (acción)', noteEN: 'At' },

{ jp: 'コーヒー', romaji: 'kōhī', role: 'object', noteES: 'Café', noteEN: 'Coffee' },

{ jp: 'を', romaji: 'o', role: 'particle', noteES: 'Objeto ("o")', noteEN: 'Object' },

{ jp: 'のみます', romaji: 'nomimasu', role: 'verb', noteES: 'De のむ → のみます', noteEN: 'Drink' }

],

puzzlePromptES: 'Arma: "Yo tomo café en la cafetería"', puzzlePromptEN: 'Build: "I drink coffee at the cafe"',

puzzleAnswer: ['わたし','は','カフェ','で','コーヒー','を','のみます'], puzzleDistractors: ['に']

},

{

id: 'u6', title: 'M1-5. Adjetivos -i y この vs これ', tag: 'Gramática 5',

stage1Label: 'Etapa 1 • Adjetivos -i', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'Los adjetivos en -i (たかい = caro) se niegan cambiando い → くない (たかくない). この va antes de un sustantivo; これ va solo.',

ruleEN: 'i-adjectives negate with -kunai. この + noun vs これ alone.',

chunks: [

{ jp: 'この', romaji: 'kono', role: 'topic', noteES: 'Este (+ sustantivo)', noteEN: 'This (+ noun)' },

{ jp: 'ラーメン', romaji: 'rāmen', role: 'topic', noteES: 'Ramen', noteEN: 'Ramen' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'たかくない', romaji: 'takakunai', role: 'verb', noteES: 'De たかい → たかくない', noteEN: 'Not expensive' }

],

puzzlePromptES: 'Arma: "Este ramen no es caro"', puzzlePromptEN: 'Build: "This ramen is not expensive"',

puzzleAnswer: ['この','ラーメン','は','たかくない'], puzzleDistractors: ['たかい','これ']

},

{

id: 'u7', title: 'M1-6. Pedir con ください y Contador つ', tag: 'Gramática 6',

stage1Label: 'Etapa 1 • Cómo Pedir', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma el Pedido',

ruleES: 'Pide con ください. Contador general つ: 1 = ひとつ, 2 = ふたつ.',

ruleEN: 'Order with ください. 1=ひとつ, 2=ふたつ.',

chunks: [

{ jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'コーヒー', romaji: 'kōhī', role: 'object', noteES: 'Café', noteEN: 'Coffee' },

{ jp: 'を', romaji: 'o', role: 'particle', noteES: 'Objeto ("o")', noteEN: 'Object' },

{ jp: 'ふたつ', romaji: 'futatsu', role: 'place', noteES: 'Dos cosas', noteEN: 'Two' },

{ jp: 'ください', romaji: 'kudasai', role: 'verb', noteES: 'Por favor deme', noteEN: 'Please' }

],

puzzlePromptES: 'Pide: "Yo quiero dos cafés, por favor"', puzzlePromptEN: 'Order: "Two coffees, please"',

puzzleAnswer: ['わたし','は','コーヒー','を','ふたつ','ください'], puzzleDistractors: ['ひとつ','で']

},

{

id: 'u8', title: 'M1-7. Omisión del Sujeto y に (Destino)', tag: 'Gramática 7',

stage1Label: 'Etapa 1 • Omisión y Destino', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'Omite わたし cuando es obvio. Aquí に marca DESTINO ("hacia"). Verbo: いく → いきます.',

ruleEN: 'Drop obvious subjects. に marks destination. いく → いきます.',

chunks: [

{ jp: 'あした', romaji: 'ashita', role: 'place', noteES: 'Mañana', noteEN: 'Tomorrow' },

{ jp: 'とうきょう', romaji: 'Tōkyō', role: 'place', noteES: 'Tokio (vocales largas おう)', noteEN: 'Tokyo' },

{ jp: 'に', romaji: 'ni', role: 'particle', noteES: 'Hacia (destino)', noteEN: 'To' },

{ jp: 'いきます', romaji: 'ikimasu', role: 'verb', noteES: 'De いく → いきます', noteEN: 'Go' }

],

puzzlePromptES: 'Arma omitiendo "yo": "Mañana voy a Tokio"', puzzlePromptEN: 'Build: "Tomorrow I go to Tokyo"',

puzzleAnswer: ['あした','とうきょう','に','いきます'], puzzleDistractors: ['で','を']

},

{

id: 'm1_g3', title: 'M1-8. Preguntas con か', tag: 'Gramática 8',

stage1Label: 'Etapa 1 • Partícula か', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Pregunta',

ruleES: 'Agrega か al final de cualquier oración cortés para volverla pregunta.',

ruleEN: 'Add か at the end of a polite sentence to ask a question.',

chunks: [

{ jp: 'これ', romaji: 'kore', role: 'topic', noteES: 'Esto', noteEN: 'This' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'ひゃくえん', romaji: 'hyakuen', role: 'object', noteES: '100 yenes (ひゃ = 1 mora)', noteEN: '100 yen' },

{ jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Es', noteEN: 'Is' },

{ jp: 'か', romaji: 'ka', role: 'particle', noteES: 'Pregunta', noteEN: 'Question' }

],

puzzlePromptES: 'Pregunta: "¿Esto cuesta 100 yenes?"', puzzlePromptEN: 'Ask: "Is this 100 yen?"',

puzzleAnswer: ['これ','は','ひゃくえん','です','か'], puzzleDistractors: ['この']

},

{

id: 'm1_g4', title: 'M1-9. Posesión con の', tag: 'Gramática 9',

stage1Label: 'Etapa 1 • Partícula の', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'の conecta [Dueño] の [Objeto]. Así, わたし の ほん significa "mi libro".',

ruleEN: 'の connects [Owner] の [Item].',

chunks: [

{ jp: 'これ', romaji: 'kore', role: 'topic', noteES: 'Esto', noteEN: 'This' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'わたし', romaji: 'watashi', role: 'object', noteES: 'Yo (dueño)', noteEN: 'My' },

{ jp: 'の', romaji: 'no', role: 'particle', noteES: 'Posesión', noteEN: 'Of' },

{ jp: 'ほん', romaji: 'hon', role: 'object', noteES: 'Libro', noteEN: 'Book' },

{ jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Es', noteEN: 'Is' }

],

puzzlePromptES: 'Arma: "Esto es mi libro"', puzzlePromptEN: 'Build: "This is my book"',

puzzleAnswer: ['これ','は','わたし','の','ほん','です'], puzzleDistractors: ['を','か']

},

{

id: 'm1_g5', title: 'M1-10. Demostrativos: これ・それ・あれ', tag: 'Gramática 10',

stage1Label: 'Etapa 1 • Distancias', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'これ (esto), それ (eso), あれ (aquello). Van solos, sin sustantivo inmediatamente después.',

ruleEN: 'これ (this), それ (that), あれ (that over there).',

chunks: [

{ jp: 'あれ', romaji: 'are', role: 'topic', noteES: 'Aquello', noteEN: 'That over there' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'えき', romaji: 'eki', role: 'object', noteES: 'Estación', noteEN: 'Station' },

{ jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Es', noteEN: 'Is' }

],

puzzlePromptES: 'Arma: "Aquello es la estación"', puzzlePromptEN: 'Build: "That over there is the station"',

puzzleAnswer: ['あれ','は','えき','です'], puzzleDistractors: ['これ','この']

},

{

id: 'm1_g6', title: 'M1-11. Partícula も (también)', tag: 'Gramática 11',

stage1Label: 'Etapa 1 • Partícula も', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'も significa "también" y REEMPLAZA a は o を.',

ruleEN: 'も means "also" and replaces は or を.',

chunks: [

{ jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'Yo', noteEN: 'I' },

{ jp: 'も', romaji: 'mo', role: 'particle', noteES: 'También (reemplaza は/を)', noteEN: 'Also' },

{ jp: 'メキシコじん', romaji: 'Mekishikojin', role: 'object', noteES: 'Mexicano/a', noteEN: 'Mexican' },

{ jp: 'です', romaji: 'desu', role: 'verb', noteES: 'Soy', noteEN: 'Am' }

],

puzzlePromptES: 'Arma: "Yo también soy mexicano"', puzzlePromptEN: 'Build: "I am also Mexican"',

puzzleAnswer: ['わたし','も','メキシコじん','です'], puzzleDistractors: ['は','を']

},

{

id: 'm1_g7', title: 'M1-12. Partícula が y Gustos (すき)', tag: 'Gramática 12',

stage1Label: 'Etapa 1 • は vs が (Principiante) y すき', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'は marca el tema ("en cuanto a mí"); が marca el objetivo de un gusto. すき es adjetivo-na y siempre usa が.',

ruleEN: 'が marks the target of すき (na-adjective).',

chunks: [

{ jp: 'わたし', romaji: 'watashi', role: 'topic', noteES: 'A mí (tema)', noteEN: 'I' },

{ jp: 'は', romaji: 'wa', role: 'particle', noteES: 'Tema ("wa")', noteEN: 'Topic' },

{ jp: 'すし', romaji: 'sushi', role: 'object', noteES: 'Sushi', noteEN: 'Sushi' },

{ jp: 'が', romaji: 'ga', role: 'particle', noteES: 'Marca lo que gusta', noteEN: 'Target' },

{ jp: 'すき です', romaji: 'suki desu', role: 'verb', noteES: 'Me gusta', noteEN: 'Like' }

],

puzzlePromptES: 'Arma: "Me gusta el sushi"', puzzlePromptEN: 'Build: "I like sushi"',

puzzleAnswer: ['わたし','は','すし','が','すき です'], puzzleDistractors: ['を','も']

},

{

id: 'm1_g8', title: 'M1-13. Existencia: あります vs います', tag: 'Gramática 13',

stage1Label: 'Etapa 1 • Seres Vivos vs Objetos', stage2Label: 'Etapa 2 • Escucha y Repite', stage3Label: 'Etapa 3 • Arma la Oración',

ruleES: 'Lugar lleva に; lo que existe lleva が. Usa あります para objetos/lugares e います para personas/animales.',

ruleEN: 'Location takes に; item takes が. あります (non-living) vs います (living).',

chunks: [

{ jp: 'こうえん', romaji: 'kōen', role: 'place', noteES: 'Parque', noteEN: 'Park' },

{ jp: 'に', romaji: 'ni', role: 'particle', noteES: 'En (ubicación estática)', noteEN: 'In' },

{ jp: 'こども', romaji: 'kodomo', role: 'object', noteES: 'Niño(s)', noteEN: 'Child(ren)' },

{ jp: 'が', romaji: 'ga', role: 'particle', noteES: 'Sujeto', noteEN: 'Subject' },

{ jp: 'います', romaji: 'imasu', role: 'verb', noteES: 'Hay (seres vivos)', noteEN: 'Exist (living)' }

],

puzzlePromptES: 'Arma: "Hay niños en el parque"', puzzlePromptEN: 'Build: "There are children in the park"',

puzzleAnswer: ['こうえん','に','こども','が','います'], puzzleDistractors: ['あります','で']

},

...[

['kj1', 'KJ1. Kanji 1/8: 一 (uno)', '一', 'いち', 'ichi', 'Uno (いち / ひとつ). 1 trazo horizontal.', ['二', '三']],

['kj2', 'KJ2. Kanji 2/8: 二 (dos)', '二', 'に', 'ni', 'Dos (に / ふたつ). 2 trazos horizontales.', ['一', '三']],

['kj3', 'KJ3. Kanji 3/8: 三 (tres)', '三', 'さん', 'san', 'Tres (さん / みっつ). 3 trazos horizontales.', ['一', '二']],

['kj4', 'KJ4. Kanji 4/8: 百 (cien)', '百', 'ひゃく', 'hyaku', 'Cien (ひゃく). Ej: 百円 = 100 yenes.', ['一', '三']],

['kj5', 'KJ5. Kanji 5/8: 円 (yen)', '円', 'えん', 'en', 'Yen (えん). Ej: 百円.', ['百', '二']],

['kj6', 'KJ6. Kanji 6/8: 本 (libro)', '本', 'ほん', 'hon', 'Libro / origen (ほん). Ej: わたしの本.', ['円', '一']],

['kj7', 'KJ7. Kanji 7/8: 日 (sol / día)', '日', 'に', 'ni / hi', 'Sol / día (に・ひ). Ej: 日本 = Japón.', ['本', '円']],

['kj8', 'KJ8. Kanji 8/8: 人 (persona)', '人', 'ひと', 'hito / jin', 'Persona (ひと・じん). Ej: メキシコ人.', ['日', '本']]

].map(([id, title, k, furi, rom, note, dist]) => ({

id, isScript: true, title, tag: 'Kanji N5',

stage1Label: 'Etapa 1 • Un Kanji a la Vez', stage2Label: 'Etapa 2 • Escucha y Repite (con Furigana)', stage3Label: 'Etapa 3 • Reconoce el Kanji',

ruleES: `Ya conoces su lectura en hiragana (${furi}). En Etapa 3 practicaremos sin furigana para confirmar que lo reconoces.`,

ruleEN: `You already know its kana reading (${furi}).`,

chunks: [{ jp: k, furigana: furi, romaji: rom, role: 'topic', noteES: note, noteEN: note }],

puzzlePromptES: `Selecciona el kanji que se lee "${furi}":`,

puzzlePromptEN: `Select the kanji read "${furi}":`,

puzzleAnswer: [k], puzzleDistractors: dist

}))

];



lessons.length = 0;

fullCurriculum.forEach((l) => lessons.push(l));

if (!lessons.some((l) => l.id === activeLessonId)) activeLessonId = lessons[0].id;



sixMonthOutline.length = 0;

sixMonthOutline.push(

{ label: 'Mes 1 • Semanas 1–4 (ACTIVO)', title: 'Sonidos + Frases Básicas', detail: 'Hiragana, Katakana, partículas base y 8 Kanji.', minH: 0, maxH: 30 },

{ label: 'Mes 2 • Semanas 5–8 (Cargando...)', title: 'Verbos + Pasado + Tiempo', detail: 'Preguntas, 10 verbos diarios, pasado, horas y 10 Kanji.', minH: 30, maxH: 65 },

{ label: 'Mes 3 • Semanas 9–12 (Próximamente)', title: 'Adjetivos y Forma -te', detail: 'Descripciones completas y conectar acciones.', minH: 65, maxH: 110 },

{ label: 'Mes 4 • Semanas 13–16 (Próximamente)', title: 'Peticiones, Permisos y Planes', detail: 'Pedir favores, reglas y hablar del futuro.', minH: 110, maxH: 165 },

{ label: 'Mes 5 • Semanas 17–20 (Próximamente)', title: 'Comparaciones y Opiniones', detail: 'Expresar preferencias, razones y experiencias.', minH: 165, maxH: 225 },

{ label: 'Mes 6 • Semanas 21–24 (Próximamente)', title: 'Integración JLPT N5', detail: 'Lectura fluida y consolidación completa N5.', minH: 225, maxH: 9999 }

);



/* =========================================================

5. PART B: 3-PART "MINI-CLASE" THEORY BLOCKS + SOURCES

========================================================= */

function buildMiniClase({ badge, idea, formula, trap, extraHtml = '', sources }) {

return `

<div id="lessonTheoryBox" class="card-alt" style="margin-bottom:14px;border-left:4px solid var(--teal);">

<span class="tag tag-teal">${badge}</span>

<div class="mini-clase-grid">

<div><strong>1. La Idea Clave:</strong> ${idea}</div>

<div class="mini-formula"><strong>2. Fórmula Visual:</strong> ${formula}</div>

<div><strong>3. ⚠️ Trampa Común:</strong> ${trap}</div>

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

<div><strong>1. Las 3 escrituras:</strong> <strong>Hiragana</strong> = sonidos nativos y gramática (preview: あ = a); <strong>Katakana</strong> = palabras extranjeras (preview: タコス = takosu); <strong>Kanji</strong> = significado (preview: 一 = uno).</div>

<div><strong>2. Sonidos con oídos de español:</strong> solo hay 5 vocales iguales al español (a, i, u, e, o). Una <strong>mora</strong> es un pulso de ritmo igual (cada letra dura 1 golpe); las vocales largas duran 2 pulsos y la っ chiquita es una pausa silenciosa de 1 pulso.</div>

<div class="mini-formula"><strong>Orden (preview):</strong> Español SVO (<em>Yo como tacos</em>) → Japonés <strong>SOV (Sujeto-Objeto-Verbo)</strong>: ${sp.t('Watashi')} ${sp.p('wa')} ${sp.o('takosu')} ${sp.p('o')} ${sp.v('tabemasu')}</div>

<div><strong>3. Cómo usar la app (15 min/día):</strong> Tab 1 = Lecciones • Tab 2 = Historias <strong>i+1</strong> (texto donde ya conoces casi todo y solo aparece 1 palabra nueva) y Diálogos • Tab 3 = Escritura • Tab 4 = Repaso SRS (repasar con horario vence a releer) • Tab 5 = Diccionario. Regla: <em>enseñar antes de evaluar</em>.</div>

<div><strong>4. ⚠️ 5 Trampas Comunes:</strong> は (partícula) = "wa", no "ja" • を (partícula) = "o", no "wo" • し = "shi", no "si" • vocal larga cambia el significado • っ chiquita es una pausa de 1 pulso, no una letra.</div>

</div>

<div style="margin-top:10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;">

<button class="btn btn-primary" onclick="runAudioTest('u0AudioTestOut')">🔊 Probar audio (あい)</button>

<span id="u0AudioTestOut" style="font-size:0.8rem;color:var(--muted);">Toca para confirmar que el audio japonés suena en tu dispositivo.</span>

</div>

<div class="mini-fuentes"><strong>Fuentes:</strong> Genki I (Intro &amp; L1, Banno et al.); NHK Easy Japanese; A Dictionary of Basic Japanese Grammar (Makino &amp; Tsutsui).</div>

</div>`;

}



const kanjiMeta = {

kj1: ['uno', 'Radical: 一 (línea horizontal)', 'On: いち / Kun: ひと(つ)', '一 = いち (1) • 一つ = ひとつ (una cosa)'],

kj2: ['dos', 'Radical: 二 (dos líneas)', 'On: に / Kun: ふた(つ)', '二 = に (2) • 二つ = ふたつ (dos cosas)'],

kj3: ['tres', 'Radical: 一 (tres líneas)', 'On: さん / Kun: みっ(つ)', '三 = さん (3) • 三つ = みっつ (tres cosas)'],

kj4: ['cien', 'Radical: 白 (blanco + línea arriba)', 'On: ひゃく / Kun: —', '百 = ひゃく (100) • 百円 = ひゃくえん (100 yenes)'],

kj5: ['yen / círculo', 'Radical: 冂 (marco exterior)', 'On: えん / Kun: まる(い)', '円 = えん (yen) • 百円 = ひゃくえん'],

kj6: ['libro / origen', 'Radical: 木 (árbol con raíz)', 'On: ほん / Kun: もと', '本 = ほん (nota: usa On’yomi aunque va solo)'],

kj7: ['sol / día', 'Radical: 日 (ventana al sol)', 'On: に・にち / Kun: ひ', '日本 = にほん (Japón)'],

kj8: ['persona', 'Radical: 人 (dos piernas)', 'On: じん / Kun: ひと', '人 = ひと (solo) vs メキシコ人 = じん (compuesto)'],

m2_kj1: ['cuatro', 'Radical: 囗 (caja)', 'On: し / Kun: よん・よ', '四 = よん • 四時 = よじ (las 4:00)'],

m2_kj2: ['cinco', 'Radical: 二 (dos líneas)', 'On: ご / Kun: いつ(つ)', '五 = ご • 五分 = ごふん (5 min)'],

m2_kj3: ['seis', 'Radical: 八 (base abierta)', 'On: ろく / Kun: むっ(つ)', '六 = ろく • 六分 = ろっぷん (6 min)'],

m2_kj4: ['siete', 'Radical: 一 (cruce)', 'On: しち / Kun: なな', '七 = なな (solo) vs 七時 = しちじ (7:00)'],

m2_kj5: ['ocho', 'Radical: 八 (dos trazos)', 'On: はち / Kun: やっ(つ)', '八 = はち • 八分 = はっぷん (8 min)'],

m2_kj6: ['nueve', 'Radical: 乙 (gancho)', 'On: きゅう・く / Kun: ここの(つ)', '九 = きゅう vs 九時 = くじ (9:00)'],

m2_kj7: ['diez', 'Radical: 十 (cruz)', 'On: じゅう / Kun: とお', '十 = じゅう • 十分 = じゅっぷん (10 min)'],

m2_kj8: ['hora / tiempo', 'Radical: 日 (sol) + 寺', 'On: じ / Kun: とき', '七時 = しちじ (7:00) • 九時 = くじ (9:00)'],

m2_kj9: ['minuto / parte', 'Radical: 八 + 刀 (dividir)', 'On: ふん・ぷん / Kun: わ(ける)', '五分 = ごふん • 十分 = じゅっぷん'],

m2_kj10: ['ahora', 'Radical: 人 (techo superior)', 'On: こん / Kun: いま', '今 = いま (ahora)']

};



if (kanjiMeta[l.id]) {

const [meaning, radical, readings, ex] = kanjiMeta[l.id];

const kj1Intro = l.id === 'kj1'

? `<div class="card-alt" style="margin-top:6px;padding:8px;font-size:0.82rem;"><strong>¿Por qué un kanji tiene 2 lecturas?</strong> Al adoptar caracteres chinos, Japón conservó la lectura japonesa nativa (<strong>Kun'yomi</strong>) y la lectura china adaptada (<strong>On'yomi</strong>). <em>Regla práctica (simplificación):</em> Kun suele usarse cuando el kanji va solo (人 = ひと, 七 = なな) y On en compuestos (メキシコ人 = じん, 七時 = しちじ), aunque hay excepciones como 本 = ほん.</div>`

: '';

return buildMiniClase({

badge: 'Mini-Clase • Kanji',

idea: `Significado: <strong>${meaning}</strong>. ${radical}. Lecturas: ${readings}.`,

formula: `${ex} &nbsp;|&nbsp; Trazos: arriba → abajo, izquierda → derecha.`,

trap: 'Intentar memorizar todas las lecturas aisladas. Apréndelo dentro de palabras que ya conoces en hiragana.',

extraHtml: kj1Intro,

sources: "Genki I (Reading & Writing, Banno et al.); Tae Kim's Guide to Learning Japanese."

});

}



const kanaMini = {

u1: ['Las 5 vocales japonesas (あいうえお) son iguales al español mexicano y cada una dura 1 <strong>mora</strong> (1 pulso de ritmo igual).', 'あ (a) • い (i) • う (u relajada) • え (e) • お (o)', 'Redondear los labios en う (u) como en español o confundir あ con お.', 'Genki I (Intro); NHK Easy Japanese.'],

u2: ['La fila R (らりるれろ) es un solo toque suave de la lengua, como la "r" de "pero" o "caro" en español.', 'R suave + [a, i, u, e, o] → ら り る れ ろ', 'Vibrar la lengua como la "rr" de "perro".', 'Genki I (Intro); NHK Easy Japanese.'],

h3: ['Fila K (かきくけこ). Al agregar dakuten (゛), las cuerdas vocales vibran y K se vuelve G suave (igual que "casa" vs "gasa").', 'か (ka) + ゛ → が (ga)', 'Pronunciar が/ぎ/ぐ como "ja/ji" en vez de G suave.', 'Genki I (Intro); NHK Easy Japanese.'],

h4: ['Fila S (さしすせそ) y su pareja sonora con dakuten Z/J (ざじずぜぞ).', 'さ (sa) + ゛ → ざ (za) • し (shi) + ゛ → じ (ji)', 'Pronunciar し como "si": siempre es "shi" (すし = sushi).', 'Genki I (Intro); NHK Easy Japanese.'],

h5: ['Fila T (たちつてと) y dakuten D (だぢづでど). En japonés moderno ぢ suena igual que じ ("ji") y づ igual que ず ("zu").', 'た (ta) + ゛ → だ (da) • ち (chi) • つ (tsu)', 'Suavizar つ a "su": marca una "t" breve antes de la "s" (como "pi-zza").', 'Genki I (Intro); NHK Easy Japanese.'],

h6: ['Fila N (なにぬねの) y Fila H (はひふへほ). Dakuten (゛) sonoriza H→B; handakuten (゜) cambia H→P.', 'は (ha) → ば (ba) → ぱ (pa)', 'Usar "wa" dentro de palabras: は solo suena "wa" cuando es partícula; en はな (flor) suena "ha".', 'Genki I (Intro); NHK Easy Japanese.'],

h7: ['Cierre de Hiragana (M, Y, W, ん) + 3 reglas de ritmo: <strong>vocales largas</strong> (おう en とうきょう = Tōkyō, えい en せんせい; duplicar cambia el significado), <strong>っ chiquita</strong> (pausa de 1 pulso en がっこう, いっぷん, ろっぷん, じゅっぷん) y <strong>combinados</strong> (きゃ・しゅ・ちょ = 1 solo pulso en ひゃく, とうきょう, べんきょう, じゅう).', 'Vocal larga = 2 moras • っ = 1 pausa • きゃ/しゅ/ちょ = 1 mora', 'Leer とうきょう como "to-u-kyo-u" (son 2 vocales largas: Tō-kyō) o pronunciar を como "wo" (suena "o").', 'Genki I (Intro); NHK Easy Japanese.'],

k1: ['Katakana usa exactamente los mismos sonidos que Hiragana, pero con trazos rectos para palabras extranjeras.', '[Vocal Katakana] + ー = vocal larga (2 moras)', 'Confundir シ (shi, trazos hacia arriba) con ソ (so).', 'Genki I (Intro); NHK Easy Japanese.'],

k2: ['Filas T, N y H en Katakana; permite leer préstamos diarios como タコス y コーヒー.', 'フ + ェ → フェ (fe) en カフェ', 'Confundir ツ (tsu, trazos hacia abajo) con シ (shi).', 'Genki I (Intro); NHK Easy Japanese.'],

k3: ['Últimas letras básicas de Katakana (M, Y, R, W con ヲ y ン).', 'ラ + ー + メ + ン → ラーメン (rāmen)', 'Confundir ン (n) con ソ (so).', 'Genki I (Intro); NHK Easy Japanese.'],

k4: ['Dakuten (゛) y handakuten (゜) en Katakana siguen la misma regla de sonoridad que Hiragana.', 'ハ (ha) → バ (ba) → パ (pa)', 'Omitir el circulito ゜ en palabras como パン (pan).', 'Genki I (Intro); NHK Easy Japanese.'],

u3: ['El japonés adapta palabras extranjeras a sílabas (consonante+vocal), cambiando L→R y V→B.', 'Smartphone → ス・マ・ホ (スマホ) • Tacos → タ・コ・ス (タコス)', 'Leer el Katakana con pronunciación inglesa en vez de sílabas japonesas.', 'Japanese for Busy People (AJALT); NHK Easy Japanese.']

};



if (kanaMini[l.id]) {

const [idea, formula, trap, sources] = kanaMini[l.id];

return buildMiniClase({ badge: 'Mini-Clase • Sonidos y Escritura', idea, formula, trap, sources });

}



const verbTables = {

m2_g3: [

['みる (ver • -ru)', 'みます', 'みません', 'みました'],

['よむ (leer • -u)', 'よみます', 'よみません', 'よみました'],

['かく (escribir • -u)', 'かきます', 'かきません', 'かきました'],

['かう (comprar • -u)', 'かいます', 'かいません', 'かいました'],

['きく (escuchar • -u)', 'ききます', 'ききません', 'ききました']

],

m2_g4: [

['おきる (despertar • -ru)', 'おきます', 'おきません', 'おきました'],

['ねる (dormir • -ru)', 'ねます', 'ねません', 'ねました'],

['かえる (volver • -u)', 'かえります', 'かえりません', 'かえりました'],

['はなす (hablar • -u)', 'はなします', 'はなしません', 'はなしました'],

['べんきょうする (estudiar • irreg.)', 'べんきょうします', 'べんきょうしません', 'べんきょうしました']

],

m2_g5: [

['のむ (tomar)', 'のみます', 'のみません', 'のみました'],

['たべる (comer)', 'たべます', 'たべません', 'たべました']

],

m2_g6: [

['たべる (comer)', 'たべます', 'たべません', 'たべました'],

['いく (ir)', 'いきます', 'いきません', 'いきました']

],

m2_g7: [

['いく (ir)', 'いきます', 'いきません', 'いきませんでした (pas. neg.)'],

['たべる (comer)', 'たべます', 'たべません', 'たべませんでした (pas. neg.)']

]

};



if (verbTables[l.id]) {

const verbCheat = (l.id === 'm2_g3' || l.id === 'm2_g4')

? `<div class="card-alt" style="padding:7px;font-size:0.8rem;"><strong>Guía rápida de 3 tipos de verbos (Diccionario → Cortés):</strong> (1) <em>Verbos -ru</em>: quita る + ます (みる→みます); (2) <em>Verbos -u</em>: cambia la vocal final -u a -i + ます (のむ→のみます, かく→かきます; nota: かえる es tipo -u → かえります); (3) <em>Irregular する</em>: する→します (べんきょうする→べんきょうします).</div>`

: '';

const tableHtml = `

${verbCheat}

<table style="width:100%;border-collapse:collapse;margin-top:4px;font-size:0.79rem;">

<thead><tr style="text-align:left;border-bottom:1px solid var(--border);"><th>Verbo</th><th>ます (Sí)</th><th>ません (No)</th><th>ました (Pasado)</th></tr></thead>

<tbody>${verbTables[l.id].map((r) => `<tr><td>${r[0]}</td><td class="jp">${r[1]}</td><td class="jp">${r[2]}</td><td class="jp">${r[3]}</td></tr>`).join('')}</tbody>

</table>`;

return buildMiniClase({

badge: 'Mini-Clase • Verbos (-masu)',

idea: 'En japonés la forma cortés <strong>〜ます</strong> es el estándar para principiantes porque es respetuosa en cualquier situación. Negación (<strong>〜ません</strong>) y pasado (<strong>〜ました</strong>) solo cambian la terminación sobre la misma raíz.',

formula: `${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Objeto]')} ${sp.p('を')} ${sp.v('[Raíz] + ます / ません / ました')}`,

trap: 'Memorizar cada conjugación como palabra distinta, o tratar べんきょうする como verbo regular (siempre cambia する → します).',

extraHtml: tableHtml,

sources: "Genki I (L3–L4, Banno et al.); Tae Kim's Guide to Learning Japanese; Japanese for Busy People."

});

}



const grammarMini = {

m1_g1: [

'En español usamos <em>pre</em>posiciones antes de la palabra ("en Tokio"); el japonés usa <strong>postposiciones (partículas)</strong> que van DESPUÉS para etiquetar su función. Además, en <strong>です</strong> la vocal う suele ensordecerse (suena casi "des").',

`${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Sustantivo]')} ${sp.v('です')} &nbsp;→&nbsp; ${sp.t('わたし')} ${sp.p('は')} ${sp.o('がくせい')} ${sp.v('です')}`,

'Traducir は como "es" o pronunciarlo "ja": は solo marca el tema y suena "wa".',

'Genki I (L1); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 16, 516).'

],

m1_g2: [

'Para negar un sustantivo en forma cortés, reemplaza です por じゃありません al final de la oración.',

`${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Sustantivo]')} ${sp.v('じゃありません')}`,

'Poner "no" al principio como en español: en japonés la negación va siempre al final.',

'Genki I (L1); Japanese for Busy People.'

],

u4: [

'El verbo va siempre al final — orden <strong>SOV (Sujeto-Objeto-Verbo)</strong>. Aprendemos primero la forma cortés <strong>〜ます</strong> (たべる → たべます; la う final casi no suena: "tabemas") porque sirve en toda conversación real.',

`${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Objeto]')} ${sp.p('を')} ${sp.v('[Verbo-ます]')} &nbsp;→&nbsp; ${sp.t('わたし')} ${sp.p('は')} ${sp.o('タコス')} ${sp.p('を')} ${sp.v('たべます')}`,

'Colocar el verbo en medio como en español ("yo como tacos") o pronunciar を como "wo".',

"Genki I (L3); Tae Kim's Guide to Learning Japanese; Makino & Tsutsui (p. 347)."

],

u5: [

'El español usa "en" para todo, pero el japonés separa dos etiquetas: <strong>に</strong> donde algo ESTÁ (estático) y <strong>で</strong> donde OCURRE una acción.',

`${sp.pl('[Lugar]')} ${sp.p('で')} ${sp.o('[Objeto]')} ${sp.p('を')} ${sp.v('[Verbo]')} &nbsp;→&nbsp; ${sp.pl('カフェ')} ${sp.p('で')} ${sp.o('コーヒー')} ${sp.p('を')} ${sp.v('のみます')}`,

'Usar に con acciones como comer o tomar (si hay acción en ese lugar, usa で).',

'Genki I (L3–L4); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 105, 289).'

],

u6: [

'Los adjetivos terminados en -i (たかい) se niegan cambiando la い final por くない. この siempre acompaña a un sustantivo; これ va solo.',

`${sp.t('この [Sustantivo]')} ${sp.p('は')} ${sp.v('[Adjetivo-くない]')} &nbsp;→&nbsp; ${sp.t('この ラーメン')} ${sp.p('は')} ${sp.v('たかくない')}`,

'Decir "これ ラーメン" en lugar de "この ラーメン".',

'Genki I (L2 & L5); Makino & Tsutsui.'

],

u7: [

'ください pide algo con cortesía y cierra la frase. El contador つ sirve para contar objetos generales (1 = ひとつ, 2 = ふたつ).',

`${sp.o('[Objeto]')} ${sp.p('を')} ${sp.pl('[Cantidad]')} ${sp.v('ください')} &nbsp;→&nbsp; ${sp.o('コーヒー')} ${sp.p('を')} ${sp.pl('ふたつ')} ${sp.v('ください')}`,

'Poner el número antes de を sin contador (en japonés la cantidad suele ir después de を).',

'Genki I (L2); Japanese for Busy People.'

],

u8: [

'Cuando el sujeto ("yo") es obvio por contexto, el japonés lo omite. Aquí <strong>に</strong> marca el destino del movimiento ("hacia").',

`${sp.pl('[Tiempo]')} ${sp.pl('[Destino]')} ${sp.p('に')} ${sp.v('いきます')} &nbsp;→&nbsp; ${sp.pl('あした')} ${sp.pl('とうきょう')} ${sp.p('に')} ${sp.v('いきます')}`,

'Poner に antes del lugar ("に とうきょう"): recuerda que las partículas siempre van DESPUÉS.',

'Genki I (L3); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 295).'

],

m1_g3: [

'La partícula か al final convierte cualquier afirmación cortés en pregunta, sin cambiar el orden de las palabras.',

`${sp.t('[Tema]')} ${sp.p('は')} ${sp.o('[Dato]')} ${sp.v('です')} ${sp.p('か')}`,

'Cambiar el orden de la frase como en inglés o agregar signo "¿" al inicio.',

'Genki I (L1); NHK Easy Japanese.'

],

m1_g4: [

'の une dos sustantivos: el primero posee o describe al segundo (al revés del "de" español).',

`${sp.o('[Dueño]')} ${sp.p('の')} ${sp.o('[Objeto]')} &nbsp;→&nbsp; ${sp.o('わたし')} ${sp.p('の')} ${sp.o('ほん')}`,

'Invertir el orden ("ほん の わたし" significaría "el yo del libro").',

'Genki I (L1); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 312).'

],

m1_g5: [

'Demostrativos por distancia: これ (cerca de mí), それ (cerca de ti), あれ (lejos de ambos).',

`${sp.t('[これ / それ / あれ]')} ${sp.p('は')} ${sp.o('[Sustantivo]')} ${sp.v('です')}`,

'Usar これ/それ/あれ justo antes de un sustantivo (para eso existen この/その/あの).',

'Genki I (L2); Japanese for Busy People.'

],

m1_g6: [

'La partícula も significa "también" y REEMPLAZA completamente a は o を.',

`${sp.t('[Tema]')} ${sp.p('も')} ${sp.o('[Dato]')} ${sp.v('です')} &nbsp;→&nbsp; ${sp.t('わたし')} ${sp.p('も')} ${sp.o('メキシコじん')} ${sp.v('です')}`,

'Escribir "は も" o "を も" juntas: も siempre sustituye a は/を.',

'Genki I (L2); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 247).'

],

m1_g7: [

'<strong>は vs が (simplificación para principiantes):</strong> en una misma oración, <strong>は</strong> presenta de quién hablamos ("en cuanto a mí...") y <strong>が</strong> señala el objetivo del sentimiento. すき (gustar) es adjetivo-na y exige が.',

`${sp.t('わたし')} ${sp.p('は')} ${sp.o('すし')} ${sp.p('が')} ${sp.v('すき です')}`,

'Usar を con すき ("すし を すき"): con すき siempre se usa が.',

'Genki I (L5); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 118, 426).'

],

m1_g8: [

'Para decir "hay / está": el lugar lleva に y lo que existe lleva が. あります = objetos/lugares; います = personas/animales.',

`${sp.pl('[Lugar]')} ${sp.p('に')} ${sp.o('[Cosa/Persona]')} ${sp.p('が')} ${sp.v('あります / います')}`,

'Usar あります para personas o mascotas (seres vivos siempre usan います).',

'Genki I (L4); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 73, 155).'

],

m2_g1: [

'Las palabras interrogativas van en el mismo lugar que la respuesta. Usa <strong>なん</strong> antes de です o contadores (なんじ); usa <strong>なに</strong> en lo demás.',

`${sp.t('これ')} ${sp.p('は')} ${sp.o('[いくら / なん]')} ${sp.v('です')} ${sp.p('か')}`,

'Decir "なに です か": antes de です siempre cambia a なん です か.',

'Genki I (L2); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui).'

],

m2_g2: [

'どこ ("¿dónde?") respeta la misma regla del Mes 1: どこ に para ubicación estática vs どこ で donde ocurre una acción.',

`${sp.pl('どこ')} ${sp.p('[に / で]')} ${sp.v('[Verbo]')} ${sp.p('か')}`,

'Usar どこ に con verbos de acción como たべます (lo correcto es どこ で たべます か).',

'Genki I (L3–L4); Japanese for Busy People.'

],

m2_g8: [

'<strong>に</strong> también marca horas exactas (a las 7 = しちじ に). Irregulares de hora: 4 = よじ, 7 = しちじ, 9 = くじ. ごろ = "alrededor de".',

`${sp.pl('[Hora]')} ${sp.p('に')} ${sp.v('[Verbo]')} &nbsp;→&nbsp; ${sp.pl('しちじ')} ${sp.p('に')} ${sp.v('おきます')}`,

'Decir "よんじ / ななじ / きゅうじ" o olvidar la diferencia entre las 3 caras de に (ver tabla abajo).',

'Genki I (L1, L3–L4); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 289–302).',

`<table style="width:100%;border-collapse:collapse;margin-top:4px;font-size:0.78rem;">

<thead><tr style="text-align:left;border-bottom:1px solid var(--border);"><th>Las 3 caras de に</th><th>Uso</th><th>Ejemplo</th></tr></thead>

<tbody>

<tr><td>1. Lugar estático</td><td>Dónde está algo/alguien</td><td class="jp">カフェ に います</td></tr>

<tr><td>2. Destino</td><td>Hacia dónde vas</td><td class="jp">とうきょう に いきます</td></tr>

<tr><td>3. Hora exacta</td><td>A qué hora ocurre</td><td class="jp">しちじ に おきます</td></tr>

</tbody>

</table>`

],

m2_g9: [

'Los días de la semana usan に cuando indican cuándo haces algo. Los minutos siguen el patrón ふん/ぷん con pausa っ en 1, 6, 8 y 10 (いっぷん, ろっぷん, はっぷん, じゅっぷん).',

`${sp.pl('[Día]')} ${sp.p('に')} ${sp.v('[Verbo]')} &nbsp;→&nbsp; ${sp.pl('げつようび')} ${sp.p('に')} ${sp.v('べんきょうします')}`,

'Pronunciar todos los minutos como "fun" (3=さんぷん, 4=よんぷん, 1/6/8/10 llevan っ + ぷん).',

'Genki I (L1 & L4); NHK Easy Japanese.'

],

m2_g10: [

'から (desde) y まで (hasta) sirven para horarios y lugares. と tiene 2 usos: listar sustantivos ("y") o compañía ("con" una persona).',

`${sp.pl('[Persona]')} ${sp.p('と')} ${sp.pl('[Lugar]')} ${sp.p('に')} ${sp.v('いきます')} &nbsp;|&nbsp; ${sp.pl('くじ')} ${sp.p('から')} ${sp.pl('よじ')} ${sp.p('まで')}`,

'Usar と para unir dos verbos u oraciones (と solo une sustantivos o marca compañía).',

'Genki I (L4); A Dictionary of Basic Japanese Grammar (Makino & Tsutsui, p. 176, 473).'

]

};



if (grammarMini[l.id]) {

const [idea, formula, trap, sources, extraHtml = ''] = grammarMini[l.id];

return buildMiniClase({ badge: 'Mini-Clase • Gramática', idea, formula, trap, extraHtml, sources });

}

return '';

}



/* =========================================================

6. "WHY" HINTS ON WRONG ANSWERS

========================================================= */

function getWrongHint(l, step) {

if (step.hintES) return step.hintES;

if (l.id === 'u0') return 'Recuerda la Mini-Clase arriba: Katakana = extranjeras, 5 vocales iguales al español y orden SOV (verbo al final).';

if (step.audioOnly) return 'Escucha el audio otra vez sin mirar romaji y compáralo con las letras de Etapa 2.';

if (l.id.startsWith('kj') || l.id.startsWith('m2_kj')) return 'Revisa el significado y las lecturas en la Mini-Clase arriba.';

if (l.isScript) return 'Revisa cada sílaba en Etapa 2: cada kana representa 1 pulso fijo (1 mora).';

if (step.answer.includes('で') && step.distractors.includes('に')) return 'Recuerda: で marca dónde OCURRE una acción; に marca lugar estático, destino u hora exacta.';

if (step.answer.includes('に') && step.distractors.includes('で')) return 'Recuerda: に marca destino, ubicación estática u hora exacta; で es para acciones en un lugar.';

if (step.answer.includes('が') && step.distractors.includes('を')) return 'Recuerda: すき (gustar) y あります/います usan が, nunca を.';

if (step.answer.includes('も') && step.distractors.includes('は')) return 'Recuerda: も ("también") REEMPLAZA a は o を.';

if (step.answer.includes('います')) return 'Recuerda: います es para seres vivos; あります es para objetos/lugares.';

if (step.answer.includes('あります')) return 'Recuerda: あります es para objetos/lugares; います es para seres vivos.';

if (step.answer.includes('この')) return 'Recuerda: この va antes de un sustantivo; これ va solo.';

if (step.answer.includes('これ')) return 'Recuerda: これ va solo sin sustantivo después; この necesita un sustantivo.';

return 'Recuerda: las partículas van DESPUÉS de la palabra que etiquetan y el verbo va siempre al final.';

}



/* =========================================================

7. STRICTLY GATED REAL SM-2 SRS (P0-5)

========================================================= */

const baseScriptSrs = [

{ id: 's_a', reqLesson: 'u1', jp: 'あ', romaji: 'a', es: 'Vocal "a" (Hiragana)' },

{ id: 's_i', reqLesson: 'u1', jp: 'い', romaji: 'i', es: 'Vocal "i" (Hiragana)' },

{ id: 's_u', reqLesson: 'u1', jp: 'う', romaji: 'u', es: 'Vocal "u" (Hiragana)' },

{ id: 's_e', reqLesson: 'u1', jp: 'え', romaji: 'e', es: 'Vocal "e" (Hiragana)' },

{ id: 's_o', reqLesson: 'u1', jp: 'お', romaji: 'o', es: 'Vocal "o" (Hiragana)' },

{ id: 's_ai', reqLesson: 'u1', jp: 'あい', romaji: 'ai', es: 'Amor (palabra con vocales)' },

{ id: 's_ra', reqLesson: 'u2', jp: 'ら', romaji: 'ra', es: 'Sílaba "ra" (r suave)' },

{ id: 's_ro', reqLesson: 'u2', jp: 'ろ', romaji: 'ro', es: 'Sílaba "ro" (r suave)' },

{ id: 's_iro', reqLesson: 'u2', jp: 'いろ', romaji: 'iro', es: 'Color' },

{ id: 's_kore', reqLesson: 'h3', jp: 'これ', romaji: 'kore', es: 'Esto' },

{ id: 's_sushi', reqLesson: 'h4', jp: 'すし', romaji: 'sushi', es: 'Sushi' },

{ id: 's_desu', reqLesson: 'h5', jp: 'です', romaji: 'desu', es: 'Es / Soy (cortés)' },

{ id: 's_taberu', reqLesson: 'h6', jp: 'たべる', romaji: 'taberu', es: 'Comer (forma diccionario)' },

{ id: 's_watashi', reqLesson: 'h7', jp: 'わたし', romaji: 'watashi', es: 'Yo' },

{ id: 's_takosu', reqLesson: 'k2', jp: 'タコス', romaji: 'takosu', es: 'Tacos (Katakana)' },

{ id: 's_ramen', reqLesson: 'k3', jp: 'ラーメン', romaji: 'rāmen', es: 'Ramen (Katakana)' },

{ id: 's_terebi', reqLesson: 'k4', jp: 'テレビ', romaji: 'terebi', es: 'Televisión (Katakana)' }

];



// Prune any legacy ungated cards from localStorage

state.srs = (state.srs || []).filter((c) => c && (c.userAdded || (c.reqLesson && c.jp !== 'カフェで本を読みます')));

baseScriptSrs.forEach((sc) => {

if (!state.srs.some((c) => c.id === sc.id)) {

state.srs.push({ ...sc, repetitions: 0, easeFactor: 2.5, interval: 1, nextDue: 0 });

}

});

state.srs.forEach((c) => {

if (typeof c.repetitions !== 'number') c.repetitions = 0;

if (typeof c.easeFactor !== 'number') c.easeFactor = 2.5;

if (typeof c.interval !== 'number') c.interval = 1;

});

if (typeof saveLocal === 'function') saveLocal(false);



function computeSm2(card, quality) {

const reps = card.repetitions || 0;

const ef = card.easeFactor || 2.5;

const prevInt = card.interval || 1;

let newReps = reps;

let newInt = prevInt;

let newEf = ef;

let delayMs = 86400000;



if (quality < 3) {

newReps = 0;

newInt = 1;

newEf = Math.max(1.3, ef - 0.2);

delayMs = 60000; // retry in 1 minute

return { repetitions: newReps, easeFactor: newEf, interval: newInt, delayMs, label: '1 min' };

}



if (quality === 3) {

newReps = reps + 1;

newInt = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(1, Math.round(prevInt * 1.2));

newEf = Math.max(1.3, ef - 0.15);

} else if (quality === 4) {

newReps = reps + 1;

newInt = reps === 0 ? 1 : reps === 1 ? 6 : Math.round(prevInt * ef);

newEf = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));

} else {

newReps = reps + 1;

newInt = reps === 0 ? 4 : reps === 1 ? 6 : Math.round(prevInt * ef * 1.3);

newEf = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));

}

delayMs = newInt * 86400000;

return { repetitions: newReps, easeFactor: Number(newEf.toFixed(2)), interval: newInt, delayMs, label: `${newInt}d` };

}



window.revealSRS = function (jp) {

srsRevealed = true;

renderSRS();

try { speakJP(jp); } catch (_) {}

};



window.rateSRS = function (id, quality) {


const c = state.srs.find((x) => x.id === id);

if (c) {

const next = computeSm2(c, quality);

c.repetitions = next.repetitions;

c.easeFactor = next.easeFactor;

c.interval = next.interval;

c.nextDue = Date.now() + next.delayMs;

}

srsRevealed = false;

saveLocal(true);

renderSRS();

renderRoadmapStats();

};

window.rateSRS = function (id, quality) {
  const c = state.srs.find((x) => x.id === id);
  if (c) {
    const next = computeSm2(c, quality);
    c.repetitions = next.repetitions;
    c.easeFactor = next.easeFactor;
    c.interval = next.interval;
    c.nextDue = Date.now() + next.delayMs;
  }
  srsRevealed = false;
  saveLocal(true);
  renderSRS();
  renderRoadmapStats();
};

window.addToSRS = function (jp, romaji, es, btnEl = null) {
  if (!state.srs.some((c) => c.jp === jp)) {
    state.srs.push({
      id: 'c' + Date.now(),
      jp, romaji, es,
      userAdded: true,
      repetitions: 0,
      easeFactor: 2.5,
      interval: 1,
      nextDue: 0
    });
    saveLocal(true);
    renderSRS();
    updateSrsBadges();
  }
  if (btnEl) {
    btnEl.textContent = '✓ En SRS';
    btnEl.classList.remove('green');
    btnEl.classList.add('saved');
    btnEl.disabled = true;
  }
};




/* =========================================================

8. TAB 2 STORIES (1 UNLOCKED SAMPLE + 4 GATED) & DIALOGUES

========================================================= */

const mes1Stories = [

{

id: 'm1_st0', reqLesson: null, title: '🌱 Muestra Gratis • Primeros Sonidos',

level: 'Desbloqueada desde el Día 1 • Vista previa con audio',

lines: [

{ jp: 'あい', romaji: 'ai', es: 'Amor (solo vocales あ + い).', en: 'Love (vowels a + i).' },

{ jp: 'いえ', romaji: 'ie', es: 'Casa (solo vocales い + え).', en: 'House (vowels i + e).' },

{ jp: 'あお', romaji: 'ao', es: 'Azul (solo vocales あ + お).', en: 'Blue (vowels a + o).' },

{ jp: 'いろ', romaji: 'iro', es: 'Color (い + ろ de la Lección H2).', en: 'Color.' }

]

},

{

id: 'm1_st1', reqLesson: 'm1_g7', title: '🏫 Mes 1 • En clase (i+1)',

level: 'Mes 1 • i+1 (casi todo conocido + 1 nueva: どうぞ = adelante)',

lines: [

{ jp: 'こんにちは。わたし は カルロス です。', romaji: 'Konnichiwa. Watashi wa Karurosu desu.', es: 'Hola. Yo soy Carlos.', en: 'Hello. I am Carlos.' },

{ jp: 'わたし は メキシコじん です。がくせい です。', romaji: 'Watashi wa Mekishikojin desu. Gakusei desu.', es: 'Soy mexicano. Soy estudiante.', en: 'I am Mexican. I am a student.' },

{ jp: 'わたし は すし が すき です。ラーメン も すき です。', romaji: 'Watashi wa sushi ga suki desu. Rāmen mo suki desu.', es: 'Me gusta el sushi. También me gusta el ramen.', en: 'I like sushi. I like ramen too.' },

{ jp: 'これ は わたし の ほん です。どうぞ。', romaji: 'Kore wa watashi no hon desu. Dōzo.', es: 'Este es mi libro. Adelante (nueva: どうぞ = adelante).', en: 'This is my book. Here you go.' }

]

},

{

id: 'm1_st2', reqLesson: 'm1_g8', title: '☕ Mes 1 • En el Café (i+1)',

level: 'Mes 1 • i+1 (1 palabra nueva: いくら = ¿cuánto cuesta?)',

lines: [

{ jp: 'すみません、この コーヒー は いくら です か。', romaji: 'Sumimasen, kono kōhī wa ikura desu ka.', es: 'Disculpe, ¿cuánto cuesta este café? (nueva: いくら = cuánto).', en: 'How much is this coffee?' },

{ jp: 'それ は ひゃくえん です。', romaji: 'Sore wa hyakuen desu.', es: 'Ese cuesta 100 yenes.', en: 'That is 100 yen.' },

{ jp: 'わたし は コーヒー を ふたつ ください。', romaji: 'Watashi wa kōhī o futatsu kudasai.', es: 'Deme dos cafés por favor.', en: 'Two coffees please.' },

{ jp: 'カフェ に ともだち が います。カフェ で コーヒー を のみます。', romaji: 'Kafe ni tomodachi ga imasu. Kafe de kōhī o nomimasu.', es: 'Mi amigo está en el café. Tomo café en el café.', en: 'My friend is at the cafe. I drink coffee at the cafe.' }

]

}

];



stories.length = 0;

mes1Stories.forEach((s) => stories.push(s));

activeStoryId = stories[0].id;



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

id: 'dlg_m2', reqLesson: 'm2_g10', title: '💬 Diálogo Mes 2 • En la Escuela (Rutina y Pasado)',

lines: [

{ spk: 'A', jp: 'きのう どこ に いきました か。', es: '¿A dónde fuiste ayer?' },

{ spk: 'B', jp: 'ともだち と カフェ に いきました。', es: 'Fui a la cafetería con un amigo.' },

{ spk: 'A', jp: 'まいにち なんじ に べんきょうします か。', es: '¿A qué hora estudias todos los días?' },

{ spk: 'B', jp: 'くじ から よじ まで がっこう で べんきょうします。', es: 'Estudio en la escuela de 9 a 4.' }

]

}

];



function renderMonthlyDialogues() {

const tabR = document.getElementById('tab-reading');

if (!tabR) return;

let card = document.getElementById('monthlyDialoguesCard');

if (!card) {

card = document.createElement('div');

card.id = 'monthlyDialoguesCard';

card.className = 'card';

tabR.appendChild(card);

}

card.innerHTML = `

<span class="tag tag-amber">Diálogos Simples (1 por Mes • Solo Material Enseñado)</span>

<h3 style="margin:6px 0 10px;">Conversaciones Cortas con Audio</h3>

${monthlyDialogues.map((d) => {

if (!hasDone(d.reqLesson)) {

const reqL = lessons.find((l) => l.id === d.reqLesson);

return `<div class="card-alt" style="margin-bottom:10px;">🔒 <strong>${d.title}</strong> — Completa <strong>${reqL ? reqL.title : d.reqLesson}</strong> para desbloquear.</div>`;

}

return `

<div class="card-alt" style="margin-bottom:10px;">

<div style="font-weight:700;color:var(--teal);margin-bottom:6px;">${d.title}</div>

${d.lines.map((ln) => `

<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid rgba(0,0,0,0.06);">

<div>

<span style="font-weight:700;color:var(--teal);">${ln.spk}:</span>

<span class="jp" style="font-weight:700;">${ln.jp}</span>

<div style="font-size:0.82rem;color:var(--muted);">${ln.es}</div>

</div>

<button class="pill-btn" onclick="speakJP('${ln.jp}')">🔊</button>

</div>`).join('')}

</div>`;

}).join('')}

`;

}



window.renderStory = function () {

const sel = document.getElementById('storySelector');

const cont = document.getElementById('storyContainer');

if (!sel || !cont) return;

sel.innerHTML = stories.map((s) => `

<button class="pill-btn ${s.id === activeStoryId ? 'active' : ''}" onclick="activeStoryId='${s.id}'; renderStory();">

${hasDone(s.reqLesson) ? '' : '🔒 '}${s.title}

</button>`).join('');

const st = stories.find((s) => s.id === activeStoryId) || stories[0];

if (!st) return;

if (!hasDone(st.reqLesson)) {

const reqL = lessons.find((l) => l.id === st.reqLesson);

cont.innerHTML = `<div class="card-alt">🔒 Completa primero <strong>${reqL ? reqL.title : st.reqLesson}</strong> en la Pestaña 1 para desbloquear esta historia.</div>`;

} else {

cont.innerHTML = `<div style="font-size:0.82rem;color:var(--teal);font-weight:700;margin-bottom:8px;">${st.level}</div>` +

st.lines.map((line) => `

<div class="card-alt" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">

<div class="blind-text ${blindMode ? 'hidden-text' : ''}" style="flex:1;" onclick="this.classList.remove('hidden-text')">

<div class="jp" style="font-size:1.1rem;font-weight:700;">${line.jp}</div>

<div class="romaji" style="font-size:0.84rem;color:var(--muted);">${line.romaji}</div>

<div style="font-size:0.88rem;margin-top:4px;">${state.lang === 'es' ? line.es : line.en}</div>

</div>

<button class="pill-btn" onclick="speakJP('${line.jp}')">🔊</button>

</div>`).join('');

}

renderMonthlyDialogues();

};



/* =========================================================

9. ETAPA 3 MULTI-EXERCISE MINI-QUEUE + LESSON RESET (P0-1, P0-3, P1-6)

========================================================= */

const romajiMap = {};

const furiganaMap = {};

lessons.forEach((l) => l.chunks.forEach((c) => {

romajiMap[c.jp] = c.romaji;

if (c.furigana) furiganaMap[c.jp] = c.furigana;

}));



function renderRuby(jp) {

const f = furiganaMap[jp];

const mastered = (state.blockMastery[jp] || 0) >= 3;

if (f && !mastered) return `<ruby>${jp}<rt style="font-size:0.65rem;color:var(--teal);">${f}</rt></ruby>`;

return jp;

}



const month1Drills = {

u0: [

{ promptES: '1/3 ¿Cuál escritura se usa para palabras extranjeras (como "tacos")?', answer: ['Katakana'], distractors: ['Hiragana', 'Kanji'], hintES: 'Recuerda: Hiragana = sonidos nativos, Katakana = extranjeras, Kanji = significado.' },

{ promptES: '2/3 ¿Cuántas vocales tiene el japonés (iguales al español)?', answer: ['5 vocales (a, i, u, e, o)'], distractors: ['3 vocales', '10 vocales'], hintES: 'El japonés tiene exactamente 5 vocales puras, iguales al español mexicano.' },

{ promptES: '3/3 Orden japonés (preview): elige el orden correcto (Sujeto-Objeto-Verbo):', answer: ['Yo + tacos + como'], distractors: ['Yo + como + tacos', 'Como + yo + tacos'], hintES: 'En japonés el verbo SIEMPRE va al final (SOV).' }

],

u1: [

{ promptES: 'Escribe "ai" (amor):', answer: ['あ','い'], distractors: ['う','え','お'], hintES: 'Recuerda: あ = a, い = i.' },

{ promptES: 'Escribe "ie" (casa):', answer: ['い','え'], distractors: ['あ','う','お'], hintES: 'Recuerda: い = i, え = e.' },

{ promptES: 'Escribe "ue" (arriba):', answer: ['う','え'], distractors: ['あ','い','お'], hintES: 'Recuerda: う = u, え = e.' },

{ promptES: 'Escribe "ao" (azul):', answer: ['あ','お'], distractors: ['い','う','え'], hintES: 'Recuerda: あ = a, お = o.' },

{ promptES: 'Escribe "au" (encontrarse):', answer: ['あ','う'], distractors: ['い','え','お'], hintES: 'Recuerda: あ = a, う = u.' },

{ promptES: 'Escribe "oi" (oye / sobrino):', answer: ['お','い'], distractors: ['あ','う','え'], hintES: 'Recuerda: お = o, い = i.' }

],

u2: [

{ promptES: 'Escribe "iro" (color):', answer: ['い','ろ'], distractors: ['ら','る','あ'] },

{ promptES: 'Escribe "aru" (haber / existir):', answer: ['あ','る'], distractors: ['ら','れ','ろ'] },

{ promptES: 'Escribe "ura" (parte trasera):', answer: ['う','ら'], distractors: ['り','る','ろ'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['る'], distractors: ['ら','り','れ','ろ'] }

],

h3: [

{ promptES: 'Escribe "kore" (esto):', answer: ['こ','れ'], distractors: ['か','き','ろ'] },

{ promptES: 'Escribe "kao" (cara):', answer: ['か','お'], distractors: ['き','く','け'] },

{ promptES: 'Escribe "ike" (estanque):', answer: ['い','け'], distractors: ['か','く','こ'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['ぎ'], distractors: ['が','ぐ','げ','ご'] }

],

h4: [

{ promptES: 'Escribe "sushi" (すし):', answer: ['す','し'], distractors: ['さ','せ','そ'] },

{ promptES: 'Escribe "kasa" (paraguas):', answer: ['か','さ'], distractors: ['し','す','せ'] },

{ promptES: 'Escribe "kaze" (viento):', answer: ['か','ぜ'], distractors: ['ざ','じ','ず'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['ぞ'], distractors: ['ざ','じ','ず','ぜ'] }

],

h5: [

{ promptES: 'Escribe "desu" (es / soy):', answer: ['で','す'], distractors: ['て','た','と'] },

{ promptES: 'Escribe "chizu" (mapa):', answer: ['ち','ず'], distractors: ['た','つ','て'] },

{ promptES: 'Escribe "soto" (afuera):', answer: ['そ','と'], distractors: ['た','て','ど'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['つ'], distractors: ['た','ち','て','と'] }

],

h6: [

{ promptES: 'Escribe "taberu" (comer):', answer: ['た','べ','る'], distractors: ['は','に','の'] },

{ promptES: 'Escribe "hana" (flor):', answer: ['は','な'], distractors: ['ひ','ぬ','ね'] },

{ promptES: 'Escribe "neko" (gato):', answer: ['ね','こ'], distractors: ['な','ぬ','の'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['ぴ'], distractors: ['ぱ','ぷ','ぺ','ぽ'] }

],

h7: [

{ promptES: 'Escribe "watashi" (yo):', answer: ['わ','た','し'], distractors: ['ま','も','ん'] },

{ promptES: 'Escribe "yama" (montaña):', answer: ['や','ま'], distractors: ['ゆ','よ','み'] },

{ promptES: 'Escribe "hon" (libro):', answer: ['ほ','ん'], distractors: ['わ','を','も'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['ん'], distractors: ['わ','を','ま','も'] }

],

k1: [

{ promptES: 'Escribe "aisu" (helado / frío):', answer: ['ア','イ','ス'], distractors: ['カ','コ','シ'] },

{ promptES: 'Escribe "kokoa" (cocoa):', answer: ['コ','コ','ア'], distractors: ['カ','ク','ケ'] },

{ promptES: 'Escribe "kisu" (beso):', answer: ['キ','ス'], distractors: ['シ','セ','ソ'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['シ'], distractors: ['サ','ス','セ','ソ'] }

],

k2: [

{ promptES: 'Escribe "takosu" (tacos):', answer: ['タ','コ','ス'], distractors: ['テ','ト','ホ'] },

{ promptES: 'Escribe "kafe" (cafetería):', answer: ['カ','フェ'], distractors: ['ハ','ヒ','フ'] },

{ promptES: 'Escribe "kōhī" (café):', answer: ['コ','ー','ヒ','ー'], distractors: ['ハ','ヘ','ホ'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['ツ'], distractors: ['タ','チ','テ','ト'] }

],

k3: [

{ promptES: 'Escribe "rāmen" (ramen):', answer: ['ラ','ー','メ','ン'], distractors: ['マ','レ','ロ'] },

{ promptES: 'Escribe "kamera" (cámara):', answer: ['カ','メ','ラ'], distractors: ['マ','ミ','ム'] },

{ promptES: 'Escribe "memo" (nota):', answer: ['メ','モ'], distractors: ['マ','ミ','ム'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['ン'], distractors: ['ワ','ヲ','ラ','ロ'] }

],

k4: [

{ promptES: 'Escribe "terebi" (televisión):', answer: ['テ','レ','ビ'], distractors: ['ピ','ペ','デ'] },

{ promptES: 'Escribe "pan" (pan):', answer: ['パ','ン'], distractors: ['バ','ビ','ブ'] },

{ promptES: 'Escribe "basu" (autobús):', answer: ['バ','ス'], distractors: ['パ','ダ','ザ'] },

{ audioOnly: true, promptES: 'Escucha y toca la sílaba correcta (sin romaji):', answer: ['ポ'], distractors: ['パ','ピ','プ','ペ'] }

],

u3: [

{ promptES: 'Selecciona en orden: "Tacos" + "Smartphone"', answer: ['タコス','スマホ'], distractors: ['テレビ'] },

{ promptES: 'Selecciona en orden: "Televisión" + "Tacos"', answer: ['テレビ','タコス'], distractors: ['スマホ'] },

{ promptES: 'Selecciona en orden: "Smartphone" + "Televisión"', answer: ['スマホ','テレビ'], distractors: ['タコス'] }

],

m1_g1: [

{ promptES: 'Arma: "Yo soy estudiante"', answer: ['わたし','は','がくせい','です'], distractors: ['せんせい'] },

{ promptES: 'Arma: "Esto es café"', answer: ['これ','は','コーヒー','です'], distractors: ['がくせい'] },

{ promptES: 'Arma: "Esto es ramen"', answer: ['これ','は','ラーメン','です'], distractors: ['わたし'] }

],

m1_g2: [

{ promptES: 'Arma: "Yo no soy profesor" (deletreando じゃありません):', answer: ['わたし','は','せんせい','じゃ','あ','り','ま','せ','ん'], distractors: ['です'] },

{ promptES: 'Arma: "Yo no soy estudiante":', answer: ['わたし','は','がくせい','じゃ','あ','り','ま','せ','ん'], distractors: ['です'] },

{ promptES: 'Arma: "Esto no es café":', answer: ['これ','は','コーヒー','じゃ','あ','り','ま','せ','ん'], distractors: ['です'] }

],

u4: [

{ promptES: 'Arma (verbo al final): "Yo como tacos"', answer: ['わたし','は','タコス','を','たべます'], distractors: ['です'] },

{ promptES: 'Arma: "Yo como ramen"', answer: ['わたし','は','ラーメン','を','たべます'], distractors: ['です'] },

{ promptES: 'Arma: "Yo como sushi"', answer: ['わたし','は','すし','を','たべます'], distractors: ['です'] }

],

u5: [

{ promptES: 'Acción en un lugar (に vs で): "Yo tomo café en la cafetería"', answer: ['わたし','は','カフェ','で','コーヒー','を','のみます'], distractors: ['に'] },

{ promptES: 'Cambia la acción: "Yo como tacos en la cafetería"', answer: ['わたし','は','カフェ','で','タコス','を','たべます'], distractors: ['に'] },

{ promptES: 'Cambia el lugar: "Yo como ramen en casa"', answer: ['わたし','は','いえ','で','ラーメン','を','たべます'], distractors: ['に'] }

],

u6: [

{ promptES: 'Arma: "Este ramen no es caro"', answer: ['この','ラーメン','は','たかくない'], distractors: ['たかい','これ'] },

{ promptES: 'Arma: "Este café es caro"', answer: ['この','コーヒー','は','たかい'], distractors: ['たかくない','これ'] },

{ promptES: 'Contraste これ vs この: "Esto no es caro"', answer: ['これ','は','たかくない'], distractors: ['この','たかい'] }

],

u7: [

{ promptES: 'Pide: "Yo quiero dos cafés, por favor"', answer: ['わたし','は','コーヒー','を','ふたつ','ください'], distractors: ['ひとつ'] },

{ promptES: 'Cambia cantidad: "Yo quiero un ramen, por favor"', answer: ['わたし','は','ラーメン','を','ひとつ','ください'], distractors: ['ふたつ'] },

{ promptES: 'Cambia comida: "Yo quiero dos tacos, por favor"', answer: ['わたし','は','タコス','を','ふたつ','ください'], distractors: ['ひとつ'] }

],

u8: [

{ promptES: 'Omite "yo": "Mañana voy a Tokio"', answer: ['あした','とうきょう','に','いきます'], distractors: ['で','を'] },

{ promptES: 'Cambia destino: "Mañana voy a la cafetería"', answer: ['あした','カフェ','に','いきます'], distractors: ['で','を'] },

{ promptES: 'Contraste に vs で: "En Tokio como ramen"', answer: ['とうきょう','で','ラーメン','を','たべます'], distractors: ['に'] }

],

m1_g3: [

{ promptES: 'Pregunta: "¿Esto cuesta 100 yenes?"', answer: ['これ','は','ひゃくえん','です','か'], distractors: ['この'] },

{ promptES: 'Pregunta: "¿Esto es café?"', answer: ['これ','は','コーヒー','です','か'], distractors: ['この'] },

{ promptES: 'Pregunta: "¿Mañana vas a Tokio?"', answer: ['あした','とうきょう','に','いきます','か'], distractors: ['で'] }

],

m1_g4: [

{ promptES: 'Arma: "Esto es mi libro"', answer: ['これ','は','わたし','の','ほん','です'], distractors: ['を','か'] },

{ promptES: 'Cambia objeto: "Esto es mi smartphone"', answer: ['これ','は','わたし','の','スマホ','です'], distractors: ['を'] },

{ promptES: 'Cambia dueño: "Esto es el libro del profesor"', answer: ['これ','は','せんせい','の','ほん','です'], distractors: ['を'] }

],

m1_g5: [

{ promptES: 'Arma: "Aquello es la estación"', answer: ['あれ','は','えき','です'], distractors: ['これ','それ'] },

{ promptES: 'Cambia distancia: "Eso es mi libro"', answer: ['それ','は','わたし','の','ほん','です'], distractors: ['これ','あれ'] },

{ promptES: 'Cambia distancia: "Esto es mi café"', answer: ['これ','は','わたし','の','コーヒー','です'], distractors: ['それ','あれ'] }

],

m1_g6: [

{ promptES: 'Arma: "Yo también soy mexicano"', answer: ['わたし','も','メキシコじん','です'], distractors: ['は','を'] },

{ promptES: 'Cambia profesión: "Yo también soy estudiante"', answer: ['わたし','も','がくせい','です'], distractors: ['は'] },

{ promptES: 'も reemplaza を: "También como ramen"', answer: ['ラーメン','も','たべます'], distractors: ['を','は'] }

],

m1_g7: [

{ promptES: 'Arma: "Me gusta el sushi"', answer: ['わたし','は','すし','が','すき です'], distractors: ['を','も'] },

{ promptES: 'Cambia comida: "Me gusta el café"', answer: ['わたし','は','コーヒー','が','すき です'], distractors: ['を'] },

{ promptES: 'Combina con も: "También me gusta el ramen"', answer: ['わたし','は','ラーメン','も','すき です'], distractors: ['を'] }

],

m1_g8: [

{ promptES: 'Seres vivos (います): "Hay niños en el parque"', answer: ['こうえん','に','こども','が','います'], distractors: ['あります','で'] },

{ promptES: 'Objetos/lugares (あります): "Hay una cafetería en la estación"', answer: ['えき','に','カフェ','が','あります'], distractors: ['います','で'] },

{ promptES: 'Seres vivos (います): "Hay un profesor en la cafetería"', answer: ['カフェ','に','せんせい','が','います'], distractors: ['あります','で'] }

],

kj1: [

{ promptES: '1/3 Reconoce el kanji de "uno":', answer: ['一'], distractors: ['二','三'] },

{ promptES: '2/3 Elige la lectura correcta de 一:', answer: ['いち'], distractors: ['に','さん'] },

{ promptES: '3/3 Forma "una cosa" (ひとつ):', answer: ['一','つ'], distractors: ['二','えん'] }

],

kj2: [

{ promptES: '1/3 Reconoce el kanji de "dos":', answer: ['二'], distractors: ['一','三'] },

{ promptES: '2/3 Elige la lectura correcta de 二:', answer: ['に'], distractors: ['いち','さん'] },

{ promptES: '3/3 Forma "dos cosas" (ふたつ):', answer: ['二','つ'], distractors: ['一','三'] }

],

kj3: [

{ promptES: '1/3 Reconoce el kanji de "tres":', answer: ['三'], distractors: ['一','二'] },

{ promptES: '2/3 Elige la lectura correcta de 三:', answer: ['さん'], distractors: ['いち','に'] },

{ promptES: '3/3 Forma "tres cosas" (みっつ):', answer: ['三','つ'], distractors: ['一','二'] }

],

kj4: [

{ promptES: '1/3 Reconoce el kanji de "cien":', answer: ['百'], distractors: ['一','三'] },

{ promptES: '2/3 Elige la lectura correcta de 百:', answer: ['ひゃく'], distractors: ['いち','えん'] },

{ promptES: '3/3 Forma "100 yenes" (ひゃくえん):', answer: ['百','えん'], distractors: ['一','つ'] }

],

kj5: [

{ promptES: '1/3 Reconoce el kanji de "yen":', answer: ['円'], distractors: ['百','二'] },

{ promptES: '2/3 Elige la lectura correcta de 円:', answer: ['えん'], distractors: ['ひゃく','ほん'] },

{ promptES: '3/3 Forma "100 yenes" en kanji (百円):', answer: ['百','円'], distractors: ['一','二'] }

],

kj6: [

{ promptES: '1/3 Reconoce el kanji de "libro":', answer: ['本'], distractors: ['円','一'] },

{ promptES: '2/3 Elige la lectura correcta de 本:', answer: ['ほん'], distractors: ['えん','に'] },

{ promptES: '3/3 Forma "mi libro" (わたし の 本):', answer: ['わたし','の','本'], distractors: ['円','を'] }

],

kj7: [

{ promptES: '1/3 Reconoce el kanji de "sol / día":', answer: ['日'], distractors: ['本','円'] },

{ promptES: '2/3 Elige la lectura de 日 en 日本:', answer: ['に'], distractors: ['ほん','ひと'] },

{ promptES: '3/3 Forma "Japón" (日本):', answer: ['日','本'], distractors: ['円','一'] }

],

kj8: [

{ promptES: '1/3 Reconoce el kanji de "persona":', answer: ['人'], distractors: ['日','本'] },

{ promptES: '2/3 Elige la lectura correcta de 人:', answer: ['ひと'], distractors: ['ほん','に'] },

{ promptES: '3/3 Forma "mexicano/a" (メキシコ人):', answer: ['メキシコ','人'], distractors: ['日','本'] }

]

};



window._drillLessonId = null;

window._drillIdx = 0;



// P0-3 FIX: Reset ALL drill & SOV feedback state every time a lesson opens

window.selectLesson = function (id) {

activeLessonId = id;

puzzleSelected = [];

window._drillLessonId = id;

window._drillIdx = 0;

window._sovPicked = [];

window._sovFeedback = null;

renderLessonList();

renderLessonWorkspace();

mountSovBuilder();

};



function getLessonQueue(l) {

if (month1Drills[l.id]) return month1Drills[l.id];

return [{ promptES: l.puzzlePromptES, promptEN: l.puzzlePromptEN, answer: l.puzzleAnswer, distractors: l.puzzleDistractors }];

}



window.renderLessonWorkspace = function () {

const l = lessons.find((x) => x.id === activeLessonId) || lessons[0];

if (window._drillLessonId !== l.id) {

window._drillLessonId = l.id;

window._drillIdx = 0;

puzzleSelected = [];

}

const queue = getLessonQueue(l);

const step = queue[Math.min(window._drillIdx, queue.length - 1)];

const isES = state.lang === 'es';

const allTiles = [...new Set([...step.answer, ...step.distractors])].sort();

const s1 = (l.stage1Label || 'Etapa 1 • Concepto').replace(/\s*\(60s\)/gi, '');

const s2 = l.stage2Label || 'Etapa 2 • Escucha y Repite';

const s3 = `${l.stage3Label || 'Etapa 3 • Práctica'} • Ejercicio ${window._drillIdx + 1}/${queue.length}`;

const tapHint = 'Toca cada bloque arriba para escuchar y repetir.';

const zoneHint = step.audioOnly ? 'Escucha el audio y toca la sílaba correcta...' : (l.isScript ? 'Toca las opciones de abajo...' : 'Toca los bloques de abajo para armar la oración...');



const isIntroLesson = l.id === 'u0' || l.id === 'u1';

const isKanjiDrill = l.id.startsWith('kj') || l.id.startsWith('m2_kj');

const showRomajiNow = isIntroLesson ? window._introRomajiOn : false;



// P1-6 FIX: Hide furigana & romaji on Kanji Etapa 3 drill options so answers are never given away

const renderTileLabel = (t) => {

if (isKanjiDrill) {

return `<span class="jp" style="display:block;">${t}</span>`;

}

const rom = romajiMap[t] || '';

const mastered = (state.blockMastery[t] || 0) >= 3;

const showRom = !step.audioOnly && showRomajiNow && rom && !mastered;

return `<span class="jp" style="display:block;">${renderRuby(t)}</span>${showRom ? `<span class="romaji" style="display:block;font-size:0.72rem;color:var(--muted);">${rom}</span>` : ''}`;

};



const romajiSwitchHtml = isIntroLesson ? `

<button class="pill-btn ${window._introRomajiOn ? 'active' : ''}" onclick="toggleIntroRomaji()" style="font-size:0.78rem;">

Romaji: ${window._introRomajiOn ? 'SÍ' : 'NO'}

</button>` : '';



const theoryHtml = getTheoryBlockHtml(l);



document.getElementById('lessonWorkspace').innerHTML = `

<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">

<span class="tag tag-teal">${s1}</span>

${romajiSwitchHtml}

</div>

<h2 style="margin:6px 0;">${l.title}</h2>

${theoryHtml}

<p style="margin-bottom:14px;">${isES ? l.ruleES : l.ruleEN}</p>



<span class="tag tag-amber">${s2}</span>

${!l.isScript ? colorLegendHtml : ''}

<div class="anatomy-row">

${l.chunks.map((c, idx) => `

<div class="chunk ${c.role}" onclick="inspectChunk('${l.id}', ${idx})">

<span class="jp jp-main">${renderRuby(c.jp)}</span>

${showRomajiNow ? `<span class="romaji">${c.romaji}</span>` : ''}

</div>

`).join('')}

</div>

<div id="chunkDetail" class="card-alt" style="font-size:0.88rem; margin-bottom:16px; color:var(--muted);">${tapHint}</div>



<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">

<span class="tag tag-green">${s3}</span>

${theoryHtml ? `<a href="#lessonTheoryBox" onclick="event.preventDefault(); document.getElementById('lessonTheoryBox')?.scrollIntoView({behavior:'smooth'});" style="font-size:0.8rem;color:var(--teal);font-weight:700;text-decoration:none;">Ver teoría ↑</a>` : ''}

</div>

<p style="font-weight:700; margin-top:6px;">${step.promptES}</p>



<div class="drop-zone" id="puzzleZone">

${puzzleSelected.length === 0 ? `<span style="color:var(--muted); font-size:0.86rem;">${zoneHint}</span>` :

puzzleSelected.map((t, i) => `<button class="tile" onclick="removeTile(${i})">${renderTileLabel(t)}</button>`).join('')}

</div>



<div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px;">

${allTiles.map((t) => `<button class="tile" onclick="addTile('${t}')">${renderTileLabel(t)}</button>`).join('')}

</div>



<div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button class="btn btn-green" onclick="checkPuzzle('${l.id}')">Comprobar Orden</button>
        <button class="btn btn-outline" onclick="puzzleSelected=[]; renderLessonWorkspace();">Limpiar</button>
        ${l.id !== 'u0' ? `<button class="btn btn-primary" onclick="speakJP('${step.answer.join('')}')">🔊 ${step.audioOnly ? 'Escuchar Sílaba' : 'Escuchar Frase'}</button>` : ''}
      </div>
      <div id="puzzleFeedback" style="margin-top:10px; font-weight:700;"></div>
    `;
  };

  // P0-1 FIX: Correct answer ALWAYS shows feedback, never crashes on audio, and advances 1/n -> n/n
  window.checkPuzzle = function (lessonId) {
    const l = lessons.find((x) => x.id === lessonId);
    if (!l) return;
    const queue = getLessonQueue(l);
    const step = queue[Math.min(window._drillIdx, queue.length - 1)];
    const ok = JSON.stringify(puzzleSelected) === JSON.stringify(step.answer);
    const fb = document.getElementById('puzzleFeedback');

    if (ok) {
      if (l.id !== 'u0') {
        try { speakJP(step.answer.join('')); } catch (_) {}
      }
      step.answer.forEach((t) => { state.blockMastery[t] = (state.blockMastery[t] || 0) + 1; });

      if (window._drillIdx < queue.length - 1) {
        if (fb) {
          fb.style.color = 'var(--green)';
          fb.textContent = `✅ ¡Correcto! (${window._drillIdx + 1}/${queue.length}) Siguiente ejercicio...`;
        }
        setTimeout(() => {
          window._drillIdx++;
          puzzleSelected = [];
          renderLessonWorkspace();
          const nextStep = queue[window._drillIdx];
          if (nextStep && nextStep.audioOnly) {
            try { speakJP(nextStep.answer.join('')); } catch (_) {}
          }
        }, 850);
      } else {
        if (!state.completedLessons.includes(lessonId)) state.completedLessons.push(lessonId);
        saveLocal(true);
        refreshAll();
        const fbAfter = document.getElementById('puzzleFeedback');
        if (fbAfter) {
          fbAfter.style.color = 'var(--green)';
          if (lessonId === 'u1') {
            fbAfter.innerHTML = `✅ ¡Correcto! (${queue.length}/${queue.length}) 🎉 ¡Lección H1 completada!<br><span style="font-weight:400;color:var(--text);">Dominaste las 5 vocales (あいうえお) y 6 palabras reales (あい・いえ・うえ・あお・あう・おい).<br>Siguiente paso: H2 te enseñará la "R" suave japonesa (らりるれろ).</span>`;
          } else {
            fbAfter.textContent = `✅ ¡Correcto! (${queue.length}/${queue.length}) 🎉 ¡Set completo! Dominaste esta lección.`;
          }
        }
      }
    } else if (fb) {
      fb.style.color = 'var(--coral)';
      fb.innerHTML = `❌ Casi. ${getWrongHint(l, step)}`;
    }
  };

  /* =========================================================
     10. GATED TAB 3 + STROKE-ORDER ANIMATION (P2-10)
  ========================================================= */
  const origRenderLeeches = window.renderLeeches;
  window.renderLeeches = function () {
    try { if (typeof origRenderLeeches === 'function') origRenderLeeches(); } catch (_) {}
  };

  const gatedDrawPool = [
    { char: 'あ', reqLesson: 'u1', romaji: 'a', hint: '3 trazos: horizontal, curva vertical, lazo final.', strokes: [[[85,95],[235,95]], [[160,55],[150,255]], [[195,140],[115,220],[230,235]]] },
    { char: 'い', reqLesson: 'u1', romaji: 'i', hint: '2 trazos: izquierdo más largo con gancho, derecho corto.', strokes: [[[105,85],[105,225],[135,200]], [[210,105],[225,205]]] },
    { char: 'う', reqLesson: 'u1', romaji: 'u', hint: '2 trazos: tilde arriba + curva derecha.', strokes: [[[140,65],[185,85]], [[110,135],[215,130],[150,255]]] },
    { char: 'え', reqLesson: 'u1', romaji: 'e', hint: '2 trazos: tilde arriba + trazo en Z.', strokes: [[[135,65],[185,80]], [[95,130],[215,125],[105,235],[230,235]]] },
    { char: 'お', reqLesson: 'u1', romaji: 'o', hint: '3 trazos: horizontal, lazo vertical, punto derecho.', strokes: [[[85,105],[195,105]], [[140,60],[140,235],[215,200]], [[225,95],[245,115]]] },
    { char: 'ら', reqLesson: 'u2', romaji: 'ra', hint: '2 trazos: tilde arriba + curva como un 5.', strokes: [[[135,65],[185,85]], [[115,115],[115,175],[215,180],[145,255]]] },
    { char: 'シ', reqLesson: 'k1', romaji: 'shi', hint: '3 trazos: dos gotas horizontales + trazo que SUBE.', strokes: [[[85,95],[125,115]], [[75,155],[115,175]], [[95,245],[235,115]]] },
    { char: 'ツ', reqLesson: 'k2', romaji: 'tsu', hint: '3 trazos: dos gotas verticales + trazo que BAJA.', strokes: [[[95,85],[115,130]], [[155,75],[175,120]], [[235,95],[125,245]]] },
    { char: '一', reqLesson: 'kj1', romaji: 'ichi • uno', hint: '1 trazo horizontal (izquierda → derecha).', strokes: [[[60,160],[260,160]]] },
    { char: '二', reqLesson: 'kj2', romaji: 'ni • dos', hint: '2 trazos horizontales.', strokes: [[[85,115],[235,115]], [[60,210],[260,210]]] },
    { char: '三', reqLesson: 'kj3', romaji: 'san • tres', hint: '3 trazos horizontales.', strokes: [[[85,85],[235,85]], [[100,155],[220,155]], [[60,230],[260,230]]] },
    { char: '百', reqLesson: 'kj4', romaji: 'hyaku • cien', hint: '6 trazos: arriba → abajo.' },
    { char: '円', reqLesson: 'kj5', romaji: 'en • yen', hint: '4 trazos: marco exterior primero.' },
    { char: '本', reqLesson: 'kj6', romaji: 'hon • libro', hint: '5 trazos: árbol + línea base.' },
    { char: '日', reqLesson: 'kj7', romaji: 'nichi • sol/día', hint: '4 trazos: marco y línea central.' },
    { char: '人', reqLesson: 'kj8', romaji: 'hito • persona', hint: '2 trazos: pierna izquierda, luego derecha.', strokes: [[[165,65],[85,255]], [[155,135],[240,255]]] }
  ];

  window.animateStrokeOrder = function () {
    const wrap = document.querySelector('.canvas-wrap');
    if (!wrap || !currentDrawChar) return;
    let guide = document.getElementById('strokeGuideCanvas');
    if (!guide) {
      guide = document.createElement('canvas');
      guide.id = 'strokeGuideCanvas';
      guide.width = 320;
      guide.height = 320;
      wrap.appendChild(guide);
    }
    const gctx = guide.getContext('2d');
    gctx.clearRect(0, 0, 320, 320);
    const strokes = currentDrawChar.strokes || [[[80,100],[240,100]], [[160,70],[160,250]]];
    let sIdx = 0;
    function drawNextStroke() {
      if (sIdx >= strokes.length) {
        setTimeout(() => gctx.clearRect(0, 0, 320, 320), 1200);
        return;
      }
      const pts = strokes[sIdx];
      gctx.strokeStyle = '#C44D34';
      gctx.lineWidth = 6;
      gctx.lineCap = 'round';
      gctx.beginPath();
      gctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) gctx.lineTo(pts[i][0], pts[i][1]);
      gctx.stroke();
      gctx.fillStyle = '#C44D34';
      gctx.font = 'bold 16px sans-serif';
      gctx.fillText(String(sIdx + 1), pts[0][0] - 10, pts[0][1] - 8);
      sIdx++;
      setTimeout(drawNextStroke, 550);
    }
    drawNextStroke();
  };

  function gateTab3Clinic() {
    const tabW = document.getElementById('tab-writing');
    if (!tabW) return;
    tabW.querySelectorAll('.card').forEach((card) => {
      if (card.querySelector('#drawCanvas')) {
        if (!card.querySelector('#btnAnimateStroke')) {
          const btnRow = card.querySelector('.btn-green')?.parentElement;
          if (btnRow) {
            const animBtn = document.createElement('button');
            animBtn.id = 'btnAnimateStroke';
            animBtn.className = 'btn btn-amber';
            animBtn.textContent = '▶ Ver trazos';
            animBtn.onclick = window.animateStrokeOrder;
            btnRow.insertBefore(animBtn, btnRow.firstChild);
          }
        }
        return;
      }
      const txt = card.textContent || '';
      let locked = false;
      let lockMsg = '';
      if (txt.includes('シ') && txt.includes('ツ')) {
        locked = !hasDone('k3');
        lockMsg = `<span class="tag tag-amber">Clínica Katakana (Bloqueada)</span><p style="margin-top:8px;">🔒 Completa <strong>K3. Katakana</strong> en la Pestaña 1 para desbloquear la clínica シ/ツ/ソ/ン.</p>`;
      } else if (txt.includes('箸') || txt.includes('Pitch') || txt.includes('Acento')) {
        locked = !hasDone('kj8');
        lockMsg = `<span class="tag tag-amber">Clínica de Acento (Bloqueada)</span><p style="margin-top:8px;">🔒 Completa <strong>KJ8. Kanji</strong> en la Pestaña 1 para desbloquear la clínica de acento tonal.</p>`;
      } else {
        return;
      }
      let lockBox = card.querySelector('.clinic-lock-box');
      if (locked) {
        Array.from(card.children).forEach((ch) => { if (!ch.classList.contains('clinic-lock-box')) ch.style.display = 'none'; });
        if (!lockBox) { lockBox = document.createElement('div'); lockBox.className = 'clinic-lock-box'; card.appendChild(lockBox); }
        lockBox.innerHTML = lockMsg;
        lockBox.style.display = '';
      } else {
        Array.from(card.children).forEach((ch) => { if (!ch.classList.contains('clinic-lock-box')) ch.style.display = ''; });
        if (lockBox) lockBox.style.display = 'none';
      }
    });
  }

  window.renderCharButtons = function () {
    const unlocked = gatedDrawPool.filter((c) => hasDone(c.reqLesson));
    const el = document.getElementById('charButtons');
    if (!el) return;
    if (!unlocked.length) {
      el.innerHTML = `<div class="card-alt" style="width:100%;font-size:0.86rem;">🔒 Completa la <strong>Lección H1 (Vocales Puras)</strong> para desbloquear tus primeros trazos.</div>`;
      const g = document.getElementById('ghostChar'); if (g) g.textContent = '🔒';
      const h = document.getElementById('drawHint'); if (h) h.textContent = 'Los trazos se desbloquean al completar cada lección.';
      gateTab3Clinic(); return;
    }
    if (!unlocked.some((u) => u.char === currentDrawChar?.char)) currentDrawChar = unlocked[0];
    el.innerHTML = unlocked.map((c) => `
      <button class="pill-btn jp ${c.char === currentDrawChar.char ? 'active' : ''}" onclick="selectGatedChar('${c.char}')">
        ${state.practicedChars.includes(c.char) ? '✓ ' : ''}${c.char}
      </button>`).join('');
    document.getElementById('ghostChar').textContent = currentDrawChar.char;
    document.getElementById('drawHint').textContent = `${currentDrawChar.char} (${currentDrawChar.romaji}): ${currentDrawChar.hint}`;
    gateTab3Clinic();
  };

  window.selectGatedChar = function (ch) {
    currentDrawChar = gatedDrawPool.find((c) => c.char === ch) || gatedDrawPool[0];
    if (typeof clearCanvas === 'function') clearCanvas();
    renderCharButtons();
  };

  /* =========================================================
     11. PART C.1 & C.2: THEMED VOCAB + GATED SOV BUILDER (P1-6)
  ========================================================= */
  const themedVocabSets = [
    { name: 'Colores', reqLesson: 'h7', words: [['あか','aka','rojo'],['あお','ao','azul'],['きいろ','kiiro','amarillo'],['みどり','midori','verde'],['しろ','shiro','blanco'],['くろ','kuro','negro']] },
    { name: 'Números (1–10)', reqLesson: 'h7', words: [['いち','ichi','1'],['に','ni','2'],['さん','san','3'],['よん','yon','4'],['ご','go','5'],['ろく','roku','6'],['なな','nana','7'],['はち','hachi','8'],['きゅう','kyū','9'],['じゅう','jū','10']] },
    { name: 'Familia', reqLesson: 'h7', words: [['ちち','chichi','papá (mío)'],['はは','haha','mamá (mía)'],['あに','ani','hermano mayor'],['あね','ane','hermana mayor'],['おとうと','otōto','hermano menor'],['いもうと','imōto','hermana menor']] },
    { name: 'Animales', reqLesson: 'h7', words: [['いぬ','inu','perro'],['ねこ','neko','gato'],['とり','tori','pájaro'],['さかな','sakana','pez'],['くま','kuma','oso']] },
    { name: 'Comida', reqLesson: 'k4', words: [['すし','sushi','sushi'],['ラーメン','rāmen','ramen'],['タコス','takosu','tacos'],['コーヒー','kōhī','café'],['パン','pan','pan'],['みず','mizu','agua']] },
    { name: 'Partes del cuerpo', reqLesson: 'h7', words: [['め','me','ojo'],['みみ','mimi','oreja'],['くち','kuchi','boca'],['て','te','mano'],['あし','ashi','pie / pierna'],['かお','kao','cara']] },
    { name: 'Días de la semana', reqLesson: 'm2_g9', words: [['げつようび','getsuyōbi','lunes'],['かようび','kayōbi','martes'],['すいようび','suiyōbi','miércoles'],['もくようび','mokuyōbi','jueves'],['きんようび','kinyōbi','viernes'],['どようび','doyōbi','sábado'],['にちようび','nichiyōbi','domingo']] }
  ];

  function mountThemedVocab() {
    const tabRoadmap = document.getElementById('tab-roadmap');
    if (!tabRoadmap) return;
    let card = document.getElementById('themedVocabCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'themedVocabCard';
      card.className = 'card';
      tabRoadmap.appendChild(card);
    }
    const prevIdx = parseInt(document.getElementById('themedVocabSelect')?.value || '0', 10);
    card.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
        <div>
          <span class="tag tag-teal">Aprende Como Niño • Vocabulario por Tema</span>
          <h3 style="margin-top:4px;">Vocabulario por Tema (con Audio)</h3>
        </div>
        <select id="themedVocabSelect">
          ${themedVocabSets.map((s, i) => `<option value="${i}" ${i === prevIdx ? 'selected' : ''}>${hasDone(s.reqLesson) ? '' : '🔒 '}${s.name} (${s.words.length})</option>`).join('')}
        </select>
      </div>
      <div id="themedVocabGrid"></div>
    `;
    const renderTheme = (idx) => {
      const set = themedVocabSets[idx] || themedVocabSets[0];
      const grid = document.getElementById('themedVocabGrid');
      if (!hasDone(set.reqLesson)) {
        const reqL = lessons.find((l) => l.id === set.reqLesson);
        grid.innerHTML = `<div class="card-alt">🔒 Completa <strong>${reqL ? reqL.title : set.reqLesson}</strong> para desbloquear el tema <strong>${set.name}</strong> (solo evaluamos kana ya enseñado).</div>`;
        return;
      }
      grid.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:8px;">` +
        set.words.map(([jp, rom, es]) => `
          <div class="card-alt" style="padding:10px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div><strong class="jp" style="font-size:1.05rem;">${jp}</strong><div style="font-size:0.84rem;font-weight:700;">${es}</div></div>
            <button class="pill-btn" onclick="speakJP('${jp}')">🔊</button>
          </div>`).join('') + `</div>`;
    };
    document.getElementById('themedVocabSelect').addEventListener('change', (e) => renderTheme(parseInt(e.target.value, 10)));
    renderTheme(Math.min(prevIdx, themedVocabSets.length - 1));
  }

  // P0-3 & P1-6 FIX: SOV builder ONLY unlocks after M1-1 is completed, never leaks into Lesson 1
  const sovBuilderBank = [
    { reqLesson: 'm1_g1', es: 'Esto es café (4 piezas)', pieces: [['これ','topic'], ['は','particle'], ['コーヒー','object'], ['です','verb']] },
    { reqLesson: 'u4', es: 'Como sushi (3 piezas)', pieces: [['すし','object'], ['を','particle'], ['たべます','verb']] },
    { reqLesson: 'u5', es: 'Tomo café (3 piezas)', pieces: [['コーヒー','object'], ['を','particle'], ['のみます','verb']] },
    { reqLesson: 'u8', es: 'Voy a Tokio (3 piezas)', pieces: [['とうきょう','place'], ['に','particle'], ['いきます','verb']] },
    { reqLesson: 'm2_g8', es: 'Despierto a las 7 (3 piezas)', pieces: [['しちじ','place'], ['に','particle'], ['おきます','verb']] },
    { reqLesson: 'm2_g6', es: 'Ayer comí ramen (4 piezas)', pieces: [['きのう','place'], ['ラーメン','object'], ['を','particle'], ['たべました','verb']] }
  ];
  window._sovIdx = 0;
  window._sovPicked = [];
  window._sovFeedback = null;

  window.pickSovPiece = function (txt) { window._sovPicked.push(txt); window._sovFeedback = null; mountSovBuilder(); };
  window.removeSovPiece = function (i) { window._sovPicked.splice(i, 1); window._sovFeedback = null; mountSovBuilder(); };
  window.nextSovBuilder = function () { window._sovIdx++; window._sovPicked = []; window._sovFeedback = null; mountSovBuilder(); };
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
    const tabRoadmap = document.getElementById('tab-roadmap');
    if (!tabRoadmap) return;
    let card = document.getElementById('sovBuilderCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'sovBuilderCard';
      card.className = 'card';
      tabRoadmap.appendChild(card);
    }
    const unlocked = sovBuilderBank.filter((b) => hasDone(b.reqLesson));
    if (!unlocked.length) {
      card.innerHTML = `<span class="tag tag-green">Aprende Como Niño • Arma y Separa la Oración (SOV)</span><div class="card-alt" style="margin-top:8px;">🔒 Completa <strong>M1-1 (A は B です)</strong> para desbloquear el constructor de oraciones por colores (solo usamos palabras ya enseñadas).</div>`;
      return;
    }
    const item = unlocked[window._sovIdx % unlocked.length];
    const roleOf = Object.fromEntries(item.pieces);
    const shuffled = [...item.pieces].sort((a, b) => a[0].localeCompare(b[0]));

    card.innerHTML = `
      <span class="tag tag-green">Aprende Como Niño • Arma y Separa la Oración (SOV)</span>
      <h3 style="margin:6px 0 4px;">Arma la oración con colores</h3>
      ${colorLegendHtml}
      <div style="font-weight:700;margin-bottom:8px;">Meta: "${item.es}"</div>
      <div class="drop-zone" style="margin-bottom:10px;">
        ${window._sovPicked.length === 0 ? '<span style="color:var(--muted);font-size:0.84rem;">Toca las piezas de colores en orden SOV...</span>' :
          window._sovPicked.map((t, i) => `<button class="sp-chip sp-${roleOf[t] || 'topic'}" style="cursor:pointer;" onclick="removeSovPiece(${i})">${t}</button>`).join('')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
        ${shuffled.map(([txt, role]) => `<button class="sp-chip sp-${role}" style="cursor:pointer;padding:6px 10px;" onclick="pickSovPiece('${txt}')">${txt}</button>`).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-green" onclick="checkSovBuilder()">Comprobar</button>
        <button class="btn btn-outline" onclick="window._sovPicked=[]; window._sovFeedback=null; mountSovBuilder();">Limpiar</button>
        <button class="btn btn-primary" onclick="speakJP('${item.pieces.map((p) => p[0]).join('')}')">🔊 Escuchar</button>
        <button class="btn btn-outline" onclick="nextSovBuilder()">Siguiente →</button>
      </div>
      <div id="sovBuilderFb" style="margin-top:8px;font-weight:700;font-size:0.88rem;color:${window._sovFeedback ? (window._sovFeedback.ok ? 'var(--green)' : 'var(--coral)') : 'inherit'};">
        ${window._sovFeedback ? window._sovFeedback.msg : ''}
      </div>
    `;
  }

  /* =========================================================
     12. PROGRESS MATH (P0-4) + REAL SM-2 SRS UI (P0-5) + TU RUTA
  ========================================================= */
  function mountTab4SrsExplainer() {
    const tabSrs = document.getElementById('tab-srs');
    if (!tabSrs || document.getElementById('srsExplainerCard')) return;
    const box = document.createElement('div');
    box.id = 'srsExplainerCard';
    box.className = 'card-alt';
    box.style.marginBottom = '12px';
    box.style.fontSize = '0.86rem';
    box.innerHTML = `<strong>¿Qué es el SRS (SM-2)?</strong> Es un repaso espaciado que calcula el intervalo de cada tarjeta según qué tan bien la recordaste (Otra vez / Difícil / Bien / Fácil). Repasar con horario vence a releer tus apuntes. <strong>Tip:</strong> revisa primero las tarjetas pendientes hoy.`;
    tabSrs.insertBefore(box, tabSrs.firstChild);
  }

  function updateTuRutaStatus() {
    const tabR = document.getElementById('tab-roadmap');
    if (!tabR) return;
    let banner = document.getElementById('tuRutaStatusBanner');
    if (!banner) {
      const firstCard = tabR.querySelector('.card');
      if (!firstCard) return;
      banner = document.createElement('div');
      banner.id = 'tuRutaStatusBanner';
      banner.className = 'card-alt';
      banner.style.marginTop = '10px';
      banner.style.fontSize = '0.85rem';
      firstCard.appendChild(banner);
    }
    const nextLesson = lessons.find((l) => !state.completedLessons.includes(l.id));
    const inMonth2 = nextLesson && nextLesson.id.startsWith('m2_');
    const where = inMonth2 ? 'Mes 2 • Verbos + Pasado + Tiempo' : 'Mes 1 • Sonidos + Frases Básicas';
    const nextLabel = nextLesson ? nextLesson.title : '¡Completaste Mes 1 y Mes 2!';
    banner.innerHTML = `
      <div>📍 <strong>Tu Ruta — Estás aquí:</strong> ${where} &nbsp;•&nbsp; <strong>Siguiente:</strong> ${nextLabel}</div>
      <div style="margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
        <button class="pill-btn" onclick="runAudioTest('tab1AudioTestOut')">🔊 Probar audio</button>
        <span id="tab1AudioTestOut" style="font-size:0.78rem;color:var(--muted);"></span>
      </div>`;
  }

  window.updateSrsBadges = function () {
    const unlockedCount = state.srs.filter((c) => hasDoneForSrs(c)).length;
    const dTab = document.getElementById('desktopSrsTab');
    const mTab = document.getElementById('mobileSrsTab');
    if (dTab) dTab.textContent = `4. Repaso SRS & Voz (${unlockedCount})`;
    if (mTab) mTab.innerHTML = `<span class="ico">🔁</span>SRS (${unlockedCount})`;
  };

  // P0-4 FIX: Exact lesson percentage math (7/54 = 13%, 8/54 = 15%, 8/34 = 24%)
  window.getCourseProgress = function () {
    const totalLessons = lessons.length || 1;
    const doneLessons = state.completedLessons.filter((id) => lessons.some((l) => l.id === id)).length;
    const unlockedSrs = state.srs.filter((c) => hasDoneForSrs(c));
    const masteredSrs = unlockedSrs.filter((c) => (c.repetitions || 0) >= 2 && (c.interval || 1) >= 3).length;
    const pct = Math.round((doneLessons / totalLessons) * 100);
    return {
      pct,
      doneLessons,
      totalLessons,
      masteredSrs,
      totalSrs: unlockedSrs.length,
      srsPct: unlockedSrs.length ? Math.round((masteredSrs / unlockedSrs.length) * 100) : 0
    };
  };

  const origRenderRoadmap = window.renderRoadmapStats;
  window.renderRoadmapStats = function () {
    if (typeof origRenderRoadmap === 'function') origRenderRoadmap();
    const hours = state.totalMinutes / 60;
    const p = window.getCourseProgress();
    const lbl = document.getElementById('loggedHoursLabel');
    if (lbl) lbl.textContent = `${hours.toFixed(1)} h (${state.totalMinutes} min) • Meta N5: 250–350 h`;
    const badge = document.getElementById('overallProgressBadge');
    if (badge) badge.textContent = `Progreso general: ${p.pct}% (${p.doneLessons}/${p.totalLessons} lecciones • ${p.masteredSrs}/${p.totalSrs} SRS)`;
    const bar = document.getElementById('hoursProgressBar');
    if (bar) bar.style.width = `${p.pct}%`;
    updateTuRutaStatus();
    mountSovBuilder();
    mountThemedVocab();
    window.updateSrsBadges();
    renderTab4LowerSections();
  };

  window.renderSRS = function () {
    mountTab4SrsExplainer();
    const now = Date.now();
    const unlocked = state.srs.filter((c) => hasDoneForSrs(c));
    const due = unlocked.filter((c) => (c.nextDue || 0) <= now);
    const el = document.getElementById('srsContainer');
    if (el) {
      if (!unlocked.length) {
        el.innerHTML = `<div class="card-alt">🔒 Completa la <strong>Lección H1 (Vocales Puras)</strong> en la Pestaña 1 para desbloquear tus primeras 6 tarjetas SRS.</div>`;
      } else if (!due.length) {
        el.innerHTML = `<div class="card-alt">🎉 ¡Todo al día! Tienes ${unlocked.length} tarjetas desbloqueadas y ninguna pendiente hoy.</div>`;
      } else {
        const card = due[0];
        const p1 = computeSm2(card, 1).label;
        const p3 = computeSm2(card, 3).label;
        const p4 = computeSm2(card, 4).label;
        const p5 = computeSm2(card, 5).label;
        el.innerHTML = `<div class="card-alt" style="text-align:center;">
          <small style="color:var(--muted);">Pendientes hoy: ${due.length} • Desbloqueadas: ${unlocked.length} • Reps: ${card.repetitions || 0} • EF: ${(card.easeFactor || 2.5).toFixed(2)}</small>
          <div style="font-size:1.1rem; font-weight:700; margin:12px 0;">"${card.es}"</div>
          ${srsRevealed ? `
            <div class="jp" style="font-size:1.35rem; font-weight:700; color:var(--teal);">${card.jp}</div>
            <div class="romaji" style="color:var(--muted); margin-bottom:12px;">${card.romaji}</div>
            <div style="display:flex; justify-content:center; gap:6px; flex-wrap:wrap;">
              <button class="btn btn-coral" onclick="rateSRS('${card.id}', 1)">Otra vez (${p1})</button>
              <button class="btn btn-amber" onclick="rateSRS('${card.id}', 3)">Difícil (${p3})</button>
              <button class="btn btn-primary" onclick="rateSRS('${card.id}', 4)">Bien (${p4})</button>
              <button class="btn btn-green" onclick="rateSRS('${card.id}', 5)">Fácil (${p5})</button>
            </div>
          ` : `<button class="btn btn-primary" onclick="revealSRS('${card.jp}')">Mostrar Respuesta + Audio</button>`}
        </div>`;
      }
    }
    window.updateSrsBadges();
    renderTab4LowerSections();
  };

  const gatedShadowing = [
    { reqLesson: 'u1', jp: 'あい', romaji: 'ai', es: 'Amor' },
    { reqLesson: 'u1', jp: 'いえ', romaji: 'ie', es: 'Casa' },
    { reqLesson: 'u1', jp: 'うえ', romaji: 'ue', es: 'Arriba' },
    { reqLesson: 'u1', jp: 'あお', romaji: 'ao', es: 'Azul' },
    { reqLesson: 'm1_g1', jp: 'わたし は がくせい です。', romaji: 'Watashi wa gakusei desu.', es: 'Yo soy estudiante.' },
    { reqLesson: 'u4', jp: 'わたし は タコス を たべます。', romaji: 'Watashi wa takosu o tabemasu.', es: 'Yo como tacos.' }
  ];
  window._shadowIdx = 0;
  window.nextShadowingLine = function () { window._shadowIdx++; renderTab4LowerSections(); };

  window.renderTab4LowerSections = function () {
    const tabSrs = document.getElementById('tab-srs');
    if (!tabSrs) return;
    let wrap = document.getElementById('tab4LowerStudio');
    if (!wrap) { wrap = document.createElement('div'); wrap.id = 'tab4LowerStudio'; tabSrs.appendChild(wrap); }
    const p = window.getCourseProgress();
    const availShadow = gatedShadowing.filter((s) => hasDone(s.reqLesson));
    const s = availShadow.length ? availShadow[window._shadowIdx % availShadow.length] : null;

    wrap.innerHTML = `
      <div class="card">
        <span class="tag tag-teal">Estadísticas SRS</span>
        <div style="font-size:0.9rem; margin-top:4px;">
          <strong>${p.masteredSrs}</strong> dominadas de <strong>${p.totalSrs}</strong> desbloqueadas • Progreso lecciones: <strong>${p.pct}%</strong>
        </div>
        <div class="progress-track" style="margin-top:8px;"><div class="progress-fill" style="width:${p.srsPct}%;"></div></div>
      </div>
      <div class="grid-2">
        <div class="card">
          <span class="tag tag-teal">Shadowing • Escucha y Repite</span>
          <h3 style="margin:6px 0 8px;">Escucha y Repite</h3>
          ${s ? `
            <div class="card-alt"><div class="jp" style="font-size:1.2rem;font-weight:700;">${s.jp}</div><div class="romaji" style="font-size:0.84rem;color:var(--muted);">${s.romaji}</div><div style="font-size:0.88rem;margin-top:4px;">${s.es}</div></div>
            <div style="display:flex;gap:8px;margin-top:10px;"><button class="btn btn-primary" onclick="speakJP('${s.jp}', 0.8)">🔊 Escuchar</button><button class="btn btn-outline" onclick="nextShadowingLine()">Siguiente →</button></div>
          ` : `<div class="card-alt">🔒 Completa la Lección H1 para desbloquear Shadowing.</div>`}
        </div>
        <div class="card">
          <span class="tag tag-amber">Prueba de Voz • Tu turno</span>
          <h3 style="margin:6px 0 8px;">Tu turno</h3>
          <div class="card-alt" id="voiceTestStatus" style="font-size:0.88rem;margin-bottom:10px;">
            ${s ? `Listo para practicar: <strong class="jp">${s.jp}</strong>` : '🔒 Completa la Lección H1 para desbloquear.'}
          </div>
          ${s ? `<button class="btn btn-primary" onclick="speakJP('${s.jp}', 0.85)">🔊 Escuchar Modelo</button>` : ''}
        </div>
      </div>`;
  };

  /* =========================================================
     13. DEDUPLICATED WEEKLY VOCABULARY BROWSER (P1-6 & P2-10)
  ========================================================= */
  const allVocab = {
    'Semana 1 — Saludos y Personas': [
      ['わたし', 'watashi', 'yo', 'わたし は がくせい です。'],
      ['せんせい', 'sensei', 'profesor / maestro', 'わたし は せんせい です。'],
      ['がくせい', 'gakusei', 'estudiante', 'わたし は がくせい です。'],
      ['にほん', 'Nihon', 'Japón', 'これ は にほん の ほん です。'],
      ['メキシコ', 'Mekishiko', 'México', 'わたし は メキシコじん です。']
    ],
    'Semana 2 — Números y Objetos': [
      ['ひゃく', 'hyaku', 'cien', 'これ は ひゃくえん です。'],
      ['ほん', 'hon', 'libro', 'これ は ほん です。'],
      ['スマホ', 'sumaho', 'smartphone', 'これ は スマホ です。']
    ],
    'Semana 3 — Comida y Bebida': [
      ['コーヒー', 'kōhī', 'café', 'わたし は コーヒー を のみます。'],
      ['タコス', 'takosu', 'tacos', 'わたし は タコス を たべます。'],
      ['すし', 'sushi', 'sushi', 'わたし は すし を たべます。']
    ],
    'Semana 4 — Tiempo y Lugares': [
      ['あした', 'ashita', 'mañana', 'あした とうきょう に いきます。'],
      ['えき', 'eki', 'estación', 'あれ は えき です。'],
      ['こうえん', 'kōen', 'parque', 'こうえん に こども が います。']
    ]
  };

  function mergeVocabDeduplicated(vocabObj) {
    Object.entries(vocabObj || {}).forEach(([rawKey, list]) => {
      const m = rawKey.match(/Semana\s*(\d+)/i);
      if (m) {
        const prefix = `Semana ${m[1]}`;
        const existingKey = Object.keys(allVocab).find((k) => k.startsWith(prefix));
        if (existingKey && existingKey !== rawKey) delete allVocab[existingKey];
      }
      allVocab[rawKey] = list;
    });
  }

  function mountVocabBrowser() {
    const tabRoadmap = document.getElementById('tab-roadmap');
    if (!tabRoadmap) return;
    let card = document.getElementById('mes1VocabCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'mes1VocabCard';
      card.className = 'card';
      tabRoadmap.appendChild(card);
    }
    const weeks = Object.keys(allVocab);
    const prevIdx = parseInt(document.getElementById('vocabWeekSelect')?.value || '0', 10);
    card.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
        <div>
          <span class="tag tag-amber">Vocabulario por Semana (Referencia y Audio)</span>
          <h3 style="margin-top:4px;">Vocabulario por Semana</h3>
        </div>
        <select id="vocabWeekSelect">
          ${weeks.map((w, i) => `<option value="${i}" ${i === prevIdx ? 'selected' : ''}>${w} (${allVocab[w].length})</option>`).join('')}
        </select>
      </div>
      <div id="vocabWeekGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;"></div>
    `;
    const renderWeek = (idx) => {
      const list = allVocab[weeks[idx]] || [];
      document.getElementById('vocabWeekGrid').innerHTML = list.map(([jp, romaji, es, ex]) => `
        <div class="card-alt" style="padding:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <strong class="jp" style="font-size:1.05rem;">${jp}</strong>
            <button class="pill-btn" onclick="speakJP('${jp}')">🔊</button>
          </div>
          <div class="romaji" style="font-size:0.78rem;color:var(--muted);">${romaji}</div>
          <div style="font-weight:700;font-size:0.86rem;margin-top:2px;">${es}</div>
          <div class="jp" style="font-size:0.78rem;color:var(--muted);margin-top:4px;cursor:pointer;" onclick="speakJP('${ex}')">🔊 ${ex}</div>
        </div>`).join('');
    };
    document.getElementById('vocabWeekSelect').addEventListener('change', (e) => renderWeek(parseInt(e.target.value, 10)));
    renderWeek(Math.min(prevIdx, weeks.length - 1));
  }

  mountSovBuilder();
  mountThemedVocab();
  mountVocabBrowser();
  mountTab4SrsExplainer();

  const tabReading = document.getElementById('tab-reading');
  if (tabReading) {
    tabReading.querySelectorAll('.tag').forEach((t) => {
      if (t.textContent.toUpperCase().includes('INPUT COMPRENSIBLE')) {
        t.textContent = `LECTURA Y ESCUCHA PROGRESIVA (${stories.length} HISTORIAS)`;
      }
    });
  }

  const origSwitchTab = window.switchTab;
  window.switchTab = function (tabId) {
    if (typeof origSwitchTab === 'function') origSwitchTab(tabId);
    if (tabId === 'srs') { mountTab4SrsExplainer(); renderTab4LowerSections(); }
    if (tabId === 'reading') renderStory();
    if (tabId === 'writing') renderCharButtons();
  };

  if (typeof refreshAll === 'function') refreshAll();

  /* =========================================================
     14. ASYNC LOAD: /data/mes1.json & /data/mes2.json (NO-STORE + RETRY)
  ========================================================= */
  function fetchJsonNoStore(url, retries = 1) {
    return fetch(`${url}?v=20261202&_t=${Date.now()}`, { cache: 'no-store', credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .catch((err) => (retries > 0 ? fetchJsonNoStore(url, retries - 1) : (console.error(err), null)));
  }

  fetchJsonNoStore('/data/mes1.json').then((mes1) => {
    if (!mes1 || !mes1.vocab) return;
    mergeVocabDeduplicated(mes1.vocab);
    mountVocabBrowser();
    const weekReqs = ['m1_g1', 'm1_g3', 'u4', 'm1_g8'];
    Object.entries(mes1.vocab).forEach(([weekLabel, words], idx) => {
      const reqLesson = weekReqs[idx] || 'm1_g8';
      words.forEach(([jp, romaji, es, example]) => {
        if (!state.srs.some((c) => c.jp === jp)) {
          state.srs.push({ id: 'm1_' + jp, jp, romaji, es: `${es} — Ej: ${example}`, repetitions: 0, easeFactor: 2.5, interval: 1, nextDue: 0, reqLesson });
        }
      });
    });
    if (typeof saveLocal === 'function') saveLocal(false);
    if (typeof refreshAll === 'function') refreshAll();
  });

  fetchJsonNoStore('/data/mes2.json').then((mes2) => {
    if (!mes2) return;

    const registerUnit = (u) => {
      if (!u || !u.id) return;
      if (!lessons.some((l) => l.id === u.id)) lessons.push(u);
      (u.chunks || []).forEach((c) => {
        if (c.jp) romajiMap[c.jp] = c.romaji || '';
        if (c.jp && c.furigana) furiganaMap[c.jp] = c.furigana;
      });
    };

    (mes2.grammar || []).forEach(registerUnit);
    (mes2.kanji || []).forEach((k) => {
      if (k && k.id && Array.isArray(k.chunks)) registerUnit(k);
    });

    (mes2.kanji || []).forEach((k) => {
      const ch = k.char || k.chunks?.[0]?.jp;
      if (!ch || gatedDrawPool.some((d) => d.char === ch)) return;
      const reqLesson = k.reqLesson || k.id || 'm2_kj1';
      const romaji = k.romaji || k.chunks?.[0]?.romaji || '';
      const wordsStr = Array.isArray(k.words) && k.words.length ? ` — Ej: ${k.words.join(' / ')}` : '';
      const readingsStr = (k.on || k.kun) ? `On: ${k.on || '—'} | Kun: ${k.kun || '—'}` : '';
      const baseHint = k.hint || k.chunks?.[0]?.noteES || k.ruleES || '';
      const hint = [readingsStr, wordsStr, baseHint].filter(Boolean).join(' ').trim();
      gatedDrawPool.push({ char: ch, reqLesson, romaji, hint });
    });

    (mes2.stories || []).forEach((st) => {
      if (!stories.some((s) => s.id === st.id)) stories.push(st);
    });
    const tabR = document.getElementById('tab-reading');
    if (tabR) {
      tabR.querySelectorAll('.tag').forEach((t) => {
        if (t.textContent.includes('HISTORIAS')) {
          t.textContent = `LECTURA Y ESCUCHA PROGRESIVA (${stories.length} HISTORIAS)`;
        }
      });
    }

    const m2WeekReqs = ['m2_g3', 'm2_g6', 'm2_g9', 'm2_g10'];
    mergeVocabDeduplicated(mes2.vocab || {});
    Object.entries(mes2.vocab || {}).forEach(([weekLabel, words], idx) => {
      const reqLesson = m2WeekReqs[idx] || 'm2_g10';
      words.forEach(([jp, romaji, es, example]) => {
        if (!state.srs.some((c) => c.jp === jp)) {
          state.srs.push({ id: 'm2_' + jp, jp, romaji, es: `${es} — Ej: ${example}`, repetitions: 0, easeFactor: 2.5, interval: 1, nextDue: 0, reqLesson });
        }
      });
    });
    mountVocabBrowser();

    if (sixMonthOutline[1]) {
      sixMonthOutline[1].label = 'Mes 2 • Semanas 5–8 (ACTIVO)';
      sixMonthOutline[1].detail = 'Preguntas • 10 verbos • Pasado y Negación • Hora/Días • 10 Kanji • 2 historias i+1';
    }

    if (typeof saveLocal === 'function') saveLocal(false);
    if (typeof refreshAll === 'function') refreshAll();
  });
})();