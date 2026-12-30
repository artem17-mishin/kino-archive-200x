/* KINO ARCHIVE 200X — спокойная адаптивная цифровая мозаика */
(() => {
  'use strict';
  const canvas = document.getElementById('digital-portrait-bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  if (!ctx) return;

  const girl = new Image();
  girl.decoding = 'async';
  girl.src = new URL('../images/favicon.jpg', document.currentScript.src).href;

  const chars = ['E','R','V','S','I','N','G','0','1','2','3'];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = window.matchMedia('(pointer: coarse)');
  const state = { w: 0, h: 0, dpr: 1, cells: [], last: 0, frame: 0, mx: -9999, my: -9999, raf: 0, visible: true };
  const FPS = 30;
  const FRAME_MS = 1000 / FPS;

  function siteBounds() {
    const shell = document.querySelector('.site-shell, .private-shell');
    if (!shell) return { left: 0, right: state.w };
    const r = shell.getBoundingClientRect();
    if (state.w <= 760) return { left: 0, right: state.w, mobile: true };
    return { left: Math.max(0, r.left), right: Math.min(state.w, r.right), mobile: false };
  }

  function makeCells(x, w, h, mobile) {
    if (w < 8) return [];
    const sx = mobile ? 9 : 7;
    const sy = mobile ? 12 : 10;
    const cols = Math.ceil(w / sx), rows = Math.ceil(h / sy);
    const sample = document.createElement('canvas');
    sample.width = cols; sample.height = rows;
    const sctx = sample.getContext('2d', { willReadFrequently: true });
    const sourceRatio = girl.naturalWidth / girl.naturalHeight;
    const targetRatio = w / h;
    let cropW = girl.naturalWidth, cropH = girl.naturalHeight, cropX = 0, cropY = 0;
    if (sourceRatio > targetRatio) { cropW = girl.naturalHeight * targetRatio; cropX = (girl.naturalWidth - cropW) / 2; }
    else { cropH = girl.naturalWidth / targetRatio; cropY = (girl.naturalHeight - cropH) / 2; }
    sctx.drawImage(girl, cropX, cropY, cropW, cropH, 0, 0, cols, rows);
    const data = sctx.getImageData(0, 0, cols, rows).data;
    const cells = [];
    for (let y = 0; y < rows; y++) for (let xCell = 0; xCell < cols; xCell++) {
      const i = (y * cols + xCell) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const lum = r * .299 + g * .587 + b * .114;
      // Более спокойная палитра: сохраняем детали исходного портрета без кислотной яркости.
      const rr = Math.round(28 + r * .48), gg = Math.round(72 + g * .55), bb = Math.round(112 + b * .52);
      const idx = Math.max(0, Math.min(chars.length - 1, Math.round((1 - lum / 255) * (chars.length - 1))));
      cells.push({ x: x + xCell * sx + sx / 2, y: y * sy + sy / 2, sx, sy, idx, color: `rgb(${rr},${gg},${bb})`, ox: 0, oy: 0, vx: 0, vy: 0 });
    }
    return cells;
  }

  function resize() {
    state.w = window.innerWidth; state.h = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    canvas.width = Math.round(state.w * state.dpr);
    canvas.height = Math.round(state.h * state.dpr);
    canvas.style.width = `${state.w}px`; canvas.style.height = `${state.h}px`;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    if (!girl.complete || !girl.naturalWidth) return;
    const bounds = siteBounds();
    if (bounds.mobile) {
      state.cells = makeCells(0, state.w, state.h, true);
    } else {
      state.cells = [
        ...makeCells(0, bounds.left, state.h, false),
        ...makeCells(bounds.right, state.w - bounds.right, state.h, false)
      ];
    }
  }

  function draw(now) {
    state.raf = requestAnimationFrame(draw);
    if (!state.visible || document.hidden || now - state.last < FRAME_MS) return;
    state.last = now;
    state.frame++;
    ctx.fillStyle = '#071426';
    ctx.fillRect(0, 0, state.w, state.h);
    const calm = reduceMotion.matches;
    const mobile = coarsePointer.matches || state.w <= 760;
    const flow = state.frame * .018;
    const scatterRadius = mobile ? 0 : 68;
    ctx.font = `${mobile ? 9 : 10}px ui-monospace, monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of state.cells) {
      if (!calm && scatterRadius) {
        const dx = p.x + p.ox - state.mx, dy = p.y + p.oy - state.my;
        const d2 = dx * dx + dy * dy;
        if (d2 < scatterRadius * scatterRadius && d2 > 1) {
          const d = Math.sqrt(d2), f = (1 - d / scatterRadius) * .42;
          p.vx += dx / d * f; p.vy += dy / d * f;
        }
        p.vx = (p.vx - p.ox * .018) * .88; p.vy = (p.vy - p.oy * .018) * .88;
        p.ox += p.vx; p.oy += p.vy;
      }
      const wave = calm ? 0 : Math.sin(flow + p.y * .008 + p.x * .003) * .35;
      const index = Math.max(0, Math.min(chars.length - 1, p.idx + Math.round(wave)));
      ctx.fillStyle = mobile ? 'rgba(65,145,205,.16)' : 'rgba(65,145,205,.23)';
      ctx.fillRect(p.x + p.ox - p.sx / 2, p.y + p.oy - p.sy / 2, p.sx, p.sy);
      ctx.fillStyle = p.color;
      ctx.fillText(chars[index], p.x + p.ox, p.y + p.oy);
    }
  }

  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 120); }, { passive: true });
  if (!coarsePointer.matches) {
    window.addEventListener('pointermove', e => { state.mx = e.clientX; state.my = e.clientY; }, { passive: true });
    window.addEventListener('pointerleave', () => { state.mx = state.my = -9999; }, { passive: true });
  }
  document.addEventListener('visibilitychange', () => { state.visible = !document.hidden; });
  girl.onload = () => { resize(); if (!state.raf) state.raf = requestAnimationFrame(draw); };
  girl.onerror = () => { canvas.style.display = 'none'; console.warn('Digital mosaic image could not be loaded.'); };
})();
