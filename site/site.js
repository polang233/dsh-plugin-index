// Remember an explicit language choice so the English page stops sending Chinese, Japanese or Korean browsers on.
for (const link of document.querySelectorAll('[data-lang]')) {
  link.addEventListener('click', event => {
    try { localStorage.setItem('opm-lang', link.dataset.lang); } catch { /* Private mode. */ }
    if (event.metaKey || event.ctrlKey || event.shiftKey || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Let the pill slide and the page fade before navigating.
    event.preventDefault();
    link.closest('.languages')?.setAttribute('data-current', link.dataset.lang);
    document.body.classList.add('is-leaving');
    setTimeout(() => { location.href = link.href; }, 260);
  });
}

const copyButton = document.querySelector('[data-copy]');
const indexInput = document.querySelector('#index-url');
const copyStatus = document.querySelector('#copy-status');
const text = JSON.parse(document.querySelector('#site-messages').textContent);
let flashTimer;
const flash = error => {
  copyStatus.classList.toggle('is-error', error);
  copyStatus.classList.add('is-shown');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { copyStatus.classList.remove('is-shown'); copyButton.querySelector('span').textContent = text.copy; }, error ? 5000 : 2600);
};

if (copyButton && indexInput) {
  copyButton.hidden = false;
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(indexInput.value);
      copyButton.querySelector('span').textContent = text.copied;
      copyStatus.textContent = text.copySuccess; flash(false);
    } catch {
      copyButton.querySelector('span').textContent = text.copy;
      indexInput.focus();
      indexInput.select();
      indexInput.setSelectionRange(0, indexInput.value.length);
      copyStatus.textContent = text.copyFailure; flash(true);
    }
  };
  copyButton.addEventListener('click', copy);
  indexInput.addEventListener('click', () => { indexInput.select(); copy(); });
}

const controls = document.querySelector('[data-filters]');
const search = document.querySelector('#plugin-search');
const chips = [...document.querySelectorAll('[data-chip]')];
const count = document.querySelector('#result-count');
const empty = document.querySelector('#empty-results');
const reset = document.querySelector('[data-reset]');
const moreWrap = document.querySelector('[data-more-wrap]');
const moreButton = document.querySelector('[data-more]');
const progress = document.querySelector('[data-progress]');
const bar = document.querySelector('[data-bar]');
const list = document.querySelector('.plugin-list');
const sortChips = [...document.querySelectorAll('[data-sort]')];
const normalize = value => value.normalize('NFKC').toLocaleLowerCase().trim();
const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);
const numbers = new Intl.NumberFormat(document.documentElement.lang);
// Likes and stars live on dshopen.org's Worker, also for the GitHub Pages mirror. For a local `wrangler dev`, set
// localStorage['opm-api-origin'] to its origin (http://localhost:8787).
let apiOrigin;
try { apiOrigin = localStorage.getItem('opm-api-origin') || undefined; } catch { /* Private mode. */ }
const worker = url => apiOrigin ? new URL(new URL(url).pathname, apiOrigin).href : url;
// dshopen.org answers /api/ through EdgeOne's edge functions, which a used-up plan quota suspends with an HTML 429.
// Requests then go straight to the Cloudflare Worker, which mainland China often cannot reach, and reads end at the
// copy of the statistics each release publishes as a static file. A JSON answer, an error included, is the server's own.
const WORKER_ORIGIN = 'https://dshopen.polang.workers.dev';
const api = async (url, init) => {
  const target = new URL(worker(url));
  const candidates = [target.href];
  // During a confirmed quota suspension the generated read URLs already point at the Worker.
  const primary = 'https://dshopen.org';
  if (!apiOrigin && [primary, WORKER_ORIGIN].includes(target.origin) && target.pathname.startsWith('/api/')) {
    if (target.origin === primary) candidates.push(WORKER_ORIGIN + target.pathname + target.search);
    if (!init && target.pathname.endsWith('.json')) candidates.push(primary + target.pathname.slice(4));
  }
  let failure = new Error('unavailable');
  for (const candidate of candidates) {
    try {
      // Where workers.dev is blocked the request can hang instead of failing, so the Worker gets a few seconds.
      const signal = candidate.startsWith(WORKER_ORIGIN) ? AbortSignal.timeout?.(5000) : undefined;
      const response = await fetch(candidate, signal ? { ...init, signal } : init);
      if (response.ok || response.headers.get('content-type')?.includes('json')) return response;
      failure = new Error(String(response.status));
    } catch (error) { failure = error; }
  }
  throw failure;
};

// The page ships the first cards; later ones arrive in batches for "Show more", or all at once for search and sorting.
let rows = [...document.querySelectorAll('[data-plugin]')];
const total = Number(list?.dataset.total) || rows.length;
const chunkCount = Number(list?.dataset.chunks) || 0;
const present = new Set(rows.map(row => row.dataset.href));
let complete = !list?.dataset.rest;
let fetchedChunks = 0;
let chunkLoading;
let allLoading;
let category = '';
let sort = 'default';
let matches = rows;
let ordered = rows;
// Batches follow the columns on screen: with three columns the first view shows 24 cards and keeps 24 more ready;
// each "Show more" shows the ready batch and readies a larger one (24, 36, 48, …). Two columns use two thirds, one half.
let clicks = 0;
const columns = () => list ? getComputedStyle(list).gridTemplateColumns.split(' ').filter(Boolean).length : 1;
const unit = () => { const cols = columns(); return cols >= 3 ? 12 : cols === 2 ? 8 : 6; };
let limit = 2 * unit();
const readyAhead = () => limit + unit() * (clicks + 2);

// Masonry: each card spans as many 4px rows as its height needs, so short cards no longer leave gaps.
// The 4px rows only switch on here, so a page whose script is slow or missing shows ordinary rows, never a pile of overlapping cards.
const masonry = () => {
  if (!list) return;
  list.dataset.masonry = '';
  const unitHeight = parseFloat(getComputedStyle(list).gridAutoRows) || 4;
  const gap = rows.length ? parseFloat(getComputedStyle(rows[0]).paddingBottom) || 0 : 0;
  // Read every height first, then write, so the browser lays out once instead of once per card.
  const shown = rows.filter(row => !row.hidden);
  // offsetHeight ignores the hover lift and scale, so hovering never reflows the grid.
  const spans = shown.map(row => Math.ceil((row.firstElementChild.offsetHeight + gap) / unitHeight));
  shown.forEach((row, at) => { const value = `span ${spans[at]}`; if (row.style.gridRowEnd !== value) row.style.gridRowEnd = value; });
};
let resized;
if ('ResizeObserver' in window && list) {
  let queued = false;
  resized = new ResizeObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; masonry(); }); } });
}

const filtered = () => Boolean(category || search?.value.trim() || sort !== 'default');
// Show the first `limit` matches; the rest stay hidden until the reader asks for more.
function render() {
  matches.forEach((row, at) => { row.hidden = at >= limit; });
  const shown = Math.min(limit, matches.length);
  // Without filters, cards still on the server count as more to show.
  const narrowed = Boolean(category || search?.value.trim());
  const waiting = !complete && filtered();
  const available = complete || narrowed ? matches.length : total;
  count.textContent = fill(text.results, { count: available, total }) + (waiting ? ` · ${text.moreLoading}` : '');
  empty.hidden = matches.length > 0 || waiting;
  moreWrap.hidden = available <= shown;
  if (!moreWrap.hidden) {
    progress.textContent = fill(text.shown, { shown, count: available });
    bar.style.width = `${Math.round(shown / available * 100)}%`;
    if (!moreButton.disabled) moreButton.textContent = text.more;
  }
  list.dataset.ready = '';
  masonry();
}

const value = (row, key) => { const number = Number(row.dataset[key]); return Number.isFinite(number) && row.dataset[key] !== undefined ? number : -Infinity; };
// Use the same published daily orders as DSH, including random resources; likes come from the Worker.
function order() {
  const key = { recommended: 'sortRecommended', likes: 'sortLikes', stars: 'sortStars', starsWeek: 'sortStarsWeek', published: 'sortPublished', random: 'sortRandom' }[sort];
  ordered = [...rows].sort((a, b) => (key ? value(b, key) - value(a, key) : 0) || value(a, 'sortOrder') - value(b, 'sortOrder'));
  list.append(...ordered);
}

// keep: leave the reader's page count alone, after "Show more" or a background load.
function filter(keep = false) {
  const terms = normalize(search.value).split(/\s+/).filter(Boolean);
  const uncategorized = category === '__uncategorized__';
  const hit = new Set();
  for (const row of rows) {
    const haystack = normalize(row.dataset.search);
    const textOk = terms.every(term => haystack.includes(term));
    const categoryOk = !category || (uncategorized ? !row.dataset.category : row.dataset.category === category);
    if (textOk && categoryOk) hit.add(row);
    else row.hidden = true;
  }
  matches = ordered.filter(row => hit.has(row));
  if (!keep) { clicks = 0; limit = 2 * unit(); }
  render();
}

function addRows(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const added = [...template.content.querySelectorAll('[data-plugin]')].filter(row => !present.has(row.dataset.href));
  added.forEach(row => { row.hidden = true; present.add(row.dataset.href); });
  list.append(...added);
  added.forEach(setupRow);
  rows = [...rows, ...added];
  paintLikes();
  order();
}
const getJson = path => fetch(new URL(path, location.href)).then(response => response.ok ? response.json() : Promise.reject(new Error(String(response.status))));

// Fetch the next batch files until `wanted` cards are on the page.
function ensureRows(wanted) {
  if (complete || rows.length >= wanted || fetchedChunks >= chunkCount) return Promise.resolve();
  chunkLoading ??= (async () => {
    while (!complete && rows.length < wanted && fetchedChunks < chunkCount) {
      const next = Array.from({ length: Math.min(chunkCount - fetchedChunks, Math.ceil((wanted - rows.length) / 12)) }, (_, at) => fetchedChunks + at);
      const parts = await Promise.all(next.map(n => getJson(list.dataset.chunk.replace('{n}', n))));
      if (complete) break;
      parts.forEach(({ html }) => addRows(html));
      fetchedChunks += next.length;
      if (fetchedChunks >= chunkCount) complete = true;
    }
  })().finally(() => { chunkLoading = undefined; });
  return chunkLoading.then(() => ensureRows(wanted));
}
function loadAll() {
  if (complete) return Promise.resolve();
  allLoading ??= getJson(list.dataset.rest).then(({ html }) => {
    addRows(html);
    complete = true;
    filter(true);
  }).catch(error => { allLoading = undefined; throw error; });
  return allLoading;
}

async function showMore() {
  if (limit >= matches.length && (complete || filtered())) return;
  clicks++;
  limit += unit() * (clicks + 1);
  if (!complete && !filtered() && rows.length < limit) {
    moreButton.disabled = true;
    moreButton.textContent = text.moreLoading;
    try { await ensureRows(limit); } catch {
      clicks--;
      limit -= unit() * (clicks + 2);
      moreButton.disabled = false;
      moreButton.textContent = text.moreFailed;
      return;
    }
    moreButton.disabled = false;
    filter(true);
  } else render();
  // Ready the next, larger batch while the reader looks at this one.
  if (!filtered()) ensureRows(readyAhead()).then(() => filter(true)).catch(() => {});
}

// Searching, filtering or sorting needs the whole catalog; the visible cards update at once and again when it arrives.
const needAll = () => { if (!complete) loadAll().catch(() => render()); };

if (controls && search && chips.length && moreWrap) {
  controls.hidden = false;
  reset.hidden = false;
  search.addEventListener('input', () => { if (search.value.trim()) needAll(); filter(); });
  controls.addEventListener('submit', event => event.preventDefault());
  const select = value => {
    category = value;
    chips.forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.chip === value)));
    if (value) needAll();
    filter();
  };
  chips.forEach(chip => chip.addEventListener('click', () => select(chip.dataset.chip)));
  reset.addEventListener('click', () => {
    search.value = '';
    select('');
    search.focus();
  });
  // Each click reveals one more batch; the list never grows on its own.
  moreButton.addEventListener('click', showMore);
  const sortBy = id => {
    sort = id;
    sortChips.forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.sort === id)));
    if (id !== 'default') needAll();
    order();
    filter();
  };
  const settleSort = slider(sortChips[0]?.parentElement, sortChips, chip => chip.getAttribute('aria-pressed') === 'true');
  sortChips.forEach(chip => chip.addEventListener('click', () => { sortBy(chip.dataset.sort); settleSort(); }));
  select('');
  // An idle search box types plugin names into its placeholder, letter by letter, then erases them for the next one.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const idle = search.placeholder;
    const names = [...new Set(rows.slice(0, 24).map(row => row.querySelector('.plugin-link')?.textContent.trim()).filter(Boolean))].sort(() => Math.random() - .5);
    let at = 0, shown = 0, erasing = false, timer;
    const tick = () => {
      if (document.activeElement === search || search.value) { search.placeholder = idle; timer = setTimeout(tick, 1200); return; }
      const name = names[at % names.length];
      shown += erasing ? -1 : 1;
      search.placeholder = name.slice(0, shown) + '｜';
      let delay = erasing ? 45 : 110;
      if (!erasing && shown >= name.length) { erasing = true; delay = 1600; }
      else if (erasing && shown <= 0) { erasing = false; at++; delay = 500; }
      timer = setTimeout(tick, delay);
    };
    if (names.length) timer = setTimeout(tick, 1500);
    search.addEventListener('focus', () => { search.placeholder = idle; });
  }
  // The first view follows the columns, also after a resize that changes them.
  let lastColumns = columns();
  window.addEventListener('resize', () => {
    const now = columns();
    if (now === lastColumns) return;
    lastColumns = now;
    if (clicks === 0) { limit = 2 * unit(); render(); }
  }, { passive: true });
  ensureRows(readyAhead()).then(() => filter(true)).catch(() => {});
}

// Touch uses native scrolling. Mouse dragging and arrows move the same track.
const screenshotControls = document.querySelector('[data-screenshot-controls]');
if (screenshotControls) {
  const track = document.querySelector('#plugin-screenshot-track');
  const slides = Array.from(track.children);
  const previous = screenshotControls.querySelector('[data-screenshot-previous]');
  const next = screenshotControls.querySelector('[data-screenshot-next]');
  const range = document.querySelector('[data-screenshot-range]');
  const status = document.querySelector('[data-screenshot-status]');
  const position = slide => slide.offsetLeft - slides[0].offsetLeft;
  let drag;
  let suppressClick = false;
  function sync(announce = false) {
    if (drag?.active) return;
    const end = track.scrollWidth - track.clientWidth;
    const at = track.scrollLeft;
    const gutter = slides[0].offsetLeft;
    const visible = slides.filter(slide => slide.offsetLeft >= at + gutter - 2 &&
      slide.offsetLeft + slide.offsetWidth <= at + track.clientWidth - gutter + 2);
    if (visible.length) {
      const first = slides.indexOf(visible[0]) + 1;
      const last = slides.indexOf(visible.at(-1)) + 1;
      const label = first === last ? `${first} / ${slides.length}` : `${first}–${last} / ${slides.length}`;
      if (range.textContent !== label) {
        range.textContent = label;
        if (announce) status.textContent = first === last
          ? text.screenshotPosition.replace('{at}', first).replace('{total}', slides.length)
          : status.dataset.screenshotStatus.replace('{first}', first).replace('{last}', last).replace('{total}', slides.length);
      }
    }
    previous.setAttribute('aria-disabled', String(at <= 1));
    next.setAttribute('aria-disabled', String(at >= end - 1));
    screenshotControls.hidden = end <= 1;
    range.hidden = screenshotControls.hidden;
    track.classList.toggle('is-draggable', !screenshotControls.hidden);
  }
  function move(button, forward) {
    if (button.getAttribute('aria-disabled') === 'true') return;
    const at = track.scrollLeft;
    const offsets = slides.map(position);
    const destination = forward ? offsets.find(left => left > at + 1) : offsets.findLast(left => left < at - 1);
    track.scrollTo({ left: destination ?? (forward ? track.scrollWidth : 0) });
    sync(true);
  }
  previous.addEventListener('click', () => move(previous, false));
  next.addEventListener('click', () => move(next, true));
  track.addEventListener('keydown', event => {
    if (event.target !== track || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const button = event.key === 'ArrowLeft' ? previous : next;
    if (button.getAttribute('aria-disabled') === 'true') return;
    event.preventDefault();
    move(button, event.key === 'ArrowRight');
  });
  track.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0 || !track.classList.contains('is-draggable')) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // Capture on the original target so a press without a drag can still click the image.
    event.target.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: track.scrollLeft, active: false };
  });
  track.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const distance = event.clientX - drag.x;
    if (!drag.active) {
      if (Math.abs(distance) < 6 || Math.abs(distance) < Math.abs(event.clientY - drag.y)) return;
      drag.active = true;
      track.classList.add('is-dragging');
    }
    track.scrollLeft = drag.left - distance;
  });
  function finishDrag(event) {
    if (event.pointerId !== drag?.id) return;
    const wasDragging = drag.active;
    drag = undefined;
    if (!wasDragging) return;
    suppressClick = true;
    const at = track.scrollLeft;
    const end = track.scrollWidth - track.clientWidth;
    const offsets = slides.map(slide => Math.min(position(slide), end));
    const nearest = offsets.reduce((best, offset) => Math.abs(offset - at) < Math.abs(best - at) ? offset : best, 0);
    track.classList.remove('is-dragging');
    track.scrollTo({ left: nearest });
    sync(true);
  }
  track.addEventListener('pointerup', finishDrag);
  track.addEventListener('pointercancel', finishDrag);
  track.addEventListener('lostpointercapture', finishDrag);
  track.addEventListener('dragstart', event => { if (drag) event.preventDefault(); });
  track.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  if ('onscrollend' in track) track.addEventListener('scrollend', () => sync(true));
  else {
    let settled;
    track.addEventListener('scroll', () => {
      clearTimeout(settled);
      settled = setTimeout(() => sync(true), 120);
    }, { passive: true });
  }
  new ResizeObserver(() => sync()).observe(track);
  sync();
}

function backdropDismiss(dialog) {
  if ('closedBy' in dialog) return;
  let pressedOutside = false;
  const outside = event => {
    const rect = dialog.getBoundingClientRect();
    return event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top || event.clientY > rect.bottom);
  };
  dialog.addEventListener('pointerdown', event => { pressedOutside = outside(event); });
  dialog.addEventListener('click', event => { if (pressedOutside && outside(event)) dialog.close(); });
}

// Installation and plugin screenshots share the same viewer.
const viewer = document.querySelector('[data-viewer]');
if (viewer && viewer.showModal) {
  const full = viewer.querySelector('img');
  const open = img => { full.src = img.currentSrc || img.src; full.alt = img.alt; viewer.showModal(); };
  document.querySelectorAll('[data-zoom]').forEach(trigger => trigger.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    open(trigger.querySelector('img'));
  }));
  // A click anywhere on a step card opens its screenshot too.
  document.querySelectorAll('[data-zoom-card]').forEach(card => card.addEventListener('click', () => open(card.querySelector('img'))));
  backdropDismiss(viewer);
}

// Today's index loads; the line keeps its height while loading and stays blank if the stats are unavailable.
const usage = document.querySelector('[data-usage]');
if (usage) {
  api(text.statsUrl).then(response => response.ok ? response.json() : Promise.reject()).then(({ today }) => {
    if (!Number.isSafeInteger(today?.reads) || today.reads < 1) return;
    const parts = text.usage.split(/(\{\w+\})/).map(part => {
      const key = part.match(/^\{(\w+)\}$/)?.[1];
      if (!key) return document.createTextNode(part);
      const strong = document.createElement('strong');
      strong.textContent = numbers.format(today[key]);
      return strong;
    });
    usage.querySelector('[data-usage-text]').replaceChildren(...parts);
    usage.classList.add('is-loaded');
  }).catch(() => {});
}

// Floating header: tucks away while scrolling down, returns on any upward scroll or near the top.
const header = document.querySelector('[data-header]');
if (header) {
  let last = window.scrollY, ticking = false;
  const update = () => {
    const y = window.scrollY;
    // Folding the brand shortens the header, which moves the page; the gap between the two thresholds keeps that move
    // from folding and unfolding it again at certain heights.
    if (y > 48) header.classList.add('is-scrolled');
    else if (y < 4) header.classList.remove('is-scrolled');
    if (y > last + 4 && y > 140) header.classList.add('is-hidden');
    else if (y < last - 4 || y <= 140) header.classList.remove('is-hidden');
    last = y; ticking = false;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));
}

// Sections ease in as they enter the viewport.
const revealed = document.querySelectorAll('[data-reveal]');
if ('IntersectionObserver' in window) {
  const seen = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('is-visible'); seen.unobserve(entry.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  revealed.forEach(node => seen.observe(node));
} else revealed.forEach(node => node.classList.add('is-visible'));

// A card unfolds its details in place: the panel grows, the ResizeObserver above re-spans the row, and the cards below move down.
const setOpen = (row, open) => {
  row.classList.toggle('is-open', open);
  row.firstElementChild.setAttribute('aria-expanded', String(open));
  const panel = row.querySelector('[data-more-panel]');
  if (panel) panel.inert = !open;
};

// Copy the plugin name, then hand off to DSH. It only registers dsh://open, so the user pastes the name into Discover search.
function setupGet(button) {
  button.hidden = false;
  const label = button.querySelector('span');
  const idle = label.textContent;
  let resetTimer;
  button.addEventListener('click', async () => {
    clearTimeout(resetTimer);
    // Hold the idle width so status text never shrinks the button or wraps it onto its own line.
    if (!button.style.minWidth) button.style.minWidth = `${button.offsetWidth}px`;
    let copied = true;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(button.dataset.get);
    } catch {
      copied = false;
      // Select the name so a manual copy is one keystroke away.
      const name = button.closest('[data-plugin], [data-get-scope]')?.querySelector('.get-name');
      if (name) getSelection()?.selectAllChildren(name);
    }
    button.classList.toggle('is-done', copied);
    button.classList.toggle('is-error', !copied);
    label.textContent = copied ? text.nameCopied : text.getFailure;
    const reset = delay => { resetTimer = setTimeout(() => { button.classList.remove('is-done', 'is-error', 'is-missed'); label.textContent = idle; }, delay); };
    if (!copied) return reset(5000);
    // The page cannot see whether DSH launched; losing focus soon after the hand-off is the signal. A declined prompt or a missing app keeps focus here.
    let settled = false;
    const opened = () => {
      if (settled) return;
      settled = true; clearTimeout(resetTimer);
      label.textContent = text.dshOpened;
      reset(4000);
    };
    window.addEventListener('blur', opened, { once: true });
    document.addEventListener('visibilitychange', opened, { once: true });
    location.href = 'dsh://open';
    resetTimer = setTimeout(() => {
      window.removeEventListener('blur', opened);
      document.removeEventListener('visibilitychange', opened);
      if (settled) return;
      settled = true;
      button.classList.replace('is-done', 'is-missed');
      label.textContent = text.dshMissed;
      reset(5000);
    }, 3000);
  });
}

// Likes: counts from the Worker, one like per plugin per day here (the Worker also counts each person once a day).
const LIKED_KEY = 'opm-liked';
const today = () => new Date().toISOString().slice(0, 10);
const likes = { counts: {}, liked: new Set() };
try {
  const saved = JSON.parse(localStorage.getItem(LIKED_KEY));
  if (saved?.day === today() && Array.isArray(saved.names)) likes.liked = new Set(saved.names);
} catch { /* Private mode or nothing saved. */ }
function paintLike(button) {
  const name = button.dataset.like;
  const value = likes.counts[name] ?? 0;
  const liked = likes.liked.has(name);
  button.hidden = false;
  button.classList.toggle('is-liked', liked);
  button.setAttribute('aria-pressed', String(liked));
  button.title = button.dataset.note ?? (liked ? text.liked : text.likeTitle);
  button.querySelector('[data-like-count]').textContent = value ? numbers.format(value) : '';
  const row = button.closest('[data-plugin]');
  if (row) row.dataset.sortLikes = value;
}
function paintLikes(name) {
  document.querySelectorAll('[data-like]').forEach(button => {
    if (!name || button.dataset.like === name) paintLike(button);
  });
  const total = document.querySelector('[data-owner-likes]');
  if (total && likes.loaded) {
    const sum = [...document.querySelectorAll('[data-work]')].reduce((count, card) => count + (likes.counts[card.dataset.work] ?? 0), 0);
    total.textContent = numbers.format(sum);
    total.parentElement.hidden = false;
  }
}
function setupLike(button) {
  paintLike(button);
  button.addEventListener('click', async event => {
    event.stopPropagation();
    const name = button.dataset.like;
    if (likes.liked.has(name) || button.dataset.busy) return;
    button.dataset.busy = '1';
    delete button.dataset.note;
    // Answer at once; the server's count replaces the guess.
    likes.liked.add(name);
    likes.counts[name] = (likes.counts[name] ?? 0) + 1;
    button.classList.remove('is-pop'); void button.offsetWidth; button.classList.add('is-pop');
    paintLikes(name);
    try {
      const response = await api(text.likeApi, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, source: 'like' }) });
      const answer = await response.json().catch(() => ({}));
      if (response.status === 429) throw Object.assign(new Error('limit'), { note: text.likeLimit });
      if (!response.ok || !Number.isSafeInteger(answer.likes)) throw new Error(String(response.status));
      likes.counts[name] = answer.likes;
      try { localStorage.setItem(LIKED_KEY, JSON.stringify({ day: today(), names: [...likes.liked] })); } catch { /* Private mode. */ }
    } catch (error) {
      likes.liked.delete(name);
      likes.counts[name] = Math.max(0, (likes.counts[name] ?? 1) - 1);
      button.dataset.note = error.note ?? text.likeFailed;
    }
    delete button.dataset.busy;
    paintLikes(name);
  });
}
const likesFeed = document.querySelector('[data-like]') ? api(text.likesUrl).then(response => response.ok ? response.json() : Promise.reject()) : undefined;
if (document.querySelector('[data-like]')) {
  likesFeed.then(data => {
    likes.loaded = !!data?.likes && typeof data.likes === 'object';
    if (likes.loaded) likes.counts = { ...data.likes, ...Object.fromEntries(Object.entries(likes.counts).filter(([name]) => likes.liked.has(name))) };
    paintLikes();
    if (sort === 'likes' && list) { order(); filter(true); }
  }).catch(() => {});
}

// Anywhere on a card unfolds its details, except links, buttons, the open panel and selected text; the corner link and the
// title open the plugin's page. Keyboard users reach the card itself with Tab and unfold it with Enter or Space.
function setupRow(row) {
  resized?.observe(row.firstElementChild);
  row.querySelectorAll('[data-get]').forEach(setupGet);
  row.querySelectorAll('[data-like]').forEach(setupLike);
  const card = row.firstElementChild;
  card.tabIndex = 0;
  card.setAttribute('aria-controls', row.querySelector('[data-more-panel]')?.id ?? '');
  setOpen(row, false);
  card.addEventListener('click', event => {
    if (event.target.closest('a, button, .plugin-more-inner') || String(getSelection()).trim()) return;
    setOpen(row, !row.classList.contains('is-open'));
  });
  card.addEventListener('keydown', event => {
    if (event.target !== card || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    setOpen(row, !row.classList.contains('is-open'));
  });
}
if (list) {
  list.dataset.expandable = '';
  rows.forEach(setupRow);
}
// Plugin pages carry the same like and copy buttons outside any card.
document.querySelectorAll('[data-get-scope] [data-get]').forEach(setupGet);
document.querySelectorAll('[data-get-scope] [data-like], [data-work] [data-like]').forEach(setupLike);

// A pill that slides under the hovered option and settles back on the chosen one, like the language switcher.
function slider(group, items, chosen) {
  if (!group || !items.length) return () => {};
  group.classList.add('has-slider');
  const pill = Object.assign(document.createElement('span'), { className: 'slider' });
  pill.setAttribute('aria-hidden', 'true');
  group.prepend(pill);
  const place = item => {
    if (!item) return;
    pill.style.width = `${item.offsetWidth}px`;
    pill.style.height = `${item.offsetHeight}px`;
    pill.style.transform = `translate(${item.offsetLeft}px, ${item.offsetTop}px)`;
  };
  const settle = () => place(items.find(chosen) ?? items[0]);
  items.forEach(item => item.addEventListener('pointerenter', () => place(item)));
  group.addEventListener('pointerleave', settle);
  window.addEventListener('resize', settle, { passive: true });
  document.fonts?.ready.then(settle);
  settle();
  // The first placement happens without the slide, so the pill does not fly in on load.
  requestAnimationFrame(() => group.classList.add('is-sliding'));
  return settle;
}

// Tabs: the two ways to set up (index or plugin) and the two screenshots in the showcase share one space each.
function tabs(buttons, show, { auto } = {}) {
  if (!buttons.length) return;
  buttons[0].parentElement.hidden = false;
  const settle = slider(buttons[0].parentElement, buttons, button => button.getAttribute('aria-selected') === 'true');
  let timer;
  const pick = (button, focus) => {
    buttons.forEach(other => { other.setAttribute('aria-selected', String(other === button)); other.tabIndex = other === button ? 0 : -1; });
    show(button);
    settle();
    if (focus) button.focus();
  };
  buttons.forEach((button, at) => {
    button.addEventListener('click', () => { clearInterval(timer); pick(button); });
    button.addEventListener('keydown', event => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      clearInterval(timer);
      pick(buttons[(at + step + buttons.length) % buttons.length], true);
    });
  });
  // The showcase alternates by itself while on screen, until the reader picks a tab or hovers it.
  if (auto && !matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    const frame = auto;
    let paused = false;
    frame.addEventListener('pointerenter', () => { paused = true; });
    frame.addEventListener('pointerleave', () => { paused = false; });
    new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) timer = setInterval(() => {
        if (paused) return;
        const at = buttons.findIndex(button => button.getAttribute('aria-selected') === 'true');
        pick(buttons[(at + 1) % buttons.length]);
      }, 5000);
    }, { threshold: .5 }).observe(frame);
  }
}
const panels = document.querySelector('.method-panels');
if (panels) {
  panels.dataset.tabbed = '';
  tabs([...document.querySelectorAll('[data-method-tab]')], button => {
    panels.querySelectorAll('[data-method]').forEach(panel => panel.classList.toggle('is-active', panel.dataset.method === button.dataset.methodTab));
  });
  panels.querySelector('[data-method="index"]').classList.add('is-active');
}
const shots = document.querySelector('[data-shots]');
if (shots) tabs([...shots.querySelectorAll('[data-shot-tab]')], button => { shots.dataset.showing = button.dataset.shotTab; }, { auto: shots });

for (const avatar of document.querySelectorAll('.owner-avatar img')) {
  avatar.addEventListener('error', () => avatar.remove());
  if (avatar.complete && !avatar.naturalWidth) avatar.remove();
}

for (const picker of document.querySelectorAll('[data-work-badge]')) {
  const container = picker.closest('.work-badge');
  const update = () => {
    container.querySelector('img').src = picker.selectedOptions[0].dataset.image;
    container.querySelector('code').textContent = picker.value;
    container.querySelector('button').dataset.copyText = picker.value;
  };
  picker.hidden = false;
  picker.addEventListener('change', update);
  window.addEventListener('pageshow', update);
}

const badgeType = document.querySelector('[data-badge-type]');
if (badgeType) {
  const preview = document.querySelector('.badge-preview img');
  const snippet = document.querySelector('[data-badge-code]');
  const original = snippet.title;
  const initial = preview.getAttribute('src');
  const install = document.querySelector('[data-include-install]');
  const style = document.querySelector('[data-badge-style]');
  const updateBadge = () => {
    const image = badgeType.selectedOptions[0].dataset.image + (style.value ? '&style=' + style.value : '');
    preview.height = style.value === 'for-the-badge' ? 28 : 20;
    const markdown = original.replace(initial, image) + (install.checked ? '\n\n' + install.dataset.includeInstall : '');
    preview.src = image;
    snippet.title = markdown;
    snippet.querySelector('code').textContent = markdown;
    snippet.querySelector('button').dataset.copyText = markdown;
    snippet.querySelector('button span').textContent = copyLabel;
  };
  const copyLabel = snippet.querySelector('button span').textContent;
  badgeType.addEventListener('change', updateBadge);
  style.addEventListener('change', updateBadge);
  install.addEventListener('change', updateBadge);
  window.addEventListener('pageshow', updateBadge);
  badgeType.parentElement.hidden = false;

  const create = document.querySelector('[data-card]');
  const dialog = document.querySelector('.share-card');
  const error = document.querySelector('[data-card-error]');
  const download = dialog.querySelector('a');
  const image = dialog.querySelector('img');
  const copyImage = dialog.querySelector('[data-copy-card]');
  const copyIdle = copyImage.textContent;
  const failed = dialog.querySelector('[role="alert"]');
  let png;
  backdropDismiss(dialog);
  copyImage.hidden = !(navigator.clipboard?.write && window.ClipboardItem);
  copyImage.addEventListener('click', async () => {
    failed.hidden = true;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      copyImage.textContent = text.copiedShort;
    } catch {
      failed.hidden = false;
    }
  });
  dialog.addEventListener('close', () => {
    png = null;
    URL.revokeObjectURL(download.href);
    download.removeAttribute('href');
    image.removeAttribute('src');
  });
  create.addEventListener('click', async () => {
    error.hidden = true;
    create.disabled = true;
    try {
      const card = JSON.parse(create.dataset.card);
      const [{ createCard }, feed] = await Promise.all([
        import('./author-card.js'),
        Promise.race([likesFeed?.catch(() => null), new Promise(resolve => setTimeout(resolve, 2500))])
      ]);
      const stars = document.querySelector('.detail-card [data-stars]')?.dataset.stars;
      const count = likes.counts[card.name] ?? (feed?.likes ? 0 : undefined);
      png = await createCard({
        ...card,
        title: document.querySelector('.detail-head h1').textContent,
        description: document.querySelector('.detail-lead').textContent,
        stars: stars && numbers.format(Number(stars)),
        likes: Number.isSafeInteger(count) ? numbers.format(count) : undefined
      });
      failed.hidden = true;
      copyImage.textContent = copyIdle;
      image.src = download.href = URL.createObjectURL(png);
      dialog.showModal();
    } catch {
      error.hidden = false;
    } finally {
      create.disabled = false;
    }
  });
}

// Small copy buttons: the plugin install command and README badges.
for (const button of document.querySelectorAll('[data-copy-text]')) {
  button.hidden = false;
  const label = button.querySelector('span');
  const idle = label.textContent;
  let timer;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(button.dataset.copyText);
      label.textContent = text.copiedShort;
    } catch {
      const code = button.parentElement.querySelector('code');
      if (code) getSelection()?.selectAllChildren(code);
    }
    timer = setTimeout(() => { label.textContent = idle; }, 2000);
  });
}

// The project's live star count, for the GitHub link's hover and the footer.
const starSlots = document.querySelectorAll('[data-gh-stars]');
if (starSlots.length) {
  api(text.starsApi).then(response => response.ok ? response.json() : Promise.reject()).catch(async () => {
    const history = await getJson(text.starsHistory ?? 'https://dshopen.org/stars.json');
    return { stars: history.history?.at(-1)?.[1] };
  }).then(({ stars }) => {
    if (!Number.isSafeInteger(stars)) return;
    starSlots.forEach(slot => { slot.textContent = numbers.format(stars); slot.closest('a')?.classList.add('has-stars'); });
  }).catch(() => {});
}

// Coming back from the page cache should never leave the page faded out.
window.addEventListener('pageshow', () => document.body.classList.remove('is-leaving'));

// Usage stats page: tiles, the trend lines (loads, catalog size and stars) and the country and region shares.
const statsRoot = document.querySelector('[data-stats]');
if (statsRoot) {
  const words = JSON.parse(document.querySelector('#stats-messages').textContent);
  const number = new Intl.NumberFormat(words.locale);
  const percent = new Intl.NumberFormat(words.locale, { style: 'percent', maximumFractionDigits: 1 });
  const shortDay = new Intl.DateTimeFormat(words.locale, { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
  const longDay = new Intl.DateTimeFormat(words.locale, { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
  let regionNames;
  try { regionNames = new Intl.DisplayNames([words.locale], { type: 'region' }); } catch { /* Older browsers show the code. */ }
  const regionName = code => code === 'XX' ? words.unknownRegion : words.regionNames[code] ?? regionNames?.of(code) ?? code;
  // UN M49 geographic regions by ISO 3166 code; anything else (XX, AQ) counts as unknown.
  const M49 = {
    Asia: 'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE',
    Americas: 'AI AG AR AW BS BB BZ BM BO BQ BV BR CA KY CL CO CR CU CW DM DO EC SV FK GF GL GD GP GT GY HT HN JM MQ MX MS NI PA PY PE PR BL KN LC MF PM VC SX GS SR TT TC US UM UY VE VG VI',
    Europe: 'AX AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG VA HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB',
    Oceania: 'AS AU CX CC CK FJ PF GU HM KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF',
    Africa: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW IO TF'
  };
  const continentOf = Object.fromEntries(Object.entries(M49).flatMap(([region, codes]) => codes.split(' ').map(code => [code, region])));
  // Fixed colour per region, so a region keeps its colour whatever its rank.
  const REGION_ORDER = ['Asia', 'Americas', 'Europe', 'Oceania', 'Africa', 'Unknown'];
  const status = statsRoot.querySelector('[data-stats-status]');
  const svg = (tag, attributes) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Numbers roll up to their value once, in under a second.
  const tile = (id, value, note) => {
    const node = statsRoot.querySelector(`[data-tile="${id}"] [data-value]`);
    if (!node) return;
    const sub = node.parentElement.querySelector('[data-sub]');
    if (sub && note) sub.textContent = note;
    if (!Number.isSafeInteger(value)) { node.textContent = '–'; return; }
    if (still || value < 10) { node.textContent = number.format(value); return; }
    const start = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - start) / 900);
      node.textContent = number.format(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  // Every UTC day from the first recorded one to today (at most 30), with zeros for days without reads.
  const daysOf = daily => {
    const today = new Date().toISOString().slice(0, 10);
    const known = new Map(daily.map(row => [row.day, row]));
    const first = daily[0]?.day ?? today;
    const days = [];
    for (let at = Date.parse(`${today}T00:00:00Z`); days.length < 30; at -= 86_400_000) {
      const day = new Date(at).toISOString().slice(0, 10);
      if (day < first) break;
      days.unshift({ day, reads: known.get(day)?.reads ?? 0, today: day === today });
    }
    return days;
  };
  // Gridlines every 1, 2, 2.5 or 5 times a power of ten, about five of them, ending just above the tallest bar.
  const niceScale = max => {
    if (max <= 0) return { step: 1, ticks: 4 };
    const rough = max / 5;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = Math.max(1, [1, 2, 2.5, 5, 10].find(f => f * power >= rough) * power);
    return { step, ticks: Math.max(1, Math.ceil(max / step)) };
  };
  // Keep whole-number catalog changes visible, with a little room around the observed range.
  const seriesScale = (id, values) => {
    const max = Math.max(...values);
    if (id !== 'plugins') {
      const { step, ticks } = niceScale(max);
      return { min: 0, max: step * ticks, step, ticks };
    }
    const min = Math.min(...values);
    const margin = Math.max(1, Math.ceil((max - min) * .2));
    let lower = Math.max(0, min - margin);
    const upper = Math.max(max + margin, lower + 4);
    const { step } = niceScale(upper - lower);
    lower = Math.max(0, Math.floor(lower / step) * step);
    const ticks = Math.ceil((upper - lower) / step);
    return { min: lower, max: lower + step * ticks, step, ticks };
  };

  // Trends: loads, catalog size and GitHub stars over the same days, each switched on or off from its chip.
  // One line is drawn against its own axis; with several, each is scaled to its own range so their shapes compare,
  // and the axis keeps the first one's numbers.
  const chartBox = statsRoot.querySelector('[data-daily]');
  const tooltip = Object.assign(document.createElement('div'), { className: 'chart-tooltip', hidden: true });
  chartBox.append(tooltip);
  let days = [];
  let starHistory;
  const SERIES = ['reads', 'plugins', 'stars'];
  const active = new Set(['reads']);
  // The latest recorded value on or before a day, from [day, value] pairs in date order.
  const stepValue = (pairs, day) => { let value = 0; for (const [at, count] of pairs ?? []) { if (at > day) break; value = count; } return value; };
  const valueOf = (day, id) => id === 'plugins' ? stepValue(words.catalogDaily, day.day) : id === 'stars' ? (starHistory ? stepValue(starHistory, day.day) : null) : day[id];
  const drawDaily = () => {
    chartBox.querySelector('svg')?.remove();
    if (!days.length) return;
    const shown = SERIES.filter(id => active.has(id) && days.some(day => valueOf(day, id) !== null));
    const width = Math.max(280, chartBox.clientWidth);
    // Beside the regions panel the chart fills the height the row gives it.
    const height = Math.max(width < 520 ? 220 : 260, Math.min(340, chartBox.clientHeight));
    const pad = { top: 14, right: 10, bottom: 28, left: 52 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const slot = days.length > 1 ? plotW / (days.length - 1) : plotW;
    const x = at => pad.left + (days.length > 1 ? slot * at : plotW / 2);
    const scales = Object.fromEntries(shown.map(id => [id, seriesScale(id, days.map(day => valueOf(day, id) ?? 0))]));
    const y = (id, value) => pad.top + plotH - (value - scales[id].min) / (scales[id].max - scales[id].min) * plotH;
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': shown.map(id => `${words.series[id]}: ${days.map(day => `${day.day} ${valueOf(day, id)}`).join(', ')}`).join('; ') });
    const axisId = shown[0];
    if (axisId) {
      const { min, step, ticks } = scales[axisId];
      for (let tick = 0; tick <= ticks; tick++) {
        const value = min + step * tick;
        root.append(svg('line', { x1: pad.left, x2: width - pad.right, y1: y(axisId, value), y2: y(axisId, value), class: tick ? 'grid' : 'baseline' }));
        const label = svg('text', { x: pad.left - 8, y: y(axisId, value) + 4, 'text-anchor': 'end', class: `axis series-${axisId}` });
        label.textContent = number.format(Math.round(value));
        root.append(label);
      }
    }
    const every = Math.max(1, Math.ceil(days.length / 6));
    days.forEach((day, at) => {
      if (at % every !== (days.length - 1) % every) return;
      const label = svg('text', { x: x(at), y: height - 8, 'text-anchor': 'middle', class: 'axis' });
      label.textContent = shortDay.format(new Date(`${day.day}T00:00:00Z`));
      root.append(label);
    });
    for (const id of shown) {
      const points = days.map((day, at) => [x(at), y(id, valueOf(day, id) ?? 0)]);
      const line = points.map(([px, py], at) => `${at ? 'L' : 'M'}${px},${py}`).join('');
      if (shown.length === 1) root.append(svg('path', { d: `${line}L${points.at(-1)[0]},${pad.top + plotH}L${points[0][0]},${pad.top + plotH}Z`, class: `series-area series-${id}` }));
      root.append(svg('path', { d: line, class: 'series-line-underlay', pathLength: 1 }));
      root.append(svg('path', { d: line, class: `series-line series-${id}`, pathLength: 1 }));
      points.forEach(([px, py], at) => root.append(svg('circle', { cx: px, cy: py, r: days[at].today ? 4.5 : 3, class: `series-point series-${id}${days[at].today ? ' is-today' : ''}` })));
    }
    // One hover column per day shows every visible value.
    const cursor = svg('line', { y1: pad.top, y2: pad.top + plotH, class: 'cursor', visibility: 'hidden' });
    root.append(cursor);
    days.forEach((day, at) => {
      const hit = svg('rect', { x: x(at) - slot / 2, y: pad.top, width: Math.max(slot, 8), height: plotH, class: 'hit', tabindex: 0, 'aria-label': `${day.day}: ${shown.map(id => `${words.series[id]} ${number.format(valueOf(day, id) ?? 0)}`).join(', ')}` });
      const show = () => {
        cursor.setAttribute('x1', x(at)); cursor.setAttribute('x2', x(at)); cursor.setAttribute('visibility', 'visible');
        tooltip.innerHTML = '';
        const title = document.createElement('strong');
        title.textContent = longDay.format(new Date(`${day.day}T00:00:00Z`)) + (day.today ? ' · UTC' : '');
        tooltip.append(title);
        for (const id of shown) {
          const row = document.createElement('span');
          row.className = `series-${id}`;
          row.textContent = `${words.series[id]} ${number.format(valueOf(day, id) ?? 0)}`;
          tooltip.append(row);
        }
        tooltip.hidden = false;
        tooltip.style.left = `${Math.min(Math.max(x(at) - tooltip.offsetWidth / 2, 0), width - tooltip.offsetWidth)}px`;
        tooltip.style.top = `${pad.top}px`;
      };
      const hide = () => { cursor.setAttribute('visibility', 'hidden'); tooltip.hidden = true; };
      hit.addEventListener('pointerenter', show);
      hit.addEventListener('focus', show);
      hit.addEventListener('pointerleave', hide);
      hit.addEventListener('blur', hide);
      root.append(hit);
    });
    chartBox.prepend(root);
    // Lines draw in on the first draw and on a switch, not on every resize.
    setTimeout(() => chartBox.classList.add('is-drawn'), 1200);
  };
  const toggles = [...statsRoot.querySelectorAll('[data-series]')];
  toggles.forEach(button => button.addEventListener('click', () => {
    const id = button.dataset.series;
    // The last visible line stays on, so the chart is never empty.
    if (active.has(id) && active.size === 1) return;
    if (active.has(id)) active.delete(id); else active.add(id);
    button.setAttribute('aria-pressed', String(active.has(id)));
    chartBox.classList.remove('is-drawn');
    drawDaily();
  }));
  // stars.json is written by each full build from GitHub's stargazer dates.
  fetch(new URL(words.starsHistory, location.href)).then(response => response.ok ? response.json() : Promise.reject()).then(data => {
    if (Array.isArray(data?.history)) { starHistory = data.history.filter(pair => Array.isArray(pair) && Number.isSafeInteger(pair[1])); if (active.has('stars')) drawDaily(); }
    else statsRoot.querySelector('[data-series="stars"]')?.setAttribute('hidden', '');
  }).catch(() => statsRoot.querySelector('[data-series="stars"]')?.setAttribute('hidden', ''));
  if ('ResizeObserver' in window) {
    let lastWidth = 0;
    // Width, and height beside the regions panel (whose data arrives later); a stacked chart's own height stays put.
    let lastHeight = 0;
    new ResizeObserver(() => {
      if (chartBox.clientWidth === lastWidth && Math.abs(chartBox.clientHeight - lastHeight) < 2) return;
      lastWidth = chartBox.clientWidth; lastHeight = chartBox.clientHeight;
      drawDaily();
    }).observe(chartBox);
  }

  // A donut of the UN regions: one slice per region with loads, a 2px gap between slices and the total in the middle.
  const drawRegions = (rows, total) => {
    const sums = new Map();
    for (const row of rows) { const region = continentOf[row.country] ?? 'Unknown'; sums.set(region, (sums.get(region) ?? 0) + row.reads); }
    const slices = REGION_ORDER.filter(region => sums.get(region)).map(region => ({ region, value: sums.get(region) }));
    const size = 220, center = size / 2, outer = 104, inner = 66;
    const root = svg('svg', { viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': slices.map(slice => `${words.regions[slice.region]} ${percent.format(slice.value / total)}`).join(', ') });
    let angle = -Math.PI / 2;
    const point = (radius, at) => `${center + radius * Math.cos(at)},${center + radius * Math.sin(at)}`;
    for (const slice of slices) {
      const sweep = slice.value / total * Math.PI * 2;
      const end = angle + sweep;
      const large = sweep > Math.PI ? 1 : 0;
      // A lone region is a full ring, which one arc cannot draw.
      const d = slices.length === 1
        ? `M${center - outer},${center}a${outer},${outer} 0 1,0 ${outer * 2},0a${outer},${outer} 0 1,0 ${-outer * 2},0M${center - inner},${center}a${inner},${inner} 0 1,1 ${inner * 2},0a${inner},${inner} 0 1,1 ${-inner * 2},0Z`
        : `M${point(outer, angle)}A${outer},${outer} 0 ${large},1 ${point(outer, end)}L${point(inner, end)}A${inner},${inner} 0 ${large},0 ${point(inner, angle)}Z`;
      const path = svg('path', { d, class: 'slice', 'data-region': slice.region, 'fill-rule': 'evenodd' });
      const title = svg('title', {});
      title.textContent = `${words.regions[slice.region]}: ${number.format(slice.value)} · ${percent.format(slice.value / total)}`;
      path.append(title);
      root.append(path);
      angle = end;
    }
    const value = svg('text', { x: center, y: center + 2, 'text-anchor': 'middle', class: 'donut-value' });
    value.textContent = number.format(total);
    const label = svg('text', { x: center, y: center + 22, 'text-anchor': 'middle', class: 'donut-label' });
    label.textContent = words.metricReads;
    root.append(value, label);
    statsRoot.querySelector('[data-regions]').replaceChildren(root);
    statsRoot.querySelector('[data-region-legend]').replaceChildren(...slices.map(slice => {
      const item = document.createElement('li');
      item.dataset.region = slice.region;
      item.innerHTML = '<span class="swatch" aria-hidden="true"></span><span class="legend-name"></span><strong></strong>';
      item.querySelector('.legend-name').textContent = words.regions[slice.region];
      item.querySelector('strong').textContent = percent.format(slice.value / total);
      return item;
    }));
  };

  const drawCountries = countries => {
    const list = statsRoot.querySelector('[data-countries]');
    // D1 also returns partial reader counts and may sort by them. Rank all sources by loads.
    const rows = (countries?.last30Days ?? []).filter(row => Number.isSafeInteger(row.reads) && row.reads > 0)
      .sort((a, b) => b.reads - a.reads);
    const total = rows.reduce((sum, row) => sum + row.reads, 0);
    statsRoot.querySelector('[data-countries-empty]').hidden = total > 0;
    statsRoot.querySelector('[data-geo]').hidden = !total;
    if (!total) return;
    drawRegions(rows, total);
    const note = statsRoot.querySelector('[data-countries-note]');
    note.textContent = countries.source === 'cloudflare' ? words.countriesNoteLoads : words.countriesNote;
    // The eight largest by name, the rest folded into one row so the bars stay comparable.
    const shown = rows.slice(0, 8);
    const rest = rows.slice(8);
    if (rest.length) shown.push({ country: '', reads: rest.reduce((sum, row) => sum + row.reads, 0), label: words.otherRegions.replace('{count}', rest.length) });
    const largest = Math.max(...shown.map(row => row.reads));
    list.replaceChildren(...shown.map(row => {
      const item = document.createElement('li');
      item.className = row.country ? '' : 'is-other';
      const share = row.reads / total;
      item.innerHTML = '<span class="country-name"></span><span class="country-track"><span class="country-fill"></span></span><span class="country-value"><strong></strong><small></small></span>';
      item.querySelector('.country-name').textContent = row.label ?? regionName(row.country);
      // A square-root scale: one dominant country no longer flattens the rest into slivers; the percentage stays exact.
      item.querySelector('.country-fill').style.width = `${Math.max(3, Math.sqrt(row.reads / largest) * 100)}%`;
      item.querySelector('strong').textContent = percent.format(share);
      item.querySelector('small').textContent = number.format(row.reads);
      item.title = `${item.querySelector('.country-name').textContent}: ${number.format(row.reads)} · ${percent.format(share)}`;
      return item;
    }));
  };

  api(statsRoot.dataset.stats).then(response => response.ok ? response.json() : Promise.reject(new Error(String(response.status)))).then(data => {
    status.hidden = true;
    days = daysOf((data.last30Days?.daily ?? []).filter(row => /^\d{4}-\d{2}-\d{2}$/.test(row.day)));
    const yesterday = days.length > 1 ? days[days.length - 2] : undefined;
    const note = (key, value) => Number.isSafeInteger(value) ? words.tileNotes[key].replace('{value}', number.format(value)) : '';
    tile('todayReads', data.today?.reads, note('yesterday', yesterday?.reads));
    tile('monthReads', data.last30Days?.reads, days.length ? note('average', Math.round((data.last30Days?.reads ?? 0) / days.length)) : '');
    statsRoot.querySelector('[data-daily-table]').replaceChildren(...[...days].reverse().map(day => {
      const row = document.createElement('tr');
      for (const value of [longDay.format(new Date(`${day.day}T00:00:00Z`)), number.format(day.reads)]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      return row;
    }));
    drawDaily();
    drawCountries(data.countries);
  }).catch(() => { status.textContent = words.failed; status.classList.add('is-error'); });

  // The catalog's own numbers need no request; likes and the plugin name list are read once for the tiles and the ranking.
  const catalogNote = (key, value) => words.tileNotes[key].replace('{value}', number.format(value));
  // While the whole catalog is younger than a week the weekly count says nothing, so the note waits.
  tile('plugins', words.plugins, words.addedWeek > 0 && words.addedWeek < words.plugins ? catalogNote('added', words.addedWeek) : '');
  const ranking = statsRoot.querySelector('[data-like-ranking]');
  const liked = Promise.all([
    api(words.likesUrl).then(response => response.ok ? response.json() : Promise.reject()),
    fetch(new URL(ranking.dataset.names, location.href)).then(response => response.ok ? response.json() : Promise.reject())
  ]).then(([likes, names]) => [Object.entries(likes?.likes ?? {}).filter(([name, value]) => names[name] && Number.isSafeInteger(value) && value > 0), names]);
  liked.then(([entries]) => tile('likes', entries.reduce((sum, [, value]) => sum + value, 0), catalogNote('likedPlugins', entries.length)), () => tile('likes', undefined));

  // Reuse the sorted likes and names when the reader changes the ranking length.
  liked.then(([entries, names]) => {
    const sorted = [...entries].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!sorted.length) {
      ranking.replaceWith(Object.assign(document.createElement('p'), { className: 'chart-empty', textContent: words.likesEmpty }));
      return;
    }
    const limit = statsRoot.querySelector('[data-like-limit]');
    const most = sorted[0][1];
    const drawRanking = () => ranking.replaceChildren(...sorted.slice(0, Number(limit.value)).map(([name, value], at) => {
      const [title, icon, href] = names[name];
      const item = document.createElement('li');
      item.style.setProperty('--i', at);
      item.innerHTML = '<span class="rank"></span><a class="rank-plugin"><span class="plugin-avatar" aria-hidden="true"><img alt="" width="36" height="36" loading="lazy" decoding="async"></span><span class="rank-name"></span></a><span class="rank-track"><span class="rank-fill"></span></span><strong class="rank-value"></strong>';
      item.querySelector('.rank').textContent = at + 1;
      item.querySelector('.rank-plugin').href = href;
      const image = item.querySelector('img');
      image.src = icon ? new URL(icon, location.href).href : new URL(ranking.dataset.placeholder, location.href).href;
      if (!icon) image.className = 'avatar-placeholder';
      item.querySelector('.rank-name').textContent = title;
      item.querySelector('.rank-fill').style.width = `${Math.max(4, value / most * 100)}%`;
      item.querySelector('.rank-value').textContent = `♥ ${number.format(value)}`;
      return item;
    }));
    drawRanking();
    limit.disabled = false;
    statsRoot.querySelector('[data-like-limit-field]').hidden = false;
    limit.addEventListener('change', drawRanking);
  }).catch(() => ranking.closest('section')?.setAttribute('hidden', ''));
}

const authorSearch = document.querySelector('[data-author-search]');
if (authorSearch) {
  authorSearch.hidden = false;
  const accounts = document.querySelectorAll('[data-account]');
  authorSearch.addEventListener('input', () => {
    const word = normalize(authorSearch.value).replace(/^@/, '');
    let visible = 0;
    for (const entry of accounts) {
      entry.hidden = !entry.dataset.account.includes(word);
      if (!entry.hidden) visible++;
    }
    document.querySelector('[data-author-empty]').hidden = visible !== 0;
  });
}
