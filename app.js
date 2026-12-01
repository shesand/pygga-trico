'use strict';

const STORE_KEY = 'pygga.v1';
const URGE_SECONDS = 90;
const BREATH_IN_MS = 4000;
const BREATH_CYCLE_MS = 10000;

const DEFAULT_STRATEGIES = [
  'Stringi i pugni per 60 secondi',
  'Tieni in mano una pallina antistress',
  'Siediti sulle mani per un minuto',
  'Lega i capelli o metti un cappello',
  'Metti dei cerotti sui polpastrelli',
  'Alzati e bevi un bicchiere d\'acqua',
  'Lavati le mani con acqua fredda',
];

// Each option is [stored value, emoji]. The stored value never includes the emoji.
const FIELDS = [
  {
    key: 'place', label: 'Dove eri?',
    options: [['Letto', '🛏️'], ['Divano', '🛋️'], ['Scrivania', '💻'], ['Bagno', '🚿'], ['Auto', '🚗'], ['Altro', '✨']],
  },
  {
    key: 'activity', label: 'Cosa stavi facendo?',
    options: [['Telefono', '📱'], ['TV', '📺'], ['Studio o lavoro', '📚'], ['Lettura', '📖'], ['Allo specchio', '🪞'], ['Niente di preciso', '💭'], ['Altro', '✨']],
  },
  {
    key: 'feeling', label: 'Come ti sentivi?',
    options: [['Ansia', '😰'], ['Noia', '🥱'], ['Stanchezza', '😴'], ['Stress', '😤'], ['Tristezza', '😢'], ['Calma', '😌'], ['Concentrazione', '🧐']],
  },
];

const EMOJI = Object.fromEntries(FIELDS.flatMap((f) => f.options));
const SLOT_EMOJI = { Mattina: '🌅', Pomeriggio: '☀️', Sera: '🌙', Notte: '🌌' };

const OUTCOME_LABEL = { resisted: 'Impulso superato', pulled: 'Ho tirato' };
const OUTCOME_EMOJI = { resisted: '🌸', pulled: '💜' };

const MEADOW_MAX = 40;
const FLOWER_COLORS = ['#ff8a73', '#ffd166', '#f7a8d0', '#8ecbf2', '#b9a4f0'];
const INK = '#3a2f3c';

const JOURNAL_MAX = 5000;
const MOODS = [
  { value: 'great', label: 'Molto bene' },
  { value: 'good', label: 'Bene' },
  { value: 'ok', label: 'Così così' },
  { value: 'low', label: 'Giù' },
  { value: 'hard', label: 'Difficile' },
];
const GOOD_MAX = 200;
const JOURNAL_PROMPTS = [
  'Com\'è andata oggi?',
  'Cosa ti passa per la testa?',
  'C\'è qualcosa che vuoi lasciare andare?',
  'Cosa ti servirebbe adesso?',
  'Cosa vorresti ricordare di oggi?',
];

const TIME_SLOTS = [
  { label: 'Mattina', from: 6, to: 12 },
  { label: 'Pomeriggio', from: 12, to: 18 },
  { label: 'Sera', from: 18, to: 24 },
  { label: 'Notte', from: 0, to: 6 },
];

/* ---------- storage ---------- */

function normalize(data) {
  const entries = Array.isArray(data && data.entries) ? data.entries : [];
  const strategies = Array.isArray(data && data.strategies) ? data.strategies : DEFAULT_STRATEGIES;
  return {
    entries: entries
      .filter((e) => e && typeof e.ts === 'number' && (e.outcome === 'resisted' || e.outcome === 'pulled'))
      .map((e) => ({
        id: String(e.id || e.ts),
        ts: e.ts,
        outcome: e.outcome,
        place: str(e.place),
        activity: str(e.activity),
        feeling: str(e.feeling),
        intensity: Number.isInteger(e.intensity) && e.intensity >= 1 && e.intensity <= 5 ? e.intensity : null,
        note: str(e.note),
      })),
    strategies: strategies.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim()),
    journal: normalizeJournal(data && data.journal),
  };
}

// Journal pages are keyed by local day (YYYY-MM-DD): one page per day.
function normalizeJournal(raw) {
  const pages = {};
  if (!raw || typeof raw !== 'object') return pages;
  for (const [key, page] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !page) continue;
    const text = typeof page.text === 'string' ? page.text.slice(0, JOURNAL_MAX) : '';
    const mood = MOODS.some((m) => m.value === page.mood) ? page.mood : null;
    const good = typeof page.good === 'string' ? page.good.slice(0, GOOD_MAX) : '';
    if (!text.trim() && !good.trim() && !mood) continue;
    pages[key] = { text, good, mood, updatedAt: typeof page.updatedAt === 'number' ? page.updatedAt : 0 };
  }
  return pages;
}

function str(v) {
  return typeof v === 'string' ? v.slice(0, 500) : '';
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (err) {
    console.warn('Could not read saved data', err);
  }
  return normalize({});
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn('Could not save data', err);
    toast('Non sono riuscita a salvare. Controlla lo spazio sul telefono.');
    return false;
  }
}

let state = load();
let tab = 'home';

/* ---------- helpers ---------- */

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const $ = (sel) => document.querySelector(sel);

function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function daysAgoStart(n) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d.getTime();
}

function dayLabel(ts) {
  const today = startOfDay(Date.now());
  const day = startOfDay(ts);
  if (day === today) return 'Oggi';
  if (day === daysAgoStart(1)) return 'Ieri';
  return new Date(ts).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
}

function keyToTs(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function timeLabel(ts) {
  return new Date(ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

/* ---------- drawings ---------- */

function drawing(markup, className) {
  const wrap = h('span', { class: className || '', 'aria-hidden': 'true' });
  wrap.innerHTML = markup; // static markup built here, never user text
  return wrap;
}

const MASCOT_EYES = {
  happy: `<g fill="${INK}"><ellipse cx="46" cy="58" rx="4.5" ry="5.5"/><ellipse cx="74" cy="58" rx="4.5" ry="5.5"/></g><g fill="#fff"><circle cx="47.6" cy="56" r="1.6"/><circle cx="75.6" cy="56" r="1.6"/></g>`,
  calm: `<path d="M41 58q5 5 10 0M69 58q5 5 10 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  cheer: `<path d="M41 60q5-7 10 0M69 60q5-7 10 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
};
const MASCOT_MOUTH = {
  happy: `<path d="M53 68q7 7 14 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  calm: `<path d="M56 69q4 3 8 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  cheer: '<path d="M52 67q8 13 16 0z" fill="#7a3b4a"/>',
};
const MASCOT_ARMS = {
  down: '<ellipse cx="19" cy="76" rx="7" ry="10" transform="rotate(20 19 76)"/><ellipse cx="101" cy="76" rx="7" ry="10" transform="rotate(-20 101 76)"/>',
  up: '<ellipse cx="17" cy="46" rx="7" ry="11" transform="rotate(-32 17 46)"/><ellipse cx="103" cy="46" rx="7" ry="11" transform="rotate(32 103 46)"/>',
};

// Pygga: a round, soft creature with small ears. mood: happy | calm | cheer.
function mascot(mood, size) {
  return drawing(`<svg viewBox="0 0 120 120" width="${size}" height="${size}">
    <g fill="var(--pygga-deep)">${MASCOT_ARMS[mood === 'cheer' ? 'up' : 'down']}
      <ellipse cx="46" cy="107" rx="11" ry="6"/><ellipse cx="74" cy="107" rx="11" ry="6"/>
      <circle cx="31" cy="27" r="11"/><circle cx="89" cy="27" r="11"/></g>
    <ellipse cx="60" cy="64" rx="42" ry="43" fill="var(--pygga)"/>
    <g fill="var(--cheek)" opacity=".85"><circle cx="35" cy="69" r="6"/><circle cx="85" cy="69" r="6"/></g>
    ${MASCOT_EYES[mood]}${MASCOT_MOUTH[mood]}</svg>`, 'who');
}

const FACE_STROKE = `fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`;
const MOOD_FACE = {
  great: MASCOT_EYES.cheer + MASCOT_MOUTH.cheer,
  good: MASCOT_EYES.happy + MASCOT_MOUTH.happy,
  ok: `${MASCOT_EYES.happy}<path d="M53 70h14" ${FACE_STROKE}/>`,
  low: `${MASCOT_EYES.happy}<path d="M39 49l11-4M81 49l-11-4M54 73q6-5 12 0" ${FACE_STROKE}/>`,
  hard: `<path d="M41 53l9 5-9 5M79 53l-9 5 9 5M50 72q3.3-4 6.6 0t6.6 0 6.6 0" ${FACE_STROKE}/>`,
};

// Pygga's face showing one of the journal moods.
function moodFace(mood, size) {
  return drawing(`<svg viewBox="14 12 92 98" width="${size}" height="${size}">
    <g fill="var(--pygga-deep)"><circle cx="31" cy="27" r="11"/><circle cx="89" cy="27" r="11"/></g>
    <ellipse cx="60" cy="64" rx="42" ry="43" fill="var(--pygga)"/>
    <g fill="var(--cheek)" opacity=".85"><circle cx="35" cy="69" r="6"/><circle cx="85" cy="69" r="6"/></g>
    ${MOOD_FACE[mood]}</svg>`, 'face');
}

function flower(index, size) {
  const color = FLOWER_COLORS[index % FLOWER_COLORS.length];
  const heart = color === '#ffd166' ? '#ff8a73' : '#fff3c4';
  let petals = '';
  for (let p = 0; p < 5; p += 1) {
    const angle = ((p * 72 - 90) * Math.PI) / 180;
    petals += `<circle cx="${(16 + 8 * Math.cos(angle)).toFixed(1)}" cy="${(16 + 8 * Math.sin(angle)).toFixed(1)}" r="6.5"/>`;
  }
  const tilt = ((index * 37) % 40) - 20;
  return drawing(`<svg viewBox="0 0 32 32" width="${size}" height="${size}" style="transform:rotate(${tilt}deg)">
    <g fill="${color}">${petals}</g><circle cx="16" cy="16" r="5" fill="${heart}"/></svg>`);
}

function confetti() {
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < 20; i += 1) {
    box.append(h('i', {
      style: `left:${(i * 53) % 100}%;background:${FLOWER_COLORS[i % FLOWER_COLORS.length]};animation-delay:${(i % 7) * 0.11}s`,
    }));
  }
  return box;
}

function withEmoji(label) {
  const emoji = EMOJI[label] || SLOT_EMOJI[label];
  return emoji ? `${emoji} ${label}` : label;
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

/* ---------- sheets ---------- */

let sheetCleanup = null;

function openSheet(content, cleanup) {
  closeSheet();
  const sheet = $('#sheet');
  sheet.replaceChildren(content);
  sheet.hidden = false;
  sheet.scrollTop = 0;
  sheetCleanup = cleanup || null;
  document.body.style.overflow = 'hidden';
}

function closeSheet() {
  if (sheetCleanup) sheetCleanup();
  sheetCleanup = null;
  const sheet = $('#sheet');
  sheet.hidden = true;
  sheet.replaceChildren();
  document.body.style.overflow = '';
}

function sheetFrame(title, ...body) {
  return h('div', { class: 'sheet-inner' },
    h('div', { class: 'sheet-head' },
      h('h2', {}, title),
      h('button', { class: 'close-btn', type: 'button', onclick: closeSheet }, 'Chiudi')),
    ...body);
}

/* ---------- urge flow ---------- */

function openUrge() {
  const startedAt = Date.now();
  let ideaIndex = Math.floor(Math.random() * Math.max(state.strategies.length, 1));
  const phase = h('div', { class: 'phase' }, 'Inspira');
  const count = h('div', { class: 'count' }, '');
  const ideaText = h('div', { class: 'text' }, '');

  function showIdea() {
    ideaText.textContent = state.strategies.length
      ? state.strategies[ideaIndex % state.strategies.length]
      : 'Tieni le mani occupate per un minuto';
  }

  function tick() {
    const elapsed = Date.now() - startedAt;
    const left = Math.max(0, URGE_SECONDS - Math.floor(elapsed / 1000));
    phase.textContent = elapsed % BREATH_CYCLE_MS < BREATH_IN_MS ? 'Inspira' : 'Espira';
    count.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (left === 0) askOutcome();
  }

  showIdea();
  tick();
  const timer = setInterval(tick, 250);

  openSheet(
    sheetFrame('Respira con me',
      h('p', { class: 'muted' }, 'L\'impulso sale, arriva al massimo e poi scende. Resta qui finché passa.'),
      h('div', { class: 'breath-wrap' },
        h('div', { class: 'breath' }, mascot('calm', 130)),
        h('div', { class: 'breath-text' }, phase, count)),
      h('div', { class: 'idea' },
        h('div', { class: 'label' }, 'Intanto, prova così'),
        ideaText,
        state.strategies.length > 1 && h('button', {
          class: 'link-btn', type: 'button',
          onclick: () => { ideaIndex += 1; showIdea(); },
        }, 'Un\'altra idea')),
      h('button', { class: 'btn primary', type: 'button', onclick: askOutcome }, 'Ho finito')),
    () => clearInterval(timer));
}

function askOutcome() {
  openSheet(sheetFrame('Com\'è andata?',
    h('div', { class: 'center' }, mascot('happy', 110)),
    h('p', { class: 'muted center' }, 'Non c\'è una risposta giusta. Segnarlo è già un passo.'),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary xl', type: 'button', onclick: () => openLog('resisted') },
        h('span', { class: 'emo', 'aria-hidden': 'true' }, OUTCOME_EMOJI.resisted), 'L\'impulso è passato'),
      h('button', { class: 'btn xl', type: 'button', onclick: () => openLog('pulled') },
        h('span', { class: 'emo', 'aria-hidden': 'true' }, OUTCOME_EMOJI.pulled), 'Ho tirato'))));
}

function openDone(outcome) {
  const resisted = outcome === 'resisted';
  const total = state.entries.filter((e) => e.outcome === 'resisted').length;
  function home() {
    closeSheet();
    tab = 'home';
    render();
    window.scrollTo(0, 0);
  }
  openSheet(h('div', { class: 'sheet-inner' },
    resisted && confetti(),
    h('div', { class: 'done' },
      mascot(resisted ? 'cheer' : 'calm', 150),
      h('h2', {}, resisted ? 'Ce l\'hai fatta!' : 'Va bene così'),
      resisted && h('div', { class: 'prize' }, flower(total - 1, 64)),
      h('p', {}, resisted
        ? 'Un nuovo fiore è spuntato nel tuo prato.'
        : 'Segnarlo richiede coraggio, e ti aiuta a capire quando succede.'),
      !resisted && h('p', { class: 'muted' }, 'Una ricaduta non cancella i tuoi fiori. Sono sempre lì.')),
    h('button', { class: 'btn primary', type: 'button', onclick: home }, 'Torna a casa')));
}

/* ---------- log form ---------- */

function chipGroup(options, value, onChange, extraClass) {
  const group = h('div', { class: extraClass || 'chips' });
  options.forEach((opt) => {
    const btn = h('button', {
      class: 'chip', type: 'button', 'aria-pressed': String(opt.value === value), 'aria-label': opt.aria,
      onclick: () => {
        const next = btn.getAttribute('aria-pressed') === 'true' && !opt.required ? null : opt.value;
        group.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
        if (next != null) btn.setAttribute('aria-pressed', 'true');
        onChange(next);
      },
    }, opt.label);
    group.append(btn);
  });
  return group;
}

function openLog(outcome) {
  const draft = { outcome: outcome || 'resisted', place: '', activity: '', feeling: '', intensity: null, note: '' };
  const note = h('textarea', { id: 'note', maxlength: '500', placeholder: 'Se vuoi, scrivi due parole' });

  function submit() {
    draft.note = note.value.trim();
    const now = Date.now();
    state.entries.push({ id: `${now}-${Math.random().toString(36).slice(2, 8)}`, ts: now, ...draft });
    if (!save()) { state.entries.pop(); return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    render();
    openDone(draft.outcome);
  }

  openSheet(sheetFrame('Registra',
    h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Com\'è andata?'),
      chipGroup([
        { value: 'resisted', label: `${OUTCOME_EMOJI.resisted} Impulso superato`, required: true },
        { value: 'pulled', label: `${OUTCOME_EMOJI.pulled} Ho tirato`, required: true },
      ], draft.outcome, (v) => { draft.outcome = v; }, 'seg')),
    FIELDS.map((f) => h('div', { class: 'field' },
      h('span', { class: 'label' }, f.label),
      chipGroup(f.options.map(([value]) => ({ value, label: withEmoji(value) })), '', (v) => { draft[f.key] = v || ''; }))),
    h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Quanto era forte l\'impulso?'),
      chipGroup([1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })), null, (v) => { draft.intensity = v; }, 'chips dots')),
    h('div', { class: 'field' },
      h('label', { class: 'label', for: 'note' }, 'Note'),
      note),
    h('p', { class: 'muted small' }, 'Tutto è facoltativo: puoi salvare anche subito.'),
    h('button', { class: 'btn primary', type: 'button', onclick: submit }, 'Salva')));
}

/* ---------- views ---------- */

function viewHome() {
  const resisted = state.entries.filter((e) => e.outcome === 'resisted');
  const total = resisted.length;
  const week = resisted.filter((e) => e.ts >= daysAgoStart(6)).length;
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Ciao!' : hour < 13 ? 'Buongiorno!' : hour < 18 ? 'Buon pomeriggio!' : 'Buonasera!';

  const shown = Math.min(total, MEADOW_MAX);
  const flowers = [];
  for (let i = total - shown; i < total; i += 1) flowers.push(flower(i, 30));

  return [
    h('div', { class: 'hello' },
      mascot('happy', 92),
      h('div', { class: 'bubble' }, h('strong', {}, greeting), 'Sono qui con te, un passo alla volta.')),
    h('button', { class: 'btn primary xl', type: 'button', onclick: openUrge },
      h('span', { class: 'emo', 'aria-hidden': 'true' }, '🫧'), 'Sento l\'impulso'),
    h('button', { class: 'btn', type: 'button', onclick: () => openLog() },
      h('span', { class: 'emo', 'aria-hidden': 'true' }, '✏️'), 'Registra un episodio'),
    h('button', { class: 'btn', type: 'button', onclick: () => { tab = 'journal'; render(); window.scrollTo(0, 0); } },
      h('span', { class: 'emo', 'aria-hidden': 'true' }, '📔'), 'Scrivi nel diario'),
    h('section', { class: 'card' },
      h('div', { class: 'meadow-head' },
        h('h2', {}, 'Il tuo prato'),
        total > 0 && h('span', { class: 'muted small' }, `${week} questa settimana · ${total} in tutto`)),
      h('div', { class: 'meadow' },
        total === 0 && h('p', {}, '🌱 Qui spunta un fiore ogni volta che superi un impulso. I fiori restano per sempre.'),
        total > shown && h('span', { class: 'more' }, `+${total - shown}`),
        flowers)),
    h('p', { class: 'muted small center' }, 'Le ricadute fanno parte del percorso: non tolgono niente a quello che hai fatto.'),
  ];
}

function viewDiary() {
  if (!state.entries.length) {
    return [h('section', { class: 'card center' },
      mascot('calm', 96),
      h('h2', {}, 'Ancora nessun episodio'),
      h('p', { class: 'muted' }, 'Quando registri un impulso o un episodio, lo trovi qui.'))];
  }
  const groups = new Map();
  [...state.entries].sort((a, b) => b.ts - a.ts).forEach((e) => {
    const key = dayKey(e.ts);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  });
  const out = [];
  groups.forEach((entries) => {
    out.push(h('div', { class: 'day-label' }, dayLabel(entries[0].ts)));
    out.push(h('section', { class: 'card' }, entries.map((e) => {
      const tags = [e.place, e.activity, e.feeling].filter(Boolean).map(withEmoji);
      if (e.intensity) tags.push(`intensità ${e.intensity}/5`);
      return h('div', { class: 'entry' },
        h('div', { class: 'time' }, timeLabel(e.ts)),
        h('div', { class: 'body' },
          h('span', { class: `badge ${e.outcome}` }, `${OUTCOME_EMOJI[e.outcome]} ${OUTCOME_LABEL[e.outcome]}`),
          tags.length > 0 && h('div', { class: 'tags' }, tags.join(' · ')),
          e.note && h('div', { class: 'note' }, e.note)),
        h('button', {
          class: 'del-btn', type: 'button', 'aria-label': 'Elimina questa registrazione',
          onclick: () => {
            if (!confirm('Eliminare questa registrazione?')) return;
            state.entries = state.entries.filter((x) => x.id !== e.id);
            save();
            render();
          },
        }, '×'));
    })));
  });
  return out;
}

/* ---------- journal ---------- */

// Editors with unsaved typing register here so nothing is lost on tab change or app switch.
const flushers = new Set();

function journalEditor(key) {
  const page = state.journal[key] || { text: '', good: '', mood: null };
  let mood = page.mood;
  let timer = null;
  let discarded = false;
  const status = h('span', { class: 'muted small', 'aria-live': 'polite' }, '');
  const area = h('textarea', {
    class: 'journal-text', maxlength: String(JOURNAL_MAX), 'aria-label': 'I tuoi pensieri',
    placeholder: JOURNAL_PROMPTS[Math.floor(keyToTs(key) / 864e5) % JOURNAL_PROMPTS.length],
  });
  area.value = page.text;
  const goodId = `good-${key}`;
  const good = h('input', { type: 'text', id: goodId, maxlength: String(GOOD_MAX), placeholder: 'Anche piccola, se ti viene in mente' });
  good.value = page.good || '';

  function commit() {
    clearTimeout(timer);
    timer = null;
    if (discarded) return;
    const text = area.value;
    const goodText = good.value;
    const before = state.journal[key];
    if (!text.trim() && !goodText.trim() && !mood) {
      if (!before) { status.textContent = ''; return; }
      delete state.journal[key];
    } else {
      if (before && before.text === text && before.good === goodText && before.mood === mood) return;
      state.journal[key] = { text, good: goodText, mood, updatedAt: Date.now() };
    }
    if (save()) status.textContent = 'Salvato ✓';
  }

  [area, good].forEach((field) => {
    field.addEventListener('input', () => {
      status.textContent = 'Sto salvando…';
      clearTimeout(timer);
      timer = setTimeout(commit, 500);
    });
    field.addEventListener('blur', commit);
  });
  flushers.add(commit);

  const el = h('div', { class: 'stack' },
    h('div', { class: 'field' },
      h('span', { class: 'label' }, 'Come ti senti?'),
      chipGroup(MOODS.map((m) => ({ value: m.value, label: moodFace(m.value, 48), aria: m.label })), mood,
        (v) => { mood = v; commit(); }, 'chips moods')),
    area,
    h('div', { class: 'field' },
      h('label', { class: 'label', for: goodId }, '✨ Una cosa bella di oggi'),
      good),
    status);
  return { el, commit, discard: () => { discarded = true; clearTimeout(timer); flushers.delete(commit); } };
}

function openJournalDay(key) {
  const editor = journalEditor(key);
  const title = dayLabel(keyToTs(key));
  openSheet(
    sheetFrame(title.charAt(0).toUpperCase() + title.slice(1),
      editor.el,
      h('button', {
        class: 'btn danger', type: 'button',
        onclick: () => {
          if (!confirm('Eliminare questa pagina del diario?')) return;
          editor.discard();
          delete state.journal[key];
          save();
          closeSheet();
        },
      }, 'Elimina questa pagina')),
    () => {
      editor.commit();
      flushers.delete(editor.commit);
      setTimeout(render, 0);
    });
}

// Month shown in the journal calendar; null means the current month.
let calMonth = null;

function journalCalendar(todayKey) {
  const now = new Date();
  if (!calMonth) calMonth = { year: now.getFullYear(), month: now.getMonth() };
  const { year, month } = calMonth;
  const pad = (n) => String(n).padStart(2, '0');
  const monthKey = `${year}-${pad(month + 1)}`;
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingBlanks = (first.getDay() + 6) % 7; // weeks start on Monday
  const monthName = first.toLocaleDateString('it-IT', { month: 'long' });
  const oldestKey = Object.keys(state.journal).sort()[0] || todayKey;

  function shift(delta) {
    const target = new Date(year, month + delta, 1);
    calMonth = { year: target.getFullYear(), month: target.getMonth() };
    render();
  }

  const cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((d) => h('span', { class: 'cal-wd', 'aria-hidden': 'true' }, d));
  for (let i = 0; i < leadingBlanks; i += 1) cells.push(h('span', {}));
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${monthKey}-${pad(day)}`;
    const page = state.journal[key];
    const mood = page && MOODS.find((m) => m.value === page.mood);
    let mark = h('span', { class: 'empty', 'aria-hidden': 'true' });
    if (mood) mark = moodFace(mood.value, 30);
    else if (page) mark = h('span', { class: 'dot', 'aria-hidden': 'true' });
    cells.push(h('button', {
      class: key === todayKey ? 'cal-day today' : 'cal-day', type: 'button', disabled: key > todayKey,
      'aria-label': `${day} ${monthName}${mood ? `, ${mood.label}` : page ? ', pagina scritta' : ''}`,
      onclick: () => {
        if (key !== todayKey) { openJournalDay(key); return; }
        window.scrollTo(0, 0);
        $('#view textarea').focus();
      },
    }, h('span', { class: 'num' }, day), mark));
  }

  const pages = Object.keys(state.journal)
    .filter((key) => key.startsWith(monthKey) && key !== todayKey)
    .sort()
    .reverse();

  return h('section', { class: 'card' },
    h('div', { class: 'cal-head' },
      h('button', {
        class: 'cal-nav', type: 'button', 'aria-label': 'Mese precedente',
        disabled: monthKey <= oldestKey.slice(0, 7), onclick: () => shift(-1),
      }, '‹'),
      h('h2', {}, `${monthName} ${year}`),
      h('button', {
        class: 'cal-nav', type: 'button', 'aria-label': 'Mese successivo',
        disabled: monthKey >= todayKey.slice(0, 7), onclick: () => shift(1),
      }, '›')),
    h('div', { class: 'cal-grid' }, cells),
    h('p', { class: 'muted small center cal-hint' }, 'Tocca un giorno per rileggerlo o scriverci.'),
    pages.map((key) => {
      const page = state.journal[key];
      const mood = MOODS.find((m) => m.value === page.mood);
      return h('button', { class: 'page-row', type: 'button', onclick: () => openJournalDay(key) },
        mood ? moodFace(mood.value, 40) : h('span', { class: 'mood', 'aria-hidden': 'true' }, '📝'),
        h('span', { class: 'body' },
          h('strong', {}, dayLabel(keyToTs(key))),
          h('span', { class: 'muted small preview' },
            page.text.trim() || (page.good.trim() ? `✨ ${page.good.trim()}` : (mood ? mood.label : '')))),
        h('span', { class: 'muted', 'aria-hidden': 'true' }, '›'));
    }));
}

function viewJournal() {
  const today = dayKey(Date.now());
  const editor = journalEditor(today);
  const todayLabel = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

  return [
    h('section', { class: 'card' },
      h('div', { class: 'meadow-head' }, h('h2', {}, 'Oggi'), h('span', { class: 'muted small' }, todayLabel)),
      editor.el),
    h('p', { class: 'muted small center' }, '🔒 Quello che scrivi resta solo su questo telefono.'),
    journalCalendar(today),
  ];
}

function countBy(entries, getKey) {
  const counts = new Map();
  entries.forEach((e) => {
    const key = getKey(e);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function barList(rows) {
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return rows.map(([label, value]) => h('div', { class: 'hbar' },
    h('span', {}, withEmoji(label)),
    h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${Math.round((value / max) * 100)}%` })),
    h('span', { class: 'v' }, value)));
}

function viewInsights() {
  const entries = state.entries;
  if (entries.length < 3) {
    return [h('section', { class: 'card center' },
      mascot('happy', 96),
      h('h2', {}, 'Ancora qualche registrazione'),
      h('p', { class: 'muted' }, `Dopo almeno 3 registrazioni qui vedrai quando e dove gli impulsi arrivano più spesso. Per ora ne hai ${entries.length}.`))];
  }

  const resistedAll = entries.filter((e) => e.outcome === 'resisted').length;
  const share = Math.round((resistedAll / entries.length) * 100);

  const days = [];
  for (let i = 13; i >= 0; i -= 1) {
    const from = daysAgoStart(i);
    const to = i === 0 ? Infinity : daysAgoStart(i - 1);
    const inDay = entries.filter((e) => e.ts >= from && e.ts < to);
    days.push({
      resisted: inDay.filter((e) => e.outcome === 'resisted').length,
      pulled: inDay.filter((e) => e.outcome === 'pulled').length,
    });
  }
  const maxDay = Math.max(...days.map((d) => d.resisted + d.pulled), 1);

  const slots = TIME_SLOTS.map((s) => [s.label, entries.filter((e) => {
    const hour = new Date(e.ts).getHours();
    return hour >= s.from && hour < s.to;
  }).length]);

  const out = [
    h('section', { class: 'card stats' },
      h('div', { class: 'stat' }, h('div', { class: 'n' }, resistedAll), h('div', { class: 'muted small' }, 'impulsi superati in tutto')),
      h('div', { class: 'stat' }, h('div', { class: 'n' }, `${share}%`), h('div', { class: 'muted small' }, 'delle volte l\'impulso è passato'))),
    h('section', { class: 'card' },
      h('h2', {}, 'Ultimi 14 giorni'),
      h('div', { class: 'chart', role: 'img', 'aria-label': 'Registrazioni al giorno negli ultimi 14 giorni' },
        days.map((d) => h('div', { class: 'col' },
          d.resisted + d.pulled === 0 && h('div', { class: 'zero' }),
          d.pulled > 0 && h('div', { class: 'seg-p', style: `height:${(d.pulled / maxDay) * 100}%` }),
          d.resisted > 0 && h('div', { class: 'seg-r', style: `height:${(d.resisted / maxDay) * 100}%` })))),
      h('div', { class: 'axis' }, h('span', {}, '14 giorni fa'), h('span', {}, 'oggi')),
      h('div', { class: 'legend' },
        h('span', {}, h('i', { style: 'background:var(--primary)' }), 'Superato'),
        h('span', {}, h('i', { style: 'background:var(--pygga)' }), 'Ho tirato'))),
    h('section', { class: 'card' }, h('h2', {}, 'Quando arriva l\'impulso'), barList(slots)),
  ];

  [['place', 'Dove'], ['activity', 'Cosa stavi facendo'], ['feeling', 'Come ti sentivi']].forEach(([key, title]) => {
    const rows = countBy(entries, (e) => e[key]).slice(0, 5);
    if (rows.length) out.push(h('section', { class: 'card' }, h('h2', {}, title), barList(rows)));
  });
  return out;
}

function viewStrategies() {
  const input = h('input', { type: 'text', maxlength: '120', placeholder: 'Aggiungi una strategia', 'aria-label': 'Nuova strategia' });
  function add() {
    const value = input.value.trim();
    if (!value) return;
    state.strategies.push(value);
    save();
    render();
  }
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') add(); });

  return [
    h('p', { class: 'muted' }, 'Cose da fare con le mani quando arriva l\'impulso. Te le propongo durante il respiro: tieni solo quelle che funzionano per te.'),
    h('section', { class: 'card' },
      state.strategies.length
        ? state.strategies.map((s, i) => h('div', { class: 'strategy' },
          h('span', { 'aria-hidden': 'true' }, '🤲'),
          h('span', { class: 'txt' }, s),
          h('button', {
            class: 'del-btn', type: 'button', 'aria-label': `Rimuovi: ${s}`,
            onclick: () => { state.strategies.splice(i, 1); save(); render(); },
          }, '×')))
        : h('p', { class: 'muted center' }, 'Nessuna strategia. Aggiungine una qui sotto.')),
    h('div', { class: 'add-row' }, input, h('button', { class: 'btn primary', type: 'button', onclick: add }, 'Aggiungi')),
  ];
}

/* ---------- data sheet ---------- */

async function exportData() {
  const name = `pygga-backup-${dayKey(Date.now())}.json`;
  const json = JSON.stringify({ app: 'pygga', version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2);
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Backup di Pygga' });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!data || !Array.isArray(data.entries)) throw new Error('Not a backup file');
      const next = normalize(data);
      if (!confirm(`Sostituire i dati attuali con il backup (${next.entries.length} registrazioni)?`)) return;
      state = next;
      save();
      closeSheet();
      render();
      toast('Backup ripristinato.');
    } catch (err) {
      console.warn('Import failed', err);
      toast('Questo file non sembra un backup di Pygga.');
    }
  };
  reader.readAsText(file);
}

function openData() {
  const picker = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  picker.addEventListener('change', () => { if (picker.files[0]) importData(picker.files[0]); });

  openSheet(sheetFrame('I tuoi dati',
    h('p', { class: 'muted' }, 'Tutto quello che registri resta solo su questo telefono. Nessuno può vederlo, nemmeno chi ha creato l\'app.'),
    h('p', { class: 'muted' }, 'Se cambi telefono o cancelli i dati di Safari, le registrazioni si perdono: ogni tanto salva un backup.'),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary', type: 'button', onclick: exportData }, 'Salva un backup'),
      h('button', { class: 'btn', type: 'button', onclick: () => picker.click() }, 'Ripristina da un backup'),
      picker,
      h('button', {
        class: 'btn danger', type: 'button',
        onclick: () => {
          if (!confirm('Cancellare tutte le registrazioni, il diario e le strategie? Non si può annullare.')) return;
          localStorage.removeItem(STORE_KEY);
          state = normalize({});
          closeSheet();
          render();
          toast('Dati cancellati.');
        },
      }, 'Cancella tutto'))));
}

/* ---------- render ---------- */

const VIEWS = {
  home: { title: 'Pygga', render: viewHome },
  journal: { title: 'Diario', render: viewJournal },
  episodes: { title: 'Episodi', render: viewDiary },
  insights: { title: 'Scopri', render: viewInsights },
  strategies: { title: 'Strategie', render: viewStrategies },
};

function render() {
  flushers.forEach((flush) => flush());
  flushers.clear();
  const view = VIEWS[tab];
  $('#title').textContent = view.title;
  $('#view').replaceChildren(...view.render().filter(Boolean));
  document.querySelectorAll('.tabbar button').forEach((btn) => {
    if (btn.dataset.tab === tab) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}

document.querySelectorAll('.tabbar button').forEach((btn) => {
  btn.addEventListener('click', () => {
    tab = btn.dataset.tab;
    render();
    window.scrollTo(0, 0);
  });
});
$('#data-btn').addEventListener('click', openData);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushers.forEach((flush) => flush());
  else if ($('#sheet').hidden) render();
});
window.addEventListener('pagehide', () => flushers.forEach((flush) => flush()));

render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker not registered', err));
  });
}
