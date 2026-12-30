(() => {
  'use strict';

  const PANEL_WIDTH = 120;
  const STEP_X = 8;
  const STEP_Y = 10;
  const FONT = '9px monospace';
  const ALPHABET = ['E', 'R', 'V', 'S', 'I', 'N', 'G', '0', '1', '2', '3'];
  const PHOTO_SCALE = 0.85;
  const VEIL_RGBA = 'rgba(18, 52, 102, 0.4)';

  const RADIUS = 80;
  const BUFFER = 20;
  const REPULSE = 1.0;
  const SPRING = 0.02;
  const DAMP = 0.87;
  const LERP = 0.1;
  const IDLE_MS = 3000;

  const leftCanvas = document.getElementById('side-left');
  const rightCanvas = document.getElementById('side-right');
  if (!leftCanvas || !rightCanvas) return;

  const PHOTO_CANDIDATES = ['images/calm.jpg', 'images/bg-girl.jpg', '../images/calm.jpg', '../images/bg-girl.jpg'];

  function createPanel(canvas, side) {
    const baseCanvas = document.createElement('canvas');
    const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
    const ctx = canvas.getContext('2d');
    return {
      side,
      canvas,
      ctx,
      baseCanvas,
      baseCtx,
      width: PANEL_WIDTH,
      height: window.innerHeight || 800,
      dpr: 1,
      cells: [],
      cols: 0,
      rows: 0,
      offsets: new Map(),
      activeKeys: new Set(),
      mouseX: -9999,
      mouseY: -9999,
      targetX: -9999,
      targetY: -9999,
      hasPointer: false,
      lastMoveTime: performance.now(),
      lastDirtyRect: null,
    };
  }

  const panels = [
    createPanel(leftCanvas, 'left'),
    createPanel(rightCanvas, 'right'),
  ];

  let photo = null;
  let resizeTimer = null;

  function loadPhoto() {
    return new Promise((resolve) => {
      let i = 0;
      const tryNext = () => {
        if (i >= PHOTO_CANDIDATES.length) {
          resolve(null);
          return;
        }
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => {
          i += 1;
          tryNext();
        };
        img.src = PHOTO_CANDIDATES[i];
      };
      tryNext();
    });
  }

  function computeVirtualPhotoRect(vw, vh) {
    if (!photo || !photo.naturalWidth || !photo.naturalHeight) return null;
    const aspect = photo.naturalWidth / photo.naturalHeight;
    const drawH = vh * PHOTO_SCALE;
    const drawW = drawH * aspect;
    const drawX = (vw - drawW) * 0.5;
    const drawY = (vh - drawH) * 0.5;
    return { x: drawX, y: drawY, w: drawW, h: drawH };
  }

  function clampRgb(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v | 0;
  }

  function buildPanelBase(panel) {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    panel.width = PANEL_WIDTH;
    panel.height = vh;
    panel.dpr = dpr;

    panel.canvas.width = Math.round(PANEL_WIDTH * dpr);
    panel.canvas.height = Math.round(vh * dpr);
    panel.canvas.style.width = PANEL_WIDTH + 'px';
    panel.canvas.style.height = vh + 'px';

    panel.baseCanvas.width = Math.round(PANEL_WIDTH * dpr);
    panel.baseCanvas.height = Math.round(vh * dpr);

    const bctx = panel.baseCtx;
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bctx.clearRect(0, 0, PANEL_WIDTH, vh);

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = PANEL_WIDTH;
    sampleCanvas.height = vh;
    const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    sctx.fillStyle = '#123466';
    sctx.fillRect(0, 0, PANEL_WIDTH, vh);

    const vRect = computeVirtualPhotoRect(vw, vh);
    if (vRect) {
      const panelScreenX = panel.side === 'left' ? 0 : vw - PANEL_WIDTH;
      const intersectLeft = Math.max(panelScreenX, vRect.x);
      const intersectRight = Math.min(panelScreenX + PANEL_WIDTH, vRect.x + vRect.w);
      if (intersectRight > intersectLeft) {
        const dstX = intersectLeft - panelScreenX;
        const dstW = intersectRight - intersectLeft;
        const actualSrcX = Math.max(0, ((intersectLeft - vRect.x) / vRect.w) * photo.naturalWidth);
        const actualSrcW = Math.max(1, (dstW / vRect.w) * photo.naturalWidth);
        sctx.drawImage(
          photo,
          actualSrcX,
          0,
          actualSrcW,
          photo.naturalHeight,
          dstX,
          vRect.y,
          dstW,
          vRect.h
        );
      }
    }

    const imgData = sctx.getImageData(0, 0, PANEL_WIDTH, vh).data;
    const cols = Math.ceil(PANEL_WIDTH / STEP_X);
    const rows = Math.ceil(vh / STEP_Y);
    panel.cols = cols;
    panel.rows = rows;
    panel.cells = new Array(cols * rows);
    panel.offsets.clear();
    panel.activeKeys.clear();
    panel.lastDirtyRect = null;

    bctx.font = FONT;
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';

    for (let r = 0; r < rows; r++) {
      const py = Math.min(vh - 1, r * STEP_Y + (STEP_Y >> 1));
      for (let c = 0; c < cols; c++) {
        const px = Math.min(PANEL_WIDTH - 1, c * STEP_X + (STEP_X >> 1));
        const idx = (py * PANEL_WIDTH + px) * 4;
        const cr = imgData[idx];
        const cg = imgData[idx + 1];
        const cb = imgData[idx + 2];

        const lr = clampRgb(cr + 60);
        const lg = clampRgb(cg + 60);
        const lb = clampRgb(cb + 60);

        const hash = ((c * 73856093) ^ (r * 19349663)) >>> 0;
        const baseIdx = hash % ALPHABET.length;

        const cell = {
          c,
          r,
          x: c * STEP_X,
          y: r * STEP_Y,
          rectColor: `rgb(${cr},${cg},${cb})`,
          textColor: `rgb(${lr},${lg},${lb})`,
          baseIdx,
        };
        panel.cells[r * cols + c] = cell;

        bctx.fillStyle = cell.rectColor;
        bctx.fillRect(cell.x, cell.y, STEP_X, STEP_Y);

        bctx.fillStyle = cell.textColor;
        bctx.fillText(ALPHABET[baseIdx], cell.x + STEP_X * 0.5, cell.y + STEP_Y * 0.5);
      }
    }

    bctx.fillStyle = VEIL_RGBA;
    bctx.fillRect(0, 0, PANEL_WIDTH, vh);

    panel.ctx.setTransform(1, 0, 0, 1, 0, 0);
    panel.ctx.clearRect(0, 0, panel.canvas.width, panel.canvas.height);
    panel.ctx.drawImage(panel.baseCanvas, 0, 0);
  }

  function rebuildAll() {
    for (const panel of panels) buildPanelBase(panel);
  }

  function onPointerMove(e) {
    const vw = window.innerWidth || 1280;
    const x = e.clientX;
    const y = e.clientY;
    panels[0].lastMoveTime = performance.now();
    panels[1].lastMoveTime = performance.now();

    if (x <= PANEL_WIDTH + BUFFER) {
      panels[0].mouseX = x;
      panels[0].mouseY = y;
      panels[0].hasPointer = true;
    } else {
      panels[0].hasPointer = false;
    }

    if (x >= vw - PANEL_WIDTH - BUFFER) {
      panels[1].mouseX = x - (vw - PANEL_WIDTH);
      panels[1].mouseY = y;
      panels[1].hasPointer = true;
    } else {
      panels[1].hasPointer = false;
    }
  }

  function updatePanel(panel, now, dtFactor) {
    const isIdle = !panel.hasPointer || (now - panel.lastMoveTime > IDLE_MS);
    const t = now * 0.0007;
    const sideOffset = panel.side === 'left' ? 0 : 1.7;
    const goalX = isIdle ? PANEL_WIDTH * 0.5 + Math.cos(t + sideOffset) * (PANEL_WIDTH * 0.35) : panel.mouseX;
    const goalY = isIdle ? panel.height * 0.5 + Math.sin(t * 0.8 + sideOffset) * (panel.height * 0.35) : panel.mouseY;

    if (panel.targetX < -1000) {
      panel.targetX = goalX;
      panel.targetY = goalY;
    } else {
      panel.targetX += (goalX - panel.targetX) * LERP;
      panel.targetY += (goalY - panel.targetY) * LERP;
    }

    const rMax = RADIUS + BUFFER;
    const rMaxSq = rMax * rMax;

    const ctx = panel.ctx;
    const dpr = panel.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (panel.lastDirtyRect) {
      const dr = panel.lastDirtyRect;
      ctx.drawImage(
        panel.baseCanvas,
        dr.x * dpr, dr.y * dpr, dr.w * dpr, dr.h * dpr,
        dr.x, dr.y, dr.w, dr.h
      );
      panel.lastDirtyRect = null;
    }

    const minC = Math.max(0, Math.floor((panel.targetX - rMax) / STEP_X));
    const maxC = Math.min(panel.cols - 1, Math.ceil((panel.targetX + rMax) / STEP_X));
    const minR = Math.max(0, Math.floor((panel.targetY - rMax) / STEP_Y));
    const maxR = Math.min(panel.rows - 1, Math.ceil((panel.targetY + rMax) / STEP_Y));

    for (let r = minR; r <= maxR; r++) {
      const cy = r * STEP_Y + STEP_Y * 0.5;
      const dy = cy - panel.targetY;
      for (let c = minC; c <= maxC; c++) {
        const cx = c * STEP_X + STEP_X * 0.5;
        const dx = cx - panel.targetX;
        const distSq = dx * dx + dy * dy;
        if (distSq < rMaxSq && distSq > 0.001) {
          const dist = Math.sqrt(distSq);
          const falloff = 1 - dist / rMax;
          const key = r * panel.cols + c;
          let st = panel.offsets.get(key);
          if (!st) {
            st = { ox: 0, oy: 0, vx: 0, vy: 0 };
            panel.offsets.set(key, st);
          }
          st.vx += (dx / dist) * falloff * REPULSE * dtFactor;
          st.vy += (dy / dist) * falloff * REPULSE * dtFactor;
          panel.activeKeys.add(key);
        }
      }
    }

    if (panel.activeKeys.size === 0) return;

    let minX = PANEL_WIDTH;
    let minY = panel.height;
    let maxX = 0;
    let maxY = 0;
    const toRemove = [];

    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const key of panel.activeKeys) {
      const st = panel.offsets.get(key);
      const cell = panel.cells[key];
      if (!st || !cell) {
        toRemove.push(key);
        continue;
      }

      st.vx += (-st.ox) * SPRING * dtFactor;
      st.vy += (-st.oy) * SPRING * dtFactor;
      st.vx *= Math.pow(DAMP, dtFactor);
      st.vy *= Math.pow(DAMP, dtFactor);
      st.ox += st.vx * dtFactor;
      st.oy += st.vy * dtFactor;

      if (Math.abs(st.ox) < 0.08 && Math.abs(st.oy) < 0.08 && Math.abs(st.vx) < 0.04 && Math.abs(st.vy) < 0.04) {
        panel.offsets.delete(key);
        toRemove.push(key);
        continue;
      }

      const flowShift = Math.round(Math.sin(now * 0.002 + cell.r * 0.3 + cell.c * 0.05) * 1.5);
      const glyphIdx = ((cell.baseIdx + flowShift) % ALPHABET.length + ALPHABET.length) % ALPHABET.length;

      const drawX = cell.x + st.ox;
      const drawY = cell.y + st.oy;

      ctx.fillStyle = cell.rectColor;
      ctx.fillRect(drawX, drawY, STEP_X, STEP_Y);

      ctx.fillStyle = cell.textColor;
      ctx.fillText(ALPHABET[glyphIdx], drawX + STEP_X * 0.5, drawY + STEP_Y * 0.5);

      ctx.fillStyle = VEIL_RGBA;
      ctx.fillRect(drawX, drawY, STEP_X, STEP_Y);

      const pad = 4;
      minX = Math.min(minX, Math.max(0, Math.floor(drawX - pad)));
      minY = Math.min(minY, Math.max(0, Math.floor(drawY - pad)));
      maxX = Math.max(maxX, Math.min(PANEL_WIDTH, Math.ceil(drawX + STEP_X + pad)));
      maxY = Math.max(maxY, Math.min(panel.height, Math.ceil(drawY + STEP_Y + pad)));
    }

    for (const k of toRemove) panel.activeKeys.delete(k);

    if (maxX > minX && maxY > minY) {
      panel.lastDirtyRect = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }
  }

  let lastTime = performance.now();
  function tick(now) {
    const dt = Math.min(50, now - lastTime);
    lastTime = now;
    const dtFactor = dt / 16.6667;

    updatePanel(panels[0], now, dtFactor);
    updatePanel(panels[1], now, dtFactor);

    requestAnimationFrame(tick);
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rebuildAll, 200);
  });

  loadPhoto().then((img) => {
    photo = img;
    rebuildAll();
    requestAnimationFrame(tick);
  });
})();