/**
 * Оптимизированный фон с текстовой мозаикой для kino-archive-200x
 * - Фото вписывается по центру (contain, scale ~0.85 от высоты экрана)
 * - Боковые поля: размытое продолжение краёв + тёмно-синяя вуаль rgba(18,52,102,0.5)
 * - Сплошная мозаика по всему экрану (без чёрных полос)
 * - Плавный магнит (lerp + пружина с демпфированием)
 * - Оптимизация: базовый offscreen canvas + перерисовка только затронутых клеток + rAF с delta-time + debounce resize
 * - Медленное перетекание букв по синусоиде
 */
(function () {
  const CANVAS_ID = 'kino-bg';
  // Набор символов для мозаики (можно заменить на свой, например из названия сайта)
  const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const IMAGE_SRC = window.KINO_BG_IMAGE || 'img/bg-photo.jpg'; // Путь к вашему фото

  // Параметры сетки (увеличены для производительности)
  const STEP_X = 12;
  const STEP_Y = 16;

  // Параметры магнита и физики
  const MAGNET_RADIUS = 120;
  const MAGNET_BUFFER = 20;
  const MAGNET_FORCE = 1.2;
  const SPRING = 0.02;
  const DAMP = 0.87;
  const LERP_FACTOR = 0.1;

  // Параметры анимации течения букв
  const FLOW_SPEED = 0.002;
  const FLOW_AMP = 1.5;

  let canvas = document.getElementById(CANVAS_ID);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = CANVAS_ID;
    document.body.prepend(canvas);
  }
  const ctx = canvas.getContext('2d', { alpha: false });

  // Базовый (offscreen) canvas для статичной мозаики
  const baseCanvas = document.createElement('canvas');
  const baseCtx = baseCanvas.getContext('2d', { alpha: false });

  // Временный canvas для сэмплирования цветов (фото + размытые края + вуаль)
  const sampleCanvas = document.createElement('canvas');
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  let width = 0;
  let height = 0;
  let cols = 0;
  let rows = 0;
  let cells = [];
  let activeIndices = new Set();

  // Состояние курсора
  let mouseX = -9999;
  let mouseY = -9999;
  let targetX = -9999;
  let targetY = -9999;
  let isMouseActive = false;

  // Картинка
  const img = new Image();
  img.crossOrigin = 'anonymous';
  let imgLoaded = false;

  img.onload = function () {
    imgLoaded = true;
    buildScene();
  };
  img.onerror = function () {
    // Если фото не найдено, строим красивый тёмно-синий градиентный фон-мозаику
    imgLoaded = false;
    buildScene();
  };
  img.src = IMAGE_SRC;

  // Отслеживание мыши
  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (!isMouseActive) {
      targetX = mouseX;
      targetY = mouseY;
      isMouseActive = true;
    }
  }, { passive: true });

  window.addEventListener('mouseleave', () => {
    isMouseActive = false;
    mouseX = -9999;
    mouseY = -9999;
  }, { passive: true });

  // Debounce на resize (200ms)
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      buildScene();
    }, 200);
  }, { passive: true });

  /**
   * Подготовка фона: фото в режиме contain (0.85 от высоты) по центру,
   * по бокам — размытое продолжение краёв + тёмно-синяя вуаль rgba(18,52,102,0.5)
   */
  function renderSampleBackground(w, h) {
    sampleCanvas.width = w;
    sampleCanvas.height = h;

    // 1. Заливка базовым тёмно-синим градиентом (на случай прозрачности или отсутствия фото)
    const grad = sampleCtx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgb(10, 28, 56)');
    grad.addColorStop(0.5, 'rgb(18, 52, 102)');
    grad.addColorStop(1, 'rgb(10, 28, 56)');
    sampleCtx.fillStyle = grad;
    sampleCtx.fillRect(0, 0, w, h);

    let photoRect = { x: 0, y: 0, w: 0, h: 0 };

    if (imgLoaded && img.naturalWidth > 0 && img.naturalHeight > 0) {
      // 2. Размытое продолжение краёв на весь canvas
      sampleCtx.save();
      sampleCtx.filter = 'blur(26px)';
      const bgScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * 1.1;
      const bw = img.naturalWidth * bgScale;
      const bh = img.naturalHeight * bgScale;
      sampleCtx.drawImage(img, (w - bw) / 2, (h - bh) / 2, bw, bh);
      sampleCtx.restore();

      // 3. Тёмно-синяя вуаль поверх боковых (размытых) областей
      sampleCtx.fillStyle = 'rgba(18, 52, 102, 0.5)';
      sampleCtx.fillRect(0, 0, w, h);

      // 4. Основное фото по центру в режиме contain с коэффициентом ~0.85 от высоты экрана
      const scaleH = (h * 0.85) / img.naturalHeight;
      const scaleW = (w * 0.95) / img.naturalWidth;
      const scale = Math.min(scaleH, scaleW);
      const pw = img.naturalWidth * scale;
      const ph = img.naturalHeight * scale;
      const px = (w - pw) / 2;
      const py = (h - ph) / 2;

      photoRect = { x: px, y: py, w: pw, h: ph };
      sampleCtx.drawImage(img, px, py, pw, ph);
    }

    return photoRect;
  }

  /**
   * Сборка сетки клеток и отрисовка базового offscreen canvas
   */
  function buildScene() {
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = width;
    canvas.height = height;
    baseCanvas.width = width;
    baseCanvas.height = height;

    const photoRect = renderSampleBackground(width, height);
    const imgData = sampleCtx.getImageData(0, 0, width, height).data;

    cols = Math.ceil(width / STEP_X);
    rows = Math.ceil(height / STEP_Y);
    cells = new Array(cols * rows);
    activeIndices.clear();

    // Подготовка базового canvas
    baseCtx.fillStyle = 'rgb(12, 32, 64)';
    baseCtx.fillRect(0, 0, width, height);
    baseCtx.font = 'bold 13px Consolas, "Courier New", monospace';
    baseCtx.textAlign = 'center';
    baseCtx.textBaseline = 'middle';

    let i = 0;
    for (let cy = 0; cy < rows; cy++) {
      const y = cy * STEP_Y + STEP_Y * 0.5;
      const sy = Math.min(height - 1, Math.max(0, Math.floor(y)));

      for (let cx = 0; cx < cols; cx++) {
        const x = cx * STEP_X + STEP_X * 0.5;
        const sx = Math.min(width - 1, Math.max(0, Math.floor(x)));
        const idx = (sy * width + sx) * 4;

        let r = imgData[idx];
        let g = imgData[idx + 1];
        let b = imgData[idx + 2];

        const insidePhoto = imgLoaded &&
          x >= photoRect.x && x <= photoRect.x + photoRect.w &&
          y >= photoRect.y && y <= photoRect.y + photoRect.h;

        if (!insidePhoto) {
          // Усреднённый тёмно-синий цвет с лёгким градиентом по бокам
          const edgeDist = Math.abs(x - width / 2) / (width / 2);
          r = Math.round(r * 0.45 + 18 * 0.55);
          g = Math.round(g * 0.45 + 52 * 0.55);
          b = Math.round(b * 0.5 + (102 - edgeDist * 20) * 0.5);
        }

        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const baseIdx = Math.floor(lum * (CHARS.length - 1));
        const color = `rgb(${r},${g},${b})`;

        cells[i] = {
          cx,
          cy,
          x,
          y,
          ox: 0,
          oy: 0,
          vx: 0,
          vy: 0,
          baseIdx,
          curCharIdx: baseIdx,
          color
        };

        baseCtx.fillStyle = color;
        baseCtx.fillText(CHARS[baseIdx], x, y);
        i++;
      }
    }

    // Копируем базовый слой на видимый canvas
    ctx.drawImage(baseCanvas, 0, 0);
  }

  /**
   * Очистка и перерисовка одной клетки на видимом canvas
   */
  function redrawCell(cell, time) {
    const clearX = Math.floor(cell.x - STEP_X * 0.6);
    const clearY = Math.floor(cell.y - STEP_Y * 0.6);
    const clearW = Math.ceil(STEP_X * 1.2);
    const clearH = Math.ceil(STEP_Y * 1.2);

    // Восстанавливаем фон под клеткой из базового слоя (обрезка)
    ctx.fillStyle = 'rgb(12, 32, 64)';
    ctx.fillRect(clearX, clearY, clearW, clearH);

    // Синусоидальное перетекание буквы
    const offset = Math.round(Math.sin(time * FLOW_SPEED + cell.cy * 0.3 + cell.cx * 0.05) * FLOW_AMP);
    const charIdx = (cell.baseIdx + offset + CHARS.length) % CHARS.length;
    cell.curCharIdx = charIdx;

    ctx.fillStyle = cell.color;
    ctx.fillText(CHARS[charIdx], cell.x + cell.ox, cell.y + cell.oy);
  }

  let lastTime = performance.now();

  function animate(now) {
    const dt = Math.min((now - lastTime) / 16.67, 2.5); // нормализация к 60fps
    lastTime = now;

    if (cells.length === 0) {
      requestAnimationFrame(animate);
      return;
    }

    // 1. Плавное приближение позиции магнита (lerp)
    targetX += (mouseX - targetX) * LERP_FACTOR * dt;
    targetY += (mouseY - targetY) * LERP_FACTOR * dt;

    const range = MAGNET_RADIUS + MAGNET_BUFFER;
    const minCx = Math.max(0, Math.floor((targetX - range) / STEP_X));
    const maxCx = Math.min(cols - 1, Math.ceil((targetX + range) / STEP_X));
    const minCy = Math.max(0, Math.floor((targetY - range) / STEP_Y));
    const maxCy = Math.min(rows - 1, Math.ceil((targetY + range) / STEP_Y));

    // Добавляем в обработку клетки в радиусе R + буфер 20px от курсора
    if (isMouseActive) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const rowOffset = cy * cols;
        for (let cx = minCx; cx <= maxCx; cx++) {
          activeIndices.add(rowOffset + cx);
        }
      }
    }

    // Настройка шрифта один раз на кадр
    ctx.font = 'bold 13px Consolas, "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 2. Обновляем только потревоженные клетки
    const rSq = MAGNET_RADIUS * MAGNET_RADIUS;
    for (const idx of activeIndices) {
      const cell = cells[idx];
      if (!cell) continue;

      const dx = cell.x - targetX;
      const dy = cell.y - targetY;
      const distSq = dx * dx + dy * dy;

      if (isMouseActive && distSq < rSq && distSq > 0.01) {
        const dist = Math.sqrt(distSq);
        const force = (1 - dist / MAGNET_RADIUS) * MAGNET_FORCE;
        cell.vx += (dx / dist) * force * dt;
        cell.vy += (dy / dist) * force * dt;
      }

      // Пружина с демпфированием для плавного возврата на место
      cell.vx = (cell.vx - cell.ox * SPRING * dt) * Math.pow(DAMP, dt);
      cell.vy = (cell.vy - cell.oy * SPRING * dt) * Math.pow(DAMP, dt);

      cell.ox += cell.vx * dt;
      cell.oy += cell.vy * dt;

      // Перерисовываем клетку
      redrawCell(cell, now);

      // Если клетка практически вернулась и успокоилась — убираем из активных
      const stillMoving = Math.abs(cell.ox) > 0.08 || Math.abs(cell.oy) > 0.08 ||
                          Math.abs(cell.vx) > 0.08 || Math.abs(cell.vy) > 0.08;
      if (!stillMoving && (!isMouseActive || distSq >= rSq)) {
        cell.ox = 0;
        cell.oy = 0;
        cell.vx = 0;
        cell.vy = 0;
        // Возвращаем исходный кусок из baseCanvas
        const cx0 = Math.floor(cell.x - STEP_X * 0.6);
        const cy0 = Math.floor(cell.y - STEP_Y * 0.6);
        const cw0 = Math.ceil(STEP_X * 1.2);
        const ch0 = Math.ceil(STEP_Y * 1.2);
        ctx.drawImage(baseCanvas, cx0, cy0, cw0, ch0, cx0, cy0, cw0, ch0);
        activeIndices.delete(idx);
      }
    }

    requestAnimationFrame(animate);
  }

  // Первоначальный запуск
  requestAnimationFrame(animate);
})();
