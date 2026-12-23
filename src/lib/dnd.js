// Drag and drop that works with a mouse and on phones and tablets (HTML5 drag events don't fire on touch).
// Mouse: press and move. Touch: press and hold for a moment, then drag; a quick swipe still scrolls the page.
// Drop targets are any element with data-drop="<key>"; the handler gets (item, key).
import { useCallback, useRef } from 'react';

let st = null;            // the drag in progress
let suppressClick = false;

// Registered once, up front and non-passive, so the browser lets us stop the page scrolling while a card is held.
if (typeof document !== 'undefined') {
  document.addEventListener('touchmove', (e) => { if (st?.dragging && e.cancelable) e.preventDefault(); }, { passive: false });
}

const point = (e) => (e.touches ? e.touches[0] || e.changedTouches[0] : e);

function targetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  return el?.closest('[data-drop]') || null;
}

function setOver(el) {
  if (st.over === el) return;
  st.over?.classList.remove('drop-over');
  st.over = el;
  el?.classList.add('drop-over');
}

function scrollParents(el) {
  const out = [];
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) out.push(p);
  }
  return out;
}

function tick() {
  if (!st?.dragging) return;
  const edge = 56, speed = 14;
  const { x, y } = st;
  for (const s of st.scrollers) {
    const r = s.getBoundingClientRect();
    if (s.scrollWidth > s.clientWidth && y >= r.top && y <= r.bottom) {
      if (x < r.left + edge) s.scrollLeft -= speed;
      else if (x > r.right - edge) s.scrollLeft += speed;
    }
    if (s.scrollHeight > s.clientHeight && x >= r.left && x <= r.right) {
      if (y < r.top + edge) s.scrollTop -= speed;
      else if (y > r.bottom - edge) s.scrollTop += speed;
    }
  }
  if (y < edge) window.scrollBy(0, -speed);
  else if (y > window.innerHeight - edge) window.scrollBy(0, speed);
  setOver(targetAt(x, y));
  st.raf = requestAnimationFrame(tick);
}

function begin() {
  const { el } = st;
  st.dragging = true;
  const r = el.getBoundingClientRect();
  st.dx = st.x0 - r.left;
  st.dy = st.y0 - r.top;
  const g = el.cloneNode(true);
  g.classList.add('dnd-ghost');
  Object.assign(g.style, { width: `${r.width}px`, left: '0px', top: '0px' });
  document.body.appendChild(g);
  st.ghost = g;
  el.classList.add('dragging');
  document.body.classList.add('dnd-active');
  st.scrollers = scrollParents(el.closest('[data-dnd-scope]') || el);
  // include every horizontal board on the page as a possible scroller
  document.querySelectorAll('.kanban, .team-strip').forEach((k) => !st.scrollers.includes(k) && st.scrollers.push(k));
  place();
  try { navigator.vibrate?.(12); } catch { /* not supported */ }
  st.raf = requestAnimationFrame(tick);
}

function place() {
  if (st.ghost) st.ghost.style.transform = `translate(${st.x - st.dx}px, ${st.y - st.dy}px) rotate(2deg) scale(.9)`;
}

function onMove(e) {
  if (!st) return;
  const p = point(e);
  st.x = p.clientX; st.y = p.clientY;
  if (!st.dragging) {
    const dist = Math.hypot(st.x - st.x0, st.y - st.y0);
    if (st.kind === 'mouse' && dist > 6) begin();
    else if (st.kind === 'touch' && dist > 10) return finish(false); // it's a scroll
    return;
  }
  if (e.cancelable) e.preventDefault();
  place();
}

function finish(drop = true) {
  if (!st) return;
  const s = st;
  st = null;
  clearTimeout(s.timer);
  cancelAnimationFrame(s.raf);
  window.removeEventListener('mousemove', onMove);
  window.removeEventListener('mouseup', onUp);
  window.removeEventListener('touchmove', onMove);
  window.removeEventListener('touchend', onUp);
  window.removeEventListener('touchcancel', onCancel);
  s.el.classList.remove('dragging', 'dnd-hold');
  s.ghost?.remove();
  s.over?.classList.remove('drop-over');
  document.body.classList.remove('dnd-active');
  if (s.dragging) {
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 350);
    const target = drop ? targetAt(s.x, s.y) : null;
    if (target) s.onDrop.current(s.item, target.dataset.drop);
  }
}
const onUp = () => finish(true);
const onCancel = () => finish(false);

function start(e, item, kind, onDrop) {
  if (st) return;
  if (kind === 'mouse' && e.button !== 0) return;
  if (e.target.closest('a, button, input, select, textarea, [data-nodrag]')) return;
  const p = point(e);
  st = { item, el: e.currentTarget, kind, onDrop, x0: p.clientX, y0: p.clientY, x: p.clientX, y: p.clientY, dragging: false, scrollers: [] };
  if (kind === 'mouse') {
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  } else {
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onCancel);
    st.el.classList.add('dnd-hold');
    st.timer = setTimeout(() => st && !st.dragging && begin(), 260);
  }
}

/** const drag = useDnd((item, key) => ...); <div {...drag(item)}> ... <div data-drop="stage:won"> */
export function useDnd(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  return useCallback((item) => ({
    onMouseDown: (e) => start(e, item, 'mouse', ref),
    onTouchStart: (e) => start(e, item, 'touch', ref),
    onClickCapture: (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } },
    onContextMenu: (e) => { if (st) e.preventDefault(); },
  }), []);
}
