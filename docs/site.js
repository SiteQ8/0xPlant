/* The front page: the language of the page, and the plant that runs on its first screen.
   The plant is plantsim.js and what watches it is app-live.js, the same two files behind the console and the operator screen. */
(() => {
  'use strict';
  const root = document.documentElement;
  const $ = (sel, el = document) => el.querySelector(sel);
  const arabic = () => root.lang === 'ar';
  const say = (pair) => pair[arabic() ? 0 : 1];
  const TITLE = ['0xPlant، محطة مياه تعمل في متصفحك', '0xPlant, a water works that runs in your browser'];

  /* ---- the drawing: three sections of 400 by 248 whose pipes meet, mirrored on the Arabic page ---- */
  const W = 400;
  const X = (x) => (arabic() ? W - x : x);
  const line = (pts) => 'M' + pts.map(([x, y]) => `${X(x)} ${y}`).join('L');
  const pipe = (key, pts, cls = '') => `<path class="pipe" d="${line(pts)}"/><path class="flow ${cls}" data-flow="${key}" d="${line(pts)}"/>`;
  const label = (x, y, pair, cls = '') => `<text x="${X(x)}" y="${y}" class="${cls}">${Array.isArray(pair) ? say(pair) : pair}</text>`;
  const value = (id, x, y, cls = 'big') => `<text id="${id}" x="${X(x)}" y="${y}" class="${cls}"></text>`;
  const pump = (id, x, y, r = 18) => { const s = arabic() ? -1 : 1, c = X(x); return `<g class="pump" id="${id}"><circle cx="${c}" cy="${y}" r="${r}"/><path d="M${c - s * r * .42} ${y - r * .58}L${c + s * r * .66} ${y}L${c - s * r * .42} ${y + r * .58}Z"/></g>`; };
  const TOP = 86, DEEP = 130;
  const tank = (id, x, w) => { const l = Math.min(X(x), X(x + w)); return `<g id="${id}"><rect class="tank" x="${l}" y="${TOP}" width="${w}" height="${DEEP}"/><rect class="water" x="${l + 1}" y="${TOP + DEEP - 1}" width="${w - 2}" height="0"/></g>`; };
  const wave = (x0, x1, y) => { const pts = []; for (let i = 0; i <= 40; i++) pts.push([x0 + (x1 - x0) * i / 40, +(y + 4 * Math.sin(i / 40 * Math.PI * 6)).toFixed(1)]); return `<path class="river" d="${line(pts)}"/>`; };
  const DRAW = {
    'PLC-001': () => wave(8, 66, 196) + label(38, 172, ['النهر', 'River']) + pipe('river', [[66, 196], [160, 196], [160, 60], [250, 60], [250, 86]]) + pump('p101', 106, 196) + label(106, 238, 'P-101')
      + pipe('transfer', [[310, 196], [400, 196]]) + tank('t101', 190, 120) + value('v101', 250, 158) + label(250, 238, ['خزان المأخذ T-101', 'Intake tank T-101']),
    'PLC-002': () => pipe('transfer', [[0, 196], [176, 196], [176, 60], [290, 60], [290, 86]]) + pump('p202', 44, 196) + label(44, 238, 'P-202')
      + `<rect class="vessel" x="${Math.min(X(88), X(144))}" y="168" width="56" height="54" rx="4"/>` + label(116, 238, ['المرشح', 'Filter'])
      + pipe('dose', [[212, 38], [212, 58]], 'dose') + pump('p201', 212, 24, 15) + label(arabic() ? 292 : 310, 29, ['ضخ الكلور P-201', 'Chlorine pump P-201'])
      + pipe('transfer', [[350, 196], [400, 196]]) + tank('t201', 230, 120) + value('v201', 290, 150) + label(290, 172, ['ملغم/لتر كلور', 'mg/L chlorine'], 'unit') + label(290, 238, ['خزان التلامس T-201', 'Contact tank T-201']),
    'PLC-003': () => pipe('transfer', [[0, 196], [20, 196], [20, 60], [104, 60], [104, 86]]) + tank('t301', 44, 120) + value('v301', 104, 158) + label(104, 238, ['خزان المياه المعالجة T-301', 'Clearwell T-301'])
      + pipe('lead', [[164, 196], [196, 196], [196, 128], [272, 128], [272, 162]]) + pipe('lag', [[196, 196], [272, 196], [272, 162]]) + pipe('network', [[272, 162], [400, 162]])
      + pump('p301', 234, 128) + label(234, 100, 'P-301') + pump('p302', 234, 196) + label(234, 238, 'P-302')
      + `<g id="dial"><circle class="dial" cx="${X(334)}" cy="162" r="30"/></g>` + value('vnet', 334, 161, 'dialtext') + label(334, 176, ['بار', 'bar'], 'unit') + label(334, 238, ['إلى الشبكة', 'To the network']),
  };
  const NAME = { 'PLC-001': ['النهر ومضخته وخزان المأخذ', 'The river, its pump and the intake tank'], 'PLC-002': ['المرشح وضخ الكلور وخزان التلامس', 'The filter, the chlorine pump and the contact tank'], 'PLC-003': ['خزان المياه المعالجة ومضختا التوزيع والشبكة', 'The clearwell, the two distribution pumps and the network'] };
  function draw() {
    for (const [plc, make] of Object.entries(DRAW)) { const svg = $(`[data-stage="${plc}"] svg`); svg.innerHTML = make(); svg.setAttribute('aria-label', say(NAME[plc])); }
    show();
  }

  /* ---- what a visitor can break ---- */
  const HOLD = 900;   // seconds a fault stays, unless the visitor puts the plant back
  const CASES = {
    chlorine: { rule: 'OXP-005', hit: ['p201'], start: (m) => m.fault('PLC-002', { type: 'actuator_fail', tag: 'P-201', duration_s: HOLD }),
      wait: ['توقف ضخ الكلور، فينزل تركيزه في الخزان شيئا فشيئا وهو لا يزال فوق الحد الآمن.', 'The dosing has stopped, and the chlorine in the tank is falling but still above the safe limit.'],
      done: ['نزل الكلور عن 0.3 ملغم/لتر وهو الحد الآمن، ولا يظهر عطل كهذا إلا في الماء نفسه، لذلك يطول كشفه.', 'Chlorine fell below 0.3 mg/L, the safe limit. A fault like this shows only in the water, so it takes longer to catch.'] },
    freeze: { rule: 'OXP-018', hit: ['t101', 'p101'], start: (m) => { m.fault('PLC-001', { type: 'sensor_stuck', tag: 'LT-101', duration_s: HOLD }); m.fault('PLC-001', { type: 'actuator_fail', tag: 'P-101', duration_s: HOLD }); },
      wait: ['الماء ينزل في الخزان، والرقم المكتوب عليه لا يتغير.', 'The water in the tank is falling, and the number on it does not change.'],
      done: ['القراءة ضمن حدودها، لكنها لا توافق ما يدخل الخزان وما يخرج منه.', 'The reading is within its limits, but it does not agree with what flows in and out of the tank.'] },
    pressure: { rule: 'OXP-012', hit: ['dial'], start: (m) => m.fault('PLC-003', { type: 'sensor_offset', tag: 'PT-301', value: 2.5, duration_s: HOLD }),
      wait: ['تقرأ وحدة التحكم ضغطا أعلى من الضغط الحقيقي.', 'The controller reads a pressure higher than the real one.'],
      done: ['ظنت وحدة التحكم أن الضغط تجاوز 6 بار فأوقفت مضختي التوزيع، مع أن الضغط الحقيقي سليم.', 'The controller believed the pressure had passed 6 bar and stopped both distribution pumps, although the real pressure was fine.'] },
    limit: { rule: 'OXP-006', hit: ['t201'], start: (m) => m.engineeringWrite('PLC-002', 'AAHH_LIMIT', 3.5),
      wait: ['تغير رقم في إعدادات وحدة التحكم، ولا أثر له في الماء.', 'A number changed in the settings of the controller, and nothing shows in the water.'],
      done: ['صار الحد الأعلى للكلور في وحدة التحكم 3.5 بدل 4 ملغم/لتر، ففتحت الأداة سجل تغيير ينتظر من يعتمده.', 'The chlorine limit in the controller is now 3.5 instead of 4 mg/L, and a change record waits for someone to approve it.'] },
    cutoff: { rule: 'OXP-007', hit: [], start: (m) => m.fault('PLC-003', { type: 'blackout', duration_s: HOLD }),
      wait: ['انقطعت وحدة التوزيع عن الشبكة.', 'The distribution controller has dropped off the network.'],
      done: ['لم تعد وحدة التوزيع تجيب عن أسئلة لوحة المراقبة.', 'The distribution controller no longer answers the console.'] },
  };
  const CALM = [['كل القيم في حدودها الآمنة', 'Every value is within its safe limits'], ['اختر عطلا من الأزرار، وتبدأ المحطة من الحالة نفسها في كل مرة.', 'Pick a fault above. The plant starts from the same state each time.']];
  const WAITING = ['لم تكشفه قاعدة بعد', 'No rule has caught it yet'];
  const CAUGHT = (rule) => [`كشفته القاعدة ${rule}`, `Caught by rule ${rule}`];

  let monitor, active = null;     // active: { key, since, after }
  function fresh(key) {
    monitor = new OXPLiveMonitor(Object.assign({}, PLANT_DATA, { events: [], alerts: [], changes: [], assets: [] }), { autostart: false });
    monitor.sim.step(80);         // twenty seconds, enough for the flows to settle
    monitor.poll(Date.now() / 1000);
    active = key ? { key, since: Date.now() / 1000, after: null } : null;
    if (key) CASES[key].start(monitor);
    document.querySelectorAll('[data-case]').forEach((b) => { if (b.dataset.case) b.setAttribute('aria-pressed', String(b.dataset.case === key)); });
    draw(); tell();
    const strip = $('.stages'), place = key && ($(`#${CASES[key].hit[0] || 'dial'}`)).closest('.stage');      // on a phone the sections stand in a row, so show the one that was touched
    if (place && strip.scrollWidth > strip.clientWidth + 1) place.scrollIntoView({ inline: 'center', block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function tell() {
    const c = active && CASES[active.key];
    $('#faults').dataset.state = !c ? 'calm' : active.after == null ? 'wait' : 'caught';
    $('.count').hidden = !c;
    const head = !c ? CALM[0] : active.after == null ? WAITING : CAUGHT(c.rule), body = !c ? CALM[1] : active.after == null ? c.wait : c.done;
    if ($('#verdict').textContent !== say(head)) $('#verdict').textContent = say(head);
    if ($('#reason').textContent !== say(body)) $('#reason').textContent = say(body);
    if (!c) return;
    const seconds = active.after == null ? Math.round(Date.now() / 1000 - active.since) : Math.max(1, Math.round(active.after));
    $('#count').textContent = seconds; $('#unit').textContent = seconds === 1 ? 'second' : 'seconds';
  }

  /* ---- the live values ---- */
  const flows = { river: (p) => p[0]['FT-101'] > 1, transfer: (p) => p[1]['FT-201'] > 1, dose: (p) => p[1]['SC-201'] > 1, lead: (p) => p[2]['SC-301'] > 1, lag: (p) => p[2]['SC-302'] > 1, network: (p) => p[2]['FT-301'] > 1 };
  const pumps = { p101: (p) => p[0]['SC-101'] > 1, p202: (p) => p[1]['TRANSFER_RUNNING'], p201: (p) => p[1]['SC-201'] > 1, p301: (p) => p[2]['SC-301'] > 1, p302: (p) => p[2]['SC-302'] > 1 };
  const units = { level: ['%', '%'], chlorine: [' ملغم/لتر', ' mg/L'], pressure: [' بار', ' bar'] };
  function fill(id, percent) { const r = $(`#${id} .water`), h = Math.max(0, Math.min(100, percent)) / 100 * (DEEP - 2); r.setAttribute('height', h.toFixed(1)); r.setAttribute('y', (TOP + DEEP - 1 - h).toFixed(1)); }
  function show() {
    if (!monitor || !$('#v101')) return;
    const plcs = ['PLC-001', 'PLC-002', 'PLC-003'].map((n) => monitor.sim.plcs[n]), t = plcs.map((p) => p.t), off = monitor.sim.offline, hit = active ? CASES[active.key].hit : [];
    document.querySelectorAll('[data-stage]').forEach((s) => s.classList.toggle('silent', !!off[s.dataset.stage]));
    document.querySelectorAll('[data-flow]').forEach((f) => { const far = off['PLC-003'] && f.closest('[data-stage="PLC-003"]'); f.classList.toggle('on', !far && !!flows[f.dataset.flow](t)); });
    for (const [id, on] of Object.entries(pumps)) { $('#' + id).classList.toggle('on', !!on(t)); }
    for (const id of ['p101', 'p202', 'p201', 'p301', 'p302', 't101', 't201', 't301', 'dial']) $('#' + id).classList.toggle('hit', hit.includes(id));
    fill('t101', plcs[0].level); fill('t201', t[1]['LT-201']); fill('t301', t[2]['LT-301']);    // the water in the first tank is drawn from the tank, its number from the transmitter
    $('#v101').textContent = Math.round(t[0]['LT-101']) + '%'; $('#v201').textContent = t[1]['AT-201'].toFixed(2); $('#v301').textContent = Math.round(t[2]['LT-301']) + '%'; $('#vnet').textContent = t[2]['PT-301'].toFixed(1);
    const now = { level: t[0]['LT-101'], chlorine: t[1]['AT-201'], pressure: t[2]['PT-301'] };
    document.querySelectorAll('[data-meter]').forEach((m) => {
      const k = m.dataset.meter, v = now[k], silent = k === 'pressure' && off['PLC-003'];
      $('[data-now]', m).textContent = silent ? say(['لا جواب', 'No answer']) : (k === 'chlorine' ? v.toFixed(2) : v.toFixed(1)) + say(units[k]);
      $('.now', m).style.insetInlineStart = Math.max(0, Math.min(100, v / m.dataset.top * 100)).toFixed(1) + '%';
      m.classList.toggle('out', silent || v < +m.dataset.lo || v > +m.dataset.hi);
    });
  }
  function beat() {
    monitor.tick();
    if (active && active.after == null) {
      const a = monitor.D.alerts.find((x) => x.rule === CASES[active.key].rule && x.first_ts >= active.since);
      if (a) active.after = a.first_ts - active.since;
    }
    show(); if (active) tell();
  }

  /* ---- language ---- */
  function dress() {
    document.title = say(TITLE);
    document.querySelectorAll('a[href^="about/"]').forEach((a) => a.setAttribute('href', a.getAttribute('href').replace(/^about\/(en\/)?/, arabic() ? 'about/' : 'about/en/')));
    document.querySelectorAll('a[data-ar]').forEach((a) => a.setAttribute('href', arabic() ? a.dataset.ar : a.dataset.ar.replace(/ar\/$/, '')));
  }
  function speak(lang) {
    root.lang = lang; root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try { localStorage.setItem('0xplant-lang', lang); } catch (e) { /* private window */ }
    dress(); draw(); tell();
  }
  $('#lang').addEventListener('click', () => speak(arabic() ? 'en' : 'ar'));
  document.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => fresh(b.dataset.case || null)));
  dress();
  fresh(null);
  setInterval(beat, 250);
})();
