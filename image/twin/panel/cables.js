/* The bench's cables, drawn from Bench.cables() between the parts' jacks
 * (elements with data-jack="<part>.<jack>").
 *
 * A cable's body is drawn in a layer behind the parts, so a part hides the
 * stretch of cable behind it, as on a bench, and no cable covers a control. Its
 * plugs, and the jumpers that lie on the breadboard, are drawn in a layer in
 * front. A jack's data-out says which way a plug leaves it (up, down, left or
 * right); without one, it leaves by the nearest edge of its part. A jack in a
 * part that's folded away, or hidden, is at that part's name instead.
 *
 * Pointing at a plug, or focusing it, highlights the whole cable and names its
 * two ends. */
'use strict';
const Cables = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const COLORS = { red: '#d2413a', black: '#1e2022', yellow: '#e2c21c' };
  const el = (name, attrs = {}, parent = null) => {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.append(e);
    return e;
  };
  const f = (v) => Math.round(v * 10) / 10;

  // Where a jack is, relative to the bench, and which way its plug leaves.
  function end(root, box, [part, jack]) {
    const e = root.querySelector(`[data-jack="${part}.${jack}"]`);
    const home = root.querySelector(`[data-part="${part}"]`);
    if (!e || !home) return null;
    const shown = e.checkVisibility ? e.checkVisibility() : true;
    if (!shown || home.classList.contains('folded') && !e.closest('.head')) {
      // At the part's name, or at the part if it has none.
      const h = (home.querySelector('h2') || home).getBoundingClientRect();
      if (!h.width) return null;
      return { x: h.left - box.left + 12, y: h.top - box.top + h.height / 2, d: DIRS.left, folded: true };
    }
    const r = e.getBoundingClientRect(), p = home.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    let d = DIRS[e.dataset.out];
    if (!d) {
      const gaps = [[y - p.top, 'up'], [p.bottom - y, 'down'], [x - p.left, 'left'], [p.right - x, 'right']];
      d = DIRS[gaps.sort((a, b) => a[0] - b[0])[0][1]];
    }
    return { x: x - box.left, y: y - box.top, d };
  }

  // A cable's body between two ends that leave in their directions, sagging a little.
  function body(a, b) {
    const dist = Math.hypot(b.x - a.x, b.y - a.y), k = Math.max(20, Math.min(140, dist * 0.45)), sag = Math.min(50, dist * 0.12);
    return `M${f(a.x)} ${f(a.y)}C${f(a.x + a.d[0] * k)} ${f(a.y + a.d[1] * k + sag)} ${f(b.x + b.d[0] * k)} ${f(b.y + b.d[1] * k + sag)} ${f(b.x)} ${f(b.y)}`;
  }
  const along = (p, n) => ({ x: p.x + p.d[0] * n, y: p.y + p.d[1] * n, d: p.d });
  const turn = (d) => Math.round((Math.atan2(d[1], d[0]) * 180) / Math.PI);

  // Plugs, drawn along +x from the jack, in a group turned to the plug's direction.
  const PLUGS = {
    none: { length: 0, draw() {} },
    bnc: { length: 26, draw(g, band) {
      el('rect', { x: -2, y: -6.5, width: 15, height: 13, rx: 2, class: 'nickel' }, g);
      el('rect', { x: 12, y: -4.5, width: 14, height: 9, rx: 2, class: 'boot' }, g);
      if (band) el('rect', { x: 16, y: -5, width: 5, height: 10, rx: 1, style: `fill: ${band}` }, g);
    } },
    probe: { length: 30, draw(g, band) {
      el('path', { d: 'M-1 -3.5a3.5 3.5 0 1 0 0 7', fill: 'none', stroke: '#c9cdd0', 'stroke-width': 1.6 }, g);
      el('rect', { x: 0, y: -1.5, width: 8, height: 3, fill: '#c9cdd0' }, g);
      el('rect', { x: 7, y: -4, width: 23, height: 8, rx: 3, class: 'probe' }, g);
      if (band) el('rect', { x: 22, y: -4.5, width: 4, height: 9, rx: 1, style: `fill: ${band}` }, g);
    } },
    clip: { length: 24, draw(g, band) {
      el('path', { d: 'M-2 -1.5L9 -4.5V4.5L-2 1.5Z', fill: '#b9bfc2', stroke: '#6c7276', 'stroke-width': 0.8 }, g);
      el('rect', { x: 8, y: -5, width: 16, height: 10, rx: 3, style: `fill: ${band || '#2a2d2f'}` }, g);
    } },
    jumper: { length: 8, draw(g) { el('rect', { x: -1, y: -2.5, width: 9, height: 5, rx: 1, fill: '#151718' }, g); } },
    power: { length: 18, draw(g) {
      el('rect', { x: -1, y: -3.5, width: 8, height: 7, class: 'nickel' }, g);
      el('rect', { x: 6, y: -5, width: 12, height: 10, rx: 2.5, class: 'boot' }, g);
    } },
    usb: { length: 16, draw(g) {
      el('rect', { x: -1, y: -4, width: 7, height: 8, class: 'nickel' }, g);
      el('rect', { x: 5, y: -5, width: 11, height: 10, rx: 2, fill: '#5d656a' }, g);
    } },
    encoder: { length: 6, draw(g) { el('rect', { x: -4, y: -21, width: 10, height: 42, rx: 1.5, fill: '#151718' }, g); } },
  };
  // Each kind of cable: the plug at its from end and at its to end, the wire's look and width.
  const KINDS = {
    bnc: ['bnc', 'bnc', 'boot-wire', 4.5], probe: ['probe', 'bnc', 'probe-wire', 3], clip: ['clip', 'bnc', 'boot-wire', 3.5],
    jumper: ['jumper', 'jumper', '', 2.6], power: ['none', 'power', 'boot-wire', 3], usb: ['usb', 'none', 'usb-wire', 3.5],
    encoder: ['none', 'encoder', 'encoder-wire', 4], leads: ['none', 'none', '', 2.4],
  };

  function plug(front, p, kind, band) {
    const spec = PLUGS[kind];
    const g = el('g', { transform: `translate(${f(p.x)} ${f(p.y)}) rotate(${turn(p.d)})`, class: 'plug' }, front);
    if (!p.folded) spec.draw(g, band);
    return { g, tail: p.folded ? p : along(p, spec.length) };
  }

  // The Y-adapter on the generator's output: a T whose two arms take the cables.
  function yAdapter(front, p) {
    const g = el('g', { transform: `translate(${f(p.x)} ${f(p.y)}) rotate(${turn(p.d)})`, class: 'plug' }, front);
    el('rect', { x: -2, y: -5, width: 12, height: 10, rx: 2, class: 'nickel' }, g);
    el('rect', { x: 9, y: -15, width: 8, height: 30, rx: 2.5, class: 'nickel' }, g);
    const across = [-p.d[1], p.d[0]];
    return [-1, 1].map((s) => ({ x: p.x + p.d[0] * 13 + across[0] * 15 * s, y: p.y + p.d[1] * 13 + across[1] * 15 * s, d: p.d }));
  }

  function name(root, c, on, at) {
    for (const e of root.querySelectorAll(`[data-cable="${c.id}"]`)) e.classList.toggle('hot', on);
    const tip = root.querySelector('.cable-tip');
    if (!tip) return;
    tip.hidden = !on;
    if (!on) return;
    tip.textContent = c.label;
    tip.style.left = `${f(at.x)}px`;
    tip.style.top = `${f(at.y + 16)}px`;
    const over = tip.getBoundingClientRect().right - root.getBoundingClientRect().right;   // keep it on the bench
    if (over > 0) tip.style.left = `${f(at.x - over - 4)}px`;
  }

  // draw(layer, cables, setupId): the cables, with the ones the setup doesn't use dimmed.
  // layer is the <svg class="cables"> behind the parts; the one in front is its sibling.
  function draw(layer, cables, setupId) {
    const root = layer.parentElement, box = root.getBoundingClientRect();
    let front = root.querySelector('svg.cables.front');
    if (!front) { front = el('svg', { class: 'cables front' }); root.append(front); }
    const tip = root.querySelector('.cable-tip');
    if (tip) tip.hidden = true;
    // The layers cover the bench. They count in its size, so they're emptied
    // first: otherwise they'd keep a wider or taller bench's size.
    for (const svg of [layer, front]) { svg.setAttribute('width', 0); svg.setAttribute('height', 0); }
    const w = root.scrollWidth, h = root.scrollHeight;
    for (const svg of [layer, front]) {
      svg.setAttribute('width', w);
      svg.setAttribute('height', h);
      svg.replaceChildren();
    }
    const routes = el('g', { class: 'routes' }, front);
    const ends = new Map(cables.map((c) => [c, [end(root, box, c.from), end(root, box, c.to)]]));
    // Two or more cables on the generator leave by a Y-adapter's arms, the one to
    // the left by the left arm; one cable plugs straight into the generator.
    let onY = cables.filter((c) => c.from.join('.') === 'generator.y' && ends.get(c)[0] && !ends.get(c)[0].folded && ends.get(c)[1])
      .sort((p, q) => ends.get(p)[1].x - ends.get(q)[1].x);
    if (onY.length < 2) onY = [];
    let arms = null;
    for (const c of cables) {
      try { drawOne(c); } catch (e) { console.error(`twin panel: the cable ${c.id} isn't drawn`, e); }
    }
    function drawOne(c) {
      const [a, b] = ends.get(c);
      if (!a || !b) return;
      const dim = Bench.dimmed(setupId, c), band = c.channel ? `var(--${c.channel === 1 ? 'one' : 'two'})` : null;
      const [fromPlug, toPlug, look, width] = KINDS[c.kind] || KINDS.bnc;
      const attrs = { class: `cable ${c.kind}${dim ? ' dim' : ''}`, 'data-cable': c.id };
      const backG = el('g', attrs, layer), frontG = el('g', attrs, front);
      let from;
      if (onY.includes(c)) {
        arms ??= yAdapter(frontG, a);
        // Two arms: a third cable, with both scope channels on the generator, shares the right one.
        const arm = arms[Math.min(onY.indexOf(c), arms.length - 1)];
        const g = el('g', { transform: `translate(${f(arm.x)} ${f(arm.y)}) rotate(${turn(arm.d)})`, class: 'plug' }, frontG);
        PLUGS.bnc.draw(g, band);
        from = { g, tail: along(arm, PLUGS.bnc.length) };
      } else from = plug(frontG, a, fromPlug, band);
      const to = plug(frontG, b, toPlug, band);
      const into = c.kind === 'jumper' ? frontG : backG;
      const wire = (d, extra) => {
        // A jumper crosses the white breadboard and the bench: a light halo
        // outside its dark edge keeps it distinct on both.
        if (c.kind === 'jumper') el('path', { d, class: 'halo', 'stroke-width': width + 4 }, into);
        el('path', { d, class: 'edge', 'stroke-width': width + 2 }, into);
        el('path', { d, class: `core ${look}`, 'stroke-width': width, ...extra }, into);
      };
      const d = body(from.tail, to.tail);
      if (c.kind === 'leads') {
        // The motor's two leads, side by side.
        const across = [-from.tail.d[1], from.tail.d[0]], off = (p, s) => ({ ...p, x: p.x + across[0] * s, y: p.y + across[1] * s });
        wire(body(off(from.tail, -1.7), off(to.tail, -1.7)), { style: `stroke: ${COLORS.red}` });
        wire(body(off(from.tail, 1.7), off(to.tail, 1.7)), { style: `stroke: ${COLORS.black}` });
      } else wire(d, c.color ? { style: `stroke: ${COLORS[c.color]}` } : {});
      // The whole route, shown over the parts while the cable is highlighted.
      el('path', { d, class: 'route', 'data-cable': c.id }, routes);
      // Its plugs name it.
      for (const [g, at] of [[from.g, a], [to.g, b]]) {
        if (!g.childNodes.length) continue;
        g.setAttribute('tabindex', '0');
        g.setAttribute('role', 'img');
        g.setAttribute('aria-label', c.label);
        const on = () => name(root, c, true, at), off = () => name(root, c, false, at);
        g.addEventListener('pointerenter', on);
        g.addEventListener('pointerleave', off);
        g.addEventListener('focus', on);
        g.addEventListener('blur', off);
      }
    }
  }

  // watch(root, redraw): redraws when the bench or any part changes size, such
  // as when the window changes width or a part folds away.
  function watch(root, redraw) {
    let asked = false;
    const soon = () => { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; redraw(); }); } };
    const seen = new ResizeObserver(soon);
    seen.observe(root);
    for (const part of root.querySelectorAll('[data-part]')) seen.observe(part);
    document.fonts?.ready.then(soon);
    return soon;
  }

  return { draw, watch };
})();
if (typeof module === 'object' && module.exports) module.exports = Cables;
