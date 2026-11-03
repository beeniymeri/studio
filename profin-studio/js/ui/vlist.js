// Virtual list: only the rows in view (plus a margin) of a long list are in the DOM; padding above and
// below stands in for the rest, so the scroll bar and positions stay true. Rows have one height
// (measured from a rendered row). Short lists (≤ threshold) are rendered in full as before.
//   vlist(el, items, row(item, index) → html, opts) → state { items, virtual, kb, scrollToIndex(i), refresh() }

const HAS_DOM = typeof document !== 'undefined';

export function vlist(el, items, row, { scroller, overscan = 10, rowH = 56, threshold = 120, empty = '' } = {}) {
  const st = el._vl || (el._vl = { h: rowH, kb: null });
  Object.assign(st, { items, row, empty, scroller: scroller || el.closest('.pane') || el.parentElement, overscan, key: '' });
  if (!items.length || items.length <= threshold || !HAS_DOM) {
    st.virtual = false;
    el.classList.remove('vl-fixed');
    el.style.paddingTop = el.style.paddingBottom = '';
    el.innerHTML = items.length ? items.map((it, i) => row(it, i)).join('') : empty;
    mark(el, st);
    return st;
  }
  st.virtual = true;
  if (st.measured) el.classList.add('vl-fixed');
  if (st.boundTo !== st.scroller) {
    const s = st.scroller;
    s.addEventListener('scroll', () => st.schedule(), { passive: true });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => st.schedule()).observe(s); // e.g. its tab becomes visible
    else window.addEventListener('resize', () => st.schedule());
    st.boundTo = s;
  }
  st.schedule = () => { if (st.raf) return; st.raf = requestAnimationFrame(() => { st.raf = 0; paint(el, st); }); };
  st.refresh = () => { st.key = ''; paint(el, st); };
  st.scrollToIndex = (i) => {
    const g = geom(el, st);
    const y = g.listTop + i * g.pitch;
    if (y < st.scroller.scrollTop || y + g.pitch > st.scroller.scrollTop + g.viewH) st.scroller.scrollTop = Math.max(0, y - g.viewH / 2);
    st.key = ''; paint(el, st);
  };
  paint(el, st);
  return st;
}

function geom(el, st) {
  const gap = parseFloat(getComputedStyle(el).rowGap) || 0, s = st.scroller;
  const listTop = el.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop;
  return { gap, pitch: st.h + gap, listTop, viewTop: s.scrollTop - listTop, viewH: s.clientHeight || 600 };
}
function mark(el, st) { if (st.kb != null) el.querySelector(`[data-vi="${st.kb}"]`)?.classList.add('kb'); }
function paint(el, st) {
  if (!st.virtual || !el.isConnected) return;
  const n = st.items.length, g = geom(el, st);
  const first = Math.max(0, Math.min(n - 1, Math.floor(g.viewTop / g.pitch) - st.overscan)), last = Math.min(n, Math.max(first + 1, Math.ceil((g.viewTop + g.viewH) / g.pitch) + st.overscan));
  const key = `${first}|${last}|${n}|${st.h}|${st.kb}`;
  if (key === st.key) return;
  st.key = key;
  el.style.paddingTop = `${first * g.pitch}px`;
  el.style.paddingBottom = `${(n - last) * g.pitch}px`;
  el.innerHTML = st.items.slice(first, last).map((it, i) => st.row(it, first + i)).join('');
  mark(el, st);
  if (!st.measured) {
    // measure once (tallest rendered row, text clamped to 2 + 1 lines), then lock every row to that height:
    // rows whose text wraps would otherwise change the pitch from paint to paint and make the scroll bar jump
    lockStyle();
    el.classList.add('vl-fixed');
    const h = Math.max(0, ...[...el.children].map((c) => c.getBoundingClientRect().height));
    if (h > 4) {
      st.measured = true;
      st.h = Math.ceil(h);
      el.style.setProperty('--vl-h', `${st.h}px`);
      st.key = '';
      st.schedule();
    }
  }
}
function lockStyle() {
  if (document.getElementById('vl-style')) return;
  const s = document.createElement('style');
  s.id = 'vl-style';
  s.textContent = '.vl-fixed > * { height: var(--vl-h, auto); box-sizing: border-box; overflow: hidden; }'
    + ' .vl-fixed .t1 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }'
    + ' .vl-fixed .t2 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }';
  document.head.appendChild(s);
}
