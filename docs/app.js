/* The 0xPlant console: one page, no outside scripts or fonts (the policy is script-src 'self') */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ago = (ts) => { if (!ts) return '-'; const d = Date.now() / 1000 - ts; if (d < 60) return `${Math.max(0, Math.floor(d))}s ago`; if (d < 3600) return `${Math.floor(d / 60)} min ago`; if (d < 86400) return `${Math.floor(d / 3600)} h ago`; return `${Math.floor(d / 86400)} d ago`; };
  const when = (ts) => ts ? new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '-';
  const num = (v, d = 2) => (v == null || isNaN(v)) ? '-' : Number(v).toFixed(d);
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const sevBadge = (s) => `<span class="badge ${s === 'critical' ? 'b-red' : s === 'warning' ? 'b-amber' : 'b-blue'}">${esc(s)}</span>`;
  const statusBadge = (s) => `<span class="badge ${s === 'online' ? 'b-green' : s === 'offline' ? 'b-red' : 'b-grey'}">${esc(s || 'unknown')}</span>`;
  const word = (s) => { const t = String(s || ''); return esc(t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()); };
  const oneLine = (s) => `<span class="id">${esc(s)}</span>`;     // an asset name is never broken at its hyphen
  const byName = (o) => Object.entries(o).sort((a, b) => a[0].localeCompare(b[0]));
  const sevColor = (s) => s === 'critical' ? css('--red') : s === 'warning' ? css('--amber') : css('--blue');

  // ---------------- state ----------------
  const S = { me: null, page: 'dashboard', timer: null, search: '', sort: {}, filters: { severity: '', category: '', status: 'open' },
    cache: {}, procHist: {}, evHist: [], knownAlerts: null, theme: 'light' };
  try { S.theme = localStorage.getItem('oxp-theme') || 'light'; } catch (e) { /* storage may be blocked */ }
  document.documentElement.setAttribute('data-theme', S.theme);

  // ---------------- demo mode (GitHub Pages): replay a dataset captured from a real lab run ----------------
  const DEMO = window.OXP_DEMO || null;
  const LIVE = () => window.OXP_LIVE || null;
  if (DEMO) {   // shift the captured dataset to "now" so the demo reads like a running site
    const off = Date.now() / 1000 - (DEMO.summary.now || Date.now() / 1000), keys = new Set(['ts', 'first_ts', 'last_ts', 'ack_ts', 'resolved_ts', 'reviewed_ts', 'first_seen', 'last_seen', 'now']);
    (function shift(o) { if (Array.isArray(o)) o.forEach(shift); else if (o && typeof o === 'object') Object.keys(o).forEach((k) => { if (keys.has(k) && typeof o[k] === 'number') o[k] += off; else shift(o[k]); }); })(DEMO);
  }
  function demoApi(path, body) {
    const [route, qs] = path.split('?'); const q = Object.fromEntries(new URLSearchParams(qs || ''));
    const D = DEMO; const fail = (m) => { throw new Error(m); };
    const audit = (user, action, target) => D.audit.entries.unshift({ ts: Date.now() / 1000, user, action, target, result: 'ok', ip: '203.0.113.7', detail: { demo: true } });
    if (route === '/api/me') return { authenticated: !!D.session, username: D.session && D.session.username, role: D.session && D.session.role, site: D.summary.site, version: D.summary.version };
    if (route === '/api/login') { const roles = { admin: 'admin', engineer: 'engineer', soc: 'soc', operator: 'viewer' }; if (!roles[body.username] || body.password !== 'Plant@2025') fail('Wrong name or password. In this demo the password is Plant@2025.'); D.session = { username: body.username, role: roles[body.username] }; audit(body.username, 'login', 'console'); return { ok: true, ...D.session }; }
    if (route === '/api/logout') { D.session = null; return { ok: true }; }
    if (!D.session) { showLogin(); fail('unauthenticated'); }
    const open = () => D.alerts.filter((a) => a.status === 'active' || a.status === 'acknowledged');
    if (route === '/api/summary') { const o = open(); const s = JSON.parse(JSON.stringify(D.summary)); const t = Date.now() / 1000; s.now = t; s.alerts = { critical: o.filter((a) => a.severity === 'critical').length, warning: o.filter((a) => a.severity === 'warning').length, info: o.filter((a) => a.severity === 'info').length, resolved_7d: D.alerts.filter((a) => a.status === 'resolved').length }; s.recent = D.events.slice(0, 8); s.assets.rogue = D.assets.filter((a) => !a.approved).length; s.assets.online = D.assets.filter((a) => a.status === 'online').length; s.assets.offline = D.assets.filter((a) => a.status === 'offline').length; const day = D.events.filter((e) => t - e.ts < 86400); s.events_24h = { total: day.length, critical: day.filter((e) => e.severity === 'critical').length, warning: day.filter((e) => e.severity === 'warning').length, info: day.filter((e) => e.severity === 'info').length }; s.sensors.forEach((x) => { x.last_seen = t - 2; }); if (LIVE()) s.process = LIVE().summary(); return s; }
    if (route === '/api/events') return D.events.filter((e) => (!q.severity || e.severity === q.severity) && (!q.category || e.category === q.category)).slice(0, +(q.limit || 200));
    if (route === '/api/alerts') return (q.status === 'open' ? open() : q.status ? D.alerts.filter((a) => a.status === q.status) : D.alerts).slice(0, +(q.limit || 200));
    if (route === '/api/changes') return (q.status ? D.changes.filter((c) => c.status === q.status) : D.changes).slice(0, +(q.limit || 200));
    if (route === '/api/process') { if (LIVE()) return JSON.parse(JSON.stringify(LIVE().process())); D._p = ((D._p || 0) + 1) % D.process.length; const snap = JSON.parse(JSON.stringify(D.process[D._p])); Object.values(snap).forEach((v) => { v.ts = Date.now() / 1000; }); return snap; }
    if (route === '/api/demo/fault') { const L = LIVE(); if (!L) fail('live plant not loaded'); const b = body || {}; if (b.type === 'engineering_write') return L.engineeringWrite(b.plc, b.tag, b.value); if (b.type === 'operator_write') return L.operatorWrite(b.plc, b.tag, b.value); if (b.type === 'clear_all') { Object.keys(L.sim.plcs).forEach((p) => L.fault(p, { type: 'clear' })); return { ok: true }; } audit(D.session.username, 'research.fault', `${b.plc} ${b.type} ${b.tag || ''}`); return L.fault(b.plc, b); }
    if (route === '/api/audit') return { total: D.audit.entries.length, entries: D.audit.entries.slice(0, +(q.limit || 200)) };
    const m = route.match(/^\/api\/(alerts|changes|assets)\/([^/]+)\/(ack|resolve|approve|reject|unapprove)$/);
    if (m) {
      const [, kind, id, action] = m; const me = D.session;
      const need = { ack: ['admin', 'engineer', 'soc'], resolve: ['admin', 'soc'], approve: ['admin', 'engineer'], reject: ['admin', 'engineer'], unapprove: ['admin', 'engineer'] }[action];
      if (!need.includes(me.role)) { audit(me.username, 'denied', route); fail(`role ${me.role} lacks permission for ${action}`); }
      if (kind === 'alerts') { const a = D.alerts.find((x) => String(x.id) === id); if (!a) return { ok: false }; if (action === 'ack' && a.status === 'active') { a.status = 'acknowledged'; a.ack_by = me.username; a.ack_ts = Date.now() / 1000; } else if (action === 'resolve' && a.status !== 'resolved') { a.status = 'resolved'; a.resolved_ts = Date.now() / 1000; a.ack_by = a.ack_by || me.username; } else return { ok: false }; audit(me.username, 'alert.' + action, 'alert:' + id); return { ok: true }; }
      if (kind === 'changes') { const c = D.changes.find((x) => String(x.id) === id); if (!c || c.status !== 'unreviewed') return { ok: false }; c.status = action === 'approve' ? 'approved' : 'rejected'; c.reviewed_by = me.username; c.reviewed_ts = Date.now() / 1000; c.ticket = (body && body.ticket) || ''; if (c.status === 'approved') { D.alerts.filter((a) => a.rule === 'OXP-006' && a.asset === c.asset && a.title.includes(c.tag) && a.status !== 'resolved').forEach((a) => { a.status = 'resolved'; a.resolved_ts = Date.now() / 1000; a.ack_by = 'system'; }); D.process.forEach((snap) => { const t = snap[c.asset] && snap[c.asset].tags[c.tag]; if (t) { t.golden = c.new_value; t.status = 'ok'; } }); if (LIVE()) LIVE().setGolden(c.asset, c.tag, c.new_value); } audit(me.username, 'change.' + action, `change:${id} ${c.asset}/${c.tag}`); return { ok: true }; }
      const a = D.assets.find((x) => x.id === id); if (!a) return { ok: false }; a.approved = action === 'approve'; if (a.approved) D.alerts.filter((x) => x.rule === 'OXP-009' && x.source_ip === a.ip && x.status !== 'resolved').forEach((x) => { x.status = 'resolved'; x.resolved_ts = Date.now() / 1000; }); audit(me.username, 'asset.' + action, id); return { ok: true };
    }
    const key = route.replace('/api/', ''); if (D[key] !== undefined) return D[key];
    fail('not found');
  }

  async function api(path, body) {
    if (DEMO) return demoApi(path, body);
    const opts = { headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' };
    if (body !== undefined) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const r = await fetch(path, opts);
    if (r.status === 401 && path !== '/api/login') { showLogin(); throw new Error('unauthenticated'); }
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  }
  function toast(m, cls) { const t = $('toast'); t.textContent = m; t.className = cls || ''; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = 'none'), 4000); }
  async function act(path, body, okMsg) { try { await api(path, body || {}); toast(okMsg || 'Done'); refresh(); } catch (e) { toast('Error: ' + e.message, 'crit'); } }

  // ---------------- tables: sort + search + drawer rows ----------------
  const rowText = (r) => r.map((c) => String(c).replace(/<[^>]+>/g, ' ')).join(' ').toLowerCase();
  function table(key, cols, rows, opts = {}) {
    const empty = opts.empty || 'Nothing to show yet.';
    let list = rows.map((r, i) => ({ r, i }));
    if (S.search) list = list.filter((x) => rowText(x.r).includes(S.search));
    const sort = S.sort[key];
    if (sort) {
      const idx = sort.col;
      const val = (x) => { const raw = String(x.r[idx]).replace(/<[^>]+>/g, '').trim(); const n = parseFloat(raw.replace(/[^0-9.\-]/g, '')); return raw !== '' && !isNaN(n) && /^[-\d.]/.test(raw) ? n : raw.toLowerCase(); };
      list.sort((a, b) => { const va = val(a), vb = val(b); return (va < vb ? -1 : va > vb ? 1 : 0) * (sort.asc ? 1 : -1); });
    }
    if (!list.length) return `<div class="empty">${S.search ? 'No rows match the filter.' : empty}</div>`;
    const cell = (c, k) => `<td data-l="${esc(cols[k])}"${rowText([c]).trim().replace(/^-$/, '') || /<(i|canvas)\b/.test(c) ? '' : ' class="none"'}>${c}</td>`;     // the label stands in for the heading on a phone
    return `<div style="overflow-x:auto"><table class="list" data-key="${key}"><thead><tr>${cols.map((c, i) => `<th data-col="${i}" class="${sort && sort.col === i ? 'sorted' + (sort.asc ? ' asc' : '') : ''}">${c}</th>`).join('')}</tr></thead><tbody>${list.map(({ r, i }) => `<tr ${opts.drawer ? `class="click" data-drawer="${opts.drawer}" data-idx="${i}"` : ''}>${r.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  document.body.addEventListener('click', (e) => {
    const th = e.target.closest('th[data-col]');
    if (th) { const key = th.closest('table').dataset.key, col = +th.dataset.col; const cur = S.sort[key]; S.sort[key] = cur && cur.col === col ? { col, asc: !cur.asc } : { col, asc: true }; refresh(); return; }
    const lv = e.target.closest('[data-live]');
    if (lv) { e.stopPropagation(); return act('/api/demo/fault', JSON.parse(lv.dataset.live), lv.dataset.msg); }
    const b = e.target.closest('[data-act]');
    if (b) { e.stopPropagation(); const [path, msg] = [b.dataset.act, b.dataset.msg]; if (b.dataset.ticket !== undefined) { const t = prompt('Change ticket / CAB reference (optional):', ''); if (t === null) return; return act(path, { ticket: t }, msg); } return act(path, {}, msg); }
    const row = e.target.closest('[data-drawer]');
    if (row) { const item = (S.cache[row.dataset.drawer] || [])[+row.dataset.idx]; if (item) openDrawer(row.dataset.drawer, item); return; }
    const node = e.target.closest('.node[data-asset], [data-plant-asset]');
    if (node) { const id = node.dataset.asset || node.dataset.plantAsset; const a = (S.cache.assets || []).find((x) => x.id === id); if (a) openDrawer('assets', a); }
  });
  document.body.addEventListener('change', (e) => { if (e.target.dataset.filter) { S.filters[e.target.dataset.filter] = e.target.value; refresh(); } });
  $('search').addEventListener('input', (e) => { S.search = e.target.value.trim().toLowerCase(); refresh(); });
  document.addEventListener('keydown', (e) => { if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); $('search').focus(); } if (e.key === 'Escape') { closeDrawer(); $('search').blur(); } });

  // ---------------- drawer ----------------
  function dl(pairs) { return `<dl>${pairs.filter((p) => p[1] !== undefined && p[1] !== null && p[1] !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`; }
  function openDrawer(kind, item) {
    let title = 'Details', body = '';
    if (kind === 'events') {
      title = item.title;
      body = dl([['Time', when(item.ts)], ['Severity', sevBadge(item.severity)], ['Rule', `<span class="mono">${esc(item.rule || '-')}</span>`], ['Category', word(item.category)], ['Asset', esc(item.asset)], ['Source', `<span class="mono">${esc(item.source_ip)}</span>`], ['Destination', `<span class="mono">${esc(item.dest_ip)}</span>`], ['Protocol', esc(item.protocol)], ['Sensor', esc(item.sensor || 'console')]]) + `<b>Detail</b><pre>${esc(JSON.stringify(item.detail || {}, null, 2))}</pre>`;
      const rule = (S.cache.rules || []).find((r) => r.id === item.rule); if (rule) body += `<b>${esc(rule.title)}</b><p class="muted" style="margin:6px 0">${esc(rule.description)}</p><span class="chip">${esc(rule.reference)}</span>`;
    } else if (kind === 'alerts') {
      title = item.title;
      const can = (p) => S.me && ((p === 'ack' && ['admin', 'engineer', 'soc'].includes(S.me.role)) || (p === 'resolve' && ['admin', 'soc'].includes(S.me.role)));
      body = dl([['Status', `<span class="badge ${item.status === 'active' ? 'b-red' : item.status === 'acknowledged' ? 'b-amber' : 'b-green'}">${esc(item.status)}</span>`], ['Severity', sevBadge(item.severity)], ['Rule', `<span class="mono">${esc(item.rule || '')}</span>`], ['Asset', esc(item.asset)], ['Source', item.source_ip ? `<span class="mono">${esc(item.source_ip)}</span>` : ''], ['Occurrences', item.count], ['First seen', when(item.first_ts)], ['Last seen', when(item.last_ts)], ['Handled by', esc(item.ack_by || '')], ['Resolved', item.resolved_ts ? when(item.resolved_ts) : '']])
        + `<div style="margin-bottom:12px">${item.status === 'active' && can('ack') ? `<button class="act" data-act="/api/alerts/${item.id}/ack" data-msg="Acknowledged">Acknowledge</button>` : ''}${item.status !== 'resolved' && can('resolve') ? `<button class="act" data-act="/api/alerts/${item.id}/resolve" data-msg="Resolved">Resolve</button>` : ''}</div><b>Last detail</b><pre>${esc(JSON.stringify(item.detail || {}, null, 2))}</pre>`;
      const rule = (S.cache.rules || []).find((r) => r.id === item.rule); if (rule) body += `<p class="muted" style="margin:6px 0">${esc(rule.description)}</p><span class="chip">${esc(rule.reference)}</span>`;
    } else if (kind === 'assets') {
      title = `${item.id}, ${item.name}`;
      const related = (S.cache.openAlerts || []).filter((a) => a.asset === item.id);
      const ident = item.detail && item.detail.identity;
      body = dl([['Type', esc(item.type)], ['IP', `<span class="mono">${esc(item.ip)}</span>`], ['Zone', esc(item.zone || '-')], ['Status', statusBadge(item.status) + (item.approved ? '' : ' <span class="badge b-red">unapproved</span>')], ['Criticality', esc(item.criticality)], ['Vendor', esc(item.vendor)], ['Model', esc(item.model)], ['Firmware', esc(item.firmware)], ['Application', esc(item.application)], ['Protocols', (item.protocols || []).map((p) => `<span class="chip">${esc(p)}</span>`).join('')], ['Open ports', (item.ports || []).map((p) => `<span class="chip">${p}</span>`).join('') || '-'], ['First seen', when(item.first_seen)], ['Last seen', ago(item.last_seen)], ['Discovered by', esc(item.discovered_by || '-')], ['Description', esc(item.detail && item.detail.description)]])
        + (ident ? `<b>Device identification</b><pre>${esc(JSON.stringify(ident, null, 2))}</pre>` : '')
        + `<b>Open alerts (${related.length})</b>` + (related.length ? `<ul style="margin:6px 0 0 16px">${related.map((a) => `<li>${sevBadge(a.severity)} ${esc(a.title)}</li>`).join('')}</ul>` : '<p class="muted">none</p>');
    } else if (kind === 'changes') {
      title = `${item.asset} ${item.tag}`;
      body = dl([['Time', when(item.ts)], ['Kind', esc(item.kind)], ['Old value', num(item.old_value)], ['New value', num(item.new_value)], ['Status', esc(item.status)], ['Ticket', esc(item.ticket || '-')], ['Reviewed by', esc(item.reviewed_by || '-')], ['Reviewed', item.reviewed_ts ? when(item.reviewed_ts) : ''], ['Source', esc(item.source_asset || item.source_ip || '-')], ['Note', esc(item.note)]]);
      if (S.me && ['admin', 'engineer'].includes(S.me.role) && item.status === 'unreviewed') body += `<button class="act" data-act="/api/changes/${item.id}/approve" data-ticket data-msg="Change approved">Approve as the golden value</button><button class="act danger" data-act="/api/changes/${item.id}/reject" data-ticket data-msg="Change rejected">Reject</button>`;
    } else if (kind === 'flows') {
      title = `${item.source_asset || item.source_ip} to ${item.asset}`;
      body = dl([['Conduit', `<span class="mono">${esc(item.conduit)}</span>`], ['Source IP', `<span class="mono">${esc(item.source_ip)}</span>`], ['Protocol', esc(item.protocol)], ['Requests', item.requests], ['Blocked', item.denied], ['First seen', when(item.first_seen)], ['Last seen', ago(item.last_seen)], ['Sensor', esc(item.sensor)]]) + `<b>Function profile</b>${table('flowfn', ['Function', 'Count'], Object.entries(item.functions || {}).map(([k, v]) => [esc(k), v]))}`;
    } else if (kind === 'audit') {
      title = `${item.user}: ${item.action}`;
      body = dl([['Time', when(item.ts)], ['User', esc(item.user)], ['Action', esc(item.action)], ['Target', esc(item.target)], ['Result', esc(item.result)], ['Client IP', `<span class="mono">${esc(item.ip)}</span>`]]) + `<pre>${esc(JSON.stringify(item.detail || {}, null, 2))}</pre>`;
    }
    $('drawerTitle').textContent = title; $('drawerBody').innerHTML = body; $('drawer').classList.add('open'); $('scrim').classList.add('on');
  }
  function closeDrawer() { const was = $('drawer').classList.contains('open'); $('drawer').classList.remove('open'); $('scrim').classList.remove('on'); if (was) refresh(); }
  $('drawerClose').onclick = closeDrawer; $('scrim').onclick = closeDrawer;

  // ---------------- charts (canvas, DPR aware) ----------------
  function ctx2d(c) { const dpr = window.devicePixelRatio || 1; const w = c.clientWidth || 300, h = c.clientHeight || 100; if (c.width !== w * dpr || c.height !== h * dpr) { c.width = w * dpr; c.height = h * dpr; } const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
  function sparkline(c, values, color, fill = true) {
    if (!c) return; const [g, w, h] = ctx2d(c); if (values.length < 2) return;
    const max = Math.max(...values, 1), min = Math.min(...values, 0); const x = (i) => i / (values.length - 1) * (w - 2) + 1, y = (v) => h - 2 - (v - min) / (max - min || 1) * (h - 6);
    g.beginPath(); values.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)));
    if (fill) { g.save(); g.lineTo(x(values.length - 1), h); g.lineTo(x(0), h); g.closePath(); g.fillStyle = color; g.globalAlpha = .12; g.fill(); g.restore(); g.beginPath(); values.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))); }
    g.strokeStyle = color; g.lineWidth = 1.8; g.lineJoin = 'round'; g.stroke(); g.fillStyle = color; g.beginPath(); g.arc(x(values.length - 1), y(values[values.length - 1]), 2.5, 0, Math.PI * 2); g.fill();
  }
  function donut(c, segs) {
    if (!c) return; const [g, w, h] = ctx2d(c); const total = segs.reduce((a, s) => a + s.v, 0); const r = Math.min(w, h) / 2 - 10, cx = w / 2, cy = h / 2; let a0 = -Math.PI / 2;
    if (!total) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.strokeStyle = css('--border'); g.lineWidth = 16; g.stroke(); }
    segs.forEach((s) => { if (!s.v) return; const a1 = a0 + s.v / total * Math.PI * 2; g.beginPath(); g.arc(cx, cy, r, a0, a1); g.strokeStyle = s.c; g.lineWidth = 16; g.stroke(); a0 = a1; });
    g.fillStyle = css('--text'); g.font = `600 22px ${css('--sans')}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(total), cx, cy - 4); g.font = `12px ${css('--sans')}`; g.fillStyle = css('--text3'); g.fillText('open', cx, cy + 14);
  }
  function lineChart(c, series, opts = {}) {
    if (!c) return; const [g, w, h] = ctx2d(c); const pad = { l: 36, r: 8, t: 26, b: 22 }; const all = series.flatMap((s) => s.v); if (!all.length) { g.fillStyle = css('--text3'); g.font = `12px ${css('--sans')}`; g.fillText('collecting…', pad.l, h / 2); return; }
    let lo = Math.min(...all, opts.min == null ? Infinity : opts.min), hi = Math.max(...all, opts.max == null ? -Infinity : opts.max); if (hi === lo) { hi += 1; lo = opts.min != null ? Math.min(lo, opts.min) : lo - 1; } const span = hi - lo; if (!(opts.min != null && lo >= opts.min)) lo -= span * .08; hi += span * .08;
    const n = Math.max(...series.map((s) => s.v.length), 2); const x = (i) => pad.l + i / (n - 1) * (w - pad.l - pad.r), y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (h - pad.t - pad.b);
    if (opts.min != null && opts.max != null) { g.fillStyle = css('--green'); g.globalAlpha = .08; g.fillRect(pad.l, y(opts.max), w - pad.l - pad.r, y(opts.min) - y(opts.max)); g.globalAlpha = 1; }
    g.strokeStyle = css('--border'); g.lineWidth = 1; g.fillStyle = css('--text3'); g.font = `12px ${css('--sans')}`; g.textAlign = 'right';
    for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g.beginPath(); g.moveTo(pad.l, yy); g.lineTo(w - pad.r, yy); g.stroke(); g.fillText(v.toFixed(Math.abs(hi) < 10 ? 2 : 0), pad.l - 4, yy + 3); }
    if (opts.min != null) { g.strokeStyle = css('--red'); g.setLineDash([4, 3]); g.beginPath(); g.moveTo(pad.l, y(opts.min)); g.lineTo(w - pad.r, y(opts.min)); g.stroke(); } if (opts.max != null) { g.beginPath(); g.moveTo(pad.l, y(opts.max)); g.lineTo(w - pad.r, y(opts.max)); g.stroke(); } g.setLineDash([]);
    series.forEach((s) => { g.strokeStyle = s.c; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); s.v.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))); g.stroke(); });
    g.textAlign = 'left'; g.fillStyle = css('--text3'); g.fillText(opts.xlabel || `last ${n} samples`, pad.l, h - 6);
    let lx = w - pad.r - series.reduce((a, s) => a + (s.name ? 16 + g.measureText(s.name).width + 14 : 0), 0);
    series.forEach((s) => { if (!s.name) return; g.fillStyle = s.c; g.fillRect(lx, 8, 12, 3); g.fillStyle = css('--text2'); g.fillText(s.name, lx + 16, 14); lx += 16 + g.measureText(s.name).width + 14; });
  }
  function bucketEvents(events, minutes = 30) { const now = Math.floor(Date.now() / 60000); const b = new Array(minutes).fill(0), crit = new Array(minutes).fill(0); events.forEach((e) => { const i = minutes - 1 - (now - Math.floor(e.ts / 60)); if (i >= 0 && i < minutes) { b[i]++; if (e.severity === 'critical') crit[i]++; } }); return { all: b, crit }; }

  // ---------------- login / nav ----------------
  function showLogin() { $('loginOverlay').classList.remove('off'); $('appShell').classList.remove('on'); clearInterval(S.timer); }
  async function login() {
    $('loginErr').textContent = '';
    try { const j = await api('/api/login', { username: $('loginUser').value, password: $('loginPass').value }); enter(j); $('loginPass').value = ''; }
    catch (e) { $('loginErr').textContent = e.message; }
  }
  function enter(m) { S.me = m; $('loginOverlay').classList.add('off'); $('appShell').classList.add('on'); $('logoutBtn').textContent = `Sign out ${m.username}`; $('logoutBtn').title = `Signed in as ${m.role}`; start(); }
  $('loginBtn').onclick = login;
  $('loginPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') login(); });
  $('loginUser').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('loginPass').focus(); });
  $('logoutBtn').onclick = async () => { try { await api('/api/logout', {}); } catch (e) { /* ignore */ } S.me = null; showLogin(); };
  $('themeBtn').onclick = () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', S.theme); try { localStorage.setItem('oxp-theme', S.theme); } catch (e) { /* ignore */ } refresh(); };
  const titles = { dashboard: 'Dashboard', inventory: 'Assets', topology: 'Topology', protocols: 'Protocols', zones: 'Zones', process: 'Process integrity', events: 'Events', changes: 'Changes', alerts: 'Alerts', policy: 'Conduit policy', sensors: 'Sensors', audit: 'Audit log', settings: 'Settings' };
  document.querySelectorAll('.side-item').forEach((it) => it.addEventListener('click', () => {
    document.querySelectorAll('.side-item').forEach((i) => i.classList.remove('active')); document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
    it.classList.add('active'); S.page = it.dataset.page; $('pg-' + S.page).classList.add('active'); $('pageTitle').textContent = titles[S.page] || S.page; closeDrawer(); refresh();
  }));

  // ---------------- pages ----------------
  const P = {};
  // ---------------- dashboard widgets ----------------
  const tagVal = (live, asset, tag) => { const t = live && live[asset] && live[asset].tags && live[asset].tags[tag]; return t && t.value != null ? t.value : null; };
  function plantOverviewSvg(live) {
    const st = (a) => live[a] || { online: false, tags: {} };
    const v = (a, tag) => tagVal(live, a, tag);
    const label = (x, y, text, anchor = 'start') => `<text x="${x}" y="${y}" font-size="12" text-anchor="${anchor}" fill="${css('--text2')}">${text}</text>`;
    const value = (x, y, n, d, unit, anchor = 'start') => `<text x="${x}" y="${y}" font-size="16" font-weight="600" text-anchor="${anchor}" fill="${css('--text')}">${num(n, d)}<tspan font-size="12" font-weight="400" fill="${css('--text2')}"> ${unit}</tspan></text>`;
    const pipe = (d, on) => `<path d="${d}" stroke="${css('--border2')}" stroke-width="7" fill="none"/>${on ? `<path d="${d}" class="pflow" stroke="${css('--cyan')}" stroke-width="4" fill="none"/>` : ''}`;
    const pump = (x, y, on, name) => `<circle cx="${x}" cy="${y}" r="14" fill="${on ? css('--green') : css('--white')}" stroke="${on ? css('--green') : css('--text3')}" stroke-width="1.5"/><path d="M${x - 5} ${y - 7}L${x + 8} ${y}L${x - 5} ${y + 7}Z" fill="${on ? css('--white') : css('--text3')}"/>${label(x, y + 30, name, 'middle')}`;
    const tank = (x, level, name) => `<rect x="${x}" y="40" width="90" height="100" rx="3" fill="${css('--bg')}" stroke="${css('--text3')}" stroke-width="1.5"/>${level == null ? '' : `<rect x="${x + 2}" y="${138 - 96 * Math.max(0, Math.min(100, level)) / 100}" width="86" height="${96 * Math.max(0, Math.min(100, level)) / 100}" fill="${css('--cyan')}" opacity=".35"/>`}${label(x + 45, 158, name, 'middle')}`;
    const frame = (a, name, body) => {
      const p = st(a), out = Object.values(p.tags || {}).filter((t) => t.status !== 'ok').length, broken = Object.values(p.invariants || {}).some((i) => i.status === 'violated');
      const state = !p.online ? ['Offline', '--red'] : broken ? ['Physics disagree', '--red'] : out ? [`${out} to check`, '--amber'] : ['Normal', '--green2'];
      return `<svg class="node" data-asset="${esc(a)}" viewBox="0 0 320 172" role="img" aria-label="${esc(name)} on ${esc(a)}: ${state[0]}"><text x="12" y="20" font-size="14" font-weight="600" fill="${css('--text')}">${esc(name)} <tspan font-weight="400" font-size="12" fill="${css('--text2')}">${esc(a)}</tspan></text><text x="308" y="20" font-size="13" font-weight="600" text-anchor="end" fill="${css(state[1])}">${state[0]}</text>${body}</svg>`;
    };
    const f1 = v('PLC-001', 'FT-101'), l1 = v('PLC-001', 'LT-101'), sc1 = v('PLC-001', 'SC-101');
    const f2 = v('PLC-002', 'FT-201'), sc2 = v('PLC-002', 'SC-201');
    const f3 = v('PLC-003', 'FT-301'), l3 = v('PLC-003', 'LT-301');
    return `<div class="plant">${frame('PLC-001', 'Intake', `${pipe('M0 120H40', f1 > 1)}${pipe('M40 120H72V56H92', f1 > 1)}${pipe('M182 120H320', f2 > 1)}${pump(40, 120, sc1 > 0 || f1 > 1, 'P-101')}${tank(92, l1, 'Tank T-101')}${value(137, 96, l1, 1, '%', 'middle')}${label(200, 56, 'Raw water')}${value(200, 76, f1, 0, 'm3/h')}${label(200, 98, `Turbidity ${num(v('PLC-001', 'AT-101'), 1)} NTU`)}`)}${
      frame('PLC-002', 'Treatment', `${pipe('M0 120H40', f2 > 1)}${pipe('M40 120H150', f2 > 1)}${pipe('M240 120H320', f2 > 1)}${pipe('M286 66H240', sc2 > 0)}${pump(40, 120, f2 > 1, 'P-202')}<rect x="80" y="98" width="42" height="44" rx="3" fill="${css('--white')}" stroke="${css('--text3')}" stroke-width="1.5"/><path d="M86 112h30M86 120h30M86 128h30" stroke="${css('--text3')}"/>${label(101, 158, 'F-201', 'middle')}${value(101, 88, v('PLC-002', 'PDT-201'), 0, 'kPa', 'middle')}${tank(150, null, 'Contact T-201')}${label(195, 74, 'Chlorine', 'middle')}${value(195, 96, v('PLC-002', 'AT-201'), 2, 'mg/L', 'middle')}${pump(286, 66, sc2 > 0, 'P-201')}${label(286, 46, 'Dosing', 'middle')}`)}${
      frame('PLC-003', 'Distribution', `${pipe('M0 120H30', f2 > 1)}${pipe('M120 120H320', f3 > 1)}${tank(30, l3, 'Clearwell T-301')}${value(75, 96, l3, 1, '%', 'middle')}${pump(166, 120, f3 > 1, 'P-301, P-302')}${label(200, 56, 'Network pressure')}${value(200, 76, v('PLC-003', 'PT-301'), 2, 'bar')}${label(200, 98, `Flow out ${num(f3, 0)} m3/h`)}`)}</div>`;
  }
  function postureScore(s, alerts, assets, changes, live) {
    const open = alerts.filter((a) => a.status !== 'resolved');
    const items = [
      ['Critical alerts open', open.filter((a) => a.severity === 'critical').length, 8, 40],
      ['Warnings open', open.filter((a) => a.severity === 'warning').length, 3, 15],
      ['Unapproved (rogue) devices', assets.filter((a) => !a.approved).length, 10, 30],
      ['Assets offline', assets.filter((a) => a.status === 'offline').length, 5, 20],
      ['Config changes awaiting review', changes.filter((c) => c.status === 'unreviewed').length, 3, 15],
      ['Invariants violated', Object.values(live).reduce((n, v) => n + Object.values(v.invariants || {}).filter((i) => i.status === 'violated').length, 0), 5, 20],
      ['Sensors silent > 60 s', s.sensors.filter((x) => Date.now() / 1000 - x.last_seen > 60).length, 8, 16]];
    let score = 100; const rows = items.map(([label, n, w, cap]) => { const pen = Math.min(cap, n * w); score -= pen; return { label, n, pen }; });
    score = Math.max(0, Math.round(score));
    const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
    return { score, grade, rows };
  }
  function arcGauge(c, score, label) {
    if (!c) return; const [g, w, h] = ctx2d(c); const cx = w / 2, cy = h - 12, r = Math.min(w / 2, h - 12) - 10;
    const col = score >= 75 ? css('--green') : score >= 50 ? css('--amber') : css('--red');
    g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, r, Math.PI, 2 * Math.PI); g.strokeStyle = css('--border'); g.stroke();
    if (score > 0) { g.beginPath(); g.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * score / 100); g.strokeStyle = col; g.stroke(); }
    g.fillStyle = css('--text'); g.font = `600 30px ${css('--sans')}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(String(score), cx, cy - 6);
    g.font = `12px ${css('--sans')}`; g.fillStyle = css('--text3'); g.fillText(label, cx, cy + 10);
  }
  function alertTimeline(c, alerts, minutes = 60) {
    if (!c) return; const [g, w, h] = ctx2d(c); const now = Date.now() / 1000, t0 = now - minutes * 60; const pad = { l: 64, r: 14, t: 8, b: 22 };
    const lanes = ['critical', 'warning', 'info']; const y = (i) => pad.t + (i + .5) * (h - pad.t - pad.b) / lanes.length; const x = (t) => pad.l + Math.max(0, Math.min(1, (t - t0) / (now - t0))) * (w - pad.l - pad.r);
    g.font = `12px ${css('--sans')}`; g.textBaseline = 'middle';
    lanes.forEach((l, i) => { g.strokeStyle = css('--border'); g.beginPath(); g.moveTo(pad.l, y(i)); g.lineTo(w - pad.r, y(i)); g.stroke(); g.fillStyle = css('--text3'); g.textAlign = 'right'; g.fillText(l, pad.l - 8, y(i)); });
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (let k = 0; k <= 4; k++) { const t = t0 + (now - t0) * k / 4; g.fillStyle = css('--text3'); g.fillText(k === 4 ? 'now' : `-${Math.round(minutes * (4 - k) / 4)} min`, x(t), h - 4); }
    alerts.forEach((a) => { if (a.last_ts < t0 && a.first_ts < t0) return; const i = lanes.indexOf(a.severity); if (i < 0) return; const col = sevColor(a.severity);
      if (a.count > 1 || a.status === 'resolved') { g.strokeStyle = col; g.globalAlpha = .35; g.lineWidth = 6; g.beginPath(); g.moveTo(x(Math.max(t0, a.first_ts)), y(i)); g.lineTo(x(a.status === 'resolved' && a.resolved_ts ? a.resolved_ts : a.last_ts), y(i)); g.stroke(); g.globalAlpha = 1; }
      g.fillStyle = a.status === 'resolved' ? css('--text3') : col; g.beginPath(); g.arc(x(a.last_ts), y(i), a.status === 'active' ? 5 : 3.5, 0, Math.PI * 2); g.fill();
      if (a.status === 'active') { g.strokeStyle = col; g.lineWidth = 1.5; g.globalAlpha = .4; g.beginPath(); g.arc(x(a.last_ts), y(i), 9, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; } });
  }
  function fcHeatmap(flows) {
    const rows = {}; flows.forEach((f) => { const k = f.source_asset || f.source_ip; const r = rows[k] = rows[k] || { name: k, ip: f.source_ip, requests: 0, denied: 0, fn: {} }; r.requests += f.requests; r.denied += f.denied; Object.entries(f.functions || {}).forEach(([fn, n]) => { r.fn[fn] = (r.fn[fn] || 0) + n; }); });
    const list = Object.values(rows).sort((a, b) => b.requests - a.requests).slice(0, 12);
    const totals = {}; list.forEach((r) => Object.entries(r.fn).forEach(([fn, n]) => { totals[fn] = (totals[fn] || 0) + n; }));
    const cols = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x[0]); const max = Math.max(1, ...list.flatMap((r) => Object.values(r.fn)));
    if (!list.length) return '<div class="empty">No conversations observed yet.</div>';
    return `<div style="overflow-x:auto"><table class="heat"><thead><tr><th>Source</th>${cols.map((c) => `<th title="${esc(c)}">${esc(c.replace(/^READ_/, 'R ').replace(/^WRITE_/, 'W ').replace(/_REGISTERS?$/, ' REG').replace(/_INPUTS?$/, ' IN'))}</th>`).join('')}<th>Blocked</th></tr></thead><tbody>${list.map((r) => `<tr><td><b>${esc(r.name)}</b><br><span class="mono muted">${esc(r.ip)}</span></td>${cols.map((c) => { const n = r.fn[c] || 0; const a = n ? .12 + .7 * Math.log(1 + n) / Math.log(1 + max) : 0; return `<td class="cell" style="background:${n ? `color-mix(in srgb, var(--green) ${Math.round(a * 100)}%, transparent)` : 'transparent'}">${n || '<span class="muted">0</span>'}</td>`; }).join('')}<td>${r.denied ? `<span class="badge b-red">${r.denied}</span>` : '<span class="muted">0</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  }

  const count = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  const zoneName = (z) => String(z.name).replace(' - ', ', ');

  P.dashboard = async () => {
    const [s, ev, flows, live, alerts, changes, assets] = await Promise.all([api('/api/summary'), api('/api/events?limit=600'), api('/api/flows'), api('/api/process'), api('/api/alerts?limit=200'), api('/api/changes?limit=100'), api('/api/assets')]);
    $('ver').textContent = s.site; $('ver').title = `Version ${s.version}`; S.cache.events = s.recent; S.cache.assets = assets; S.cache.openAlerts = alerts.filter((a) => a.status !== 'resolved'); S.cache.rules = S.cache.rules || await api('/api/rules');
    const buckets = bucketEvents(ev), blocked = s.conduits.reduce((a, c) => a + c.denied, 0), inspected = s.conduits.reduce((a, c) => a + c.requests, 0);
    const types = Object.entries(s.assets.by_type).sort((a, b) => b[1].count - a[1].count);
    const posture = postureScore(s, alerts, assets, changes, live);
    const invs = byName(live).flatMap(([asset, v]) => Object.entries(v.invariants || {}).map(([n, i]) => [asset, n, i]));
    const zones = (s.zones || []).slice().sort((a, b) => b.level - a.level);
    $('pg-dashboard').innerHTML = `
      <div class="metrics">
        <div class="metric"><div class="metric-val" style="color:${posture.score >= 75 ? 'var(--green2)' : posture.score >= 50 ? 'var(--amber)' : 'var(--red)'}">${posture.score}<small> of 100</small></div><div class="metric-label">Security posture</div><div class="metric-change">${posture.rows.filter((r) => r.pen).map((r) => `${r.n} ${r.label.toLowerCase()}`).slice(0, 2).join(', ') || 'Nothing open'}</div><canvas class="spark" id="sp-posture"></canvas></div>
        <div class="metric"><div class="metric-val">${s.assets.total}</div><div class="metric-label">Assets</div><div class="metric-change">${s.assets.online} online, ${s.assets.offline} offline${s.assets.rogue ? `, <b style="color:var(--red)">${s.assets.rogue} unapproved</b>` : ''}</div><canvas class="spark" id="sp-assets"></canvas></div>
        <div class="metric"><div class="metric-val"${s.alerts.critical ? ' style="color:var(--red)"' : ''}>${s.alerts.critical}</div><div class="metric-label">Critical alerts</div><div class="metric-change">${count(s.alerts.warning, 'warning')}, ${s.alerts.resolved_7d} resolved in 7 days</div><canvas class="spark" id="sp-crit"></canvas></div>
        <div class="metric"><div class="metric-val">${s.events_24h.total || 0}</div><div class="metric-label">Events in 24 hours</div><div class="metric-change">${s.events_24h.critical || 0} critical, ${count(s.events_24h.warning || 0, 'warning')}</div><canvas class="spark" id="sp-ev"></canvas></div>
        <div class="metric"><div class="metric-val">${blocked}</div><div class="metric-label">Requests blocked</div><div class="metric-change">of ${inspected} inspected on ${count(s.conduits.length, 'conduit')}</div><canvas class="spark" id="sp-blk"></canvas></div>
        <div class="metric"><div class="metric-val">${s.sensors.length}</div><div class="metric-label">Sensors</div><div class="metric-change">${s.sensors.map((x) => `${esc(x.name)} ${ago(x.last_seen)}`).join(', ') || 'none reporting'}</div></div>
      </div>
      <div class="card"><div class="card-title">The plant now <small>Read through the conduits. Choose a PLC for its details.</small></div>${plantOverviewSvg(live)}<div class="scroll"><table class="plain plcs">${byName(live).map(([asset, v]) => { const exc = Object.entries(v.tags || {}).filter(([, t]) => t.status !== 'ok'); const bad = Object.entries(v.invariants || {}).filter(([, i]) => i.status === 'violated'); return `<tr class="click" data-plant-asset="${esc(asset)}"><td><b class="mono">${esc(asset)}</b></td><td class="muted">${v.identity ? esc(`${v.identity.ModelName}, revision ${v.identity.MajorMinorRevision}`) : 'Identity not read'}</td><td>${statusBadge(v.online ? 'online' : 'offline')}</td><td>${exc.length ? exc.map(([n, t]) => `<span class="badge ${t.status === 'drift' ? 'b-amber' : 'b-red'}">${esc(n)} ${esc(t.status)}</span> `).join('') : '<span class="badge b-green">values in range</span>'}</td><td>${bad.length ? bad.map(([n]) => `<span class="badge b-red">${esc(n)}</span> `).join('') : Object.keys(v.invariants || {}).length ? '<span class="badge b-green">physics agree</span>' : ''}</td><td class="mono muted" style="text-align:right">${ago(v.ts)}</td></tr>`; }).join('')}</table></div></div>
      <div class="grid3">
        <div class="card"><div class="card-title">Security posture <small>100 less the weight of what is open</small></div><canvas id="gauge-posture" style="width:100%;height:120px;display:block"></canvas><table class="plain">${posture.rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="mono" style="text-align:right">${r.n}</td><td class="mono" style="text-align:right;color:${r.pen ? 'var(--red)' : 'var(--text3)'}">${r.pen ? '-' + r.pen : '0'}</td></tr>`).join('')}</table></div>
        <div class="card"><div class="card-title">Event rate <small>Per minute over 30 minutes, critical in red</small></div><canvas class="chart" id="ch-events"></canvas></div>
        <div class="card"><div class="card-title">Alert timeline <small>The last hour. A ring is still active, a bar shows how long it lasted.</small></div><canvas class="chart" id="ch-alerts"></canvas></div>
      </div>
      <div class="zones-strip">${zones.map((z) => `<div class="zone-tile"><div class="zt-name"><i style="background:${esc(z.color)}"></i>${esc(zoneName(z))}</div><div class="zt-row"><span>${z.online}/${z.assets} online</span><span class="badge ${z.findings ? 'b-red' : 'b-green'}">${count(z.findings, 'finding')}</span></div><div class="bar"><i style="width:${z.assets ? Math.round(z.online / z.assets * 100) : 0}%"></i></div><div class="zt-cond">${z.conduits.length ? z.conduits.map((c) => `<span class="chip">${esc(c)}</span>`).join('') : '<span class="muted">No conduits</span>'}</div></div>`).join('')}</div>
      <div class="grid3">
        <div class="card"><div class="card-title">Physics invariants <small>Rule OXP-018</small></div>${invs.length ? `<table class="plain">${invs.map(([asset, n, i]) => `<tr><td><b class="mono">${esc(asset)}</b><br><span class="muted">${esc(n)}</span></td><td style="text-align:right"><span class="badge ${i.status === 'ok' ? 'b-green' : i.status === 'violated' ? 'b-red' : 'b-grey'}">${i.status === 'ok' ? 'holds' : esc(i.status)}</span></td></tr>`).join('')}</table>` : '<div class="empty">No invariants configured.</div>'}</div>
        <div class="card"><div class="card-title">Sensor health</div>${s.sensors.length ? `<table class="plain">${s.sensors.map((x) => { const stale = Date.now() / 1000 - x.last_seen > 30; const lb = (x.detail && x.detail.last_batch) || {}; return `<tr><td><b>${esc(x.name)}</b><br><span class="muted">${x.events} events, ${lb.flows || 0} flows in the last batch${lb.rejected ? `, <span style="color:var(--red)">${lb.rejected} rejected</span>` : ''}</span></td><td style="text-align:right"><span class="badge ${stale ? 'b-red' : 'b-green'}">${stale ? 'silent' : 'reporting'}</span><br><span class="muted mono">${ago(x.last_seen)}</span></td></tr>`; }).join('')}</table>` : '<div class="empty">No sensors have reported yet.</div>'}</div>
        <div class="card"><div class="card-title">Open alerts</div><div class="donut-wrap"><canvas id="donut"></canvas><div class="donut-legend"><div><i style="background:var(--red)"></i>Critical <b>${s.alerts.critical}</b></div><div><i style="background:var(--amber)"></i>Warning <b>${s.alerts.warning}</b></div><div><i style="background:var(--blue)"></i>Info <b>${s.alerts.info}</b></div><div><i style="background:var(--border2)"></i>Resolved in 7 days <b>${s.alerts.resolved_7d}</b></div></div></div></div>
      </div>
      <div class="grid2 top">
        <div class="card"><div class="card-title">Recent activity</div>${s.recent.map((e, i) => `<div class="ev-item" data-drawer="events" data-idx="${i}"><div class="ev-dot" style="background:${sevColor(e.severity)}"></div><div><div class="ev-title">${esc(e.title)}</div><div class="ev-time">${e.rule ? esc(e.rule) : word(e.category)}, ${ago(e.ts)}</div><div class="ev-desc">${esc(e.source_ip || '')}${e.source_ip && e.asset ? ' to ' : ''}${esc(e.asset || '')}</div></div></div>`).join('') || '<div class="empty">No events yet.</div>'}</div>
        <div>
          <div class="card"><div class="card-title">Conduits</div>${table('dash-cond', ['Conduit', 'Protects', 'Sources', 'Inspected', 'Blocked', ''], s.conduits.map((c) => [`<span class="mono">${esc(c.id)}</span>`, oneLine(c.asset), c.sources, c.requests, c.denied ? `<span class="badge b-red">${c.denied}</span>` : '0', `<div class="bar"><i style="width:${inspected ? Math.round(c.requests / inspected * 100) : 0}%"></i></div>`]))}</div>
          <div class="card"><div class="card-title">Assets by type</div>${table('dash-types', ['Type', 'Count', 'Online', 'Open alerts'], types.map(([t, v]) => [`<b>${esc(t)}</b>`, v.count, `<span class="badge ${v.online === v.count ? 'b-green' : v.online ? 'b-amber' : 'b-grey'}">${v.count ? Math.round(v.online / v.count * 100) : 0}%</span>`, v.alerts ? `<span class="badge b-red">${v.alerts}</span>` : '0']))}</div>
        </div>
      </div>
      <div class="card"><div class="card-title">Functions by source <small>Darker means more requests</small></div>${fcHeatmap(flows)}</div>`;
    S.evHist.push({ t: Date.now(), blocked, inspected, online: s.assets.online, crit: s.alerts.critical, posture: posture.score }); if (S.evHist.length > 60) S.evHist.shift();
    sparkline($('sp-posture'), S.evHist.map((x) => x.posture), posture.score >= 75 ? css('--green') : css('--amber')); sparkline($('sp-assets'), S.evHist.map((x) => x.online), css('--green')); sparkline($('sp-crit'), S.evHist.map((x) => x.crit), css('--red')); sparkline($('sp-ev'), buckets.all, css('--blue')); sparkline($('sp-blk'), S.evHist.map((x) => x.blocked), css('--amber'));
    lineChart($('ch-events'), [{ v: buckets.all, c: css('--blue'), name: 'all events' }, { v: buckets.crit, c: css('--red'), name: 'critical' }], { min: 0, xlabel: '30 minutes ago to now' });
    alertTimeline($('ch-alerts'), alerts);
    arcGauge($('gauge-posture'), posture.score, 'of 100');
    donut($('donut'), [{ v: s.alerts.critical, c: css('--red') }, { v: s.alerts.warning, c: css('--amber') }, { v: s.alerts.info, c: css('--blue') }]);
    counts(s);
  };
  function counts(s) { const open = s.alerts.critical + s.alerts.warning + s.alerts.info; $('n-alerts').textContent = open || ''; $('n-alerts').className = 'cnt' + (s.alerts.critical ? ' red' : ''); $('n-assets').textContent = s.assets.total; $('n-process').textContent = Object.values(s.process).reduce((a, v) => a + v.excursions, 0) || ''; }
  P.inventory = async () => {
    const a = await api('/api/assets'); S.cache.assets = a; S.cache.openAlerts = await api('/api/alerts?status=open');
    const can = S.me && ['admin', 'engineer'].includes(S.me.role);
    $('pg-inventory').innerHTML = `<div class="page-head"><div><p>The approved list and everything the console and the sensors have discovered. Choose a row for its details.</p></div><div class="filters"><span class="chip">${a.length} assets</span><span class="chip">${a.filter((x) => x.status === 'online').length} online</span><span class="chip" style="${a.some((x) => !x.approved) ? 'border-color:var(--red);color:var(--red)' : ''}">${a.filter((x) => !x.approved).length} unapproved</span></div></div><div class="card">${table('inv', ['Asset', 'Name', 'Type', 'Vendor and model', 'Firmware', 'Protocols', 'Zone', 'IP', 'Status', 'Last seen', ''], a.map((x) => [
      `<b class="mono">${esc(x.id)}</b>`, esc(x.name), esc(x.type), esc([x.vendor, x.model].filter(Boolean).join(' ') || '-'), `<span class="mono">${esc(x.firmware || '-')}</span>`, (x.protocols || []).map((p) => `<span class="chip">${esc(p)}</span>`).join('') || '-', esc(x.zone || '-'), `<span class="mono">${esc(x.ip)}</span>`,
      statusBadge(x.status) + (x.approved ? '' : ' <span class="badge b-red">unapproved</span>'), ago(x.last_seen),
      can ? (x.approved ? `<button class="act" data-act="/api/assets/${esc(x.id)}/unapprove" data-msg="Asset unapproved">Unapprove</button>` : `<button class="act" data-act="/api/assets/${esc(x.id)}/approve" data-msg="Asset approved">Approve</button>`) : '']), { drawer: 'assets' })}</div>`;
  };
  P.topology = async () => {
    const [f, a, s] = await Promise.all([api('/api/flows'), api('/api/assets'), api('/api/summary')]);
    S.cache.flows = f; S.cache.assets = a; S.cache.openAlerts = S.cache.openAlerts || [];
    $('pg-topology').innerHTML = `<div class="page-head"><div><p>Zones, assets and the conversations seen on the conduits. Choose an asset for its details.</p></div></div>
      <div class="card"><div class="scroll">${topologySvg(s.zones, a, f)}</div><div class="legend"><span><i style="background:var(--green)"></i>Permitted traffic</span><span><i style="background:var(--red)"></i>Some requests blocked</span><span><i style="background:var(--text3)"></i>From a conduit to its PLC</span></div></div>
      <div class="card"><div class="card-title">Conversations <small>Choose a row for the functions it used</small></div>${table('flows', ['Source', 'Source IP', 'Conduit', 'Protected asset', 'Protocol', 'Functions', 'Requests', 'Blocked', 'First seen', 'Last seen'], f.map((x) => [
      `<b>${oneLine(x.source_asset || 'unlisted')}</b>`, `<span class="mono">${esc(x.source_ip)}</span>`, `<span class="mono">${esc(x.conduit)}</span>`, oneLine(x.asset), esc(x.protocol), `<span class="mono">${esc(Object.entries(x.functions || {}).map(([k, v]) => `${k} ×${v}`).join(', '))}</span>`, x.requests, x.denied ? `<span class="badge b-red">${x.denied}</span>` : '0', ago(x.first_seen), ago(x.last_seen)]), { drawer: 'flows', empty: 'No conversations observed yet. Start the HMI to see traffic.' })}</div>`;
  };
  function topologySvg(zones, assets, flows) {
    const W = 1200, H = 600; const zs = [...zones].sort((x, y) => y.level - x.level); const bandH = H / Math.max(zs.length, 1);
    const pos = {}; let nodes = ''; let out = `<svg class="topo" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">`;
    zs.forEach((z, zi) => {
      const y0 = zi * bandH; out += `<rect x="0" y="${y0}" width="${W}" height="${bandH - 6}" rx="6" fill="${css('--bg')}"/><text x="18" y="${y0 + 20}" font-size="15" fill="${css('--text')}" font-weight="600">${esc(zoneName(z))}</text><text x="18" y="${y0 + 41}" font-size="13" fill="${css('--text2')}">${count(z.assets, 'asset')}, ${count(z.findings, 'finding')}</text>`;
      const za = assets.filter((a) => a.zone === z.id).sort((p, q) => (p.type === 'Conduit') - (q.type === 'Conduit')); const gap = (W - 260) / Math.max(za.length, 1);
      const mixed = za.some((a) => a.type === 'Conduit') && za.some((a) => a.type !== 'Conduit');
      za.forEach((a, i) => { const x = 260 + gap * i + gap / 2, y = y0 + bandH / 2 + (mixed ? (a.type === 'Conduit' ? 48 : -30) : 6); pos[a.id] = { x, y }; const col = a.status === 'online' ? css('--green') : a.status === 'offline' ? css('--red') : css('--text3'); const stroke = a.approved ? col : css('--red');
        nodes += `<g class="node" data-asset="${esc(a.id)}"><rect x="${x - 66}" y="${y - 24}" width="132" height="48" rx="6" fill="${css('--white')}" stroke="${stroke}" stroke-width="1.5"/><circle cx="${x - 53}" cy="${y - 7}" r="4" fill="${col}"/><text x="${x - 43}" y="${y - 2}" font-size="13" font-weight="600" fill="${css('--text')}">${esc(a.id)}</text><text x="${x - 43}" y="${y + 15}" font-size="12" fill="${css('--text2')}">${esc(a.ip)}</text></g>`; });
    });
    const edges = [];
    flows.forEach((fl) => { const src = assets.find((a) => a.ip === fl.source_ip) || assets.find((a) => a.id === fl.source_asset); const cd = assets.find((a) => a.id === fl.conduit); const dst = assets.find((a) => a.id === fl.asset);
      if (src && cd && pos[src.id] && pos[cd.id]) edges.push({ a: pos[src.id], b: pos[cd.id], blocked: fl.denied > 0, w: Math.min(4, 1 + Math.log10(1 + fl.requests)) });
      if (cd && dst && pos[cd.id] && pos[dst.id]) edges.push({ a: pos[cd.id], b: pos[dst.id], blocked: false, w: 1.2, grey: true }); });
    let lines = ''; edges.forEach((e) => { lines += `<path d="M${e.a.x} ${e.a.y + 24} C ${e.a.x} ${(e.a.y + e.b.y) / 2}, ${e.b.x} ${(e.a.y + e.b.y) / 2}, ${e.b.x} ${e.b.y - 24}" fill="none" class="flow ${e.blocked ? 'blocked' : ''}" stroke="${e.grey ? css('--text3') : css('--green')}" stroke-width="${e.w}"/>`; });
    return `${out}${lines}${nodes}</svg>`;
  }
  P.protocols = async () => {
    const p = await api('/api/protocols'); const max = Math.max(1, ...p.map((x) => x.requests));
    $('pg-protocols').innerHTML = `<div class="page-head"><div><p>What is spoken on the plant network, and the functions each protocol was used for.</p></div></div><div class="grid3">${p.map((x) => `<div class="proto-item"><div class="proto-name">${esc(x.protocol)}</div><div class="proto-port">${count(x.pairs, 'conversation')} with ${esc(x.assets.join(', '))}</div><div class="bar"><i style="width:${Math.round(x.requests / max * 100)}%"></i></div><div class="proto-stat">${x.requests} requests, ${x.denied ? `<b style="color:var(--red)">${x.denied} blocked</b>` : 'none blocked'}<br>${Object.entries(x.functions).map(([k, v]) => `<span class="chip">${esc(k)} ×${v}</span>`).join('') || '<span class="muted">No traffic profile yet</span>'}</div></div>`).join('') || '<div class="empty">Nothing observed yet.</div>'}</div>`;
  };
  P.zones = async () => {
    const [s, a] = await Promise.all([api('/api/summary'), api('/api/assets')]); S.cache.assets = a;
    $('pg-zones').innerHTML = `<div class="page-head"><div><p>The levels of the plant as IEC 62443 zones. Every path into Level 1 goes through a conduit.</p></div></div>` + s.zones.sort((x, y) => y.level - x.level).map((z) => `<div class="zone-bar"><div class="zone-color" style="background:${esc(z.color)}"></div><div style="flex:1"><div class="zone-name">${esc(zoneName(z))}</div><div class="zone-info"><div>${count(z.assets, 'asset')}, ${z.online} online, ${count(z.findings, 'open finding')}${z.conduits.length ? `, reached through ${z.conduits.map(esc).join(', ')}` : ''}</div><div>${a.filter((x) => x.zone === z.id).map((x) => `<span class="chip" style="cursor:pointer" data-drawer="assets" data-idx="${a.indexOf(x)}">${esc(x.id)} ${esc(x.ip)}</span>`).join('')}</div></div></div><span class="badge ${z.findings ? 'b-red' : 'b-green'}">${z.findings ? 'Findings' : 'Healthy'}</span></div>`).join('');
  };
  P.process = async () => {
    const live = await api('/api/process'); const roles = { process: 'b-blue', setpoint: 'b-grey', config: 'b-amber', interlock: 'b-red', status: 'b-grey' };
    Object.entries(live).forEach(([asset, v]) => { const h = S.procHist[asset] = S.procHist[asset] || {}; Object.entries(v.tags || {}).forEach(([n, t]) => { if (t.value == null) return; const arr = h[n] = h[n] || []; arr.push(t.value); if (arr.length > 120) arr.shift(); }); });
    $('pg-process').innerHTML = `<div class="page-head"><div><p>Read through the conduits and never written. Each value is checked against its safe range or its golden setting.</p></div></div>` + (byName(live).map(([asset, v]) => `<div class="card"><div class="card-title"><span>${esc(asset)} ${statusBadge(v.online ? 'online' : 'offline')} <small>${v.identity ? esc(`${v.identity.ModelName}, revision ${v.identity.MajorMinorRevision}, program ${v.identity.UserApplicationName}, at ${v.host || '-'}`) : `Identity not read, at ${esc(v.host || '-')}`}</small></span><span class="ev-time">${ago(v.ts)}</span></div>${v.online ? `<div class="tags">${Object.entries(v.tags).map(([n, t]) => {
      const cls = t.status === 'ok' ? '' : t.status === 'drift' ? 'drift' : 'bad'; const env = t.role === 'process' && (t.min != null || t.max != null) ? `Safe from ${num(t.min)} to ${num(t.max)}` : t.role === 'config' ? `Golden value ${num(t.golden)}` : t.desc || '';
      return `<div class="tagcard ${cls}"><div class="tn"><span>${esc(n)}</span><span class="badge ${roles[t.role] || 'b-grey'}">${esc(t.role)}</span></div><div class="tv">${num(t.value)}<small>${esc(t.unit)}</small> ${t.status !== 'ok' ? `<span class="badge b-red">${esc(t.status)}</span>` : ''}</div><canvas data-trend="${esc(asset)}|${esc(n)}"></canvas><div class="td">${esc(env)}</div></div>`; }).join('')}</div>${Object.keys(v.invariants || {}).length ? `<div class="card-title" style="margin-top:14px">Physics invariants <small>What the values say must agree with the physics of the plant, or rule OXP-018 is raised</small></div>${table('inv-' + asset, ['Invariant', 'Status', 'Meaning', 'Expression'], Object.entries(v.invariants).map(([n, i]) => [`<b class="mono">${esc(n)}</b>`, `<span class="badge ${i.status === 'ok' ? 'b-green' : i.status === 'violated' ? 'b-red' : 'b-grey'}">${i.status === 'ok' ? 'holds' : esc(i.status)}</span>`, esc(i.desc || ''), `<span class="mono muted">${esc(i.expr)}</span>`]))}` : ''}` : `<div class="empty">${esc(v.error || 'offline')}</div>`}</div>`).join('') || '<div class="empty">No integrity targets configured.</div>');
    if (LIVE()) $('pg-process').insertAdjacentHTML('afterbegin', `<div class="card research"><div class="card-title">Break something <small>This plant runs in your browser, and the rules that watch it are the ones the console uses.</small></div><div class="filters">
      <button class="act" data-live='{"plc":"PLC-001","type":"actuator_fail","tag":"P-101","duration_s":120}' data-msg="P-101 failed: watch the intake mass balance (OXP-018) and T-101 level">P-101 pump failure</button>
      <button class="act" data-live='{"plc":"PLC-001","type":"sensor_stuck","tag":"LT-101","duration_s":120}' data-msg="LT-101 frozen: the level no longer follows the flows (OXP-018)">Freeze LT-101</button>
      <button class="act" data-live='{"plc":"PLC-002","type":"actuator_fail","tag":"P-201","duration_s":120}' data-msg="Dosing pump failed: chlorine residual will leave its envelope (OXP-005)">Dosing pump failure</button>
      <button class="act" data-live='{"plc":"PLC-003","type":"sensor_offset","tag":"PT-301","value":2.5,"duration_s":90}' data-msg="PT-301 spoofed +2.5 bar: PLC-003 will trip its high-high interlock on the false reading (OXP-005, OXP-012)">Spoof PT-301 +2.5 bar</button>
      <button class="act" data-live='{"plc":"PLC-003","type":"blackout","duration_s":25}' data-msg="PLC-003 blacked out for 25 s (OXP-007)">Blackout PLC-003</button>
      <button class="act" data-live='{"type":"engineering_write","plc":"PLC-001","tag":"LAHH_LIMIT","value":99}' data-msg="LAHH_LIMIT rewritten to 99 %: configuration drift (OXP-006) and a change awaiting review">Raise LAHH_LIMIT to 99</button>
      <button class="act" data-live='{"type":"operator_write","plc":"PLC-002","tag":"CL2_SP","value":1.8}' data-msg="CL2_SP changed by an operator: logged as OXP-013">Operator sets CL2_SP to 1.8</button>
      <button class="act danger" data-live='{"type":"clear_all"}' data-msg="All injected faults cleared">Clear faults</button></div></div>`);
    document.querySelectorAll('canvas[data-trend]').forEach((c) => { const [asset, n] = c.dataset.trend.split('|'); const t = live[asset].tags[n]; const vals = (S.procHist[asset] || {})[n] || []; const col = t.status === 'ok' ? css('--green') : css('--red'); sparkline(c, vals.length > 1 ? vals : [t.value, t.value], col); });
  };
  P.events = async () => {
    const e = await api(`/api/events?limit=400&severity=${S.filters.severity}&category=${S.filters.category}`); S.cache.events = e; S.cache.rules = S.cache.rules || await api('/api/rules');
    $('pg-events').innerHTML = `<div class="page-head"><div><p>Every decision of the conduits and every observation of the sensors and the console. Choose a row for its details.</p></div><div class="filters"><select data-filter="severity"><option value="">All severities</option>${['critical', 'warning', 'info'].map((s) => `<option value="${s}" ${S.filters.severity === s ? 'selected' : ''}>${word(s)}</option>`).join('')}</select><select data-filter="category"><option value="">All categories</option>${['SECURITY', 'PROCESS', 'CONFIG', 'NETWORK', 'AVAILABILITY', 'OPERATIONS', 'AUTH', 'SYSTEM'].map((s) => `<option value="${s}" ${S.filters.category === s ? 'selected' : ''}>${word(s)}</option>`).join('')}</select><span class="chip">${e.length} shown</span></div></div><div class="card">${table('events', ['Time', 'Severity', 'Rule', 'Event', 'Asset', 'Source', 'Sensor'], e.map((x) => [`<span class="mono">${when(x.ts)}</span>`, sevBadge(x.severity), x.rule ? `<span class="mono">${esc(x.rule)}</span>` : word(x.category), `<span class="says">${esc(x.title)}${x.detail && x.detail.reason ? `<br><span class="muted">${esc(x.detail.reason)}</span>` : ''}</span>`, oneLine(x.asset), `<span class="mono">${esc(x.source_ip)}</span>`, oneLine(x.sensor || 'console')]), { drawer: 'events' })}</div>`;
  };
  P.changes = async () => {
    const c = await api('/api/changes?limit=300'); S.cache.changes = c; const can = S.me && ['admin', 'engineer'].includes(S.me.role); const pending = c.filter((x) => x.status === 'unreviewed').length;
    $('pg-changes').innerHTML = `<div class="page-head"><div><p>Setpoint and configuration changes seen on the PLCs. Approving a configuration change makes it the new golden value.</p></div><div class="filters"><span class="chip" style="${pending ? 'border-color:var(--amber);color:var(--amber)' : ''}">${pending} awaiting review</span></div></div><div class="card">${table('changes', ['Time', 'Asset', 'Tag', 'Kind', 'Old', 'New', 'Status', 'Ticket', 'Reviewed by', ''], c.map((x) => [`<span class="mono">${when(x.ts)}</span>`, oneLine(x.asset), `<b class="mono">${esc(x.tag)}</b>`, `<span class="badge ${x.kind === 'config' ? 'b-amber' : 'b-grey'}">${esc(x.kind)}</span>`, num(x.old_value), num(x.new_value), `<span class="badge ${x.status === 'approved' || x.status === 'logged' ? 'b-green' : x.status === 'rejected' ? 'b-red' : 'b-amber'}">${esc(x.status)}</span>`, esc(x.ticket || '-'), esc(x.reviewed_by || '-'), can && x.status === 'unreviewed' ? `<button class="act" data-act="/api/changes/${x.id}/approve" data-ticket data-msg="Change approved">Approve</button><button class="act danger" data-act="/api/changes/${x.id}/reject" data-ticket data-msg="Change rejected">Reject</button>` : '']), { drawer: 'changes' })}</div>`;
    $('n-changes').textContent = pending || '';
  };
  P.alerts = async () => {
    const [open, all] = await Promise.all([api('/api/alerts?status=open'), api('/api/alerts?limit=100')]); S.cache.rules = S.cache.rules || await api('/api/rules');
    const shown = S.filters.status === 'open' ? open : S.filters.status === 'resolved' ? all.filter((x) => x.status === 'resolved') : all; S.cache.alerts = shown; S.cache.openAlerts = open;
    const can = (p) => S.me && ((p === 'ack' && ['admin', 'engineer', 'soc'].includes(S.me.role)) || (p === 'resolve' && ['admin', 'soc'].includes(S.me.role)));
    const row = (x) => [sevBadge(x.severity), `<span class="mono">${esc(x.rule || '')}</span>`, oneLine(x.asset), `<span class="says">${esc(x.title)}</span>`, `<span class="mono">${esc(x.source_ip || '')}</span>`, x.count, `<span class="mono">${when(x.last_ts)}</span>`, `<span class="badge ${x.status === 'active' ? 'b-red' : x.status === 'acknowledged' ? 'b-amber' : 'b-green'}">${esc(x.status)}</span>${x.ack_by ? ` <span class="mono muted">${esc(x.ack_by)}</span>` : ''}`,
      (x.status === 'active' && can('ack') ? `<button class="act" data-act="/api/alerts/${x.id}/ack" data-msg="Acknowledged">Acknowledge</button>` : '') + (x.status !== 'resolved' && can('resolve') ? `<button class="act" data-act="/api/alerts/${x.id}/resolve" data-msg="Resolved">Resolve</button>` : '')];
    const cnt = (s) => open.filter((x) => x.severity === s).length;
    $('pg-alerts').innerHTML = `<div class="page-head"><div><p>An event that repeats updates its alert and does not open another. Choose a row for its details.</p></div><div class="filters"><select data-filter="status"><option value="open" ${S.filters.status === 'open' ? 'selected' : ''}>Open</option><option value="resolved" ${S.filters.status === 'resolved' ? 'selected' : ''}>Resolved</option><option value="all" ${S.filters.status === 'all' ? 'selected' : ''}>All</option></select></div></div><div class="metrics"><div class="metric"><div class="metric-val"${cnt('critical') ? ' style="color:var(--red)"' : ''}>${cnt('critical')}</div><div class="metric-label">Critical</div></div><div class="metric"><div class="metric-val">${cnt('warning')}</div><div class="metric-label">Warning</div></div><div class="metric"><div class="metric-val">${cnt('info')}</div><div class="metric-label">Info</div></div><div class="metric"><div class="metric-val">${all.filter((x) => x.status === 'resolved').length}</div><div class="metric-label">Resolved recently</div></div></div><div class="card">${table('alerts', ['Severity', 'Rule', 'Asset', 'Alert', 'Source', 'Count', 'Last seen', 'Status', ''], shown.map(row), { drawer: 'alerts', empty: 'No alerts in this view.' })}</div>`;
    if (S.knownAlerts) open.filter((x) => x.severity === 'critical' && !S.knownAlerts.has(x.id)).slice(0, 1).forEach((x) => toast(`New critical alert: ${x.title}`, 'crit'));
    S.knownAlerts = new Set(open.map((x) => x.id));
  };
  P.policy = async () => {
    const p = await api('/api/policy');
    $('pg-policy').innerHTML = `<div class="page-head"><div><p>What each source may ask of each PLC. The sensors enforce it, and whatever is not listed is refused.</p></div></div>` + p.map((c) => `<div class="card"><div class="card-title"><span><span class="mono">${esc(c.id)}</span> protects <b>${esc(c.asset)}</b></span><small>${esc(c.listen)} to ${esc(c.upstream)}, <b style="color:${c.default === 'deny' ? 'var(--green2)' : 'var(--red)'}">${esc(c.default)}</b> by default, ${c.max_rps} requests a second</small></div>${table('pol-' + c.id, ['Source', 'Address', 'Allowed', 'Write ranges', 'Extra functions', 'Rate limit'], c.rules.map((r) => [`<b>${oneLine(r.asset || '-')}</b>`, `<span class="mono">${esc(r.source)}</span>`, r.allow.map((a) => `<span class="badge ${a === 'write' ? 'b-amber' : 'b-green'}">${esc(a)}</span>`).join(' ') || '<span class="badge b-grey">none</span>', Object.entries(r.writes).map(([t, v]) => `<span class="chip">${esc(t)}: ${esc(v.join(', '))}</span>`).join('') || '-', `<span class="mono">${esc(r.functions.join(', ') || '-')}</span>`, r.max_rps ? `${r.max_rps} a second` : 'As the conduit']))}</div>`).join('');
  };
  P.sensors = async () => {
    const [s, st] = await Promise.all([api('/api/sensors'), api('/api/settings')]);
    $('pg-sensors').innerHTML = `<div class="page-head"><div><p>They run the conduits beside the PLCs and report here with a shared token.</p></div></div><div class="card"><div class="card-title">Sensors</div>${table('sensors', ['Sensor', 'First seen', 'Last heartbeat', 'Events received', 'Configured conduits'], s.map((x) => [`<b>${esc(x.name)}</b>`, when(x.first_seen), `${ago(x.last_seen)} ${Date.now() / 1000 - x.last_seen > 30 ? '<span class="badge b-red">stale</span>' : '<span class="badge b-green">alive</span>'}`, x.events, ((st.sensors.find((y) => y.name === x.name) || {}).conduits || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('')]), { empty: 'No sensor has reported yet.' })}</div><div class="card"><div class="card-title">Discovery scopes</div>${table('scopes', ['Runner', 'Zone', 'Targets', 'Ports', 'Interval'], st.discovery.map((d) => [esc(d.runner), esc(d.zone), `<span class="mono">${esc(d.targets.join(', '))}</span>`, d.ports.map((p) => `<span class="chip">${p}</span>`).join(''), `${d.interval_s}s`]))}</div>`;
  };
  P.audit = async () => {
    const a = await api('/api/audit?limit=300'); S.cache.audit = a.entries;
    $('pg-audit').innerHTML = `<div class="page-head"><div><p>${a.total} entries: sign-ins, lockouts, alerts handled, changes reviewed and actions refused.</p></div></div><div class="card">${table('audit', ['Time', 'User', 'Action', 'Target', 'Result', 'Client IP'], a.entries.map((x) => [`<span class="mono">${when(x.ts)}</span>`, `<b>${esc(x.user)}</b>`, `<span class="mono">${esc(x.action)}</span>`, esc(x.target), `<span class="badge ${String(x.result).startsWith('ok') ? 'b-green' : 'b-red'}">${esc(x.result)}</span>`, `<span class="mono">${esc(x.ip)}</span>`]), { drawer: 'audit' })}</div>`;
  };
  P.settings = async () => {
    const s = await api('/api/settings'); S.cache.rules = s.rules;
    $('pg-settings').innerHTML = `<div class="page-head"><div><p>These come from <span class="mono">${esc(s.config_path)}</span> and are changed there, not here.</p></div></div><div class="grid2"><div class="card"><div class="card-title">Console</div><div class="kv"><div><b>Site</b>${esc(s.site)}</div><div><b>Version</b>${esc(s.version)}</div><div><b>Database</b><span class="mono">${esc(s.database)}</span></div><div><b>Event retention</b>${s.retention_days} days</div><div><b>TLS</b>${s.tls ? '<span class="badge b-green">enabled</span>' : '<span class="badge b-amber">off, set console.tls</span>'}</div><div><b>Session lifetime</b>${s.session_hours} h</div><div><b>Syslog (CEF)</b>${s.outputs.syslog ? `<span class="mono">${esc(s.outputs.syslog)}</span>, ${s.outputs.sent_syslog} sent` : '<span class="badge b-grey">off</span>'}</div><div><b>Webhook</b>${s.outputs.webhook ? `<span class="mono">${esc(s.outputs.webhook)}</span>, ${s.outputs.sent_webhook} sent` : '<span class="badge b-grey">off</span>'}</div><div><b>Forwarding threshold</b>${esc(s.outputs.min_severity)}</div></div></div><div class="card"><div class="card-title">Users and roles</div>${table('users', ['User', 'Role'], s.users.map((u) => [`<b>${esc(u.username)}</b>`, `<span class="badge b-blue">${esc(u.role)}</span>`]))}<p class="empty">An admin does everything, an engineer approves changes and assets, a soc user handles alerts, and a viewer reads.</p></div></div><div class="card"><div class="card-title">Integrity targets</div>${table('itargets', ['Asset', 'Via conduit', 'Tags monitored'], s.integrity.targets.map((t) => [`<b>${esc(t.asset)}</b>`, `<span class="mono">${esc(t.host)}:${t.port}</span>`, t.tags]))}</div><div class="card"><div class="card-title">Detection rules</div>${table('rules', ['Rule', 'Title', 'Severity', 'Category', 'Description', 'Reference'], s.rules.map((r) => [`<span class="mono">${esc(r.id)}</span>`, `<b>${esc(r.title)}</b>`, sevBadge(r.severity), word(r.category), esc(r.description), `<span class="mono muted">${esc(r.reference)}</span>`]))}</div>`;
  };

  async function refresh() {
    if ($('drawer').classList.contains('open')) return;   // never re-render under an open drawer
    try {
      await P[S.page]();
      if (S.page !== 'dashboard') counts(await api('/api/summary'));
      $('liveBadge').className = 'badge-live'; $('liveBadge').lastElementChild.textContent = 'Updated ' + new Date().toLocaleTimeString([], { hour12: false });
    } catch (e) { if (e.message !== 'unauthenticated') { $('liveBadge').className = 'badge-live down'; $('liveBadge').lastElementChild.textContent = e.message; } }
  }
  function start() { clearInterval(S.timer); refresh(); S.timer = setInterval(() => { if (!document.hidden) refresh(); }, S.page === 'process' ? 2500 : 4000); }
  if (DEMO) {
    $('loginUser').value = 'admin'; $('loginPass').value = 'Plant@2025';
    $('loginNote').textContent = 'This is a demo. The findings come from a lab run, and the plant itself runs in your browser. The names admin, engineer, soc and operator all use the password Plant@2025.';
    document.querySelector('.side-footer').insertAdjacentHTML('afterbegin', '<a href="hmi.html">Operator screen</a><a href="./">About the lab</a>');
  }
  (async () => { try { const m = await api('/api/me'); if (m.authenticated) enter(m); } catch (e) { /* login shown */ } })();
})();
