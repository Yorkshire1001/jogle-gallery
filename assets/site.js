/* John o'Groats → Land's End — public gallery */
(async function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
  const v = Date.now(), DV = '20261207a';
  // data that only changes when the site is rebuilt can be cached by the browser; editor files are always fresh
  const pre = (f, fb) => fetch(`data/${f}?v=${DV}`).then(r => r.ok ? r.json() : fb).catch(() => fb);
  const P = { wx: pre('weather.json', {}), mu: pre('music.json', null), kind: pre('kindness.json', []), tally: pre('tally.json', null), grant: pre('grant.json', null) };
  const lazyFns = {}, hydrated = new Set();
  const onShow = (n, fn) => { n = +n; if (hydrated.has(n)) fn(); else (lazyFns[n] = lazyFns[n] || []).push(fn); };
  const hydrate = n => { n = +n; if (hydrated.has(n)) return; hydrated.add(n); (lazyFns[n] || []).forEach(f => f()); delete lazyFns[n]; };
  const [route, photosRaw, gallery] = await Promise.all([
    fetch(`data/route.json?v=${DV}`).then(r => r.json()),
    fetch('data/photos.json?v=' + v).then(r => r.json()),
    fetch('data/gallery.json?v=' + v).then(r => r.json())
  ]);

  // ---------- merge data ----------
  const ov = gallery.photos || {};
  const photos = photosRaw.map(p => Object.assign({}, p, ov[p.id] || {}));
  const visible = photos.filter(p => !p.hidden && p.day !== null && p.day !== undefined && p.day !== 0);
  const days = route.days;
  const dayMap = Object.fromEntries(days.map(d => [d.day, d]));
  const byDay = {};
  visible.forEach(p => (byDay[p.day] = byDay[p.day] || []).push(p));
  Object.entries(byDay).forEach(([k, list]) => {
    const order = (gallery.order || {})[k];
    if (order && order.length) {
      const pos = Object.fromEntries(order.map((id, i) => [id, i]));
      list.sort((a, b) => (pos[a.id] ?? 1e6) - (pos[b.id] ?? 1e6) || (a.t || '').localeCompare(b.t || ''));
    } else list.sort((a, b) => (a.t || '').localeCompare(b.t || ''));
    const cover = (gallery.days?.[k] || {}).cover;
    if (cover) { const i = list.findIndex(p => p.id === cover); if (i > 0) list.unshift(list.splice(i, 1)[0]); }
  });
  const thumb = p => p.src_thumb || `photos/thumb/${p.id}.jpg`;
  const full = p => p.src_full || `photos/full/${p.id}.jpg`;
  const mini = p => p.src_thumb ? p.src_thumb : `photos/mini/${p.id}.jpg`;
  const dayInfo = n => gallery.days?.[n] || {};
  const dayTitle = n => n === 0 ? (dayInfo(0).title || 'Getting to the start') : (dayInfo(n).title || `Through ${dayMap[n].region}`);
  const dateStr = (iso, o = { weekday: 'short', day: 'numeric', month: 'long' }) => new Date(iso).toLocaleDateString('en-GB', o);
  const hm = s => `${Math.floor(s / 3600)}h ${String(Math.round(s % 3600 / 60)).padStart(2, '0')}m`;
  const TOTAL = route.total_mi;
  const initHash = location.hash;
  // ---------- weather per day ----------
  const WX = await P.wx;
  const WXL = { sun: ['☀️', 'Sunny, clear blue skies'], hot: ['🥵', 'Hot and sunny'], fair: ['🌤️', 'Sunny spells'], cloud: ['☁️', 'Grey and overcast'], showers: ['🌦️', 'Showers'], rain: ['🌧️', 'Rain'], storm: ['⛈️', 'Thunderstorms'] };
  const wxBadge = n => { const w = WX[n]; if (!w) return ''; const [ic, lab] = WXL[w.k];
    const bits = [`${w.t}°C`, w.rain >= 1 ? `${fmt(w.rain, w.rain < 10 ? 1 : 0)} mm of rain` : null, w.sun >= 1 ? `${w.sun}h of sunshine` : null, w.gale ? `gusty, up to ${w.wind} mph` : null].filter(Boolean);
    return `<div class="wx-badge" title="Weather data: Open-Meteo, for the middle of the day's route"><span class="wx-ic">${ic}</span><b>${esc(w.note || lab)}</b><span>${bits.join(' · ')}</span></div>`; };
  const wxFx = n => { const w = WX[n]; if (!w) return ''; const k = w.k;
    const parts = { sun: '<i class="sun"></i>', hot: '<i class="heat"></i><i class="sun"></i>', fair: '<i class="sun"></i><i class="clouds"></i>', cloud: '<i class="clouds"></i>', showers: '<i class="clouds"></i><i class="rain"></i>', rain: '<i class="rain"></i><i class="rain rain2"></i>', storm: '<i class="flash"></i><i class="rain"></i><i class="rain rain2"></i>' }[k] || '';
    return `<div class="wx-fx" aria-hidden="true">${parts}</div>`; };
  // ---------- Spotify soundtrack data ----------
  const MU = await P.mu;
  const songs = {};
  if (MU) Object.entries(MU.days).forEach(([n, l]) => songs[n] = l.map(([min, a, t, sec, mile, kind], i) => ({ i, n: +n, min, a: MU.artists[a], t: MU.tracks[t], sec, mile, kind })));
  const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const songAt = (n, mile) => { let b = null; for (const x of songs[n] || []) if (x.mile != null && Math.abs(x.mile - mile) < 0.5 && (!b || Math.abs(x.mile - mile) < Math.abs(b.mile - mile))) b = x; return b; };
  const spUrl = x => 'https://open.spotify.com/search/' + encodeURIComponent(x.kind === 0 ? `${x.t} ${x.a}` : x.t);
  const kindIcon = k => k === 1 ? '🎙' : k === 2 ? '📖' : '♫';
  function openDay(n, scroll = true) {
    n = +n; if (!dayMap[n]) return;
    hydrate(n);
    $$('.chapter').forEach(c => c.classList.toggle('active', +c.dataset.day === n));
    const ch = $('#chapters'); if (ch) ch.scrollTop = 0;
    setDay(n);
    if (scroll) history.replaceState(null, '', '#day-' + n);
    if (!scroll) return;
    const hudH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--hud')) || 56;
    const top = $('#journey').getBoundingClientRect().top + scrollY - hudH;
    if (Math.abs(scrollY - top) > 4) window.scrollTo({ top, behavior: 'smooth' });
  }

  // ---------- text ----------
  $('#siteSubtitle').textContent = gallery.subtitle || '';
  $('#siteIntro').textContent = gallery.intro || '';
  if (gallery.title && gallery.title !== "John o'Groats to Land's End") $('#siteTitle').textContent = gallery.title;
  document.title = (gallery.title || "John o'Groats to Land's End") + ' — the run, in photographs';

  // ---------- hero mosaic ----------
  const pool = visible.filter(p => p.w > p.h * 0.6).sort(() => Math.random() - .5);
  const heroIds = (gallery.hero || []).map(id => photos.find(p => p.id === id)).filter(Boolean);
  const mpool = heroIds.concat(pool).slice(0, 72);
  const mosaic = $('#mosaic');
  for (let c = 0; c < 8; c++) {
    const col = document.createElement('div'); col.className = 'col';
    const imgs = mpool.filter((_, i) => i % 8 === c);
    col.innerHTML = imgs.concat(imgs).map(p => `<img loading="lazy" decoding="async" src="${mini(p)}" onerror="this.onerror=null;this.src=this.src.replace('/mini/','/thumb/')" alt="">`).join('');
    mosaic.appendChild(col);
  }

  // ---------- hero route svg ----------
  const all = []; days.forEach(d => d.runs.forEach(r => r.coords.forEach((c, i) => all.push([c[0], c[1], r.miles[i], d.day]))));
  (function heroRoute() {
    const lats = all.map(p => p[0]), lngs = all.map(p => p[1]);
    const la0 = Math.min(...lats), la1 = Math.max(...lats), ln0 = Math.min(...lngs), ln1 = Math.max(...lngs);
    const k = Math.cos(54 * Math.PI / 180);
    const sx = (ln1 - ln0) * k, sy = la1 - la0, sc = Math.min(190 / sx, 310 / sy);
    const pts = all.filter((_, i) => i % 3 === 0).map(p => [5 + (p[1] - ln0) * k * sc, 5 + (la1 - p[0]) * sc]);
    const d = 'M' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L');
    const path = $('#heroPath'); path.setAttribute('d', d);
    const L = path.getTotalLength(); path.style.strokeDasharray = L; path.style.strokeDashoffset = L;
    const dot = $('#heroDot'); const t0 = performance.now(); const dur = 5200;
    (function step(t) {
      const f = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - f, 3);
      path.style.strokeDashoffset = L * (1 - e);
      const pt = path.getPointAtLength(L * e); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y);
      if (f < 1) requestAnimationFrame(step);
    })(t0);
  })();

  // ---------- counters ----------
  const counts = { miles: TOTAL, days: 48, feet: route.total_ft, photos: visible.length };
  $$('[data-count]').forEach(el => {
    const target = counts[el.dataset.count]; const t0 = performance.now();
    (function step(t) { const f = Math.min(1, (t - t0) / 2200), e = 1 - Math.pow(1 - f, 4); el.textContent = fmt(target * e); if (f < 1) requestAnimationFrame(step); })(t0);
  });

  let lbList = [], lbI = 0, lbMap = null, lbMarker = null;
  // ---------- chapters ----------
  const chapters = $('#chapters');
  const order = days.map(d => d.day);
  const SHOW = 24;
  const pattern = ['s1', 's2', 's2', 's3', 's3', 's4', 's2', 's2', 's2'];
  function gridHTML(list, n) {
    const fig = (p, i) => {
      const r = (p.w && p.h) ? p.w / p.h : 1.333;
      const style = `--r:${r.toFixed(4)};flex-grow:${r.toFixed(4)};flex-basis:calc(var(--rowh) * ${r.toFixed(4)})`;
      return `<figure data-id="${p.id}" style="${style}"><img loading="lazy" src="${thumb(p)}" alt="${esc(p.caption || '')}" style="background:${p.c}"><span class="t">${p.t ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}${p.mile ? ' · mile ' + Math.round(p.mile) : ''}</span></figure>`;
    };
    return list.slice(0, n).map(fig).join('') + '<i class="fill"></i>';
  }
  function storyHTML(n) {
    const s = dayInfo(n).story;
    if (s && s.trim()) return s.trim().split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
    if (n === 0) return '<p>The days before day one — travelling north to the very top of the country.</p>';
    const d = dayMap[n];
    const pts = [];
    pts.push(`${fmt(d.mi, 1)} miles${d.runs.length > 1 ? ` in ${d.runs.length} runs` : ''} through ${esc(d.region)}, with ${fmt(d.ft)} ft of climbing.`);
    pts.push(`By the end of the day: ${fmt(d.mile_end)} miles from John o'Groats, ${fmt(TOTAL - d.mile_end)} still to go.`);
    return `<p>${pts.join(' ')}</p>`;
  }
  order.forEach(n => {
    const d = dayMap[n], list = byDay[n] || [];
    const sec = document.createElement('section');
    sec.className = 'chapter' + (n === 0 ? ' prologue' : '') + (WX[n] ? ` wx wx-${WX[n].k}${WX[n].gale ? ' wx-gale' : ''}` : ''); sec.id = 'day-' + n; sec.dataset.day = n;
    const stats = n === 0 ? '' : `<div class="stats">
        <div><b>${fmt(d.mi, 1)}</b><span>miles</span></div>
        <div><b>${fmt(d.ft)}</b><span>ft climbed</span></div>
        <div><b>${hm(d.moving)}</b><span>moving</span></div>
        <div><b>${fmt(d.mile_start)}–${fmt(d.mile_end)}</b><span>miles from JoG</span></div>
        <div><b>${list.length}</b><span>photos</span></div></div>
        ${d.runs.length > 1 ? `<p class="runs-note">Two runs today: ${d.runs.map(r => `${fmt(r.mi, 1)} mi from ${r.start.slice(11, 16)}`).join(' and ')}.</p>` : ''}
        ${d.summits.length ? `<div class="chips">${d.summits.map(s => `<span class="chip">${esc(s.name)} · ${fmt(s.ft)} ft</span>`).join('')}</div>` : ''}`;
    sec.innerHTML = `<div class="ch-num">${n === 0 ? '0' : n}</div>
      <div class="ch-date">${n === 0 ? 'Before the start' : `Day ${n} · ${dateStr(d.date)}`}</div>
      ${wxBadge(n)}${wxFx(n)}
      <h2>${esc(dayTitle(n))}</h2>
      ${n === 0 ? '<div class="ch-region">John o\'Groats</div>' : dayInfo(n).title ? `<div class="ch-region">${esc(d.region)}</div>` : '<div class="ch-region"></div>'}
      ${stats}
      <div class="story">${storyHTML(n)}</div>
      <div class="grid"></div>
      ${list.length > SHOW ? `<button class="more">Show all ${list.length} photos</button>` : ''}`;
    chapters.appendChild(sec);
    const more = $('.more', sec);
    if (more) more.onclick = () => { $('.grid', sec).innerHTML = gridHTML(list, 999); more.remove(); bindGrid(sec, n); };
    onShow(n, () => { $('.grid', sec).innerHTML = gridHTML(list, SHOW); bindGrid(sec, n); });
  });
  function bindGrid(sec, n) {
    $$('.grid figure', sec).forEach(f => {
      const id = f.dataset.id;
      f.onclick = () => openLightbox(byDay[n], id);
      f.onmouseenter = () => { markerEls[id]?.classList.add('hl'); showPreview(byDay[n].find(p => p.id === id)); };
      f.onmouseleave = () => { markerEls[id]?.classList.remove('hl'); hidePreview(); };
    });
  }

  // ---------- big hover preview over the map ----------
  const pv = document.createElement('div'); pv.id = 'mapPreview';
  pv.innerHTML = '<img alt=""><div class="mp-cap"><b></b><span></span></div>';
  document.querySelector('.mapcol').appendChild(pv);
  let pvT = null, pvId = null;
  function showPreview(p) {
    if (!p || matchMedia('(hover: none)').matches) return;
    clearTimeout(pvT); pvId = p.id;
    const img = $('img', pv); img.src = thumb(p);
    const hi = new Image(); hi.onload = () => { if (pvId === p.id) img.src = hi.src; }; hi.src = full(p);
    $('b', pv).textContent = p.caption || '';
    $('span', pv).textContent = [p.t ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '', p.mile ? 'Mile ' + fmt(p.mile) + ' of ' + fmt(TOTAL) : '', 'Click to open'].filter(Boolean).join(' · ');
    pv.classList.add('on');
  }
  function hidePreview() { clearTimeout(pvT); pvT = setTimeout(() => { pv.classList.remove('on'); pvId = null; }, 120); }

  // ---------- map ----------
  const tiles = {
    map: () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', { attribution: 'Map © Esri, HERE, Garmin, © OpenStreetMap contributors', maxZoom: 18 }),
    sat: () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Imagery © Esri', maxZoom: 18 }),
    dark: () => L.layerGroup([
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { attribution: 'Map © Esri, HERE, Garmin, © OpenStreetMap contributors', maxZoom: 16 }),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, pane: 'shadowPane' })
    ])
  };
  const STYLES = [['map', 'Topo'], ['sat', 'Satellite'], ['dark', 'Dark']];
  function cycler(m, btn, state) {
    let i = 0, layer = tiles[STYLES[0][0]]().addTo(m);
    const label = () => btn.textContent = STYLES[(i + 1) % 3][1];
    label();
    btn.onclick = () => { m.removeLayer(layer); i = (i + 1) % 3; layer = tiles[STYLES[i][0]]().addTo(m); label(); };
  }
  const map = L.map('map', { zoomControl: false, scrollWheelZoom: false, attributionControl: true }).setView([55.5, -3.5], 6);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  cycler(map, $('#layerBtn'));
  const dayLines = {};
  days.forEach(d => { dayLines[d.day] = d.runs.map(r => L.polyline(r.coords, { color: '#5f6b64', weight: 2.5, dashArray: '4 6', opacity: .7 }).addTo(map)); });
  const allBounds = L.latLngBounds(all.map(p => [p[0], p[1]]));
  map.fitBounds(allBounds, { padding: [20, 20] });
  const dayLayer = L.layerGroup().addTo(map);
  let markerEls = {}, runner = null, runAnim = null, current = null;
  const musicLayer = L.layerGroup().addTo(map); let musicOn = true, songDots = {}, songHl = null;
  function drawMusic(n) {
    musicLayer.clearLayers(); songDots = {}; const d = dayMap[n]; if (!d) return;
    (songs[n] || []).forEach(x => {
      if (x.mile == null) return; const c = coordAt(d, x.mile); if (!c) return;
      const m = L.circleMarker([c[0], c[1]], { radius: 4.5, color: '#0d1210', weight: 1.5, fillColor: '#1ed760', fillOpacity: .95, className: 'song-dot' }).addTo(musicLayer);
      m.bindTooltip(`<b>${kindIcon(x.kind)} ${esc(x.t)}</b><br>${esc(x.a)}<br><small>${hhmm(x.min)} · about mile ${fmt(x.mile, 1)}</small>`, { className: 'song-tip', direction: 'top', offset: [0, -4] });
      m.on('mouseover', () => markRow(n, x.i, true)); m.on('mouseout', () => markRow(n, x.i, false));
      m.on('click', () => { const bx = $(`.chapter[data-day="${n}"] .soundtrack`); if (bx) openSt(bx); const r = $(`.chapter[data-day="${n}"] .st-row[data-i="${x.i}"]`); if (r) { const box = bx; box.classList.add('all'); r.scrollIntoView({ behavior: 'smooth', block: 'center' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 1600); } });
      songDots[x.i] = m;
    });
  }
  function markRow(n, i, on) { $(`.chapter[data-day="${n}"] .st-row[data-i="${i}"]`)?.classList.toggle('hl', on); }
  function hlSong(x) {
    if (current !== x.n) setDay(x.n);
    if (songHl) { songHl.remove(); songHl = null; }
    if (x.mile == null) return; const c = coordAt(dayMap[x.n], x.mile); if (!c) return;
    cancelAnimationFrame(runAnim); if (runner) runner.setLatLng(c);
    songHl = L.marker(c, { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="song-pin">♫</div>' }), interactive: false, zIndexOffset: 1500 }).addTo(map);
  }
  function unhlSong() { if (songHl) { songHl.remove(); songHl = null; } }

  function styleDays(n) {
    days.forEach(d => dayLines[d.day].forEach(l => {
      if (d.day < n) l.setStyle({ color: '#ff9a6e', weight: 4, dashArray: null, opacity: .9 });
      else if (d.day === n) { l.setStyle({ color: '#ff5b1f', weight: 7, dashArray: null, opacity: 1 }); l.bringToFront(); }
      else l.setStyle({ color: '#5f6b64', weight: 2.5, dashArray: '4 6', opacity: .7 });
    }));
  }
  function photoTip(p) {
    const r = (p.w && p.h) ? p.w / p.h : 1.33, w = r >= 1 ? 300 : Math.round(300 * r);
    return `<img src="${thumb(p)}" style="width:${w}px;aspect-ratio:${r.toFixed(3)}"><span>${p.t ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}${p.mile ? ' · mile ' + Math.round(p.mile) : ''}</span>`;
  }
  function photoIcon(p, size = 38) {
    return L.divIcon({ className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], html: `<div class="pm" data-id="${p.id}" style="background-image:url(${thumb(p)});background-color:${p.c}"></div>` });
  }
  function setDay(n) {
    if (current === n) return; current = n;
    dayLayer.clearLayers(); markerEls = {}; cancelAnimationFrame(runAnim);
    const d = dayMap[n];
    styleDays(n || 0.5);
    let coords = d ? d.runs.flatMap(r => r.coords) : [];
    if (n === 0) coords = [days[0].runs[0].coords[0]];
    const list = byDay[n] || [];
    list.forEach(p => {
      if (p.lat == null) return;
      const m = L.marker([p.lat, p.lng], { icon: photoIcon(p) }).addTo(dayLayer);
      m.on('click', () => openLightbox(list, p.id));
      m.bindTooltip(photoTip(p), { direction: 'top', offset: [0, -22], className: 'ph-tip', opacity: 1 });
      m.on('add', () => { markerEls[p.id] = m.getElement()?.querySelector('.pm'); });
      markerEls[p.id] = m.getElement()?.querySelector('.pm');
      m.getElement()?.addEventListener('mouseenter', () => $(`figure[data-id="${p.id}"]`)?.classList.add('hl'));
      m.getElement()?.addEventListener('mouseleave', () => $(`figure[data-id="${p.id}"]`)?.classList.remove('hl'));
    });
    drawMusic(n);
    if (coords.length > 1) {
      L.marker(coords[0], { icon: L.divIcon({ className: '', html: `<span class="endpin">Start · mile ${fmt(d.mile_start)}</span>` }), interactive: false }).addTo(dayLayer);
      L.marker(coords[coords.length - 1], { icon: L.divIcon({ className: '', html: `<span class="endpin">End · mile ${fmt(d.mile_end)}</span>` }), interactive: false }).addTo(dayLayer);
      const b = L.latLngBounds(coords); list.forEach(p => p.lat != null && b.extend([p.lat, p.lng]));
      map.flyToBounds(b, { padding: [60, 60], duration: 1.2, maxZoom: 13 });
      runner = L.marker(coords[0], { icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="runner"></div>' }), interactive: false, zIndexOffset: 1000 }).addTo(dayLayer);
      const t0 = performance.now(), dur = 7000;
      (function step(t) {
        const f = Math.max(0, ((t - t0) % (dur + 1500)) / dur);
        const i = Math.min(coords.length - 1, Math.floor(Math.min(f, 1) * (coords.length - 1)));
        runner.setLatLng(coords[i]); runAnim = requestAnimationFrame(step);
      })(t0);
    } else {
      map.flyTo(coords[0] || [58.64, -3.07], 11, { duration: 1.2 });
    }
    updateHud(n);
  }

  // ---------- HUD ----------
  const bars = $('#hudBars'), maxFt = Math.max(...days.map(d => d.mi));
  bars.innerHTML = days.map(d => `<i data-d="${d.day}" data-t="Day ${d.day} · ${fmt(d.mi, 1)} mi" style="height:${Math.max(12, d.mi / maxFt * 100)}%"></i>`).join('');
  $$('i', bars).forEach(b => b.onclick = () => openDay(b.dataset.d));
  $('#hudTotal').textContent = fmt(TOTAL);
  function updateHud(n) {
    const d = dayMap[n];
    $('#hudDay').textContent = n === 0 ? 'Prologue' : `Day ${n}`;
    $('#hudDate').textContent = d ? dateStr(d.date, { day: 'numeric', month: 'short' }) : '';
    $('#hudMile').textContent = 'Mile ' + fmt(d ? d.mile_end : 0);
    $('#hudProg').style.width = (d ? d.mile_end / TOTAL * 100 : 0) + '%';
    $$('i', bars).forEach(b => { const k = +b.dataset.d; b.className = k < n ? 'done' : k === n ? 'now' : ''; });
  }
  const hud = $('#hud');
  const jr = $('#journey'); let hudQ = false;
  window.addEventListener('scroll', () => { if (hudQ) return; hudQ = true; requestAnimationFrame(() => { hudQ = false; hud.classList.toggle('on', jr.getBoundingClientRect().top < 80); }); }, { passive: true });
  // pause the weather animations whenever the journey is off screen
  new IntersectionObserver(es => document.body.classList.toggle('jr-off', !es[0].isIntersecting)).observe(jr);

  openDay(initHash.startsWith('#day-') && dayMap[+initHash.slice(5)] ? +initHash.slice(5) : 1, false);
  // ---------- page navigation: where am I, fast jumps, back to top ----------
  const SECS = [['hero', ''], ['intro', ''], ['journey', 'The journey'], ['angels', 'Trail angels'], ['grant', "Grant's journey"], ['tally', 'Pies & flat whites'], ['soundtrack', 'The soundtrack'], ['kitpromo', 'Kit list'], ['numbers', 'The run in numbers'], ['book', 'The book']].filter(([id]) => document.getElementById(id));
  let secNow = null, spyQ = false;
  function spy() {
    const line = (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--hud')) || 56) + innerHeight * .3;
    let cur = SECS[0][0]; for (const [id] of SECS) if (document.getElementById(id).getBoundingClientRect().top <= line) cur = id;
    if (cur === secNow) return; secNow = cur;
    hud.classList.toggle('in-journey', cur === 'journey' || cur === 'intro' || cur === 'hero');
    $('#hudSec').textContent = (SECS.find(s => s[0] === cur) || [])[1] || '';
    $$('#hudLinks a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + cur));
  }
  window.addEventListener('scroll', () => { if (spyQ) return; spyQ = true; requestAnimationFrame(() => { spyQ = false; spy(); }); }, { passive: true }); spy();
  // far jumps: leap most of the way instantly, then glide the last stretch (a smooth scroll over 10 screens feels sluggish)
  function goTo(el) {
    const hudH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--hud')) || 56;
    const off = el.id === 'journey' ? hudH : hudH + 8;
    const target = () => el.getBoundingClientRect().top + scrollY - off;
    const dist = target() - scrollY;
    if (Math.abs(dist) > innerHeight * 2) window.scrollTo({ top: target() - Math.sign(dist) * innerHeight * .8, behavior: 'instant' });
    // things above can change height as they come into view, so aim again on the next frame and once more when we arrive
    requestAnimationFrame(() => {
      window.scrollTo({ top: target(), behavior: 'smooth' });
      let tries = 0; const fix = () => { if (Math.abs(el.getBoundingClientRect().top - off) > 6 && tries++ < 3) { window.scrollTo({ top: target(), behavior: 'smooth' }); setTimeout(fix, 700); } };
      setTimeout(fix, 900);
    });
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a || e.defaultPrevented) return;
    const id = a.getAttribute('href').slice(1); if (!id || id.startsWith('day-') || id.startsWith('p-')) return;
    const el = document.getElementById(id); if (!el) return;
    e.preventDefault(); goTo(el); closeSecMenu();
  });
  $('#hudTop').onclick = () => { window.scrollTo({ top: Math.min(scrollY, innerHeight * 1.5), behavior: 'instant' }); requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' })); };
  const secBtn = $('#hudMenuBtn');
  function closeSecMenu() { hud.classList.remove('links-open'); secBtn.setAttribute('aria-expanded', 'false'); }
  secBtn.onclick = e => { e.stopPropagation(); const o = !hud.classList.contains('links-open'); hud.classList.toggle('links-open', o); secBtn.setAttribute('aria-expanded', o); };
  document.addEventListener('click', e => { if (!e.target.closest('#hudLinks, #hudMenuBtn')) closeSecMenu(); });

  // ---------- lightbox ----------
  const lb = $('#lightbox');
  function openLightbox(list, id) {
    lbList = list; lbI = Math.max(0, list.findIndex(p => p.id === id)); lb.hidden = false; document.body.style.overflow = 'hidden';
    if (!lbMap) {
      lbMap = L.map('lbMap', { zoomControl: false, attributionControl: false, dragging: true, scrollWheelZoom: false });
      tiles.map().addTo(lbMap);
      L.polyline(all.map(p => [p[0], p[1]]), { color: '#ff5b1f', weight: 3 }).addTo(lbMap);
    }
    showLb();
  }
  function showLb() {
    const p = lbList[lbI]; const img = $('#lbImg');
    img.style.animation = 'none'; img.offsetHeight; img.style.animation = '';
    img.src = thumb(p); const hi = new Image(); hi.onload = () => { if (lbList[lbI] === p) img.src = hi.src; }; hi.src = full(p);
    $('#lbDay').textContent = p.label || (p.day === 0 ? 'Before the start' : `Day ${p.day} · ${dayTitle(p.day)}`);
    $('#lbWhen').textContent = p.t ? new Date(p.t).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    $('#lbMile').textContent = p.mile ? `Mile ${fmt(p.mile)} of ${fmt(TOTAL)}` : '';
    $('#lbCap').textContent = p.caption || '';
    $('#lbCount').textContent = `${lbI + 1} / ${lbList.length}`;
    history.replaceState(null, '', '#p-' + p.id);
    setTimeout(() => {
      lbMap.invalidateSize();
      if (p.lat != null) {
        $('#lbMap').style.display = '';
        if (lbMarker) lbMarker.remove();
        lbMarker = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="runner"></div>' }) }).addTo(lbMap);
        lbMap.setView([p.lat, p.lng], 9);
      } else $('#lbMap').style.display = 'none';
    }, 30);
    [lbList[lbI + 1], lbList[lbI - 1]].forEach(q => { if (q) new Image().src = full(q); });
  }
  function closeLb() { lb.hidden = true; document.body.style.overflow = ''; history.replaceState(null, '', location.pathname); }
  $('.lb-close').onclick = closeLb;
  $('.lb-prev').onclick = () => { lbI = (lbI - 1 + lbList.length) % lbList.length; showLb(); };
  $('.lb-next').onclick = () => { lbI = (lbI + 1) % lbList.length; showLb(); };
  $('#lbShowMap').onclick = () => {
    const p = lbList[lbI]; closeLb(); closeExplore();
    openDay(p.day);
    setTimeout(() => { if (p.lat != null) map.flyTo([p.lat, p.lng], 14, { duration: 1 }); setTimeout(() => markerEls[p.id]?.classList.add('hl'), 1100); }, 900);
  };
  document.addEventListener('keydown', e => {
    if (!lb.hidden) {
      if (e.key === 'Escape') closeLb();
      if (e.key === 'ArrowLeft') $('.lb-prev').click();
      if (e.key === 'ArrowRight') $('.lb-next').click();
    } else if (!$('#explore').hidden && e.key === 'Escape') closeExplore();
  });
  let tx = null;
  lb.addEventListener('touchstart', e => tx = e.touches[0].clientX, { passive: true });
  lb.addEventListener('touchend', e => { if (tx == null) return; const dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 50) (dx < 0 ? $('.lb-next') : $('.lb-prev')).click(); tx = null; });

  // ---------- explore ----------
  const sortedByMile = visible.filter(p => p.lat != null).sort((a, b) => (a.day - b.day) || ((a.mile ?? 0) - (b.mile ?? 0)) || (a.t || '').localeCompare(b.t || ''));
  let xmap = null, xbase, xsat = false;
  function openExplore(play) {
    $('#explore').hidden = false; document.body.style.overflow = 'hidden';
    $('#xCount').textContent = fmt(sortedByMile.length);
    if (!xmap) {
      xmap = L.map('xmap', { zoomControl: false }); L.control.zoom({ position: 'bottomright' }).addTo(xmap);
      cycler(xmap, $('#xLayer'));
      L.polyline(all.map(p => [p[0], p[1]]), { color: '#ff5b1f', weight: 4, opacity: .9 }).addTo(xmap);
      const cl = L.markerClusterGroup({
        maxClusterRadius: 55, showCoverageOnHover: false,
        iconCreateFunction: c => { const m = c.getAllChildMarkers()[0]; return L.divIcon({ className: '', iconSize: [46, 46], html: `<div class="marker-cluster-photo" style="background-image:url(${thumb(m.p)})"><span>${c.getChildCount()}</span></div>` }); }
      });
      sortedByMile.forEach(p => { const m = L.marker([p.lat, p.lng], { icon: photoIcon(p, 40) }); m.p = p; m.on('click', () => openLightbox(sortedByMile, p.id)); m.bindTooltip(photoTip(p), { direction: 'top', offset: [0, -22], className: 'ph-tip', opacity: 1 }); cl.addLayer(m); });
      xmap.cluster = cl; if (typeof xPhotosOn === 'undefined' || xPhotosOn) xmap.addLayer(cl);
      xmap.fitBounds(allBounds, { padding: [30, 30] });
    }
    setTimeout(() => xmap.invalidateSize(), 50);
    if (play) setTimeout(startPlay, 400);
  }
  function closeExplore() { stopPlay(); $('#explore').hidden = true; if (lb.hidden) document.body.style.overflow = ''; }
  $('#openExplore').onclick = () => openExplore(false);
  $('#exploreBtn2').onclick = () => openExplore(false);
  $('#openPlay').onclick = () => openExplore(true);
  $('#xClose').onclick = closeExplore;

  // ---------- play the run ----------
  let play = null;
  function startPlay() {
    stopPlay();
    xmap.removeLayer(xmap.cluster);
    const trail = L.polyline([], { color: '#fff', weight: 5, opacity: .95 }).addTo(xmap);
    const dot = L.marker([all[0][0], all[0][1]], { icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="runner"></div>' }), zIndexOffset: 2000 }).addTo(xmap);
    const pops = L.layerGroup().addTo(xmap);
    xmap.setView([all[0][0], all[0][1]], 9, { animate: false });
    $('#xPlay').hidden = false; $('#xpStrip').innerHTML = '';
    play = { trail, dot, pops, mile: 0, i: 0, pi: 0, speed: 1, paused: false, last: performance.now(), raf: 0 };
    const BASE = TOTAL / 75; // ~75 s at 1×
    function step(t) {
      const dt = (t - play.last) / 1000; play.last = t;
      if (!play.paused) play.mile = Math.min(TOTAL, play.mile + dt * BASE * play.speed);
      while (play.i < all.length - 1 && all[play.i + 1][2] <= play.mile) { play.i++; trail.addLatLng([all[play.i][0], all[play.i][1]]); }
      const pt = all[play.i]; dot.setLatLng([pt[0], pt[1]]);
      xmap.panTo([pt[0], pt[1]], { animate: false });
      const d = dayMap[pt[3]];
      $('#xpDay').textContent = `Day ${d.day}`; $('#xpMile').textContent = `Mile ${fmt(play.mile)}`; $('#xpDate').textContent = dateStr(d.date) + ' · ' + d.region;
      $('#xpProg').style.width = (play.mile / TOTAL * 100) + '%';
      while (play.pi < sortedByMile.length && (sortedByMile[play.pi].mile ?? dayMap[sortedByMile[play.pi].day]?.mile_end ?? 0) <= play.mile) {
        const p = sortedByMile[play.pi++];
        if (play.speed <= 2 || play.pi % play.speed === 0) {
          const img = document.createElement('img'); img.src = thumb(p); img.onclick = () => { play.paused = true; openLightbox(sortedByMile, p.id); };
          const strip = $('#xpStrip'); strip.prepend(img); while (strip.children.length > 12) strip.lastChild.remove();
          const m = L.marker([p.lat, p.lng], { icon: photoIcon(p, 34), interactive: false }).addTo(pops);
          setTimeout(() => pops.removeLayer(m), 2500 / play.speed);
        }
      }
      if (play.mile >= TOTAL) { $('#xpPause').textContent = '↺'; play.done = true; xmap.flyToBounds(allBounds, { duration: 2 }); return; }
      play.raf = requestAnimationFrame(step);
    }
    play.raf = requestAnimationFrame(step);
    $('#playBtn').textContent = '■ Stop';
  }
  function stopPlay() {
    if (!play) return; cancelAnimationFrame(play.raf);
    xmap.removeLayer(play.trail); xmap.removeLayer(play.dot); xmap.removeLayer(play.pops);
    if (xPhotosOn) xmap.addLayer(xmap.cluster); $('#xPlay').hidden = true; $('#playBtn').textContent = '▶ Play the run'; play = null;
  }
  $('#playBtn').onclick = () => play ? (stopPlay(), xmap.fitBounds(allBounds, { padding: [30, 30] })) : startPlay();
  $('#xpPause').onclick = () => { if (play.done) return startPlay(); play.paused = !play.paused; play.last = performance.now(); $('#xpPause').textContent = play.paused ? '▶' : '❚❚'; };
  const speeds = [0.5, 1, 2, 4, 8];
  $('#xpFast').onclick = () => { play.speed = speeds[Math.min(4, speeds.indexOf(play.speed) + 1)]; $('#xpSpeed').textContent = play.speed + '×'; };
  $('#xpSlow').onclick = () => { play.speed = speeds[Math.max(0, speeds.indexOf(play.speed) - 1)]; $('#xpSpeed').textContent = play.speed + '×'; };

  // ---------- numbers ----------
  const longest = days.reduce((a, b) => b.mi > a.mi ? b : a), hilliest = days.reduce((a, b) => b.ft > a.ft ? b : a);
  const summits = days.flatMap(d => d.summits.map(s => ({ ...s, day: d.day })));
  const nruns = days.reduce((a, d) => a + d.runs.length, 0);
  $('#bignums').innerHTML = [
    [fmt(TOTAL, 1), 'miles from John o\'Groats to Land\'s End'],
    [fmt(route.total_ft), `feet climbed — ${fmt(route.total_ft / 29032, 1)} times the height of Everest`],
    [fmt(route.total_moving / 3600), 'hours on the move'],
    [fmt(TOTAL / 48, 1), 'miles a day, on average'],
    [fmt(longest.mi, 1), `miles on the longest day (day ${longest.day})`],
    [fmt(hilliest.ft), `ft of climbing on the hilliest day (day ${hilliest.day})`],
    [nruns, 'runs logged on Strava'],
    [fmt(visible.length), 'photographs in this gallery']
  ].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
  const SCOT = days.filter(d => /Highland|Argyll|Ayrshire|Dumfries/.test(d.region)).map(d => d.day);
  const WALES = days.filter(d => /Flintshire|Wrexham|Powys|Bannau Brycheiniog|Monmouthshire|Denbighshire/.test(d.region) && d.day < 35).map(d => d.day);
  function drawChart(m) {
    const val = d => m === 'mi' ? d.mi : m === 'ft' ? d.ft : (byDay[d.day] || []).length;
    const mx = Math.max(...days.map(val));
    const unit = m === 'mi' ? ' mi' : m === 'ft' ? ' ft' : ' photos';
    const el = $('#dayChart');
    if (!el.children.length) el.innerHTML = days.map(d => `<i data-d="${d.day}" class="${SCOT.includes(d.day) ? 'sc' : WALES.includes(d.day) ? 'wa' : ''}"></i>`).join('');
    $$('i', el).forEach((b, i) => { const d = days[i]; b.style.height = Math.max(1, val(d) / mx * 100) + '%'; b.dataset.t = `Day ${d.day} · ${fmt(val(d), m === 'mi' ? 1 : 0)}${unit}`; b.onclick = () => openDay(d.day); });
  }
  drawChart('mi');
  $('.chart-wrap').insertAdjacentHTML('beforeend', '<p class="chart-legend"><span style="color:#8fb3bd">■</span> Scotland &nbsp; <span style="color:#ff5b1f">■</span> England &nbsp; <span style="color:#5cc073">■</span> Wales</p>');
  $$('.seg button').forEach(b => b.onclick = () => { $$('.seg button').forEach(x => x.classList.remove('on')); b.classList.add('on'); drawChart(b.dataset.m); });
  if (summits.length) $('#summits').innerHTML = `<h3>${summits.length} summits and high points along the way</h3><ul>${summits.map(s => `<li data-d="${s.day}">${esc(s.name)} <span>${fmt(s.ft)} ft · day ${s.day}</span></li>`).join('')}</ul>`;
  $$('#summits li').forEach(li => li.onclick = () => openDay(li.dataset.d));

  // ---------- book ----------
  const book = gallery.book || {};
  $('#bookTitle').textContent = book.title || 'The book';
  $('#bookTitle2').textContent = book.title || 'The book';
  $('#bookBlurb').textContent = book.blurb || '';
  if (book.link) $('#bookLink').href = book.link; else $('#bookLink').remove();
  const bc = photos.find(p => p.id === book.cover) || (byDay[48] || [])[0];
  if (bc) $('#bookCover').style.backgroundImage = `url(${full(bc)})`;

  // =====================================================================
  // EXTRAS: share, day menu & keys, climb profiles, slideshow, trail angels, tally
  // =====================================================================
  function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }
  const baseURL = location.href.split('#')[0];
  async function share(url, title) {
    try { if (navigator.share) { await navigator.share({ title, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); toast('Link copied — paste it anywhere'); } catch (e) { window.prompt('Copy this link', url); }
  }
  const [kind, tally] = await Promise.all([P.kind, P.tally]);
  const kindByDay = {}; kind.forEach((k, i) => { k.i = i; (kindByDay[k.day] = kindByDay[k.day] || []).push(k); });
  const goDay = n => openDay(n);

  // ---------- climb profile helpers ----------
  function dayProfile(d) {
    const pts = [];
    d.runs.forEach(r => { const a = r.alt || []; const m0 = r.miles[0], m1 = r.miles[r.miles.length - 1]; a.forEach((h, i) => pts.push({ m: m0 + (m1 - m0) * i / Math.max(1, a.length - 1), h })); });
    return pts;
  }
  function coordAt(d, mile) {
    for (let k = 0; k < d.runs.length; k++) {
      const r = d.runs[k], ms = r.miles;
      if (mile <= ms[ms.length - 1] + 0.05 || k === d.runs.length - 1) {
        let lo = 0, hi = ms.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (ms[mid] < mile) lo = mid + 1; else hi = mid; }
        return r.coords[lo];
      }
    }
  }
  function buildProfile(sec, n) {
    const d = dayMap[n], pts = dayProfile(d); if (pts.length < 3) return null;
    const m0 = pts[0].m, m1 = pts[pts.length - 1].m, hs = pts.map(p => p.h), hmin = Math.min(...hs), hmax = Math.max(...hs);
    const W = 600, H = 96, X = m => (m - m0) / (m1 - m0) * W, Y = h => H - 6 - (h - hmin) / ((hmax - hmin) || 1) * (H - 16);
    const line = pts.map((p, i) => (i ? 'L' : 'M') + X(p.m).toFixed(1) + ',' + Y(p.h).toFixed(1)).join('');
    const list = (byDay[n] || []).filter(p => p.mile != null);
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="prof-hint">Climb profile · drag along it to follow the run</div>
      <div class="profile"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs><linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5b1f" stop-opacity=".55"/><stop offset="1" stop-color="#ff5b1f" stop-opacity="0"/></linearGradient></defs>
        <path class="area" d="${line}L${W},${H}L0,${H}Z"/><path class="line" d="${line}" vector-effect="non-scaling-stroke"/>
        ${list.map(p => `<circle class="pmark" cx="${X(Math.min(m1, Math.max(m0, p.mile))).toFixed(1)}" cy="${H - 2}" r="2.2"/>`).join('')}
        <line class="cursor" x1="0" x2="0" y1="0" y2="${H}" vector-effect="non-scaling-stroke"/></svg>
        <div class="prof-tip"></div></div>
      <div class="prof-axis"><span>Mile ${fmt(m0)}</span><span>${fmt(Math.round(hmin * 3.281))}–${fmt(Math.round(hmax * 3.281))} ft</span><span>Mile ${fmt(m1)}</span></div>`;
    const prof = wrap.querySelector('.profile'), cur = prof.querySelector('.cursor'), tip = prof.querySelector('.prof-tip');
    let lastHl = null;
    const at = e => {
      const rc = prof.getBoundingClientRect(); const f = Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width));
      const mile = m0 + f * (m1 - m0);
      let best = pts[0]; for (const p of pts) if (Math.abs(p.m - mile) < Math.abs(best.m - mile)) best = p;
      cur.setAttribute('x1', f * W); cur.setAttribute('x2', f * W);
      let near = null; for (const p of list) if (Math.abs(p.mile - mile) < 0.7 && (!near || Math.abs(p.mile - mile) < Math.abs(near.mile - mile))) near = p;
      tip.innerHTML = `${near ? `<img src="${thumb(near)}" style="aspect-ratio:${((near.w && near.h) ? near.w / near.h : 1.33).toFixed(3)}">` : ''}<span>Mile ${fmt(mile, 1)} · ${fmt(Math.round(best.h * 3.281))} ft</span>${(sg => sg ? `<span class="pt-song">${kindIcon(sg.kind)} ${esc(sg.t)} · ${esc(sg.a)}</span>` : '')(songAt(n, mile))}`;
      tip.style.left = (f * 100) + '%';
      prof.classList.add('on');
      if (current !== n) setDay(n);
      cancelAnimationFrame(runAnim);
      const c = coordAt(d, mile); if (runner && c) runner.setLatLng(c);
      if (lastHl) lastHl.classList.remove('hl');
      lastHl = near ? markerEls[near.id] : null; if (lastHl) lastHl.classList.add('hl');
      prof._near = near;
    };
    prof.addEventListener('pointerdown', e => { prof.setPointerCapture(e.pointerId); at(e); });
    prof.addEventListener('pointermove', at);
    prof.addEventListener('pointerleave', () => { prof.classList.remove('on'); if (lastHl) lastHl.classList.remove('hl'); });
    prof.addEventListener('click', () => { if (prof._near) openLightbox(byDay[n], prof._near.id); });
    return wrap;
  }

  // ---------- per-chapter additions ----------
  $$('.chapter').forEach(sec => {
    const n = +sec.dataset.day, story = $('.story', sec); if (!story) return;
    const ph = document.createElement('div'); story.before(ph);
    onShow(n, () => { const prof = buildProfile(sec, n); prof ? ph.replaceWith(prof) : ph.remove(); });
    const tools = document.createElement('div'); tools.className = 'ch-tools';
    tools.innerHTML = `${(byDay[n] || []).length ? '<button class="play">▶ Slideshow</button>' : ''}<button class="share">Share this day</button>`;
    story.before(tools);
    const pl = $('.play', tools); if (pl) pl.onclick = () => openShow(n);
    $('.share', tools).onclick = () => share(baseURL + '#day-' + n, `Day ${n}: ${dayTitle(n)}`);
    const ks = kindByDay[n];
    if (ks) {
      const p = document.createElement('p'); p.className = 'angels-line';
      p.innerHTML = `♥ Trail angels today: <b>${ks.map(k => esc(k.who)).join(', ')}</b>`;
      p.onclick = () => { document.getElementById('angels').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => pickAngel(ks[0].i), 700); };
      story.after(p);
    }
  });

  $$('.chapter').forEach(sec => {
    const n = +sec.dataset.day, prev = dayMap[n - 1], next = dayMap[n + 1];
    const nav = document.createElement('div'); nav.className = 'ch-nav';
    nav.innerHTML = `<div class="cn-row">
        <button class="prev" ${prev ? '' : 'disabled'}><i>‹</i><span><small>Previous</small>${prev ? 'Day ' + (n - 1) : 'Start'}</span></button>
        <label class="cn-pick"><small>Go to day</small><select aria-label="Go to day"><option value="${n}" selected>Day ${n} · ${esc(dayTitle(n))}</option></select></label>
        <button class="next" ${next ? '' : 'disabled'}><span><small>Next</small>${next ? 'Day ' + (n + 1) : 'The end'}</span><i>›</i></button>
      </div>
`;
    sec.prepend(nav);
    onShow(n, () => { const sl = $('.cn-pick select', nav); if (sl) sl.innerHTML = days.map(d => `<option value="${d.day}" ${d.day === n ? 'selected' : ''}>Day ${d.day} · ${esc(dayTitle(d.day))}</option>`).join(''); });
    if (prev) $('.prev', nav).onclick = () => openDay(n - 1);
    if (next) $('.next', nav).onclick = () => openDay(n + 1);
    $('select', nav).onchange = e => openDay(e.target.value);
    $$('.cn-strip button', nav).forEach(b => b.onclick = () => openDay(b.dataset.d));
    const foot = document.createElement('div'); foot.className = 'ch-foot';
    const c2 = next ? (byDay[n + 1] || [])[0] : null;
    foot.innerHTML = `
      ${next ? `<button class="nextcard">${c2 ? `<img loading="lazy" src="${mini(c2)}" onerror="this.onerror=null;this.src=this.src.replace('/mini/','/thumb/')" alt="">` : ''}<span><small>Next · Day ${n + 1}</small><b>${esc(dayTitle(n + 1))}</b><em>${fmt(next.mi, 1)} miles · ${fmt(next.ft)} ft</em></span><i>→</i></button>`
             : `<button class="nextcard endcard"><span><small>That's the run</small><b>Meet the trail angels who helped along the way</b><em>Then the pies, the numbers and the book</em></span><i>↓</i></button>`}
`;
    $('.nextcard', foot).onclick = () => next ? openDay(n + 1) : document.getElementById('angels').scrollIntoView({ behavior: 'smooth' });
    sec.appendChild(foot);
  });

  // ---------- day chooser docked under the map ----------
  const dock = document.createElement('div'); dock.id = 'dayDock';
  dock.innerHTML = `<div class="dk-row"><button class="dk-prev">‹ <span>Previous</span></button>
      <select aria-label="Go to day">${days.map(d => `<option value="${d.day}">Day ${d.day} · ${esc(dayTitle(d.day))}</option>`).join('')}</select>
      <button class="dk-next"><span>Next day</span> ›</button></div>
    <div class="dk-grid">${days.map(d => `<button data-d="${d.day}" class="${WX[d.day] ? 'wxb-' + WX[d.day].k : ''}" title="Day ${d.day}: ${esc(dayTitle(d.day))}${WX[d.day] ? ' · ' + WXL[WX[d.day].k][1] : ''}">${d.day}</button>`).join('')}</div>`;
  document.querySelector('.mapcol').appendChild(dock);
  $('.dk-prev', dock).onclick = () => current > 1 && openDay(current - 1);
  $('.dk-next', dock).onclick = () => current < 48 && openDay(current + 1);
  $('select', dock).onchange = e => openDay(e.target.value);
  $$('.dk-grid button', dock).forEach(b => b.onclick = () => openDay(b.dataset.d));
  function syncDock(n) {
    $('select', dock).value = n;
    $$('.dk-grid button', dock).forEach(b => b.classList.toggle('on', +b.dataset.d === n));
    $('.dk-prev', dock).disabled = n <= 1; $('.dk-next', dock).disabled = n >= 48;
  }
  syncDock(current || 1);
  const sizeDock = () => { const mob = matchMedia('(max-width:900px)').matches; document.querySelector('.mapcol').style.setProperty('--dock', mob ? '0px' : dock.offsetHeight + 'px'); map.invalidateSize(); };
  sizeDock(); window.addEventListener('resize', sizeDock);
  const dockVis = () => { const r = $('#journey').getBoundingClientRect(); dock.classList.toggle('away', !(r.top < innerHeight * .6 && r.bottom > innerHeight * .4)); };
  let dockQ = false; window.addEventListener('scroll', () => { if (dockQ) return; dockQ = true; requestAnimationFrame(() => { dockQ = false; dockVis(); }); }, { passive: true }); dockVis();
  const _openDay = openDay;
  openDay = function (n, scroll) { _openDay(n, scroll); syncDock(+n); };

  // ---------- day menu + arrow keys ----------
  const dm = $('#dayMenu');
  $('#dmGrid').innerHTML = days.map(d => { const c = (byDay[d.day] || [])[0]; return `<a href="#day-${d.day}" data-d="${d.day}"><b>${d.day}</b>${c ? `<img loading="lazy" src="${mini(c)}" onerror="this.onerror=null;this.src=this.src.replace('/mini/','/thumb/')" alt="">` : ''}<span>${esc(dayTitle(d.day))}</span></a>`; }).join('');
  $('#dayMenuBtn').onclick = e => { e.stopPropagation(); dm.hidden = !dm.hidden; $$('#dmGrid a').forEach(a => a.classList.toggle('on', +a.dataset.d === current)); if (!dm.hidden) $('#dmGrid a.on')?.scrollIntoView({ block: 'nearest' }); };
  $$('#dmGrid a').forEach(a => a.onclick = e => { e.preventDefault(); dm.hidden = true; goDay(a.dataset.d); });
  document.addEventListener('click', e => { if (!dm.hidden && !dm.contains(e.target)) dm.hidden = true; });
  document.addEventListener('keydown', e => {
    if (e.target.matches && e.target.matches('input,textarea,select')) return;
    if (!$('#show').hidden) {
      if (e.key === 'Escape') closeShow(); else if (e.key === 'ArrowRight') showSlide(sh.i + 1); else if (e.key === 'ArrowLeft') showSlide(sh.i - 1); else if (e.key === ' ') togglePlay(); else return;
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (!lb.hidden || !$('#explore').hidden) return;
    if (e.key === 'Escape' && !dm.hidden) { dm.hidden = true; return; }
    const j = $('#journey').getBoundingClientRect();
    if (j.top > window.innerHeight * .5 || j.bottom < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'j') { e.preventDefault(); goDay(Math.min(48, (current || 0) + 1)); }
    if (e.key === 'ArrowLeft' || e.key === 'k') { e.preventDefault(); goDay(Math.max(1, (current || 1) - 1)); }
  }, true);
  $('#lbShare').onclick = () => { const p = lbList[lbI]; share(baseURL + '#p-' + p.id, `Day ${p.day}: ${dayTitle(p.day)}`); };

  // ---------- slideshow ----------
  let sh = null, shMap = null, shLine = null, shMk = null;
  function openShow(n) {
    const list = byDay[n] || []; if (!list.length) return;
    sh = { n, list, i: 0, playing: true, t: null };
    $('#show').hidden = false; document.body.style.overflow = 'hidden';
    $('#shDay').textContent = 'Day ' + n; $('#shTitle').textContent = dayTitle(n); $('#shPlay').textContent = '❚❚';
    $$('.sh-stage img').forEach(i => { i.classList.remove('on'); i.removeAttribute('src'); });
    if (!shMap) { shMap = L.map('shMap', { zoomControl: false, attributionControl: false }); tiles.map().addTo(shMap); }
    setTimeout(() => {
      shMap.invalidateSize(); if (shLine) shLine.remove();
      shLine = L.polyline(dayMap[n].runs.map(r => r.coords), { color: '#ff5b1f', weight: 4 }).addTo(shMap);
      shMap.fitBounds(shLine.getBounds(), { padding: [12, 12] });
      showSlide(0);
    }, 60);
    try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } catch (e) {}
  }
  function showSlide(i) {
    if (!sh) return; const s = sh; s.i = (i + s.list.length) % s.list.length; const p = s.list[s.i];
    const A = $('#shA'), B = $('#shB'), cur = A.classList.contains('on') ? A : B.classList.contains('on') ? B : null, nxt = cur === A ? B : A;
    nxt.onload = () => { nxt.classList.remove('on'); void nxt.offsetWidth; nxt.classList.add('on'); if (cur) cur.classList.remove('on'); };
    nxt.src = full(p);
    $('#shCap').textContent = p.caption || '';
    $('#shMeta').textContent = [p.t ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '', p.mile ? 'Mile ' + fmt(p.mile) + ' of ' + fmt(TOTAL) : ''].filter(Boolean).join(' · ');
    $('#shCount').textContent = `${s.i + 1} / ${s.list.length}`;
    $('#shProg').style.width = ((s.i + 1) / s.list.length * 100) + '%';
    if (p.lat != null && shMap) {
      if (shMk) shMk.remove();
      shMk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="runner"></div>' }) }).addTo(shMap);
      shMap.panTo([p.lat, p.lng], { animate: true, duration: 1 });
    }
    clearTimeout(s.t); if (s.playing) s.t = setTimeout(() => showSlide(s.i + 1), 5500);
    new Image().src = full(s.list[(s.i + 1) % s.list.length]);
  }
  function togglePlay() { sh.playing = !sh.playing; $('#shPlay').textContent = sh.playing ? '❚❚' : '▶'; clearTimeout(sh.t); if (sh.playing) sh.t = setTimeout(() => showSlide(sh.i + 1), 2500); }
  function closeShow() { if (sh) clearTimeout(sh.t); sh = null; $('#show').hidden = true; document.body.style.overflow = ''; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
  $('#shClose').onclick = closeShow; $('#shPlay').onclick = togglePlay;
  $('#shNext').onclick = () => showSlide(sh.i + 1); $('#shPrev').onclick = () => showSlide(sh.i - 1);
  let stx = null; $('#show').addEventListener('touchstart', e => stx = e.touches[0].clientX, { passive: true });
  $('#show').addEventListener('touchend', e => { if (stx == null || !sh) return; const dx = e.changedTouches[0].clientX - stx; if (Math.abs(dx) > 50) showSlide(sh.i + (dx < 0 ? 1 : -1)); stx = null; });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && sh) { /* stay open, just left fullscreen */ } });

  // ---------- trail angels ----------
  let angMap = null; const angMk = [];
  if (tally) $('#angRaised').textContent = `£${fmt(tally.raised)} (£${fmt(tally.raisedGiftAid)} with Gift Aid)`;
  $('#angList').innerHTML = kind.map(k => `<li data-i="${k.i}"><small>Day ${k.day}</small><b>${esc(k.who)}</b><p>${esc(k.what)}</p></li>`).join('');
  const angList = $('#angList');
  if (kind.length > 12) { angList.classList.add('short'); const b = document.createElement('button'); b.className = 'ang-more'; b.textContent = `Show all ${kind.length} trail angels`; b.onclick = () => { const s = angList.classList.toggle('short'); b.textContent = s ? `Show all ${kind.length} trail angels` : 'Show fewer'; if (s) angList.scrollIntoView({ block: 'nearest' }); }; angList.after(b); }
  function initAng() {
    if (angMap || !kind.length) return;
    angMap = L.map('angMap', { zoomControl: false, scrollWheelZoom: false }); L.control.zoom({ position: 'bottomright' }).addTo(angMap);
    tiles.map().addTo(angMap);
    L.polyline(all.map(p => [p[0], p[1]]), { color: '#ff5b1f', weight: 3, opacity: .7 }).addTo(angMap);
    kind.forEach(k => {
      const m = L.marker([k.lat, k.lng], { icon: L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], html: `<div class="heart">♥</div>` }) }).addTo(angMap);
      m.bindPopup(`<b>${esc(k.who)}</b>Day ${k.day} · ${esc(dayTitle(k.day))}<br>${esc(k.what)}<br><a data-go="${k.day}">Read day ${k.day} →</a>`, { maxWidth: 260 });
      m.on('click', () => pickAngel(k.i, true));
      angMk[k.i] = m;
    });
    angMap.on('popupopen', e => { const a = e.popup.getElement().querySelector('[data-go]'); if (a) a.onclick = () => goDay(a.dataset.go); });
    angMap.fitBounds(allBounds, { padding: [20, 20] });
  }
  function pickAngel(i, fromMap) {
    initAng(); const k = kind[i]; if (!k) return;
    $$('#angList li').forEach(li => li.classList.toggle('on', +li.dataset.i === i));
    const mw = $('.ang-mapwrap').getBoundingClientRect(); if (!fromMap && (mw.top < 60 || mw.bottom > innerHeight)) $('.ang-mapwrap').scrollIntoView({ block: 'center', behavior: 'smooth' });
    $$('.heart').forEach(h => h.classList.remove('on')); angMk[i]?.getElement()?.querySelector('.heart')?.classList.add('on');
    if (!fromMap) angMap.flyTo([k.lat, k.lng], 10, { duration: .9 });
    setTimeout(() => angMk[i]?.openPopup(), fromMap ? 0 : 950);
  }
  $$('#angList li').forEach(li => li.onclick = () => pickAngel(+li.dataset.i));
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { initAng(); setTimeout(() => angMap && angMap.invalidateSize(), 50); o.disconnect(); } }, { rootMargin: '300px' }).observe($('#angels'));

  // ---------- tally ----------
  if (tally) {
    const grid = $('#tallyGrid');
    grid.innerHTML = tally.tally.filter(t => t.total > 0).map(t => `<button class="tile" data-k="${t.key}"><div class="ic">${t.icon}</div><b data-n="${t.total}">0</b><span>${esc(t.label)}</span></button>`).join('');
    new IntersectionObserver((es, o) => {
      if (!es[0].isIntersecting) return; o.disconnect();
      $$('.tile b', grid).forEach(b => { const target = +b.dataset.n, t0 = performance.now(); (function st(t) { const f = Math.min(1, (t - t0) / 1600), e = 1 - Math.pow(1 - f, 3); b.textContent = Math.round(target * e); if (f < 1) requestAnimationFrame(st); })(t0); });
    }, { threshold: .2 }).observe(grid);
    $$('.tile', grid).forEach(tile => tile.onclick = () => {
      const t = tally.tally.find(x => x.key === tile.dataset.k);
      const was = tile.classList.contains('on');
      $$('.tile', grid).forEach(x => x.classList.remove('on'));
      if (was) { $('#tallyDetail').hidden = true; return; }
      tile.classList.add('on'); $('#tallyDetail').hidden = false;
      const nd = t.perDay.filter(x => x).length, mx = Math.max(...t.perDay, 1);
      $('#tdTitle').textContent = `${t.icon} ${t.total} ${t.label}`;
      $('#tdNote').textContent = `on ${nd} of the 48 days · tap a bar to read that day`;
      $('#tdBars').innerHTML = t.perDay.map((c, i) => `<i class="${c ? 'has' : ''}" data-d="${i + 1}" data-t="Day ${i + 1}: ${c}" style="height:${c ? Math.max(14, c / mx * 100) : 3}%"></i>`).join('');
      $$('#tdBars i').forEach(b => b.onclick = () => goDay(b.dataset.d));
    });
  }

  // ---------- real book cover ----------
  if (book.coverImage) {
    const bcv = $('#bookCover'); bcv.classList.add('real'); bcv.style.backgroundImage = '';
    bcv.innerHTML = `<div class="spine"></div><img src="${esc(book.coverImage)}" alt="${esc(book.title || 'Book cover')}">`;
  }
  if (book.subtitle) $('#bookTitle').insertAdjacentHTML('afterend', `<p class="book-sub">${esc(book.subtitle)}</p>`);

  // ---------- full Facebook blog reader (switch off with "showFullBlog": false in gallery.json) ----------
  if (gallery.showFullBlog !== false) {
    const blog = await pre('blog.json', null);
    if (blog) {
      const rd = document.createElement('div'); rd.id = 'reader'; rd.hidden = true;
      rd.innerHTML = `<div class="rd-panel" role="dialog" aria-label="Full blog">
        <div class="rd-top"><div><small id="rdDate"></small><b id="rdTitle"></b></div><button class="rd-x" aria-label="Close">×</button></div>
        <div class="rd-tabs" id="rdTabs"></div>
        <article class="rd-body" id="rdBody"></article>
        <div class="rd-foot"><button id="rdPrev">‹ Previous day</button><span>From the Britain End to End Facebook page</span><button id="rdNext">Next day ›</button></div></div>`;
      document.body.appendChild(rd);
      let rdDay = 1, rdWho = 'shaun';
      const para = t => t.split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
      window.__showBlog = (n, who) => showBlog(n, who);
      function showBlog(n, who) {
        const b = blog[n]; if (!b) return;
        rdDay = n; rdWho = who && b[who] ? who : 'shaun';
        $('#rdDate').textContent = `Day ${n} · ${dateStr(dayMap[n].date)}`;
        $('#rdTitle').textContent = dayTitle(n);
        $('#rdTabs').innerHTML = b.grant ? `<button data-w="shaun" class="${rdWho === 'shaun' ? 'on' : ''}">Shaun's blog</button><button data-w="grant" class="${rdWho === 'grant' ? 'on' : ''}">Grant's catch-up</button>` : '';
        $$('#rdTabs button').forEach(x => x.onclick = () => showBlog(rdDay, x.dataset.w));
        $('#rdBody').innerHTML = para(b[rdWho]); $('#rdBody').scrollTop = 0;
        $('#rdPrev').disabled = !blog[n - 1]; $('#rdNext').disabled = !blog[n + 1];
        rd.hidden = false; document.body.style.overflow = 'hidden';
      }
      const closeBlog = () => { rd.hidden = true; document.body.style.overflow = ''; if (current !== rdDay) openDay(rdDay); };
      $('.rd-x', rd).onclick = closeBlog;
      rd.onclick = e => { if (e.target === rd) closeBlog(); };
      $('#rdPrev').onclick = () => showBlog(rdDay - 1); $('#rdNext').onclick = () => showBlog(rdDay + 1);
      document.addEventListener('keydown', e => { if (rd.hidden) return; if (e.key === 'Escape') closeBlog(); else if (e.key === 'ArrowRight' && blog[rdDay + 1]) showBlog(rdDay + 1); else if (e.key === 'ArrowLeft' && blog[rdDay - 1]) showBlog(rdDay - 1); else return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
      $$('.chapter').forEach(sec => {
        const n = +sec.dataset.day, tools = $('.ch-tools', sec); if (!blog[n] || !tools) return;
        const bt = document.createElement('button'); bt.className = 'blogbtn'; bt.innerHTML = '📖 Read the full blog';
        bt.onclick = () => showBlog(n); tools.prepend(bt);
      });
    }
  }

  // ---------- Grant's journey ----------
  const GR = await P.grant;
  if (GR) {
    const gPhotos = Object.fromEntries(GR.photos.map(p => [p.id, { ...p, src_thumb: `photos/grant/thumb/${p.id}.jpg`, src_full: `photos/grant/full/${p.id}.jpg`, t: null, mile: null, lat: null }]));
    $('#grIntro').textContent = GR.intro; $('#grNote').textContent = GR.note || '';
    $('#grStats').innerHTML = [[fmt(GR.together_mi), 'miles running with Shaun'], [GR.together_days, 'days on foot'], [fmt(GR.ride_mi), 'miles cycled, Carlisle to Land\'s End'], [GR.ride_days, 'days in the saddle'], [GR.photos.length, 'photos from his posts']].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');
    const legEl = $('#grLegs');
    legEl.innerHTML = `<li class="gl-together"><small>Days 1–19 · 18 June to 6 July</small><b>Running together, John o' Groats to Carlisle</b><p>Every step of Scotland side by side with Shaun, from the John o' Groats Trail to the Great Glen, Arran and the Borders. Then on day 20 an infected bite on his shin meant A&E in Carlisle and no more running.</p><button class="gl-go" data-d="1">See the days together →</button></li>` +
      GR.legs.map((L, i) => `<li data-i="${i}"><small>${dateStr(L.date)} · while Shaun was on day ${L.sday}</small><b>${esc(L.title)}</b>${L.mi ? `<em>${fmt(L.mi, L.mi % 1 ? 1 : 0)} miles${L.total ? ` · ${fmt(L.total)} since Carlisle` : ''}</em>` : ''}<p>${esc(L.summary)}</p>
        ${L.photos.length ? `<div class="gl-photos${L.photos.length > 4 ? ' folded' : ''}">${L.photos.length > 4 ? `<button class="gl-more">+${L.photos.length - 4} more</button>` : ''}${L.photos.map(id => `<img loading="lazy" src="photos/grant/thumb/${id}.jpg" data-id="${id}" alt="${esc(gPhotos[id].caption || '')}" style="background:${gPhotos[id].c}">`).join('')}</div>` : ''}
        <div class="gl-btns">${(window.__showBlog && L.key !== '25th') ? `<button class="gl-blog" data-d="${L.sday}">📖 Read Grant's blog</button>` : ''}<button class="gl-shaun" data-d="${L.sday}">Where was Shaun? Day ${L.sday} →</button></div></li>`).join('');
    $$('.gl-more', legEl).forEach(b => b.onclick = e => { e.stopPropagation(); b.parentElement.classList.remove('folded'); b.remove(); });
    $$('.gl-photos img', legEl).forEach(im => im.onclick = () => {
      const L = GR.legs[+im.closest('li').dataset.i];
      const list = L.photos.map(id => ({ ...gPhotos[id], label: `Grant · ${dateStr(L.date)} · ${L.title}` }));
      openLightbox(list, im.dataset.id);
    });
    $$('.gl-blog', legEl).forEach(b => b.onclick = () => window.__showBlog(+b.dataset.d, 'grant'));
    $$('.gl-shaun, .gl-go', legEl).forEach(b => b.onclick = () => openDay(b.dataset.d));
    let grMap = null; const legLines = [];
    function initGr() {
      if (grMap) return;
      grMap = L.map('grMap', { zoomControl: false, scrollWheelZoom: false }); L.control.zoom({ position: 'bottomright' }).addTo(grMap);
      tiles.map().addTo(grMap);
      L.polyline(all.map(p => [p[0], p[1]]).filter((_, i) => i % 2 === 0), { color: '#ffb02e', weight: 3.5, opacity: .95 }).addTo(grMap).bindTooltip("Shaun's run", { sticky: true });
      const tg = L.polyline(GR.together, { color: '#ff5b1f', weight: 6, opacity: .95 }).addTo(grMap).bindTooltip('Running together, days 1–19', { sticky: true });
      GR.legs.forEach((Lg, i) => {
        const ln = L.polyline(Lg.way, { color: '#2f7fd8', weight: 4, opacity: .9, dashArray: Lg.approx ? '6 6' : null }).addTo(grMap).bindTooltip(`Grant's ride · ${dateStr(Lg.date)}`, { sticky: true });
        ln.on('click', () => pickLeg(i, true)); legLines.push(ln);
        const end = Lg.way[Lg.way.length - 1];
        L.marker(end, { icon: L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], html: `<div class="gr-pin">${i + 1}</div>` }) }).addTo(grMap).on('click', () => pickLeg(i, true));
      });
      L.marker([54.892, -2.932], { icon: L.divIcon({ className: '', html: '<span class="endpin">Carlisle · A&E, back by bike</span>' }), interactive: false }).addTo(grMap);
      L.marker([50.066, -5.714], { icon: L.divIcon({ className: '', html: '<span class="endpin">Land\'s End · 28 July</span>' }), interactive: false }).addTo(grMap);
      grMap.fitBounds(L.latLngBounds(GR.together.concat(...GR.legs.map(l => l.way))), { padding: [20, 20] });
    }
    function hlLeg(i) {
      initGr(); const li = $(`#grLegs li[data-i="${i}"]`);
      $$('#grLegs li').forEach(x => x.classList.toggle('on', x === li));
      legLines.forEach((l, k) => l.setStyle({ weight: k === i ? 7 : 4, opacity: i == null || k === i ? (i == null ? .9 : 1) : .45 }));
    }
    function pickLeg(i, fromMap) {
      hlLeg(i);
      grMap.flyToBounds(L.latLngBounds(GR.legs[i].way), { padding: [40, 40], duration: .8, maxZoom: 10 });
      const mw = $('.gr-mapwrap').getBoundingClientRect(); if (!fromMap && (mw.top < 60 || mw.bottom > innerHeight)) $('.gr-mapwrap').scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    $$('#grLegs li[data-i]').forEach(li => {
      li.addEventListener('mouseenter', () => hlLeg(+li.dataset.i));
      li.addEventListener('click', e => { if (!e.target.closest('button, img')) pickLeg(+li.dataset.i); });
    });
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { initGr(); setTimeout(() => grMap.invalidateSize(), 60); o.disconnect(); } }, { rootMargin: '300px' }).observe($('#grant'));
  }

  // ---------- photo on/off toggles ----------
  let xPhotosOn = true, dPhotosOn = true;
  const setTog = (btn, on) => { btn.classList.toggle('on', on); btn.textContent = on ? '📷 Photos on' : '📷 Photos off'; };
  $('#xPhotos').onclick = () => {
    xPhotosOn = !xPhotosOn; setTog($('#xPhotos'), xPhotosOn);
    if (!xmap || play) return;
    xPhotosOn ? xmap.addLayer(xmap.cluster) : xmap.removeLayer(xmap.cluster);
  };
  $('#dPhotos').onclick = () => {
    dPhotosOn = !dPhotosOn; setTog($('#dPhotos'), dPhotosOn);
    $('#map').classList.toggle('no-photos', !dPhotosOn);
  };
  // ---------- soundtrack: per day ----------
  $('#dMusic').onclick = () => {
    musicOn = !musicOn; const b = $('#dMusic'); b.classList.toggle('on', musicOn); b.textContent = musicOn ? '🎵 Music on' : '🎵 Music off';
    musicOn ? map.addLayer(musicLayer) : map.removeLayer(musicLayer);
  };
  if (!MU) { $('#dMusic').remove(); $('#soundtrack')?.remove(); $$('a[href="#soundtrack"]').forEach(a => a.remove()); }
  const SHOWN = 8;
  const embed = id => `<iframe src="https://open.spotify.com/embed/playlist/${encodeURIComponent(id)}?utm_source=generator&theme=0" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Spotify playlist"></iframe>`;
  function openSt(box, open = true) {
    if (open) box._build?.(); box.classList.toggle('closed', !open); const b = $('.st-top', box); b.setAttribute('aria-expanded', open); $('.st-open', b).textContent = open ? 'Close ▴' : 'Open ▾';
    const pl = $('.st-player', box); if (open && pl && !pl.firstChild) pl.innerHTML = embed(pl.dataset.pl);
  }
  $$('.chapter').forEach(sec => {
    const n = +sec.dataset.day, list = songs[n]; if (!list || !list.length) return;
    const onRun = list.filter(x => x.mile != null), mins = Math.round(list.reduce((t, x) => t + x.sec, 0) / 60);
    const box = document.createElement('div'); box.className = 'soundtrack closed';
    const dayPl = (gallery.spotify?.days || {})[n];
    box.innerHTML = `<button class="st-top" aria-expanded="false"><b>🎧 Today's soundtrack</b><span>${list.length} ${list.length === 1 ? 'track' : 'tracks'} · ${hm(mins * 60)} of listening · first at ${hhmm(list[0].min)}</span><em class="st-open">Open ▾</em></button>
      <div class="st-body">${dayPl ? `<div class="st-player" data-pl="${esc(dayPl)}"></div>` : ''}<p class="st-hint">Hover a song to see where I was when it played. Click to find it on Spotify.</p>
      <ol class="st-rows"></ol>
      ${list.length > SHOWN ? `<button class="st-more">Show all ${list.length} tracks</button>` : ''}</div>`;
    box._build = () => { if (box._built) return; box._built = true;
      $('.st-rows', box).innerHTML = list.map(x => `<li class="st-row${x.mile == null ? ' off' : ''}" data-i="${x.i}"><a href="${spUrl(x)}" target="_blank" rel="noopener"><time>${hhmm(x.min)}</time><span class="st-k">${kindIcon(x.kind)}</span><span class="st-t"><b>${esc(x.t)}</b><i>${esc(x.a)}</i></span><em>${x.mile != null ? 'mile ' + fmt(x.mile, 1) : 'off the road'}</em></a></li>`).join('');
      $$('.st-row', box).forEach(r => {
        const x = list[+r.dataset.i];
        r.addEventListener('mouseenter', () => { hlSong(x); songDots[x.i]?.setStyle({ radius: 8, fillColor: '#fff' }); });
        r.addEventListener('mouseleave', () => { unhlSong(); songDots[x.i]?.setStyle({ radius: 4.5, fillColor: '#1ed760' }); });
      });
    };
    (sec.querySelector('.angels-line') || $('.story', sec))?.after(box);
    $('.st-top', box).onclick = () => openSt(box, !box.classList.contains('closed') ? false : true);
    const more = $('.st-more', box); if (more) more.onclick = () => { box.classList.toggle('all'); more.textContent = box.classList.contains('all') ? 'Show fewer' : `Show all ${list.length} tracks`; };
  });

  // ---------- soundtrack: whole run ----------
  if (MU) {
    const allS = Object.values(songs).flat(), music = allS.filter(x => x.kind === 0);
    if (gallery.spotify?.run) $('#stStats').insertAdjacentHTML('beforebegin', `<div class="st-runpl"><div><b>▶ Listen along</b><span>Every song from the road in one Spotify playlist, in the order I first heard it.</span><a href="https://open.spotify.com/playlist/${esc(gallery.spotify.run)}" target="_blank" rel="noopener">Open in Spotify ↗</a></div>${embed(gallery.spotify.run).replace('height="152"', 'height="352"')}</div>`);
    const count = (arr, key) => { const m = new Map(); arr.forEach(x => { const k = key(x); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
    const artists = count(music, x => x.a), tracks = count(music, x => x.t + '\u0000' + x.a);
    const totalMin = Math.round(allS.reduce((t, x) => t + x.sec, 0) / 60);
    $('#stStats').innerHTML = [[fmt(music.length), 'songs played'], [fmt(Math.round(totalMin / 60)), 'hours of listening'], [fmt(artists.length), 'different artists'], [esc(artists[0][0]), 'most played artist'], [esc(tracks[0][0].split('\u0000')[0]), 'most played song']].map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join('');
    const perDay = days.map(d => Math.round((songs[d.day] || []).reduce((t, x) => t + x.sec, 0) / 60)), mx = Math.max(...perDay);
    const strip = $('#stStrip');
    strip.innerHTML = days.map((d, i) => `<button data-d="${d.day}" title="Day ${d.day} · ${perDay[i]} min"><i style="height:${Math.max(3, perDay[i] / mx * 100)}%"></i><small>${d.day}</small></button>`).join('');
    $$('button', strip).forEach(b => b.onclick = () => openDay(b.dataset.d));
    let pick = null;
    function highlight(label, test, li) {
      if (pick === li) { pick = null; li.classList.remove('on'); strip.classList.remove('filter'); $$('button', strip).forEach(b => { b.classList.remove('hit'); b.querySelector('b')?.remove(); }); $('#stDayNote').textContent = 'Tap a day to open it'; return; }
      pick = li; $$('.st-list li').forEach(x => x.classList.toggle('on', x === li)); strip.classList.add('filter');
      let nd = 0;
      $$('button', strip).forEach(b => { const c = (songs[b.dataset.d] || []).filter(test).length; b.classList.toggle('hit', c > 0); b.querySelector('b')?.remove(); if (c) { nd++; b.insertAdjacentHTML('afterbegin', `<b>${c}</b>`); } });
      $('#stDayNote').textContent = `${label}: played on ${nd} ${nd === 1 ? 'day' : 'days'}`;
      $('.st-days').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    const row = (name, sub, c, top) => `<li><span class="sl-bar" style="width:${c / top * 100}%"></span><span class="sl-n"><b>${esc(name)}</b>${sub ? `<i>${esc(sub)}</i>` : ''}</span><em>${c}</em></li>`;
    $('#stArtists').innerHTML = artists.slice(0, 12).map(([a, c]) => row(a, '', c, artists[0][1])).join('');
    $$('#stArtists li').forEach((li, i) => li.onclick = () => highlight(artists[i][0], x => x.a === artists[i][0], li));
    $('#stTracks').innerHTML = tracks.slice(0, 12).map(([k, c]) => { const [t, a] = k.split('\u0000'); return row(t, a, c, tracks[0][1]); }).join('');
    $$('#stTracks li').forEach((li, i) => { const [t, a] = tracks[i][0].split('\u0000'); li.onclick = () => highlight(t, x => x.t === t && x.a === a, li); });
    $$('#stArtists, #stTracks').forEach(ol => { ol.classList.add('short'); const b = document.createElement('button'); b.className = 'st-listmore'; b.textContent = 'Show top 12'; b.onclick = () => { const s = ol.classList.toggle('short'); b.textContent = s ? 'Show top 12' : 'Show top 6'; }; ol.after(b); });
    const hrs = Array(24).fill(0); music.forEach(x => hrs[Math.floor(x.min / 60) % 24]++);
    const hm2 = Math.max(...hrs), h0 = hrs.findIndex(c => c >= hm2 * .02), h1 = 23 - [...hrs].reverse().findIndex(c => c >= hm2 * .02);
    $('#stHours').innerHTML = hrs.slice(h0, h1 + 1).map((c, i) => `<div title="${c} songs"><i style="height:${Math.max(2, c / hm2 * 100)}%"></i><small>${String(h0 + i).padStart(2, '0')}</small></div>`).join('');
    const runSongs = allS.filter(x => x.mile != null);
    $('#stRandom').onclick = () => {
      const x = runSongs[Math.floor(Math.random() * runSongs.length)], d = dayMap[x.n];
      $('#stRandOut').innerHTML = `<div class="rand-card"><small>Day ${x.n} · ${dateStr(d.date)} · ${hhmm(x.min)} · mile ${fmt(x.mile)} of ${fmt(TOTAL)}</small><b>${kindIcon(x.kind)} ${esc(x.t)}</b><i>${esc(x.a)}</i><div><a href="${spUrl(x)}" target="_blank" rel="noopener">Find it on Spotify ↗</a><button>See where I was →</button></div></div>`;
      $('#stRandOut button').onclick = () => {
        openDay(x.n);
        setTimeout(() => { const box = $(`.chapter[data-day="${x.n}"] .soundtrack`); if (box) openSt(box); const r = box && $(`.st-row[data-i="${x.i}"]`, box); if (r) { box.classList.add('all'); hlSong(x); r.scrollIntoView({ behavior: 'smooth', block: 'center' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 2400); } }, 900);
      };
    };
  }

  // ---------- deep links ----------
  const h = initHash;
  if (h.startsWith('#p-')) { const p = visible.find(x => x.id === h.slice(3)); if (p) openLightbox(byDay[p.day], p.id); }
  else if (h.startsWith('#day-')) setTimeout(() => openDay(+h.slice(5)), 300);
})();
