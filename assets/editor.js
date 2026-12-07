/* Gallery editor: pick the best photos, hide duplicates, move photos between days,
   write captions and chapter text, add new photos, and publish to GitHub. */
(async function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 0) => Number(n).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
  const toast = m => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); };
  const DRAFT = 'jogle-editor-draft-v1';

  // ---------- tiny IndexedDB store for photos added but not yet published ----------
  const idb = await new Promise(res => { const r = indexedDB.open('jogle-editor', 1); r.onupgradeneeded = () => r.result.createObjectStore('blobs'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  const blobPut = (k, v) => idb && new Promise(r => { const tx = idb.transaction('blobs', 'readwrite'); tx.objectStore('blobs').put(v, k); tx.oncomplete = r; });
  const blobGet = k => idb ? new Promise(r => { const q = idb.transaction('blobs').objectStore('blobs').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }) : null;
  const blobDel = k => idb && new Promise(r => { const tx = idb.transaction('blobs', 'readwrite'); tx.objectStore('blobs').delete(k); tx.oncomplete = r; });

  // ---------- load ----------
  const v = Date.now();
  const [route, photosServer, galleryServer] = await Promise.all([
    fetch('data/route.json?v=' + v).then(r => r.json()),
    fetch('data/photos.json?v=' + v).then(r => r.json()),
    fetch('data/gallery.json?v=' + v).then(r => r.json())
  ]);
  let G = structuredClone(galleryServer), P = structuredClone(photosServer), pending = [], deleted = [], restored = false;
  const draft = JSON.parse(localStorage.getItem(DRAFT) || 'null');
  if (draft && draft.base === JSON.stringify(galleryServer).length + ':' + photosServer.length) {
    if (confirm('You have unpublished changes from ' + new Date(draft.ts).toLocaleString('en-GB') + '. Carry on with them?\n\n(Cancel throws them away.)')) {
      G = draft.G; P = draft.P; pending = draft.pending || []; deleted = draft.deleted || []; restored = true;
    } else { localStorage.removeItem(DRAFT); }
  } else if (draft) {
    if (confirm('There are unpublished changes saved in this browser, but the website has been updated since. Load your saved changes anyway?')) { G = draft.G; P = draft.P; pending = draft.pending || []; deleted = draft.deleted || []; restored = true; }
  }
  const blobURL = {};
  for (const id of pending) { const t = await blobGet(id + ':thumb'); const f = await blobGet(id + ':full'); if (t) blobURL[id] = URL.createObjectURL(t); if (f) blobURL[id + ':full'] = URL.createObjectURL(f); }

  G.photos = G.photos || {}; G.days = G.days || {}; G.order = G.order || {}; G.book = G.book || {}; G.hero = G.hero || [];
  const days = route.days, dayMap = Object.fromEntries(days.map(d => [d.day, d]));
  const allPts = []; days.forEach(d => d.runs.forEach(r => r.coords.forEach((c, i) => allPts.push([c[0], c[1], d.day, r.miles[i]]))));
  const thumb = p => blobURL[p.id] || p.src_thumb || `photos/thumb/${p.id}.jpg`;
  const full = p => blobURL[p.id + ':full'] || p.src_full || `photos/full/${p.id}.jpg`;
  const st = p => G.photos[p.id] || (G.photos[p.id] = { day: p.day, hidden: !!p.hidden, caption: '' });
  const dayOf = p => { const d = st(p).day; return d === undefined ? p.day : d; };
  const keyOf = d => (d === null || d === undefined) ? 'u' : String(d);

  // ---------- dirty / autosave ----------
  const baseSig = JSON.stringify(galleryServer).length + ':' + photosServer.length;
  let dirty = false;
  function changed() {
    dirty = true;
    localStorage.setItem(DRAFT, JSON.stringify({ G, P, pending, deleted, ts: Date.now(), base: baseSig }));
    $('#status').textContent = 'Unpublished changes — saved in this browser' + (pending.length ? ` · ${pending.length} new photo(s) waiting` : '') + (deleted.length ? ` · ${deleted.length} in the bin` : '');
    $('#status').classList.add('dirty');
  }
  function clean(msg) { dirty = false; $('#status').textContent = msg || 'All changes published'; $('#status').classList.remove('dirty'); }
  clean(`${P.length} photos · ${days.length} days`);
  if (restored) changed();
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- helpers ----------
  const isDel = p => deleted.includes(p.id);
  function photosFor(key) {
    if (key === 'bin') return P.filter(isDel);
    const list = P.filter(p => !isDel(p) && keyOf(dayOf(p)) === key);
    const ord = G.order[key];
    const pos = ord ? Object.fromEntries(ord.map((id, i) => [id, i])) : {};
    return list.sort((a, b) => (pos[a.id] ?? 1e6) - (pos[b.id] ?? 1e6) || (a.t || '~').localeCompare(b.t || '~') || a.id.localeCompare(b.id));
  }
  const groupSize = {}; P.forEach(p => { if (p.group) groupSize[p.group] = (groupSize[p.group] || 0) + 1; });

  // ---------- sidebar ----------
  let curKey = '1', filter = 'all', sel = new Set(), lastClicked = null;
  function renderDays() {
    const keys = ['0'].concat(days.map(d => String(d.day)));
    const rows = keys.map(k => {
      const list = photosFor(k), shown = list.filter(p => !st(p).hidden).length;
      if (k === '0' && !list.length) return '';
      const d = dayMap[k];
      const coverId = G.days[k]?.cover; const cover = list.find(p => p.id === coverId) || list.find(p => !st(p).hidden) || list[0];
      const title = d ? (G.days[k]?.title || d.region) : 'Not shown on the site';
      return `<div class="day ${k === curKey ? 'on' : ''}" data-k="${k}">
        ${cover ? `<img src="${thumb(cover)}" alt="">` : '<div class="ph"></div>'}
        <div class="t"><b>${k === '0' ? 'Before the start' : 'Day ' + k}</b><small>${esc(title)}</small></div>
        <div class="n"><b>${shown}</b><br>/${list.length}</div></div>`;
    });
    const un = photosFor('u');
    const unsorted = `<h4>Needs a day</h4><div class="day unsorted ${curKey === 'u' ? 'on' : ''}" data-k="u"><div class="ph"></div><div class="t"><b>Unsorted</b><small>No date or location</small></div><div class="n"><b>${un.length}</b></div></div>`;
    const bin = deleted.length ? `<h4>Bin</h4><div class="day bin ${curKey === 'bin' ? 'on' : ''}" data-k="bin"><div class="ph" style="display:flex;align-items:center;justify-content:center;font-size:20px">🗑</div><div class="t"><b>Deleted</b><small>Removed when you publish</small></div><div class="n"><b>${deleted.length}</b></div></div>` : '';
    $('#days').innerHTML = '<h4>Days</h4>' + rows.join('') + unsorted + bin;
    $$('#days .day').forEach(el => {
      el.onclick = () => { curKey = el.dataset.k; sel.clear(); render(); $('.main').scrollTop = 0; };
      el.ondragover = e => { e.preventDefault(); el.classList.add('drop'); };
      if (el.dataset.k === 'bin') { el.ondrop = e => { e.preventDefault(); el.classList.remove('drop'); deletePhotos(JSON.parse(e.dataTransfer.getData('text/plain') || '[]')); }; return; }
      el.ondragleave = () => el.classList.remove('drop');
      el.ondrop = e => { e.preventDefault(); el.classList.remove('drop'); const ids = JSON.parse(e.dataTransfer.getData('text/plain') || '[]'); moveTo(ids, el.dataset.k); };
    });
    $('#days .day.on')?.scrollIntoView({ block: 'nearest' });
  }

  // ---------- day header ----------
  function renderHead() {
    const d = dayMap[curKey];
    const tEl = $('#dayTitle'), sEl = $('#dayStory');
    const editable = curKey !== 'u' && curKey !== 'bin';
    tEl.disabled = sEl.disabled = !editable;
    tEl.style.display = sEl.style.display = editable ? '' : 'none';
    $('#dhLabel').textContent = curKey === 'bin' ? 'Bin — these photos will be permanently deleted from the website and GitHub when you publish. Select one and press Restore to keep it.' : curKey === 'u' ? 'Unsorted photos — move them to a day, or leave them here (they are not shown on the site)' : curKey === '0' ? 'Before the start — these photos are not shown on the website. Move any you want to a day.' : `Day ${curKey} · ${new Date(d.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`;
    $('#dhStats').textContent = d ? `${fmt(d.mi, 1)} mi · ${fmt(d.ft)} ft · ${d.region}${d.runs.length > 1 ? ' · 2 runs' : ''} · Strava: “${d.strava_titles.join('” / “')}”` : '';
    const info = G.days[curKey] || {};
    tEl.value = info.title || ''; sEl.value = info.story || '';
    tEl.placeholder = d ? `Chapter title — leave blank to show “Through ${d.region}”` : 'Chapter title';
  }
  $('#dayTitle').oninput = e => { (G.days[curKey] = G.days[curKey] || {}).title = e.target.value; changed(); renderDaysSoon(); };
  $('#dayStory').oninput = e => { (G.days[curKey] = G.days[curKey] || {}).story = e.target.value; changed(); };
  let rdT; const renderDaysSoon = () => { clearTimeout(rdT); rdT = setTimeout(renderDays, 400); };

  // ---------- cards ----------
  function visibleList() {
    let list = photosFor(curKey);
    if (filter === 'shown') list = list.filter(p => !st(p).hidden);
    if (filter === 'hidden') list = list.filter(p => st(p).hidden);
    if (filter === 'similar') list = list.filter(p => groupSize[p.group] > 1);
    return list;
  }
  function renderCards() {
    const list = visibleList(); const cover = G.days[curKey]?.cover;
    const grpColor = {}; let gi = 0;
    $('#cards').innerHTML = list.length ? list.map(p => {
      const s = st(p); const gs = groupSize[p.group] > 1;
      if (gs && !grpColor[p.group]) grpColor[p.group] = ++gi;
      return `<div class="card ${s.hidden ? 'hidden' : ''} ${sel.has(p.id) ? 'sel' : ''}" data-id="${p.id}" draggable="true">
        <img loading="lazy" src="${thumb(p)}" style="background:${p.c || '#ddd'}" alt="">
        <div class="badges"><span>${p.id === cover ? '<span class="b cover">★ cover</span>' : ''}${s.hidden ? '<span class="b off">hidden</span>' : ''}</span>${gs ? `<span class="b grp" title="Looks like other shots taken at the same moment">similar ${String.fromCharCode(64 + ((grpColor[p.group] - 1) % 26 + 1))}</span>` : ''}</div>
        <button class="eye" title="${s.hidden ? 'Show on site (H)' : 'Hide from site (H)'}">${s.hidden ? '🙈' : '👁'}</button>
        <div class="meta"><span>${p.t ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'no time'}</span><span>${p.mile != null ? 'mi ' + Math.round(p.mile) : p.lat == null ? 'no GPS' : ''}</span></div>
        ${s.caption ? `<span class="cap">${esc(s.caption)}</span>` : ''}
      </div>`;
    }).join('') : `<p class="small" style="grid-column:1/-1;padding:30px;text-align:center">No photos ${filter === 'all' ? 'for this day yet — drag some here from another day, or use “Add photos”.' : 'match this filter.'}</p>`;
    $$('.card').forEach(bindCard);
  }
  function bindCard(el) {
    const id = el.dataset.id;
    el.onclick = e => {
      if (e.target.closest('.eye')) { toggleHidden([id]); return; }
      const ids = visibleList().map(p => p.id);
      if (e.shiftKey && lastClicked) { const a = ids.indexOf(lastClicked), b = ids.indexOf(id); ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => sel.add(x)); }
      else if (e.metaKey || e.ctrlKey) sel.has(id) ? sel.delete(id) : sel.add(id);
      else { sel.clear(); sel.add(id); }
      lastClicked = id; refreshSel(); renderInspector();
    };
    el.ondblclick = () => { const p = P.find(x => x.id === id); $('#pvImg').src = full(p); $('#preview').hidden = false; };
    el.ondragstart = e => {
      if (!sel.has(id)) { sel.clear(); sel.add(id); refreshSel(); }
      e.dataTransfer.setData('text/plain', JSON.stringify([...sel])); e.dataTransfer.effectAllowed = 'move';
      $$('.card.sel').forEach(c => c.classList.add('dragging'));
    };
    el.ondragend = () => $$('.card').forEach(c => c.classList.remove('dragging', 'over'));
    el.ondragover = e => { e.preventDefault(); el.classList.add('over'); };
    el.ondragleave = () => el.classList.remove('over');
    el.ondrop = e => {
      e.preventDefault(); el.classList.remove('over');
      const ids = JSON.parse(e.dataTransfer.getData('text/plain') || '[]'); if (ids.includes(id)) return;
      ids.forEach(x => { if (keyOf(dayOf(P.find(p => p.id === x))) !== curKey) st(P.find(p => p.id === x)).day = curKey === 'u' ? null : +curKey; });
      const order = photosFor(curKey).map(p => p.id).filter(x => !ids.includes(x));
      order.splice(order.indexOf(id), 0, ...ids);
      G.order[curKey] = order; changed(); render();
    };
  }
  function refreshSel() { $$('.card').forEach(c => c.classList.toggle('sel', sel.has(c.dataset.id))); }

  // ---------- actions ----------
  function toggleHidden(ids, force) {
    const ps = ids.map(id => P.find(p => p.id === id));
    const to = force ?? !ps.every(p => st(p).hidden);
    ps.forEach(p => st(p).hidden = to);
    changed(); renderCards(); renderInspector(); renderDays();
  }
  function moveTo(ids, key) {
    ids.forEach(id => { const p = P.find(x => x.id === id); st(p).day = key === 'u' ? null : +key; });
    (G.order[key] = G.order[key] || photosFor(key).map(p => p.id).filter(x => !ids.includes(x))).push(...ids.filter(x => !(G.order[key] || []).includes(x)));
    toast(`Moved ${ids.length} photo${ids.length > 1 ? 's' : ''} to ${key === 'u' ? 'Unsorted' : key === '0' ? 'the prologue' : 'day ' + key}`);
    sel.clear(); changed(); render();
  }
  function deletePhotos(ids) {
    ids = ids.filter(id => !deleted.includes(id)); if (!ids.length) return;
    deleted.push(...ids); sel.clear(); changed(); render();
    const t = document.createElement('div'); t.className = 'toast';
    t.innerHTML = `Moved ${ids.length} photo${ids.length > 1 ? 's' : ''} to the bin <button style="margin-left:10px;background:#fff;color:#111;border:0;border-radius:999px;padding:2px 10px;font-weight:700;cursor:pointer">Undo</button>`;
    t.querySelector('button').onclick = () => { restorePhotos(ids); t.remove(); };
    document.body.appendChild(t); setTimeout(() => t.remove(), 6000);
  }
  function restorePhotos(ids) {
    deleted = deleted.filter(id => !ids.includes(id)); sel.clear();
    if (curKey === 'bin' && !deleted.length) curKey = '1';
    changed(); render(); toast(`Restored ${ids.length} photo${ids.length > 1 ? 's' : ''}`);
  }
  function setCover(id) {
    const k = keyOf(dayOf(P.find(p => p.id === id)));
    (G.days[k] = G.days[k] || {}).cover = G.days[k].cover === id ? undefined : id;
    st(P.find(p => p.id === id)).hidden = false;
    changed(); renderCards(); renderInspector(); renderDays();
  }

  // ---------- inspector ----------
  function dayOptions(cur) {
    return `<option value="u" ${cur === 'u' ? 'selected' : ''}>Unsorted (not shown)</option><option value="0" ${cur === '0' ? 'selected' : ''}>Before the start (not shown)</option>` +
      days.map(d => `<option value="${d.day}" ${String(d.day) === cur ? 'selected' : ''}>Day ${d.day} · ${new Date(d.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${esc(G.days[d.day]?.title || d.region)}</option>`).join('');
  }
  function renderInspector() {
    const box = $('#inspector'); const ids = [...sel];
    box.classList.toggle('open', ids.length > 0);
    if (!ids.length) { box.innerHTML = '<div class="empty">Select a photo to edit its caption, move it to another day, or hide it.<br><br>Tip: use the <b>Similar shots</b> filter to quickly choose the best of each burst.</div>'; return; }
    if (ids.length > 1) {
      const ps = ids.map(id => P.find(p => p.id === id)); const allHidden = ps.every(p => st(p).hidden);
      box.innerHTML = `<h4>${ids.length} photos selected</h4><div class="multi">${ps.slice(0, 16).map(p => `<img src="${thumb(p)}">`).join('')}</div>
        <div class="toggle"><button class="show ${!allHidden ? 'on' : ''}" data-a="show">Show all</button><button class="hide ${allHidden ? 'on' : ''}" data-a="hide">Hide all</button></div>
        <h4>Move to</h4><select id="moveSel">${dayOptions(curKey)}</select>
        <div class="row"><button class="btn" id="clearSel">Clear selection</button></div>
        <div class="row" style="margin-top:18px">${curKey === 'bin' ? `<button class="btn primary" id="restoreBtn">↩ Restore ${ids.length} photos</button>` : `<button class="btn danger" id="delBtn">🗑 Delete ${ids.length} photos</button>`}</div>`;
      if ($('#delBtn')) $('#delBtn').onclick = () => deletePhotos(ids);
      if ($('#restoreBtn')) $('#restoreBtn').onclick = () => restorePhotos(ids);
      $('[data-a=show]', box).onclick = () => toggleHidden(ids, false);
      $('[data-a=hide]', box).onclick = () => toggleHidden(ids, true);
      $('#moveSel').onchange = e => moveTo(ids, e.target.value);
      $('#clearSel').onclick = () => { sel.clear(); refreshSel(); renderInspector(); };
      return;
    }
    const p = P.find(x => x.id === ids[0]), s = st(p), k = keyOf(dayOf(p));
    const grp = groupSize[p.group] > 1 ? P.filter(x => x.group === p.group) : [];
    box.innerHTML = `<img class="big" src="${thumb(p)}" alt="" title="Double-click a card, or click here, to view full size">
      <div class="toggle"><button class="show ${!s.hidden ? 'on' : ''}" data-a="show">👁 On the site</button><button class="hide ${s.hidden ? 'on' : ''}" data-a="hide">🙈 Hidden</button></div>
      ${grp.length ? `<div class="grpbox"><b>${grp.length} similar shots</b> taken at the same moment. Click the one to keep — the others will be hidden.<div class="multi">${grp.map(g => `<img src="${thumb(g)}" data-id="${g.id}" class="${!st(g).hidden ? 'keep' : ''}">`).join('')}</div></div>` : ''}
      <h4>Caption</h4><textarea id="cap" rows="3" placeholder="What's happening here? Where are you?">${esc(s.caption || '')}</textarea>
      <h4>Day</h4><select id="daySel">${dayOptions(k)}</select>
      <div class="row">
        <button class="btn small" id="coverBtn">${G.days[k]?.cover === p.id ? '★ Day cover (remove)' : '☆ Make day cover'}</button>
        <button class="btn small" id="heroBtn">${G.hero.includes(p.id) ? '✓ In front-page mosaic' : '+ Front-page mosaic'}</button>
        <button class="btn small" id="bookBtn">${G.book.cover === p.id ? '✓ Book cover' : 'Use as book cover'}</button>
      </div>
      <div class="row"><button class="btn small" id="upBtn">↑ Earlier</button><button class="btn small" id="downBtn">↓ Later</button></div>
      <div class="row" style="margin-top:14px">${isDel(p) ? '<button class="btn primary" id="restoreBtn">↩ Restore this photo</button>' : '<button class="btn danger" id="delBtn">🗑 Delete photo</button>'}</div>
      <div class="info">${p.t ? new Date(p.t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'No date in photo'}<br>
      ${p.lat != null ? `${p.approx ? 'Approx. position (from time)' : 'GPS'}: ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}${p.mile != null ? ` · mile ${fmt(p.mile)}` : ''}` : 'No GPS position'}<br>
      <span style="opacity:.7">${esc(p.src || '')}</span></div>`;
    $('.big', box).onclick = () => { $('#pvImg').src = full(p); $('#preview').hidden = false; };
    $('[data-a=show]', box).onclick = () => toggleHidden([p.id], false);
    $('[data-a=hide]', box).onclick = () => toggleHidden([p.id], true);
    $$('.grpbox img', box).forEach(im => im.onclick = () => { grp.forEach(g => st(g).hidden = g.id !== im.dataset.id); changed(); renderCards(); renderInspector(); renderDays(); toast('Kept the best one, hid the rest'); });
    $('#cap').oninput = e => { s.caption = e.target.value; changed(); const c = $(`.card[data-id="${p.id}"] .cap`); if (c) c.textContent = s.caption; };
    $('#cap').onblur = renderCards;
    $('#daySel').onchange = e => moveTo([p.id], e.target.value);
    $('#coverBtn').onclick = () => setCover(p.id);
    $('#heroBtn').onclick = () => { const i = G.hero.indexOf(p.id); i >= 0 ? G.hero.splice(i, 1) : G.hero.push(p.id); changed(); renderInspector(); };
    $('#bookBtn').onclick = () => { G.book.cover = G.book.cover === p.id ? undefined : p.id; changed(); renderInspector(); };
    const nudge = dlt => { const ord = photosFor(k).map(x => x.id); const i = ord.indexOf(p.id), j = i + dlt; if (j < 0 || j >= ord.length) return; [ord[i], ord[j]] = [ord[j], ord[i]]; G.order[k] = ord; changed(); renderCards(); };
    $('#upBtn').onclick = () => nudge(-1); $('#downBtn').onclick = () => nudge(1);
    if ($('#delBtn')) $('#delBtn').onclick = () => deletePhotos([p.id]);
    if ($('#restoreBtn')) $('#restoreBtn').onclick = () => restorePhotos([p.id]);
  }

  // ---------- keyboard ----------
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,textarea,select') || $('dialog[open]')) return;
    if (!$('#preview').hidden && (e.key === 'Escape' || e.key === ' ')) { $('#preview').hidden = true; e.preventDefault(); return; }
    const ids = [...sel];
    if ((e.key === 'h' || e.key === 'H') && ids.length) { e.preventDefault(); toggleHidden(ids); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ids.length && curKey !== 'bin') { e.preventDefault(); deletePhotos(ids); }
    if ((e.key === 'c' || e.key === 'C') && ids.length === 1) setCover(ids[0]);
    
    if (e.key === ' ' && ids.length === 1) { e.preventDefault(); const p = P.find(x => x.id === ids[0]); $('#pvImg').src = full(p); $('#preview').hidden = false; }
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      const list = visibleList().map(p => p.id); if (!list.length) return;
      let i = ids.length ? list.indexOf(ids[ids.length - 1]) : -1; i = Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
      sel.clear(); sel.add(list[i]); lastClicked = list[i]; refreshSel(); renderInspector(); $(`.card[data-id="${list[i]}"]`)?.scrollIntoView({ block: 'nearest' }); e.preventDefault();
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && e.altKey) {
      const keys = ['0'].concat(days.map(d => String(d.day)), ['u'], deleted.length ? ['bin'] : []); const i = keys.indexOf(curKey) + (e.key === 'ArrowDown' ? 1 : -1);
      if (keys[i]) { curKey = keys[i]; sel.clear(); render(); } e.preventDefault();
    }
  });
  $('#pvClose').onclick = () => $('#preview').hidden = true;
  $('#preview').onclick = e => { if (e.target.id === 'preview') $('#preview').hidden = true; };
  $$('#filter button').forEach(b => b.onclick = () => { $$('#filter button').forEach(x => x.classList.remove('on')); b.classList.add('on'); filter = b.dataset.f; renderCards(); });
  $('#zoom').oninput = e => document.documentElement.style.setProperty('--card', e.target.value + 'px');

  function render() { renderDays(); renderHead(); renderCards(); renderInspector(); }
  render();

  // ---------- site text ----------
  $('#siteTextBtn').onclick = () => {
    const f = $('#siteDlg form');
    f.title.value = G.title || ''; f.subtitle.value = G.subtitle || ''; f.intro.value = G.intro || '';
    f.show_blog.checked = G.showFullBlog !== false; f.book_title.value = G.book.title || ''; f.book_blurb.value = G.book.blurb || ''; f.book_link.value = G.book.link || '';
    $('#siteDlg').showModal();
  };
  $('#siteDlg').onclose = () => {
    if ($('#siteDlg').returnValue !== 'ok') return; const f = $('#siteDlg form');
    Object.assign(G, { title: f.title.value, subtitle: f.subtitle.value, intro: f.intro.value });
    Object.assign(G.book, { title: f.book_title.value, blurb: f.book_blurb.value, link: f.book_link.value }); G.showFullBlog = f.show_blog.checked;
    changed(); toast('Site text updated');
  };

  // ---------- Spotify playlists ----------
  (function spotify() {
    const KEY = 'jogle-spotify', REDIR = location.origin + location.pathname, API = 'https://api.spotify.com/v1';
    const st = JSON.parse(localStorage.getItem(KEY) || '{}'); const save = () => localStorage.setItem(KEY, JSON.stringify(st));
    const f = $('#spForm'), logEl = $('#spLog');
    const log = m => { logEl.insertAdjacentHTML('beforeend', `<div>${esc(m)}</div>`); logEl.scrollTop = 1e9; };
    $('#spRedir').textContent = REDIR; $('#spRedir').onclick = () => { navigator.clipboard?.writeText(REDIR); toast('Copied'); };
    const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const connected = () => st.token && st.exp > Date.now() + 60000;
    function refreshUI() {
      f.client.value = st.client || '';
      $('#spSetup').open = !st.client;
      $('#spStatus').textContent = connected() ? `Connected${st.name ? ' as ' + st.name : ''}.` : (st.client ? 'Not connected. Press Connect.' : 'Paste your Client ID first.');
      $('#spGo').disabled = !connected();
      const s = G.spotify || {}; const nd = Object.keys(s.days || {}).length;
      $('#spHave').innerHTML = s.run || nd ? `On the website: ${s.run ? `<a href="https://open.spotify.com/playlist/${s.run}" target="_blank">whole-run playlist</a>` : ''}${nd ? ` · ${nd} day playlists` : ''}. Publish to website after any change.` : '';
    }
    async function refresh() {
      if (!st.refresh) return false;
      const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: st.refresh, client_id: st.client }) });
      if (!r.ok) return false; const t = await r.json();
      st.token = t.access_token; st.exp = Date.now() + t.expires_in * 1000; if (t.refresh_token) st.refresh = t.refresh_token; save(); return true;
    }
    async function sp(path, opt = {}, tries = 0) {
      if (!connected() && !(await refresh())) throw new Error('Spotify connection expired. Press Connect again.');
      const r = await fetch(API + path, { ...opt, headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' } });
      if (r.status === 429 && tries < 6) { const w = (+r.headers.get('Retry-After') || 2) * 1000 + 300; log(`Spotify asked us to slow down, waiting ${Math.round(w / 1000)}s…`); await new Promise(z => setTimeout(z, w)); return sp(path, opt, tries + 1); }
      if (r.status === 401 && tries < 1 && await refresh()) return sp(path, opt, tries + 1);
      if (!r.ok) { const t = await r.text(); throw new Error(`Spotify ${r.status}: ${t.slice(0, 200)}`); }
      return r.status === 204 ? null : r.json();
    }
    $('#spotifyBtn').onclick = () => { logEl.innerHTML = ''; refreshUI(); $('#spDlg').showModal(); };
    $('#spConnect').onclick = async () => {
      st.client = f.client.value.trim(); save(); if (!st.client) { toast('Paste your Client ID first'); return; }
      const ver = b64(crypto.getRandomValues(new Uint8Array(48)).buffer), state = b64(crypto.getRandomValues(new Uint8Array(12)).buffer);
      sessionStorage.setItem('jogle-sp-pkce', JSON.stringify({ ver, state }));
      const ch = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
      location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: st.client, response_type: 'code', redirect_uri: REDIR, code_challenge_method: 'S256', code_challenge: ch, state, scope: 'playlist-modify-public playlist-modify-private' });
    };
    // back from Spotify's sign-in page
    const q = new URLSearchParams(location.search);
    if (q.get('code') || q.get('error')) {
      const pk = JSON.parse(sessionStorage.getItem('jogle-sp-pkce') || '{}'); history.replaceState(null, '', REDIR);
      (async () => {
        $('#spDlg').showModal(); logEl.innerHTML = '';
        if (q.get('error') || q.get('state') !== pk.state) { log('Spotify sign-in was cancelled or did not match. Try Connect again.'); refreshUI(); return; }
        const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIR, client_id: st.client, code_verifier: pk.ver }) });
        if (!r.ok) { log('Could not finish connecting: ' + (await r.text()).slice(0, 200)); refreshUI(); return; }
        const t = await r.json(); st.token = t.access_token; st.refresh = t.refresh_token; st.exp = Date.now() + t.expires_in * 1000; save();
        try { const me = await sp('/me'); st.name = me.display_name || me.id; save(); } catch (e) { }
        log('✓ Connected to Spotify.'); refreshUI();
      })();
    }
    $('#spGo').onclick = async () => {
      $('#spGo').disabled = true; logEl.innerHTML = '';
      try {
        const MU = await fetch('data/music.json?v=' + Date.now()).then(r => r.json());
        const routeDays = (await fetch('data/route.json').then(r => r.json())).days;
        const seen = new Map(), perDay = {};
        Object.entries(MU.days).sort((a, b) => a[0] - b[0]).forEach(([n, l]) => l.forEach(([min, a, t, sec, mile, kind]) => {
          if (kind !== 0 || mile == null) return; const key = a + '|' + t;
          if (!seen.has(key)) seen.set(key, { a: MU.artists[a], t: MU.tracks[t] });
          (perDay[n] = perDay[n] || []); if (!perDay[n].includes(key)) perDay[n].push(key);
        }));
        const cache = JSON.parse(localStorage.getItem('jogle-sp-match') || '{}');
        const keys = [...seen.keys()], todo = keys.filter(k => !(k in cache));
        log(`${keys.length} different songs. Finding them on Spotify${todo.length < keys.length ? ` (${keys.length - todo.length} already found)` : ''}…`);
        const clean = s => s.replace(/\s*[-–]\s*(Remaster(ed)?|\d{4} Remaster|Live|Mono|Stereo|Radio Edit|Single Version).*$/i, '').replace(/\s*\((feat|with)\.?[^)]*\)/i, '').trim();
        let done = 0;
        async function find(k) {
          const { a, t } = seen.get(k);
          let r = await sp('/search?' + new URLSearchParams({ q: `track:"${clean(t)}" artist:"${a}"`, type: 'track', limit: 1 }));
          let it = r.tracks?.items?.[0];
          if (!it) { r = await sp('/search?' + new URLSearchParams({ q: `${clean(t)} ${a}`, type: 'track', limit: 1 })); it = r.tracks?.items?.[0]; }
          cache[k] = it ? it.uri : null;
          if (++done % 50 === 0) { localStorage.setItem('jogle-sp-match', JSON.stringify(cache)); log(`…${done} of ${todo.length}`); }
        }
        for (let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map(find));
        localStorage.setItem('jogle-sp-match', JSON.stringify(cache));
        const missing = keys.filter(k => !cache[k]); log(`✓ Found ${keys.length - missing.length} of ${keys.length}.${missing.length ? ` Not on Spotify any more: ${missing.slice(0, 5).map(k => seen.get(k).t).join(', ')}${missing.length > 5 ? '…' : ''}` : ''}`);
        const pub = f.pub.checked;
        async function make(name, desc, uris) {
          const pl = await sp('/me/playlists', { method: 'POST', body: JSON.stringify({ name, description: desc, public: pub }) });
          for (let i = 0; i < uris.length; i += 100) await sp(`/playlists/${pl.id}/items`, { method: 'POST', body: JSON.stringify({ uris: uris.slice(i, i + 100) }) });
          return pl.id;
        }
        G.spotify = G.spotify || {}; G.spotify.days = G.spotify.days || {};
        if (f.run.checked) {
          const uris = keys.map(k => cache[k]).filter(Boolean);
          G.spotify.run = await make("John o' Groats to Land's End: the soundtrack", `Every song I listened to while running Britain end to end, 18 June to 4 August 2026, in the order I first heard it. ${uris.length} songs. britainendtoend.co.uk`, uris);
          log(`✓ Whole-run playlist made with ${uris.length} songs.`);
        }
        if (f.days.checked) {
          for (const d of routeDays) {
            const uris = (perDay[d.day] || []).map(k => cache[k]).filter(Boolean); if (!uris.length) continue;
            G.spotify.days[d.day] = await make(`JOGLE Day ${d.day}: the soundtrack`, `The songs I ran to on day ${d.day} (${new Date(d.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}) of John o' Groats to Land's End. britainendtoend.co.uk`, uris);
            log(`✓ Day ${d.day}: ${uris.length} songs`);
          }
        }
        changed(); log('All done. Now press "Publish to website" so the players appear on the site.'); toast('Playlists made, now publish');
      } catch (e) { log('✗ ' + e.message); }
      refreshUI();
    };
  })();

  // ---------- add photos ----------
  function readExif(buf) {
    const dv = new DataView(buf); if (dv.getUint16(0) !== 0xFFD8) return {};
    let o = 2;
    while (o < dv.byteLength - 4) {
      const m = dv.getUint16(o), len = dv.getUint16(o + 2);
      if (m === 0xFFE1 && dv.getUint32(o + 4) === 0x45786966) {
        const t = o + 10, le = dv.getUint16(t) === 0x4949;
        const u16 = x => dv.getUint16(x, le), u32 = x => dv.getUint32(x, le);
        const ifd = (off, want) => { const n = u16(t + off), r = {}; for (let i = 0; i < n; i++) { const e = t + off + 2 + i * 12, tag = u16(e); if (want.includes(tag)) r[tag] = { type: u16(e + 2), count: u32(e + 4), val: e + 8 }; } return r; };
        const str = en => { const p = en.count > 4 ? t + u32(en.val) : en.val; let s = ''; for (let i = 0; i < en.count - 1; i++) s += String.fromCharCode(dv.getUint8(p + i)); return s; };
        const rat = (en, i) => { const p = t + u32(en.val) + i * 8; return u32(p) / u32(p + 4); };
        const r0 = ifd(u32(t + 4), [0x8769, 0x8825, 0x0132]); const out = {};
        if (r0[0x8769]) { const ex = ifd(u32(r0[0x8769].val), [0x9003]); if (ex[0x9003]) out.t = str(ex[0x9003]); }
        if (!out.t && r0[0x0132]) out.t = str(r0[0x0132]);
        if (r0[0x8825]) {
          const g = ifd(u32(r0[0x8825].val), [1, 2, 3, 4]);
          if (g[2] && g[4]) {
            const dms = en => rat(en, 0) + rat(en, 1) / 60 + rat(en, 2) / 3600;
            out.lat = dms(g[2]) * (String.fromCharCode(dv.getUint8(g[1].val)) === 'S' ? -1 : 1);
            out.lng = dms(g[4]) * (String.fromCharCode(dv.getUint8(g[3].val)) === 'W' ? -1 : 1);
          }
        }
        return out;
      }
      o += 2 + len;
    }
    return {};
  }
  async function resize(file, max, q) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const cx = c.getContext('2d'); cx.drawImage(bmp, 0, 0, c.width, c.height);
    const px = cx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    return { blob, w: c.width, h: c.height, c: `rgb(${px[0]},${px[1]},${px[2]})` };
  }
  $('#addFiles').onchange = async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    $('#status').textContent = `Adding ${files.length} photo(s)…`;
    let added = 0;
    for (const f of files) {
      try {
        const ex = f.type === 'image/jpeg' ? readExif(await f.arrayBuffer()) : {};
        const fullR = await resize(f, 1800, .82), th = await resize(f, 520, .74);
        const id = 'n' + Math.random().toString(16).slice(2, 9);
        let tt = null; if (ex.t) { const m = ex.t.match(/(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/); if (m) tt = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`; }
        let day = curKey === 'u' ? null : +curKey, mile = null;
        if (tt) { const n = Math.round((new Date(tt.slice(0, 10)) - new Date('2026-06-18')) / 864e5) + 1; if (n >= 1 && n <= 48) day = n; else if (n < 1) day = 0; }
        if (ex.lat != null) {
          let best = null; const k = Math.cos(ex.lat * Math.PI / 180);
          for (const q of allPts) { if (day != null && day > 0 && q[2] !== day) continue; const d2 = (q[0] - ex.lat) ** 2 + ((q[1] - ex.lng) * k) ** 2; if (!best || d2 < best[0]) best = [d2, q]; }
          if (best && Math.sqrt(best[0]) * 69 < 3) { mile = best[1][3]; if (day == null) day = best[1][2]; }
        }
        await blobPut(id + ':full', fullR.blob); await blobPut(id + ':thumb', th.blob);
        blobURL[id] = URL.createObjectURL(th.blob); blobURL[id + ':full'] = URL.createObjectURL(fullR.blob);
        P.push({ id, src: f.name, t: tt, lat: ex.lat != null ? +ex.lat.toFixed(5) : null, lng: ex.lng != null ? +ex.lng.toFixed(5) : null, approx: false, mile, day, w: fullR.w, h: fullR.h, c: fullR.c, group: 0, hidden: false });
        G.photos[id] = { day, hidden: false, caption: '' };
        pending.push(id); added++;
      } catch (err) { console.error(err); toast('Could not read ' + f.name); }
    }
    changed(); render(); toast(`Added ${added} photo(s) — publish to put them online`);
  };

  // ---------- download ----------
  const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); };
  const galleryText = () => JSON.stringify(G, null, 1);
  $('#downloadBtn').onclick = () => { download('gallery.json', galleryText()); if (pending.length) download('photos.json', JSON.stringify(P)); toast('Downloaded — this is a backup of all your choices'); };

  // ---------- publish to GitHub ----------
  const guessRepo = () => { const h = location.hostname; if (h.endsWith('.github.io')) { const seg = location.pathname.split('/').filter(Boolean)[0]; return h.split('.')[0] + '/' + (seg && seg !== 'editor.html' ? seg : h); } return ''; };
  $('#publishBtn').onclick = () => {
    const f = $('#pubForm'); f.repo.value = localStorage.getItem('jogle-repo') || guessRepo(); f.token.value = localStorage.getItem('jogle-token') || '';
    $('#pubLog').textContent = ''; $('#pubDlg').showModal();
  };
  const b64 = async blob => { const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(s); };
  const b64text = t => b64(new Blob([t]));
  $('#pubGo').onclick = async () => {
    const f = $('#pubForm'), repo = f.repo.value.trim().replace(/^https:\/\/github.com\//, '').replace(/\/$/, ''), token = f.token.value.trim();
    const log = m => { $('#pubLog').textContent += m + '\n'; $('#pubLog').scrollTop = 1e9; };
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) { log('Please fill in the repository (owner/name) and your token.'); return; }
    localStorage.setItem('jogle-repo', repo); localStorage.setItem('jogle-token', token);
    const H = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
    const gh = async (path, opt = {}) => {
      const r = await fetch(`https://api.github.com/repos/${repo}/${path}`, { ...opt, headers: H });
      if (r.status === 401 || r.status === 403) throw new Error(`GitHub refused the token (${r.status}). Check it has Contents: Read and write on ${repo}.`);
      if (!r.ok) throw new Error(`${path}: ${r.status} ${(await r.json().catch(() => ({}))).message || ''}`);
      return r.json();
    };
    $('#pubGo').disabled = true;
    try {
      log('Connecting to GitHub…');
      const ref = await gh('git/ref/heads/main');
      const head = ref.object.sha;
      const baseTree = (await gh('git/commits/' + head)).tree.sha;
      const tree = [];
      const toDelete = deleted.filter(id => !pending.includes(id));
      const newOnes = pending.filter(id => !deleted.includes(id));
      for (const id of newOnes) {
        const fb = await blobGet(id + ':full'), tb = await blobGet(id + ':thumb');
        if (!fb || !tb) { log('Skipping ' + id + ' (image missing in this browser)'); continue; }
        log('Uploading new photo ' + id + '…');
        const a = await gh('git/blobs', { method: 'POST', body: JSON.stringify({ content: await b64(fb), encoding: 'base64' }) });
        const b = await gh('git/blobs', { method: 'POST', body: JSON.stringify({ content: await b64(tb), encoding: 'base64' }) });
        tree.push({ path: `photos/full/${id}.jpg`, mode: '100644', type: 'blob', sha: a.sha }, { path: `photos/thumb/${id}.jpg`, mode: '100644', type: 'blob', sha: b.sha });
      }
      if (toDelete.length) log(`Deleting ${toDelete.length} photo(s)…`);
      for (const id of toDelete) {
        const p = P.find(x => x.id === id);
        if (p && p.src_full) continue;
        tree.push({ path: `photos/full/${id}.jpg`, mode: '100644', type: 'blob', sha: null }, { path: `photos/thumb/${id}.jpg`, mode: '100644', type: 'blob', sha: null });
      }
      // merge in chapter text added on the website since this editor was opened
      try {
        const rg = await fetch(`https://api.github.com/repos/${repo}/contents/data/gallery.json?t=${Date.now()}`, { headers: { ...H, Accept: 'application/vnd.github.raw+json' } });
        if (rg.ok) {
          const remote = await rg.json(); let merged = 0;
          const autoT = Object.fromEntries(days.map(d => [String(d.day), d.auto_title || '']));
          Object.entries(remote.days || {}).forEach(([k, rd]) => {
            const ld = G.days[k] = G.days[k] || {};
            if (rd.story && !(ld.story || '').trim()) { ld.story = rd.story; merged++; }
            if (rd.title && (!(ld.title || '').trim() || ld.title === autoT[k]) && rd.title !== ld.title) { ld.title = rd.title; merged++; }
          });
          Object.entries(remote.photos || {}).forEach(([id, rp]) => { const lp = G.photos[id]; if (rp && rp.caption && lp && !(lp.caption || '').trim()) { lp.caption = rp.caption; merged++; } });
          const DEF_INTRO = 'In the summer of 2026 I ran the length of Britain';
          if (remote.intro && (!G.intro || G.intro.startsWith(DEF_INTRO))) { G.intro = remote.intro; merged++; }
          if (merged) log(`Kept ${merged} chapter title(s)/summaries already on the website.`);
        }
      } catch (e) { log('(Could not check the website for newer text — carrying on.)'); }
      // clean up references to deleted photos
      const P2 = P.filter(p => !deleted.includes(p.id));
      const G2 = structuredClone(G);
      deleted.forEach(id => {
        delete G2.photos[id];
        G2.hero = (G2.hero || []).filter(x => x !== id);
        if (G2.book?.cover === id) delete G2.book.cover;
        Object.values(G2.days || {}).forEach(d => { if (d.cover === id) delete d.cover; });
        Object.keys(G2.order || {}).forEach(k => G2.order[k] = G2.order[k].filter(x => x !== id));
      });
      if (newOnes.length || deleted.length) tree.push({ path: 'data/photos.json', mode: '100644', type: 'blob', content: JSON.stringify(P2) });
      tree.push({ path: 'data/gallery.json', mode: '100644', type: 'blob', content: JSON.stringify(G2, null, 1) });
      log('Saving your changes…');
      const t = await gh('git/trees', { method: 'POST', body: JSON.stringify({ base_tree: baseTree, tree }) });
      const parts = []; if (newOnes.length) parts.push(`add ${newOnes.length} photo(s)`); if (deleted.length) parts.push(`delete ${deleted.length} photo(s)`); parts.push('update gallery');
      const c = await gh('git/commits', { method: 'POST', body: JSON.stringify({ message: 'Editor: ' + parts.join(', '), tree: t.sha, parents: [head] }) });
      await gh('git/refs/heads/main', { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) });
      for (const id of pending.concat(deleted)) { await blobDel(id + ':full'); await blobDel(id + ':thumb'); }
      P = P2; G = G2; pending = []; deleted = []; localStorage.removeItem(DRAFT);
      if (curKey === 'bin') curKey = '1';
      render();
      log('✓ Published. The live site will update in about a minute.');
      clean('Published ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    } catch (err) { log('✗ ' + err.message); }
    $('#pubGo').disabled = false;
  };
})();
