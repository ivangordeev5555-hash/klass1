/* Расписание 7А — логика расписания сохранена из исходного проекта. */
'use strict';
(function () {

  /* ---------- константы и утилиты ---------- */
  const ID = '12TftYl3NkBI4bHiD1eRSNYWHV10GMkoqOq_z1BFFzv8';
  const GRADE = '7', LETTER = 'А', EXTRA = ['Лист73', 'Лист74'], EVERY = 10 * 60 * 1000;
  const DN = ['ВОСКРЕСЕНЬЕ', 'ПОНЕДЕЛЬНИК', 'ВТОРНИК', 'СРЕДА', 'ЧЕТВЕРГ', 'ПЯТНИЦА', 'СУББОТА'];
  const DS = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
  const DL = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const MS = ['янв.', 'фев.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сен.', 'окт.', 'нояб.', 'дек.'];
  const MG = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const END = { 480: 520, 530: 570, 585: 625, 640: 680, 700: 740, 750: 790, 810: 850, 865: 905, 920: 960 };
  const THEMES = ['night', 'day', 'purple', 'graphite'];
  const THEME_NAMES = { night: 'Ночная', day: 'Светлая', purple: 'Фиолетовая', graphite: 'Графитовая' };
  const NK = 'nova7a:';

  const $ = id => document.getElementById(id);
  const p2 = n => String(n).padStart(2, '0');
  const f = m => p2(Math.floor(m / 60)) + ':' + p2(m % 60);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dateKey = d => p2(d.getDate()) + '.' + p2(d.getMonth() + 1);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const dateLong = d => d.getDate() + ' ' + MG[d.getMonth()] + ' ' + d.getFullYear();

  /* хранилище: RAW — ключи совместимости со старой версией, JSON — новые настройки */
  const raw = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* приватный режим */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } }
  };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(NK + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(NK + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { raw.del(NK + k); }
  };

  let live = true, stateCache = null, stateAt = 0;
  let tabMemo = new Map();
  let lastListKey = '', lastTabsKey = '', lastJournalKey = '', lastStatsKey = '', lastPadNote = '';

  /* ---------- парсер Google Sheets (без изменений) ---------- */
  function csv(t) {
    const r = []; let row = [], c = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) {
        if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; }
        else c += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(c); c = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && t[i + 1] === '\n') i++;
        row.push(c); r.push(row); row = []; c = '';
      } else c += ch;
    }
    if (c || row.length) { row.push(c); r.push(row); }
    return r;
  }
  const TR = /(\d{1,2})[.:](\d{2})\s*[-–—]\s*(\d{1,2})[.:](\d{2})/;
  const MY = new RegExp('^\\s*' + GRADE + '\\s*[' + LETTER + 'A]\\s*$', 'i');
  function parse(rows) {
    const blocks = []; let cur = null, col = -1;
    rows.forEach((r, i) => {
      const t = r[1] && r[1].match(TR);
      if (!t) {
        const m = r.findIndex(c => MY.test(c));
        if (m >= 0) { cur = []; blocks.push(cur); col = m; return; }
        if (r.some(c => /^\s*\d{1,2}\s*[А-ЯA-Z]\s*$/i.test(c))) cur = null;
        return;
      }
      if (!cur) return;
      const s = (r[col] || '').trim();
      if (s) cur.push({ s: s, t: ((rows[i + 1] || [])[col] || '').trim(), a: +t[1] * 60 + +t[2], b: +t[3] * 60 + +t[4] });
    });
    return { label: ((rows[0] || [])[0] || (rows[0] || [])[1] || '').trim().toUpperCase(), blocks: blocks };
  }

  /* ---------- источники данных ---------- */
  function tab(name) {
    if (tabMemo.has(name)) return tabMemo.get(name); // одна вкладка — один запрос за цикл загрузки
    const p = (async () => {
      const key = 'c_' + name;
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 9000) : null;
      try {
        const url = 'https://docs.google.com/spreadsheets/d/' + ID + '/gviz/tq?tqx=out:csv&sheet=' + encodeURIComponent(name) + '&_=' + Date.now();
        const opt = { cache: 'no-store' };
        if (ctl) opt.signal = ctl.signal;
        const res = await fetch(url, opt);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const text = await res.text();
        if (!text || text.trim()[0] === '<') return raw.get(key); // отсутствующая вкладка — не сетевая ошибка
        raw.set(key, text);
        return text;
      } catch (e) {
        live = false; // сетевая ошибка, таймаут или blocker — источник недоступен
        return raw.get(key);
      } finally {
        if (timer) clearTimeout(timer);
      }
    })();
    tabMemo.set(name, p);
    return p;
  }

  async function readState(force) {
    if (stateCache && !force && Date.now() - stateAt < 5 * 60 * 1000) return stateCache;
    try {
      const r = await fetch('./state.json', { cache: 'no-store' });
      if (!r.ok) throw new Error('state.json');
      stateCache = await r.json();
      stateAt = Date.now();
    } catch (e) {
      if (!stateCache) stateCache = {};
    }
    return stateCache;
  }
  function fromState(d) {
    const a = stateCache && stateCache[dateKey(d)];
    return a ? a.map(x => ({ s: x[1], t: x[2], a: x[0], b: END[x[0]] || x[0] + 40 })) : null;
  }
  async function loadDay(d) {
    const wd = d.getDay(), key = dateKey(d);
    if (wd < 1 || wd > 5) return { l: [], src: '', d: d, key: key };
    for (const n of [key, ...EXTRA]) {
      const t = await tab(n);
      if (!t) continue;
      const x = parse(csv(t));
      if (!x.blocks.length) continue;
      if (n === key || x.label.startsWith(DN[wd])) return { l: x.blocks[0], src: n, d: d, key: key };
    }
    const c = fromState(d);
    if (c) return { l: c, src: 'state.json', d: d, key: key };
    const t = await tab('7');
    const x = t ? parse(csv(t)) : { blocks: [] };
    return { l: x.blocks[wd - 1] || [], src: '7', d: d, key: key };
  }
  function nextSchoolDates(from, count) {
    const a = [], d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    while (a.length < count) { if (d.getDay() > 0 && d.getDay() < 6) a.push(new Date(d)); d.setDate(d.getDate() + 1); }
    return a;
  }

  /* ---------- состояние ---------- */
  let S = { today: { l: [], src: '' }, next: { l: [], src: '' }, days: [], at: null };
  let selectedKey = '', manual = false, busy = false, currentPanel = '';

  async function load() {
    if (busy) return;
    busy = true;
    live = true;
    tabMemo = new Map();
    const rf = $('rf');
    if (rf) rf.classList.add('spinning');
    try {
      const now = new Date(), dates = nextSchoolDates(now, 5);
      await readState();
      const days = await Promise.all(dates.map(loadDay));
      const key = dateKey(now);
      const today = days.find(x => x.key === key) || { l: [], src: '', d: now, key: key };
      const next = days.find(x => x.d > now) || { l: [], src: '', d: dates[0], key: dates[0] ? dateKey(dates[0]) : key };
      S = { today: today, next: next, days: days, at: new Date() };
      if (!manual) {
        const m = now.getHours() * 60 + now.getMinutes();
        const end = today.l.length ? Math.max.apply(null, today.l.map(x => x.b)) : 0;
        const after = now.getDay() > 0 && now.getDay() < 6 && today.l.length && m >= end;
        const def = after ? (days.find(x => x.d > now && x.l.length) || next) : (today.l.length ? today : next);
        selectedKey = def.key || (days[0] && days[0].key) || '';
      } else if (!days.some(x => x.key === selectedKey)) {
        manual = false;
        selectedKey = (today.l.length ? today : next).key || '';
      }
      if (live) trackChanges(); // только успешная загрузка создаёт историю
    } catch (e) {
      live = false;
      if (!S.at) S = { today: { l: [], src: '' }, next: { l: [], src: '' }, days: [], at: null };
    } finally {
      busy = false;
      if (rf) rf.classList.remove('spinning');
      renderTabs();
      draw();
    }
  }

  function renderTabs() {
    const t = $('dateTabs'), today = dateKey(new Date());
    if (!t) return;
    const sig = S.days.map(x => x.key + ':' + x.l.length).join('|') + '|' + selectedKey + '|' + today;
    if (sig === lastTabsKey) return;
    lastTabsKey = sig;
    t.innerHTML = S.days.map(x =>
      '<button class="date-chip' + (x.key === selectedKey ? ' active' : '') + (x.key === today ? ' today' : '') + '" type="button" data-date="' + x.key + '"><small>' + DS[x.d.getDay()] + '</small><strong>' + x.key + '</strong></button>'
    ).join('');
    t.querySelectorAll('[data-date]').forEach(b => { b.onclick = () => { selectedKey = b.dataset.date; manual = true; renderTabs(); draw(); }; });
  }
  function shiftDay(dir) {
    const i = S.days.findIndex(x => x.key === selectedKey);
    if (i < 0) return;
    const next = S.days[i + dir];
    if (!next) return;
    selectedKey = next.key;
    manual = true;
    renderTabs();
    draw();
  }

  /* ---------- группы ---------- */
  function mine(list) {
    const g = store.get('groups', {}) || {};
    return list.map(x => {
      const s = x.s.split('/');
      if (s.length < 2) return x;
      const t = x.t.split('/');
      const hit = s.map((p, i) => i).filter(i => {
        const n = /англ/i.test(s[i]) ? g.en : /икт/i.test(s[i]) ? g.ict : 0;
        return n && s[i].trim().endsWith(String(n));
      });
      if (hit.length !== 1) return x;
      const i = hit[0];
      return Object.assign({}, x, { s: s[i].trim(), t: (t[i] || x.t).trim() });
    });
  }
  function paintGroups() {
    const g = store.get('groups', {}) || {};
    document.querySelectorAll('[data-g]').forEach(b => b.setAttribute('aria-pressed', String((g[b.dataset.g] || 0) === +b.dataset.n)));
  }

  /* ---------- текущий урок (логика исходного проекта) ---------- */
  function calc() {
    const n = new Date(), m = n.getHours() * 60 + n.getMinutes() + n.getSeconds() / 60;
    const L = mine(S.today.l);
    const i = L.findIndex(x => m >= x.a && m < x.b), cur = L[i];
    const nx = L.find(x => x.a > m), nd = mine(S.next.l)[0];
    const ndTxt = nd ? cap(DL[S.next.d.getDay()]) + ', ' + f(nd.a) + ' – ' + nd.s : '';
    const V = {
      n: n, m: m, L: L, cur: cur,
      date: DS[n.getDay()] + ' · ' + n.getDate() + ' ' + MS[n.getMonth()] + ' · ' + p2(n.getHours()) + ':' + p2(n.getMinutes())
    };
    if (cur) {
      const after = L.find(x => x.a >= cur.b);
      const left = Math.max(0, Math.ceil(cur.b - m));
      Object.assign(V, {
        lab: 'Сейчас идёт урок', subj: cur.s, teach: cur.t, time: f(cur.a) + ' – ' + f(cur.b),
        pill: 'До конца ' + left + ' мин', remaining: 'Осталось: ' + p2(Math.floor(left / 60)) + ':' + p2(left % 60),
        fill: clamp((m - cur.a) / (cur.b - cur.a), 0, 1),
        now: cur.s, nowt: 'до ' + f(cur.b),
        nxt: after ? after.s : (nd ? nd.s : 'Уроки закончились'),
        nxtt: after ? f(after.a) + ' – ' + f(after.b) : ndTxt
      });
    } else if (nx) {
      const before = L.length && m < L[0].a, left = Math.max(0, Math.ceil(nx.a - m));
      Object.assign(V, {
        lab: before ? 'До начала уроков' : 'Перемена', subj: nx.s, teach: nx.t, time: f(nx.a) + ' – ' + f(nx.b),
        pill: (before ? 'До первого урока ' : 'До следующего урока ') + left + ' мин',
        remaining: 'До начала: ' + p2(Math.floor(left / 60)) + ':' + p2(left % 60), fill: 0,
        now: before ? 'Уроки ещё не начались' : 'Перемена',
        nowt: before ? 'Первый урок в ' + f(nx.a) : 'До ' + f(nx.a),
        nxt: nx.s, nxtt: f(nx.a) + ' — ' + f(nx.b)
      });
    } else {
      Object.assign(V, {
        lab: 'Сегодня', subj: L.length ? 'Уроки закончились' : 'Уроков нет', teach: '', time: '',
        pill: nd ? 'Дальше: ' + ndTxt : 'Нет данных о следующих уроках',
        remaining: '', fill: 0,
        now: L.length ? 'Уроки закончились' : 'Нет занятий', nowt: '',
        nxt: nd ? nd.s : '—', nxtt: nd ? cap(DL[S.next.d.getDay()]) + ', ' + f(nd.a) + ' – ' + f(nd.b) : ''
      });
    }
    return V;
  }

  const SUBJECT_ICONS = [
    [/физ.?культ|физра|спорт/i, 'i-run'], [/англ/i, 'i-globe'], [/русск|литер/i, 'i-book-open'],
    [/матем|геометр|алгебр/i, 'i-calc'], [/физик/i, 'i-atom'], [/хими/i, 'i-flask'],
    [/биолог/i, 'i-leaf'], [/геогр/i, 'i-globe'], [/истор/i, 'i-landmark'],
    [/информат|икт|компьютер|computer/i, 'i-monitor'], [/музык/i, 'i-music'],
    [/изо|рисован/i, 'i-palette'], [/труд/i, 'i-wrench'], [/разговор/i, 'i-mic']
  ];
  const iconCache = new Map();
  function iconFor(s) {
    const key = s || '';
    if (iconCache.has(key)) return iconCache.get(key);
    const found = SUBJECT_ICONS.find(p => p[0].test(key));
    const icon = found ? found[1] : 'i-book-open';
    iconCache.set(key, icon);
    return icon;
  }
  function setIcon(id, symbol) {
    const el = $(id);
    if (!el || el.dataset.icon === symbol) return;
    el.dataset.icon = symbol;
    el.innerHTML = '<svg aria-hidden="true"><use href="#' + symbol + '"></use></svg>';
  }

  function setText(id, value) {
    const el = $(id);
    if (el && el.textContent !== value) el.textContent = value;
  }

  function draw() {
    const V = calc();
    setText('fullDate', dateLong(V.n));
    setText('weekday', cap(DL[V.n.getDay()]));
    setText('lab', V.lab);
    setText('subj', V.subj);
    setText('teach', V.teach || '');
    setText('time', V.time || '');
    setText('remaining', V.remaining || '');
    const heroMeta = document.querySelector('.hero-meta');
    if (heroMeta) heroMeta.hidden = !V.time && !V.remaining;
    const heroCard = document.querySelector('.hero-card');
    if (heroCard) heroCard.classList.toggle('is-empty', !V.time);
    const progressEl = $('progress');
    if (progressEl) progressEl.hidden = !V.time;
    setIcon('subjectIcon', iconFor(V.subj));
    setText('next', V.nxt);
    setText('nextt', V.nxtt || '');
    setIcon('nextIcon', V.nxt && V.nxt !== '—' && V.nxt !== 'Уроки закончились' ? iconFor(V.nxt) : 'i-arrow-right');

    const fill = $('fill');
    const transform = 'scaleX(' + V.fill.toFixed(3) + ')';
    if (fill && fill.style.transform !== transform) fill.style.transform = transform;
    const progress = $('progress');
    if (progress) {
      const now = String(Math.round(V.fill * 100));
      if (progress.getAttribute('aria-valuenow') !== now) progress.setAttribute('aria-valuenow', now);
    }

    const day = S.days.find(x => x.key === selectedKey) || S.today;
    const src = Object.assign({}, day, { l: mine(day.l) });
    const isToday = src.key === dateKey(new Date());
    setText('dayhText', isToday ? 'Расписание на сегодня' : 'Расписание · ' + DS[src.d.getDay()] + ' · ' + src.key);
    setText('dayCount', src.l.length ? src.l.length + ' уроков' : 'нет данных');

    const listKey = selectedKey + '|' + (S.at ? S.at.getTime() : 0) + '|' + (V.cur ? V.cur.a : 'x') + '|' + (V.nx ? V.nx.a : 'y') + '|' +
      src.l.map(x => x.a + '-' + x.b + x.s + x.t).join('~');
    if (listKey !== lastListKey) {
      lastListKey = listKey;
      let out = '';
      if (src.l.length) {
        src.l.forEach((x, idx) => {
          const on = isToday && V.cur && V.cur.a === x.a;
          const nextOne = isToday && !V.cur && V.nx && V.nx.a === x.a;
          const done = isToday && x.b <= V.m;
          const badge = on ? '<span class="lesson-badge now">Сейчас</span>' : nextOne ? '<span class="lesson-badge next">Дальше</span>' : done ? '<span class="check" aria-label="Урок прошёл">✓</span>' : '';
          out += '<li class="' + (on ? 'on' : done ? 'done' : '') + '">' +
            '<span class="num">' + (idx + 1) + '</span>' +
            '<div class="lesson-info"><b>' + esc(x.s) + '</b>' + (x.t ? '<small>' + esc(x.t) + '</small>' : '') + '</div>' +
            '<time>' + f(x.a) + '–' + f(x.b) + '</time>' + badge + '</li>';
        });
      } else {
        out = '<li class="empty-row">Нет данных за этот день. Проверьте соединение или нажмите «Обновить».</li>';
      }
      $('list').innerHTML = out;
    }

    let text, fresh;
    if (!S.at) { text = 'Расписание не загружено — проверьте соединение'; fresh = 'Нет данных'; }
    else if (live) { text = 'Обновлено: ' + S.at.getDate() + ' ' + MG[S.at.getMonth()] + ', ' + p2(S.at.getHours()) + ':' + p2(S.at.getMinutes()); fresh = 'Данные актуальны'; }
    else { text = 'Нет связи · показано сохранённое'; fresh = 'Нет соединения'; }
    setText('status', text);
    setText('freshness', fresh);
    const freshEl = $('freshness');
    if (freshEl) freshEl.parentElement.classList.toggle('off', !live);

    renderPadCard(false);
    renderJournal();
    renderStatsCard();
  }

  /* ---------- карточки дашборда ---------- */
  let padDirty = false;
  function currentNote() {
    const notes = getNotes(), id = activeNoteId();
    return notes.find(x => x.id === id) || notes[0] || null;
  }
  function renderPadCard(force) {
    const ta = $('quickPad');
    if (!ta) return;
    const note = currentNote();
    const value = note ? note.text : '';
    if (force || (!padDirty && document.activeElement !== ta && ta.value !== value)) ta.value = value;
    const status = $('padStatus');
    if (status && (!padDirty || force)) {
      const text = note && note.at ? 'Сохранено ' + new Date(note.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : 'Не сохранено';
      if (status.textContent !== text) status.textContent = text;
    }
    lastPadNote = note ? note.id : '';
  }
  function savePadCard() {
    const ta = $('quickPad');
    if (!ta) return;
    const notes = getNotes(), id = activeNoteId();
    let note = notes.find(x => x.id === id) || notes[0] || null;
    const text = ta.value;
    const firstLine = text.split('\n').map(s => s.trim()).find(Boolean);
    const at = new Date().toISOString();
    if (note) { note.text = text; note.at = at; if (!note.title) note.title = firstLine || 'Заметка'; }
    else {
      note = { id: 'n' + Date.now() + Math.random().toString(36).slice(2, 6), title: firstLine || 'Заметка', text: text, at: at };
      notes.unshift(note);
    }
    if (saveNotes(notes)) {
      setActiveNoteId(note.id);
      padDirty = false;
      renderPadCard(true);
      if (currentPanel === 'pad') renderPanel('pad');
      toast('Заметка сохранена');
    } else toast('Не удалось сохранить заметку', 'error');
  }
  function clearPadCard() {
    const notes = getNotes(), note = currentNote();
    if (note) { note.text = ''; note.at = new Date().toISOString(); saveNotes(notes); }
    padDirty = false;
    const ta = $('quickPad');
    if (ta) ta.value = '';
    renderPadCard(true);
    if (currentPanel === 'pad') renderPanel('pad');
    toast('Заметка очищена');
  }
  function renderJournal() {
    const list = $('journalList');
    if (!list) return;
    const saved = store.get('log', []);
    const logs = Array.isArray(saved) ? saved : [];
    const sig = logs.length + '|' + logs.slice(0, 3).map(e => e.id).join('~');
    if (sig === lastJournalKey) return;
    lastJournalKey = sig;
    if (!logs.length) {
      list.innerHTML = '<li class="journal-empty">Изменений пока нет — журнал заполнится при обновлении расписания.</li>';
      return;
    }
    list.innerHTML = logs.slice(0, 3).map(e => {
      const before = Array.isArray(e.before) ? e.before : [];
      const after = Array.isArray(e.after) ? e.after : [];
      const at = new Map(before.map(x => [x.a, x])), now = new Map(after.map(x => [x.a, x]));
      let type = 'change', title = 'Изменение урока', detail = '';
      const added = after.find(x => !at.has(x.a)), removed = before.find(x => !now.has(x.a));
      const swap = after.find(x => at.has(x.a) && (at.get(x.a).s !== x.s || at.get(x.a).t !== x.t));
      if (swap) {
        const old = at.get(swap.a);
        title = old.s === swap.s ? 'Другой учитель' : 'Замена урока';
        detail = f(swap.a) + ': ' + (old.s === swap.s ? swap.s : old.s + ' → ' + swap.s);
      } else if (added) { type = 'add'; title = 'Добавлен урок'; detail = f(added.a) + ': ' + added.s; }
      else if (removed) { type = 'remove'; title = 'Отменён урок'; detail = f(removed.a) + ': ' + removed.s; }
      const d = new Date(e.at);
      return '<li><span class="dot ' + type + '"></span><div><b>' + esc(title) + '</b><small>' + esc(detail) + '</small></div><time>' + esc(e.date) + ' · ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + '</time></li>';
    }).join('');
  }
  function renderStatsCard() {
    const days = S.days || [], counts = {};
    let total = 0;
    days.forEach(d => (d.l || []).forEach(x => { counts[x.s] = (counts[x.s] || 0) + 1; total++; }));
    const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const pct = total && top ? Math.round(counts[top] / total * 100) : 0;
    setText('statTotal', String(total));
    setText('statTop', top || '—');
    setText('statTopPct', pct ? pct + '%' : '—');
    const sig = days.map(d => d.key + ':' + d.l.length).join('|');
    if (sig === lastStatsKey) return;
    lastStatsKey = sig;
    const max = Math.max(1, ...days.map(d => (d.l || []).length));
    const today = dateKey(new Date());
    const bars = $('statBars');
    if (bars) {
      bars.innerHTML = days.length ? days.map(d =>
        '<div class="bar' + (d.key === today ? ' today' : '') + '"><i style="height:' + Math.max(6, Math.round((d.l || []).length / max * 72)) + '%"></i><span>' + DS[d.d.getDay()] + '</span></div>'
      ).join('') : '<div class="journal-empty">Нет данных</div>';
    }
  }

  /* ---------- уведомления ---------- */
  function toast(msg, type) {
    const box = $('toast');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    box.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 3200);
  }

  function updateBell() {
    const b = $('nt');
    const on = raw.get('nt') === '1' && 'Notification' in window && Notification.permission === 'granted';
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Выключить уведомления' : 'Включить уведомления');
  }

  async function notify() {
    if (raw.get('nt') !== '1') return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const V = calc();
    const lesson = V.cur || V.nx;
    if (!lesson) return;
    const key = dateKey(new Date()) + '|' + lesson.a + '|' + lesson.s + '|' + (V.cur ? 'now' : 'next');
    if (raw.get('lastNotice') === key) return;
    const at = Number(raw.get('noticeAt') || 0);
    if (Date.now() - at < 4 * 60 * 1000) return; // не чаще раза в 4 минуты
    raw.set('lastNotice', key);
    raw.set('noticeAt', String(Date.now()));
    const title = (V.cur ? 'Идёт урок: ' : 'Скоро урок: ') + lesson.s;
    const body = [lesson.t, 'Время: ' + f(lesson.a) + ' — ' + f(lesson.b), V.cur ? V.pill : 'Начало в ' + f(lesson.a)].filter(Boolean).join('\n');
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) await reg.showNotification(title, { body: body, tag: 'lesson-7a', icon: './icon-192.png', badge: './icon-192.png', data: { url: './' } });
      else new Notification(title, { body: body, tag: 'lesson-7a', icon: './icon-192.png' });
    } catch (e) {
      try { new Notification(title, { body: body, tag: 'lesson-7a' }); } catch (e2) { /* уведомление не критично */ }
    }
  }

  async function toggleNotifications() {
    if (!('Notification' in window)) { toast('Этот браузер не поддерживает уведомления', 'error'); return; }
    if (!window.isSecureContext && location.protocol !== 'https:') {
      toast('Уведомления требуют HTTPS (или localhost)', 'error');
      return;
    }
    if (raw.get('nt') === '1') { raw.set('nt', '0'); updateBell(); toast('Уведомления выключены'); return; }
    let perm = Notification.permission;
    if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; } }
    if (perm !== 'granted') {
      raw.set('nt', '0'); updateBell();
      toast(perm === 'denied' ? 'Разрешение запрещено в настройках браузера' : 'Разрешение не получено', 'error');
      return;
    }
    raw.set('nt', '1'); updateBell(); toast('Уведомления включены'); notify();
  }

  /* ---------- темы ---------- */
  const META_COLORS = { night: '#050a1e', day: '#dce9fb', purple: '#160829', graphite: '#0a0e14' };
  function setTheme(t) {
    if (THEMES.indexOf(t) < 0) t = 'night';
    document.documentElement.dataset.theme = t;
    raw.set('theme', t);
    document.querySelectorAll('[data-theme-choice]').forEach(b => {
      const selected = b.dataset.themeChoice === t;
      b.classList.toggle('selected', selected);
      if (b.classList.contains('side-swatch')) b.setAttribute('aria-pressed', String(selected));
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', META_COLORS[t]);
    const th = $('th');
    if (th) th.setAttribute('aria-label', 'Оформление: ' + THEME_NAMES[t]);
    const themeLabel = $('themeLabel');
    if (themeLabel) themeLabel.textContent = THEME_NAMES[t] + ' тема';
    if (currentPanel === 'theme') renderPanel('theme');
  }

  /* ---------- студия оформления ---------- */
  function computedStyleValues() {
    const cs = getComputedStyle(document.documentElement);
    const num = (k, d) => { const v = parseFloat(cs.getPropertyValue(k)); return Number.isFinite(v) ? v : d; };
    return {
      blur: num('--blur', 26), radius: num('--radius', 26), scale: num('--scale', 1),
      opacity: num('--glass-a', .12), accent: (cs.getPropertyValue('--acc').trim() || '#9cc4ff')
    };
  }
  function applyStyle(s) {
    const r = document.documentElement.style;
    r.setProperty('--blur', s.blur + 'px');
    r.setProperty('--radius', s.radius + 'px');
    r.setProperty('--scale', String(s.scale));
    r.setProperty('--glass-a', String(s.opacity));
    r.setProperty('--acc', s.accent);
  }
  function resetStyle() {
    const r = document.documentElement.style;
    ['--blur', '--radius', '--scale', '--glass-a', '--acc'].forEach(k => r.removeProperty(k));
    store.del('style');
  }
  function initStyle() {
    const saved = store.get('style', null);
    if (saved && typeof saved === 'object') applyStyle(Object.assign(computedStyleValues(), saved));
  }

  /* ---------- панели ---------- */
  const overlay = $('nova-overlay'), content = $('nova-content');
  const COMMANDS = [
    ['Расписание', 'schedule', 'Показать расписание на выбранный день'],
    ['Обновление', 'refresh', 'Загрузить расписание заново'],
    ['Студия оформления', 'studio', 'Размытие, скругление, масштаб, цвет'],
    ['Заметки', 'pad', 'Несколько заметок с ручным сохранением'],
    ['Статистика', 'stats', 'Дни, уроки и нагрузка'],
    ['История изменений', 'log', 'Что изменилось в расписании'],
    ['Темы', 'theme', 'Ночная, светлая, фиолетовая, графитовая']
  ];
  function setNavActive(name) {
    document.querySelectorAll('.rail-item').forEach(b => {
      const active = name === 'schedule' ? b.dataset.action === 'schedule' : b.dataset.open === name;
      b.classList.toggle('active', active);
    });
    document.querySelectorAll('.dock-btn').forEach(b => {
      const active = name === 'schedule' ? b.dataset.action === 'schedule' : b.dataset.open === name;
      b.classList.toggle('active', active);
    });
  }
  function openPanel(name) {
    const menu = $('themeMenu');
    if (menu) menu.hidden = true;
    $('th').setAttribute('aria-expanded', 'false');
    currentPanel = name;
    overlay.hidden = false;
    document.body.classList.add('locked');
    setNavActive(name);
    renderPanel(name);
  }
  function closePanel() {
    overlay.hidden = true;
    document.body.classList.remove('locked');
    currentPanel = '';
    setNavActive('schedule');
  }
  function renderPanel(name) {
    if (!PANEL_BUILD[name]) name = 'command';
    currentPanel = name;
    content.innerHTML = PANEL_BUILD[name]();
    wirePanel(name);
    const first = content.querySelector('input, textarea, button');
    if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
  }
  /* заметки: несколько вкладок, сохранение только по кнопке */
  function getNotes() {
    let notes = store.get('notes', null);
    if (!Array.isArray(notes)) {
      const legacy = String(store.get('pad', '') || '');
      notes = legacy ? [{ id: 'n' + Date.now(), title: 'Заметка 1', text: legacy, at: new Date().toISOString() }] : [];
      store.set('notes', notes);
    }
    return notes;
  }
  function saveNotes(notes) { return store.set('notes', notes); }
  function activeNoteId() { return store.get('activeNote', null); }
  function setActiveNoteId(id) { store.set('activeNote', id); }

  const PANEL_BUILD = {
    command() {
      return '<h2 id="panelTitle">Командный центр</h2><p class="muted">Поиск действий и быстрый доступ ко всем инструментам.</p>' +
        '<input id="nova-search" class="search" type="search" placeholder="Например: темы, заметки, обновить…" autocomplete="off">' +
        '<div id="nova-results" class="results"></div><p class="muted">Ctrl/⌘ + K — команды · Alt + Q — заметки · Esc — закрыть</p>';
    },
    studio() {
      const s = store.get('style', null) || computedStyleValues();
      const field = (id, label, min, max, step, val, unit) =>
        '<div class="field"><label for="s-' + id + '">' + label + ' <b id="v-' + id + '">' + val + unit + '</b></label>' +
        '<input id="s-' + id + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"></div>';
      return '<h2 id="panelTitle">Студия оформления</h2><p class="muted">Изменения применяются сразу и сохраняются в этом браузере.</p>' +
        field('blur', 'Размытие стекла', 0, 40, 1, s.blur, ' px') +
        field('radius', 'Скругление карточек', 14, 38, 1, s.radius, ' px') +
        field('scale', 'Масштаб текста', .9, 1.2, .05, s.scale, '×') +
        field('opacity', 'Прозрачность стекла', 4, 75, 1, Math.round(s.opacity * 100), '%') +
        '<div class="field"><label for="s-accent">Акцентный цвет</label><input id="s-accent" type="color" value="' + esc(s.accent) + '"></div>' +
        '<div class="actions"><button class="action primary" type="button" data-action="reset-style">Сбросить настройки</button></div>';
    },
    pad() {
      const notes = getNotes(), activeId = activeNoteId();
      const active = notes.find(x => x.id === activeId) || null;
      let html = '<h2 id="panelTitle">Заметки</h2><p class="muted">Напишите текст и нажмите «Сохранить» — заметка появится вкладкой. Можно создать сколько угодно заметок.</p>';
      html += '<div class="note-tabs" role="tablist" aria-label="Вкладки заметок">';
      html += notes.map(n => '<button class="note-tab' + (active && n.id === active.id ? ' active' : '') + '" type="button" role="tab" data-action="load-note" data-id="' + esc(n.id) + '">' + esc(n.title || 'Без названия') + '</button>').join('');
      html += '<button class="note-tab add" type="button" data-action="new-note">+ Новая</button></div>';
      html += '<div class="field"><label for="note-title">Название</label><input id="note-title" type="text" maxlength="60" placeholder="Например: домашнее задание" value="' + esc(active ? active.title : '') + '"></div>';
      html += '<div class="field"><label for="nova-pad">Текст</label><textarea id="nova-pad" placeholder="Домашнее задание, идея, напоминание…">' + esc(active ? active.text : '') + '</textarea></div>';
      html += '<p id="pad-status" class="pad-status">' + (active && active.at ? 'Сохранено: ' + esc(new Date(active.at).toLocaleString('ru-RU')) : 'Новая заметка — ещё не сохранена') + '</p>';
      html += '<div class="actions"><button class="action primary" type="button" data-action="save-note">Сохранить</button>';
      if (active) html += '<button class="action danger" type="button" data-action="delete-note">Удалить</button>';
      html += '</div>';
      return html;
    },
    stats() {
      const days = S.days || [], counts = {};
      let total = 0;
      days.forEach(d => (d.l || []).forEach(x => { counts[x.s] = (counts[x.s] || 0) + 1; total++; }));
      const top = Object.keys(counts).map(k => [k, counts[k]]).sort((a, b) => b[1] - a[1]);
      const max = Math.max(1, ...top.map(x => x[1]));
      const maxDay = Math.max(1, ...days.map(d => (d.l || []).length));
      let html = '<h2 id="panelTitle">Статистика расписания</h2><p class="muted">Только реально загруженные дни (ближайшие учебные). Оценки и данные за четверть здесь отсутствуют.</p>' +
        '<div class="stats-grid"><div class="stat"><span>Дней загружено</span><b>' + days.length + '</b></div>' +
        '<div class="stat"><span>Всего уроков</span><b>' + total + '</b></div></div>';
      html += '<h3>Уроки по предметам</h3>';
      html += top.length ? '<div class="subject-list">' + top.map(([n, c]) =>
        '<div class="subject-row"><span class="name">' + esc(n) + '</span><span class="num">' + c + '</span>' +
        '<div class="meter"><i style="width:' + (c / max * 100).toFixed(1) + '%"></i></div></div>').join('') + '</div>' : '<div class="empty">Нет данных об уроках</div>';
      html += '<h3>Нагрузка по дням</h3>';
      html += days.length ? '<div class="subject-list">' + days.map(d =>
        '<div class="subject-row"><span class="name">' + esc(d.key) + ' · ' + DS[d.d.getDay()] + '</span><span class="num">' + (d.l || []).length + '</span>' +
        '<div class="meter"><i style="width:' + (((d.l || []).length) / maxDay * 100).toFixed(1) + '%"></i></div></div>').join('') + '</div>' : '<div class="empty">Нет загруженных дней</div>';
      if (!days.length) html += '<div class="note">Проверьте соединение и нажмите «Обновить» — источник временно недоступен.</div>';
      return html;
    },
    log() {
      const logs = store.get('log', []);
      let html = '<h2 id="panelTitle">История изменений</h2><p class="muted">Сравнение с предыдущим сохранённым расписанием при каждой успешной загрузке. Хранится только в этом браузере.</p>';
      if (!logs.length) return html + '<div class="empty">Изменений пока нет. При первом запуске сохраняется исходное расписание.</div>';
      const lessons = a => (Array.isArray(a) ? a : []).map(x => typeof x === 'string' ? x : (f(x.a) + ' ' + x.s + (x.t ? ' · ' + x.t : ''))).join('\n') || '—';
      html += '<ul class="log-list">' + logs.map(e =>
        '<li class="log-entry"><b>' + esc(e.date) + '</b><div class="when">Обнаружено: ' + esc(new Date(e.at).toLocaleString('ru-RU')) + '</div>' +
        '<div class="diff before"><b>Было</b>' + esc(lessons(e.before)) + '</div>' +
        '<div class="diff after"><b>Стало</b>' + esc(lessons(e.after)) + '</div></li>').join('') + '</ul>';
      return html;
    },
    theme() {
      return '<h2 id="panelTitle">Темы оформления</h2><p class="muted">Тема применяется без перезагрузки и запоминается в браузере.</p>' +
        '<div class="theme-grid">' + THEMES.map(t =>
          '<button class="theme-card' + (document.documentElement.dataset.theme === t ? ' selected' : '') + '" type="button" data-action="theme-' + t + '">' +
          '<i class="swatch swatch-' + t + '"></i>' + THEME_NAMES[t] + '</button>').join('') + '</div>';
    }
  };

  function wirePanel(name) {
    if (name === 'command') {
      const inp = $('nova-search'), out = $('nova-results');
      const paint = () => {
        const q = inp.value.trim().toLowerCase();
        const list = COMMANDS.filter(x => (x[0] + ' ' + x[2]).toLowerCase().includes(q));
        out.innerHTML = list.length ? list.map(x => '<button class="action" type="button" data-action="' + x[1] + '" title="' + esc(x[2]) + '">' + esc(x[0]) + '</button>').join('') : '<span class="muted">Ничего не найдено</span>';
      };
      inp.oninput = paint;
      paint();
    }
    if (name === 'studio') {
      const s = store.get('style', null) || computedStyleValues();
      const map = { blur: 'px', radius: 'px', scale: '×', opacity: '%', accent: '' };
      Object.keys(map).forEach(k => {
        const el = $('s-' + k);
        if (!el) return;
        el.oninput = () => {
          s[k] = k === 'accent' ? el.value : k === 'opacity' ? Number(el.value) / 100 : Number(el.value);
          store.set('style', s);
          applyStyle(s);
          const label = $('v-' + k);
          if (label) label.textContent = k === 'opacity' ? Math.round(s.opacity * 100) + '%' : k === 'scale' ? s.scale.toFixed(2).replace(/0$/, '') + '×' : s[k] + map[k];
        };
      });
    }
    if (name === 'pad') {
      const ta = $('nova-pad');
      if (ta) ta.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && (e.key || '').toLowerCase() === 's') { e.preventDefault(); handleAction('save-note'); }
      });
    }
  }

  function handleAction(a, el) {
    if (a === 'schedule') { closePanel(); setNavActive('schedule'); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (a === 'scroll-schedule') { closePanel(); setNavActive('schedule'); const card = $('scheduleCard'); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (a === 'refresh') { closePanel(); load(); toast('Обновляем расписание…'); return; }
    if (a === 'notifications') { toggleNotifications(); return; }
    if (a === 'save-note') {
      const titleEl = $('note-title'), textEl = $('nova-pad');
      if (!titleEl || !textEl) return;
      const notes = getNotes(), id = activeNoteId();
      const title = titleEl.value.trim() || 'Заметка ' + (notes.length + 1);
      const text = textEl.value, at = new Date().toISOString();
      let note = notes.find(x => x.id === id);
      if (note) { note.title = title; note.text = text; note.at = at; }
      else {
        note = { id: 'n' + Date.now() + Math.random().toString(36).slice(2, 6), title: title, text: text, at: at };
        notes.unshift(note);
      }
      if (saveNotes(notes)) { setActiveNoteId(note.id); padDirty = false; renderPanel('pad'); renderPadCard(true); toast('Заметка сохранена'); }
      else toast('Не удалось сохранить заметку', 'error');
      return;
    }
    if (a === 'new-note') { setActiveNoteId(null); renderPanel('pad'); renderPadCard(true); return; }
    if (a === 'load-note') { setActiveNoteId(el && el.dataset.id); renderPanel('pad'); renderPadCard(true); return; }
    if (a === 'delete-note') {
      const notes = getNotes(), next = notes.filter(x => x.id !== activeNoteId());
      saveNotes(next);
      setActiveNoteId(next.length ? next[0].id : null);
      renderPanel('pad'); renderPadCard(true); toast('Заметка удалена');
      return;
    }
    if (a === 'reset-style') { resetStyle(); renderPanel('studio'); toast('Настройки оформления сброшены'); return; }
    if (a.indexOf('theme-') === 0) { setTheme(a.slice(6)); return; }
    if (PANEL_BUILD[a]) openPanel(a);
  }

  /* ---------- история изменений ---------- */
  function snapshot() {
    return (S.days || []).filter(d => d.l && d.l.length).map(d => ({
      date: d.key, lessons: d.l.map(x => ({ a: x.a, b: x.b, s: x.s, t: x.t }))
    }));
  }
  function trackChanges() {
    if (!live) return;
    const current = snapshot();
    if (!current.length) return;
    const old = store.get('baseline', null);
    if (old && Array.isArray(old)) {
      const map = new Map(old.map(d => [d.date, d]));
      const saved = store.get('log', []);
      const logs = Array.isArray(saved) ? saved : [];
      let added = 0;
      current.forEach(d => {
        const prev = map.get(d.date);
        if (prev && JSON.stringify(prev.lessons) !== JSON.stringify(d.lessons)) {
          const id = d.date + '|' + d.lessons.map(x => x.a + x.s).join('~');
          if (!logs.some(x => x.id === id)) {
            logs.unshift({ id: id, date: d.date, at: new Date().toISOString(), before: prev.lessons, after: d.lessons });
            added++;
          }
        }
      });
      if (added) store.set('log', logs.slice(0, 60));
    }
    store.set('baseline', current);
  }

  /* ---------- события ---------- */
  $('rf').addEventListener('click', () => load());
  $('nt').addEventListener('click', toggleNotifications);
  $('padSave').addEventListener('click', savePadCard);
  $('padClear').addEventListener('click', clearPadCard);
  $('quickPad').addEventListener('input', () => { padDirty = true; setText('padStatus', 'Не сохранено'); });
  $('dayPrev').addEventListener('click', () => shiftDay(-1));
  $('dayNext').addEventListener('click', () => shiftDay(1));
  $('th').addEventListener('click', () => {
    const m = $('themeMenu'), open = m.hidden;
    m.hidden = !open;
    $('th').setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', e => {
    const op = e.target.closest('[data-open]');
    if (op) { openPanel(op.dataset.open); return; }
    const cl = e.target.closest('[data-close]');
    if (cl) { closePanel(); return; }
    const act = e.target.closest('[data-action]');
    if (act) { handleAction(act.dataset.action, act); return; }
    const tc = e.target.closest('[data-theme-choice]');
    if (tc) {
      setTheme(tc.dataset.themeChoice);
      $('themeMenu').hidden = true;
      $('th').setAttribute('aria-expanded', 'false');
      return;
    }
    if (!e.target.closest('.theme-wrap')) { $('themeMenu').hidden = true; $('th').setAttribute('aria-expanded', 'false'); }
  });
  document.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'k') { e.preventDefault(); openPanel('command'); return; }
    if (e.altKey && k === 'q') { e.preventDefault(); openPanel('pad'); return; }
    if (e.key === 'Escape') { closePanel(); $('themeMenu').hidden = true; $('th').setAttribute('aria-expanded', 'false'); return; }
    if (e.key === 'Tab' && !overlay.hidden) {
      const items = Array.from(overlay.querySelectorAll('button:not([disabled]), input, textarea, [tabindex]:not([tabindex="-1"])')).filter(x => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (!S.at || Date.now() - S.at.getTime() > 120000) load(); else draw();
  });

  $('groups').addEventListener('click', e => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    const g = store.get('groups', {}) || {};
    g[b.dataset.g] = +b.dataset.n;
    store.set('groups', g);
    paintGroups();
    draw();
  });

  /* ---------- запуск ---------- */
  paintGroups();
  setTheme(document.documentElement.dataset.theme || 'night');
  initStyle();
  updateBell();
  load();
  setInterval(() => load(), EVERY); // автообновление раз в 10 минут
  setInterval(() => { if (!document.hidden) draw(); }, 15000); // не рисуем в фоне
  setInterval(() => notify(), 60000); // уведомления работают и при скрытой вкладке

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then(() => {
        navigator.serviceWorker.addEventListener('message', e => {
          if (e.data && e.data.type === 'open-panel') openPanel(e.data.panel || 'command');
        });
      }).catch(() => { /* Service Worker не обязателен для работы сайта */ });
    });
  }
})();
