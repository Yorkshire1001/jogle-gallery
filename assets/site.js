/* John o'Groats → Land's End — public gallery */
(async function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
  const v = Date.now();
  const [route, photosRaw, gallery] = await Promise.all([
    fetch('data/route.json?v=' + v).then(r => r.json()),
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
  const dayInfo = n => gallery.days?.[n] || {};
  const dayTitle = n => n === 0 ? (dayInfo(0).title || 'Getting to the start') : (dayInfo(n).title || `Through ${dayMap[n].region}`);
  const dateStr = (iso, o = { weekday: 'short', day: 'numeric', month: 'long' }) => new Date(iso).toLocaleDateString('en-GB', o);
  const hm = s => `${Math.floor(s / 3600)}h ${String(Math.round(s % 3600 / 60)).padStart(2, '0')}m`;
  const TOTAL = route.total_mi;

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
    col.innerHTML = imgs.concat(imgs).map(p => `<img loading="lazy" src="${thumb(p)}" alt="">`).join('');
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
  const SHOW = 10;
  const pattern = ['s1', 's2', 's2', 's3', 's3', 's4', 's2', 's2', 's2'];
  function gridHTML(list, n) {
    const fig = (p, i) => {
      const r = (p.w && p.h) ? p.w / p.h : 1.333;
      const style = i === 0
        ? `--r:${r.toFixed(4)};flex:0 0 100%;max-width:min(100%, calc(70vh * ${r.toFixed(4)}));margin:0 auto 0 0`
        : `--r:${r.toFixed(4)};flex-grow:${r.toFixed(4)};flex-basis:calc(var(--rowh) * ${r.toFixed(4)})`;
      return `<figure class="${i === 0 ? 'lead' : ''}" data-id="${p.id}" style="${style}"><img loading="lazy" src="${i === 0 ? full(p) : thumb(p)}" alt="${esc(p.caption || '')}" style="background:${p.c}"><span class="t">${p.t ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}${p.mile ? ' · mile ' + Math.round(p.mile) : ''}</span></figure>`;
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
    sec.className = 'chapter' + (n === 0 ? ' prologue' : ''); sec.id = 'day-' + n; sec.dataset.day = n;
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
      <h2>${esc(dayTitle(n))}</h2>
      ${n === 0 ? '<div class="ch-region">John o\'Groats</div>' : dayInfo(n).title ? `<div class="ch-region">${esc(d.region)}</div>` : '<div class="ch-region"></div>'}
      ${stats}
      <div class="story">${storyHTML(n)}</div>
      <div class="grid">${gridHTML(list, SHOW)}</div>
      ${list.length > SHOW ? `<button class="more">Show all ${list.length} photos</button>` : ''}`;
    chapters.appendChild(sec);
    const more = $('.more', sec);
    if (more) more.onclick = () => { $('.grid', sec).innerHTML = gridHTML(list, 999); more.remove(); bindGrid(sec, n); };
    bindGrid(sec, n);
  });
  function bindGrid(sec, n) {
    $$('.grid figure', sec).forEach(f => {
      const id = f.dataset.id;
      f.onclick = () => openLightbox(byDay[n], id);
      f.onmouseenter = () => markerEls[id]?.classList.add('hl');
      f.onmouseleave = () => markerEls[id]?.classList.remove('hl');
    });
  }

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

  function styleDays(n) {
    days.forEach(d => dayLines[d.day].forEach(l => {
      if (d.day < n) l.setStyle({ color: '#ff9a6e', weight: 4, dashArray: null, opacity: .9 });
      else if (d.day === n) { l.setStyle({ color: '#ff5b1f', weight: 7, dashArray: null, opacity: 1 }); l.bringToFront(); }
      else l.setStyle({ color: '#5f6b64', weight: 2.5, dashArray: '4 6', opacity: .7 });
    }));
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
      m.on('add', () => { markerEls[p.id] = m.getElement()?.querySelector('.pm'); });
      markerEls[p.id] = m.getElement()?.querySelector('.pm');
      m.getElement()?.addEventListener('mouseenter', () => $(`figure[data-id="${p.id}"]`)?.classList.add('hl'));
      m.getElement()?.addEventListener('mouseleave', () => $(`figure[data-id="${p.id}"]`)?.classList.remove('hl'));
    });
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
  $$('i', bars).forEach(b => b.onclick = () => document.getElementById('day-' + b.dataset.d).scrollIntoView({ behavior: 'smooth' }));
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
  window.addEventListener('scroll', () => {
    const j = $('#journey').getBoundingClientRect();
    hud.classList.toggle('on', j.top < 80 && j.bottom > 80);
  }, { passive: true });

  const io = new IntersectionObserver(es => {
    es.forEach(e => { if (e.isIntersecting) setDay(+e.target.dataset.day); });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('.chapter').forEach(c => io.observe(c));
  const rv = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add('in')), { threshold: .08 });
  $$('.chapter h2, .chapter .stats, .chapter .story, .chapter .grid').forEach(el => { el.classList.add('reveal'); rv.observe(el); });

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
    $('#lbDay').textContent = p.day === 0 ? 'Before the start' : `Day ${p.day} · ${dayTitle(p.day)}`;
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
    document.getElementById('day-' + p.day).scrollIntoView({ behavior: 'smooth' });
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
      sortedByMile.forEach(p => { const m = L.marker([p.lat, p.lng], { icon: photoIcon(p, 40) }); m.p = p; m.on('click', () => openLightbox(sortedByMile, p.id)); cl.addLayer(m); });
      xmap.addLayer(cl); xmap.cluster = cl;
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
    xmap.addLayer(xmap.cluster); $('#xPlay').hidden = true; $('#playBtn').textContent = '▶ Play the run'; play = null;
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
  function drawChart(m) {
    const val = d => m === 'mi' ? d.mi : m === 'ft' ? d.ft : (byDay[d.day] || []).length;
    const mx = Math.max(...days.map(val));
    const unit = m === 'mi' ? ' mi' : m === 'ft' ? ' ft' : ' photos';
    const el = $('#dayChart');
    if (!el.children.length) el.innerHTML = days.map(d => `<i data-d="${d.day}" class="${SCOT.includes(d.day) ? 'sc' : ''}"></i>`).join('');
    $$('i', el).forEach((b, i) => { const d = days[i]; b.style.height = Math.max(1, val(d) / mx * 100) + '%'; b.dataset.t = `Day ${d.day} · ${fmt(val(d), m === 'mi' ? 1 : 0)}${unit}`; b.onclick = () => document.getElementById('day-' + d.day).scrollIntoView({ behavior: 'smooth' }); });
  }
  drawChart('mi');
  $('.chart-wrap').insertAdjacentHTML('beforeend', '<p class="chart-legend"><span style="color:#8fb3bd">■</span> Scotland &nbsp; <span style="color:#ff5b1f">■</span> England &amp; Wales</p>');
  $$('.seg button').forEach(b => b.onclick = () => { $$('.seg button').forEach(x => x.classList.remove('on')); b.classList.add('on'); drawChart(b.dataset.m); });
  if (summits.length) $('#summits').innerHTML = `<h3>${summits.length} summits and high points along the way</h3><ul>${summits.map(s => `<li data-d="${s.day}">${esc(s.name)} <span>${fmt(s.ft)} ft · day ${s.day}</span></li>`).join('')}</ul>`;
  $$('#summits li').forEach(li => li.onclick = () => document.getElementById('day-' + li.dataset.d).scrollIntoView({ behavior: 'smooth' }));

  // ---------- book ----------
  const book = gallery.book || {};
  $('#bookTitle').textContent = book.title || 'The book';
  $('#bookTitle2').textContent = book.title || 'The book';
  $('#bookBlurb').textContent = book.blurb || '';
  if (book.link) $('#bookLink').href = book.link; else $('#bookLink').remove();
  const bc = photos.find(p => p.id === book.cover) || (byDay[48] || [])[0];
  if (bc) $('#bookCover').style.backgroundImage = `url(${full(bc)})`;

  // ---------- deep links ----------
  const h = location.hash;
  if (h.startsWith('#p-')) { const p = visible.find(x => x.id === h.slice(3)); if (p) openLightbox(byDay[p.day], p.id); }
  else if (h.startsWith('#day-')) setTimeout(() => document.getElementById(h.slice(1))?.scrollIntoView(), 300);
})();
