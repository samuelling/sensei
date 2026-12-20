// Pictures for "look at": when a critique names an artist and works, find them in two
// museum open-access collections (Art Institute of Chicago, The Met) and show them.
// Only public-domain images with a picture are shown; anything else gets a search link.
// Results are cached in this browser for 30 days. Nothing here runs in offline mode.

const AIC = 'https://api.artic.edu/api/v1/artworks/search';
const MET = 'https://collectionapi.metmuseum.org/public/collection/v1.1/search';
const MET_OBJ = 'https://collectionapi.metmuseum.org/public/collection/v1/objects/';
const CACHE_KEY = 'freehands.refs.';
const DAY = 864e5;
const PARTICLES = new Set(['van', 'von', 'de', 'der', 'den', 'da', 'di', 'del', 'du', 'le', 'la', 'the', 'younger', 'elder', 'jr', 'sr', 'y', 'and']);
const DRAWN = /graphite|pencil|chalk|charcoal|crayon|pen|ink|etching|engraving|drypoint|lithograph|woodcut|silverpoint|metalpoint|conte|wash/i;

export const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim();
const tokens = s => norm(s).split(/\s+/).filter(Boolean);
const surname = artist => { const t = tokens(artist).filter(x => !PARTICLES.has(x)); return t[t.length - 1] || ''; };

// Does a museum's artist name belong to the artist the critique named?
export function sameArtist(named, found) {
  const s = surname(named);
  if (!s) return false;
  const f = new Set(tokens(found));
  if (!f.has(s)) return false;
  const given = tokens(named).filter(x => !PARTICLES.has(x) && x !== s);
  return given.every(g => f.has(g) || [...f].some(x => x.startsWith(g) || g.startsWith(x)));
}
// How much of a named work's title the found title covers, 0..1.
export function titleScore(named, found) {
  const a = tokens(named).filter(x => x.length > 2 && !PARTICLES.has(x));
  if (!a.length) return 0;
  const f = new Set(tokens(found));
  return a.filter(x => f.has(x)).length / a.length;
}

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url.split('/')[2] + ' ' + r.status);
  return r.json();
}

async function aic(q, n = 12) {
  const fields = 'id,title,artist_title,date_display,image_id,is_public_domain,medium_display';
  const d = await getJSON(`${AIC}?q=${encodeURIComponent(q)}&query[term][is_public_domain]=true&fields=${fields}&limit=${n}`);
  return (d.data || []).filter(x => x.is_public_domain && x.image_id).map(x => ({
    title: x.title, artist: x.artist_title || '', date: x.date_display || '', medium: x.medium_display || '',
    thumb: `https://www.artic.edu/iiif/2/${x.image_id}/full/400,/0/default.jpg`,
    full: `https://www.artic.edu/iiif/2/${x.image_id}/full/1686,/0/default.jpg`,
    link: `https://www.artic.edu/artworks/${x.id}`, source: 'Art Institute of Chicago',
  }));
}
async function met(q, n = 8) {
  const d = await getJSON(`${MET}?hasImages=true&q=${encodeURIComponent(q)}&limit=${n}`);
  const objs = await Promise.all((d.objectIDs || []).slice(0, n).map(id => getJSON(MET_OBJ + id).catch(() => null)));
  return objs.filter(o => o && o.isPublicDomain && o.primaryImageSmall).map(o => ({
    title: o.title, artist: o.artistDisplayName || '', date: o.objectDate || '', medium: o.medium || '',
    thumb: o.primaryImageSmall, full: o.primaryImage || o.primaryImageSmall,
    link: o.objectURL, source: 'The Met',
  }));
}

// The best museum match for one named work, or null.
async function findWork(artist, work) {
  const q = `${artist} ${work.title}`;
  for (const src of [aic, met]) {
    let rows = [];
    try { rows = await src(q); } catch { continue; }
    const best = rows.filter(r => sameArtist(artist, r.artist))
      .map(r => ({ r, s: titleScore(work.title, r.title) })).sort((a, b) => b.s - a.s)[0];
    // a short title must match whole; a longer one mostly ("Six's Bridge" is not "…a Bridge")
    const need = tokens(work.title).filter(x => x.length > 2 && !PARTICLES.has(x)).length <= 2 ? 1 : 0.6;
    if (best && best.s >= need) return { ...best.r, named: true };
  }
  return null;
}
// Other works by the artist, drawings and prints first.
async function byArtist(artist, n) {
  const out = [];
  for (const src of [aic, met]) {
    if (out.length >= n) break;
    let rows = [];
    try { rows = await src(artist, src === aic ? 30 : 10); } catch { continue; }
    rows = rows.filter(r => sameArtist(artist, r.artist));
    rows.sort((a, b) => DRAWN.test(b.medium) - DRAWN.test(a.medium));
    for (const r of rows) if (out.length < n && !out.some(o => o.full === r.full)) out.push(r);
  }
  return out;
}

// look: {artist, what, works?: [{title, year?}]} → {items: [...], searched: true}
export async function findRefs(look, max = 4) {
  const key = CACHE_KEY + norm(look.artist + '|' + (look.works || []).map(w => w.title).join('|')).slice(0, 180);
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && Date.now() - c.at < 30 * DAY) return c.items; } catch {}
  const named = (await Promise.all((look.works || []).slice(0, 3).map(w => findWork(look.artist, w)))).filter(Boolean);
  const items = [...named];
  if (items.length < max) for (const r of await byArtist(look.artist, max)) if (items.length < max && !items.some(o => o.full === r.full)) items.push(r);
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), items })); } catch {}
  return items;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const searchLinks = look => {
  const q = encodeURIComponent(look.artist + ((look.works || [])[0] ? ' ' + look.works[0].title : ''));
  return `<a href="https://www.google.com/search?tbm=isch&q=${q}" target="_blank" rel="noopener">Search images ↗</a> · <a href="https://www.metmuseum.org/art/collection/search?q=${encodeURIComponent(look.artist)}" target="_blank" rel="noopener">The Met ↗</a> · <a href="https://www.artic.edu/collection?q=${encodeURIComponent(look.artist)}" target="_blank" rel="noopener">Art Institute ↗</a>`;
};

// Fill every .refs[data-look] under root that hasn't been filled. online(): may we fetch?
export async function hydrateRefs(root, online) {
  for (const el of root.querySelectorAll('.refs[data-look]:not([data-done])')) {
    el.dataset.done = '1';
    let look; try { look = JSON.parse(el.dataset.look); } catch { continue; }
    const named = (look.works || []).map(w => `<i>${esc(w.title)}</i>${w.year ? ` (${esc(w.year)})` : ''}`).join(', ');
    if (named) el.insertAdjacentHTML('beforebegin', `<p class="small muted refs-named">Works named: ${named}</p>`);
    if (!online()) { el.innerHTML = `<p class="small muted">Pictures of these works load when you are online.</p>`; delete el.dataset.done; continue; }
    el.innerHTML = '<p class="small muted">Finding the works in museum collections…</p>';
    let items = [];
    try { items = await findRefs(look); } catch {}
    if (!items.length) { el.innerHTML = `<p class="small muted">No free-to-show images of this artist's work in the museum collections I search (often because it is still under copyright). ${searchLinks(look)}</p>`; continue; }
    el.innerHTML = `<div class="refs-strip">${items.map((r, i) => `<button class="ref-thumb" data-i="${i}" title="${esc(r.title)}"><img loading="lazy" src="${esc(r.thumb)}" alt="${esc(r.title)} by ${esc(r.artist)}"><span>${esc(r.title)}</span></button>`).join('')}</div>
      <p class="small muted refs-credit">${items.some(r => !r.named) && (look.works || []).length ? 'Works not found by name are filled with other drawings and prints by the artist. ' : ''}Public-domain images from ${[...new Set(items.map(r => r.source))].join(' and ')}. ${searchLinks(look)}</p>`;
    el.querySelectorAll('.ref-thumb').forEach(b => b.onclick = () => openViewer(items, +b.dataset.i, look.what));
  }
}

// A full-screen viewer: arrows or swipe to move, tap the picture to see it at full size, Esc or × to close.
export function openViewer(items, i, why = '') {
  document.querySelector('.ref-viewer')?.remove();
  const v = document.createElement('div');
  v.className = 'ref-viewer';
  v.innerHTML = `<div class="rv-pic"><img alt=""></div><div class="rv-cap"></div>
    <button class="rv-x" aria-label="Close">×</button><button class="rv-prev" aria-label="Previous">‹</button><button class="rv-next" aria-label="Next">›</button>`;
  document.body.append(v);
  const show = k => {
    i = (k + items.length) % items.length;
    const r = items[i];
    v.querySelector('img').src = r.full; v.querySelector('img').alt = r.title;
    v.querySelector('.rv-pic').classList.remove('zoom');
    v.querySelector('.rv-cap').innerHTML = `<b>${esc(r.title)}</b><br>${esc(r.artist)}${r.date ? ', ' + esc(r.date) : ''}${r.medium ? `<br><span class="muted">${esc(r.medium)}</span>` : ''}${why ? `<p class="rv-why">Look for: ${esc(why)}</p>` : ''}<a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(r.source)} ↗</a> <span class="muted">${i + 1} / ${items.length}</span>`;
  };
  const close = () => { v.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i - 1); };
  document.addEventListener('keydown', key);
  v.querySelector('.rv-x').onclick = close;
  v.querySelector('.rv-prev').onclick = () => show(i - 1);
  v.querySelector('.rv-next').onclick = () => show(i + 1);
  v.querySelector('.rv-pic').onclick = e => e.currentTarget.classList.toggle('zoom');
  v.onclick = e => { if (e.target === v) close(); };
  let x0 = null;
  v.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  v.addEventListener('touchend', e => { if (x0 == null || v.querySelector('.rv-pic').classList.contains('zoom')) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) show(i + (dx < 0 ? 1 : -1)); x0 = null; });
  if (items.length < 2) v.querySelectorAll('.rv-prev,.rv-next').forEach(b => b.hidden = true);
  show(i);
}
