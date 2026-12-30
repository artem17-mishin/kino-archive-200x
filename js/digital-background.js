
/* KINO ARCHIVE 200X — CALM SYMMETRIC DIGITAL MOSAIC */
(() => {
    'use strict';

    const canvas = document.getElementById('digital-portrait-bg');
    if (!canvas) return;

    const ctx = canvas.getContext('2d', {
        alpha: true,
        desynchronized: true
    });

    if (!ctx) return;

    // Исходное изображение девушки
    const girl = new Image();
    girl.decoding = 'async';
    girl.src = new URL('../images/favicon.jpg', document.currentScript.src).href;

    const chars = ['0', '1', 'E', 'R', 'V', 'S', 'I', 'N', 'G'];

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarsePointer = window.matchMedia('(pointer: coarse)');

    const state = {
        w: 0,
        h: 0,
        dpr: 1,
        cells: [],
        panels: [],
        mx: -9999,
        my: -9999,
        last: 0,
        frame: 0,
        raf: 0,
        visible: true
    };

    const FPS = 30;
    const FRAME_MS = 1000 / FPS;

    // Получаем размеры центрального сайта
    function getLayout() {
        const shell = document.querySelector('.site-shell, .private-shell');

        if (!shell || state.w <= 760) {
            return {
                mobile: true,
                left: 0,
                right: state.w,
                width: state.w
            };
        }

        const rect = shell.getBoundingClientRect();

        const left = Math.max(0, rect.left);
        const right = Math.min(state.w, rect.right);

        // Обе боковые области получают одинаковую ширину
        const width = Math.max(left, state.w - right);

        return {
            mobile: false,
            left: 0,
            right: state.w - width,
            width
        };
    }

    // Создаём одинаковую картинку для обеих сторон
    function createPanel(width, height, mobile) {
        const panel = document.createElement('canvas');

        panel.width = Math.max(1, Math.round(width));
        panel.height = Math.max(1, Math.round(height));

        const pctx = panel.getContext('2d', {
            willReadFrequently: true
        });

        if (!pctx) return null;

        const iw = girl.naturalWidth;
        const ih = girl.naturalHeight;

        const scale = Math.max(width / iw, height / ih);

        const drawW = iw * scale;
        const drawH = ih * scale;

        const drawX = (width - drawW) / 2;
        const drawY = (height - drawH) / 2;

        pctx.drawImage(girl, drawX, drawY, drawW, drawH);

        const cellSizeX = mobile ? 11 : 9;
        const cellSizeY = mobile ? 13 : 11;

        const cols = Math.ceil(width / cellSizeX);
        const rows = Math.ceil(height / cellSizeY);

        const sample = document.createElement('canvas');
        sample.width = cols;
        sample.height = rows;

        const sctx = sample.getContext('2d', {
            willReadFrequently: true
        });

        sctx.drawImage(panel, 0, 0, cols, rows);

        const pixels = sctx.getImageData(
            0, 0, cols, rows
        ).data;

        const cells = [];

        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const i = (y * cols + x) * 4;

                const r = pixels[i];
                const g = pixels[i + 1];
                const b = pixels[i + 2];

                const brightness =
                    r * 0.299 +
                    g * 0.587 +
                    b * 0.114;

                const index = Math.max(
                    0,
                    Math.min(
                        chars.length - 1,
                        Math.round(
                            (1 - brightness / 255) *
                            (chars.length - 1)
                        )
                    )
                );

                cells.push({
                    x: x * cellSizeX + cellSizeX / 2,
                    y: y * cellSizeY + cellSizeY / 2,
                    sx: cellSizeX,
                    sy: cellSizeY,
                    index,
                    ox: 0,
                    oy: 0,
                    vx: 0,
                    vy: 0
                });
            }
        }

        return {
            image: panel,
            cells,
            width,
            height
        };
    }

    // Пересобираем мозаику при изменении размеров экрана
    function resize() {
        state.w = window.innerWidth;
        state.h = window.innerHeight;

        state.dpr = Math.min(
            window.devicePixelRatio || 1,
            1.25
        );

        canvas.width = Math.round(state.w * state.dpr);
        canvas.height = Math.round(state.h * state.dpr);

        canvas.style.width = state.w + 'px';
        canvas.style.height = state.h + 'px';

        ctx.setTransform(
            state.dpr, 0, 0,
            state.dpr, 0, 0
        );

        if (!girl.complete || !girl.naturalWidth) return;

        const layout = getLayout();

        if (layout.mobile) {
            const panel = createPanel(
                state.w,
                state.h,
                true
            );

            state.panels = panel ? [{
                x: 0,
                panel
            }] : [];

        } else {
            const width = Math.max(1, layout.width);

            // ОДИН И ТОТ ЖЕ РИСУНОК НА ОБЕИХ СТОРОНАХ
            const panel = createPanel(
                width,
                state.h,
                false
            );

            state.panels = panel ? [
                {
                    x: 0,
                    panel
                },
                {
                    x: state.w - width,
                    panel
                }
            ] : [];
        }

        state.cells = [];

        for (const item of state.panels) {
            for (const cell of item.panel.cells) {
                state.cells.push({
                    ...cell,
                    x: cell.x + item.x
                });
            }
        }
    }

    // Плавное движение цифровых символов
    function updateCell(p, calm, mobile) {
        if (calm || mobile) {
            p.ox *= 0.85;
            p.oy *= 0.85;
            p.vx = 0;
            p.vy = 0;
            return;
        }

        const dx = p.x + p.ox - state.mx;
        const dy = p.y + p.oy - state.my;

        const distance = Math.sqrt(dx * dx + dy * dy);
        const radius = 105;

        if (distance < radius && distance > 0.1) {
            const force = (1 - distance / radius) * 0.75;

            p.vx += (dx / distance) * force;
            p.vy += (dy / distance) * force;
        }

        // Пружинное возвращение без резких скачков
        p.vx = (p.vx - p.ox * 0.045) * 0.82;
        p.vy = (p.vy - p.oy * 0.045) * 0.82;

        p.ox += p.vx;
        p.oy += p.vy;

        p.ox = Math.max(-24, Math.min(24, p.ox));
        p.oy = Math.max(-24, Math.min(24, p.oy));
    }

    // Отрисовка
    function draw(now) {
        state.raf = requestAnimationFrame(draw);

        if (
            !state.visible ||
            document.hidden ||
            now - state.last < FRAME_MS
        ) return;

        state.last = now;
        state.frame++;

        ctx.clearRect(0, 0, state.w, state.h);

        const mobile = state.w <= 760;
        const calm = reducedMotion.matches;

        // Сначала показываем фотографию
        // Она одинаковая на левой и правой сторонах
        for (const item of state.panels) {
            ctx.globalAlpha = mobile ? 0.28 : 0.48;

            ctx.drawImage(
                item.panel.image,
                item.x,
                0,
                item.panel.width,
                item.panel.height
            );
        }

        ctx.globalAlpha = 1;

        const flow = state.frame * 0.012;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = mobile
            ? '10px monospace'
            : '11px monospace';

        for (const p of state.cells) {
            updateCell(p, calm, mobile);

            const wave = calm
                ? 0
                : Math.sin(flow + p.y * 0.004 + p.x * 0.002) * 0.25;

            const index = Math.max(
                0,
                Math.min(
                    chars.length - 1,
                    p.index + Math.round(wave)
                )
            );

            const x = p.x + p.ox;
            const y = p.y + p.oy;

            ctx.fillStyle = mobile
                ? 'rgba(80, 160, 220, 0.10)'
                : 'rgba(80, 160, 220, 0.13)';

            ctx.fillRect(
                x - p.sx / 2,
                y - p.sy / 2,
                p.sx,
                p.sy
            );

            ctx.fillStyle = mobile
                ? 'rgba(155, 210, 245, 0.55)'
                : 'rgba(165, 220, 255, 0.75)';

            ctx.fillText(chars[index], x, y);
        }

        ctx.globalAlpha = 1;
    }

    let resizeTimer;

    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);

        resizeTimer = setTimeout(resize, 150);
    }, { passive: true });

    if (!coarsePointer.matches) {
        window.addEventListener('pointermove', event => {
            state.mx = event.clientX;
            state.my = event.clientY;
        }, { passive: true });

        window.addEventListener('pointerleave', () => {
            state.mx = -9999;
            state.my = -9999;
        }, { passive: true });
    }

    document.addEventListener('visibilitychange', () => {
        state.visible = !document.hidden;
    });

    girl.onload = () => {
        resize();

        if (!state.raf) {
            state.raf = requestAnimationFrame(draw);
        }
    };

    girl.onerror = () => {
        console.error('Не удалось загрузить images/favicon.jpg');
        canvas.style.display = 'none';
    };

})();
