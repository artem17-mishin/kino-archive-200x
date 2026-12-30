/* ============================================
   KINO ARCHIVE 200X
   DIGITAL GIRL PORTRAIT (Processing -> Canvas)
   Сразу отображается в виде цифр/символов по бокам.
   При наведении мыши символы разлетаются и возвращаются.
   Без анимации проявления по двойному клику и без подложки-фото.
   ============================================ */

(() => {
    "use strict";

    const canvas = document.getElementById("digital-portrait-bg");
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: false });

    const girl = new Image();
    girl.crossOrigin = "anonymous";
    girl.src = new URL("../images/favicon.jpg", document.currentScript.src).href;

    // Символы из скетча Processing (только цифры и буквы без фото-подложки)
    const ramp = ['E', 'R', 'V', 'S', 'I', 'N', 'G', '0', '1', '2', '3'];

    // Настройки сетки (адаптация stepX=6, stepY=9 под браузер)
    const stepX = 7;
    const stepY = 10;
    const fontSize = 10;

    // Настройки физики разлёта (из Processing)
    const scatterR = 85;    // радиус разлёта от курсора
    const scatterF = 1.15;  // сила отталкивания
    const springK  = 0.025; // пружина возврата
    const damp     = 0.86;  // затухание

    // Настройки потока/мерцания
    const flowSpeed = 18.0;
    const flowAmp   = 1.2;

    // Настройки цвета (адаптация punch)
    const contrast   = 1.3;
    const satK       = 1.45;
    const briK       = 1.2;
    const shadowLift = 65;

    let width = 0;
    let height = 0;
    let sides = [];
    let animationFrame = 0;
    let frame = 0;

    let mouseX = -1000;
    let mouseY = -1000;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function getSiteArea() {
        const shell = document.querySelector(".site-shell") || document.querySelector(".private-shell");
        if (shell) {
            const rect = shell.getBoundingClientRect();
            if (rect.width > 100 && rect.width < window.innerWidth - 40) {
                return { left: rect.left, right: rect.right };
            }
        }
        const centerWidth = Math.min(window.innerWidth * 0.68, 1080);
        return {
            left: (window.innerWidth - centerWidth) / 2,
            right: (window.innerWidth + centerWidth) / 2
        };
    }

    function punchColor(r, g, b) {
        // Контраст
        let rr = Math.max(0, Math.min(255, (r - 128) * contrast + 128));
        let gg = Math.max(0, Math.min(255, (g - 128) * contrast + 128));
        let bb = Math.max(0, Math.min(255, (b - 128) * contrast + 128));

        // Перевод в HSL-подобное усиление насыщенности и яркости
        const max = Math.max(rr, gg, bb);
        const min = Math.min(rr, gg, bb);
        const avg = (rr + gg + bb) / 3;

        rr = avg + (rr - avg) * satK;
        gg = avg + (gg - avg) * satK;
        bb = avg + (bb - avg) * satK;

        rr = Math.max(0, Math.min(255, rr * briK));
        gg = Math.max(0, Math.min(255, gg * briK));
        bb = Math.max(0, Math.min(255, bb * briK));

        // shadowLift (не даём теням уйти в полный чёрный)
        rr = Math.round(shadowLift + (rr / 255) * (255 - shadowLift));
        gg = Math.round(shadowLift + (gg / 255) * (255 - shadowLift));
        bb = Math.round(shadowLift + (bb / 255) * (255 - shadowLift));

        return { r: rr, g: gg, b: bb };
    }

    function buildSide(sideX, sideWidth, sideHeight) {
        const srcW = girl.naturalWidth;
        const srcH = girl.naturalHeight;
        const targetRatio = sideWidth / sideHeight;
        const srcRatio = srcW / srcH;

        let sx = 0, sy = 0, sw = srcW, sh = srcH;
        if (srcRatio > targetRatio) {
            sw = srcH * targetRatio;
            sx = (srcW - sw) / 2;
        } else {
            sh = srcW / targetRatio;
            sy = (srcH - sh) / 2;
        }

        const cols = Math.ceil(sideWidth / stepX);
        const rows = Math.ceil(sideHeight / stepY);

        const sample = document.createElement("canvas");
        sample.width = cols;
        sample.height = rows;
        const sctx = sample.getContext("2d", { willReadFrequently: true });
        sctx.drawImage(girl, sx, sy, sw, sh, 0, 0, cols, rows);

        const data = sctx.getImageData(0, 0, cols, rows).data;
        const cells = [];

        for (let cy = 0; cy < rows; cy++) {
            for (let cx = 0; cx < cols; cx++) {
                const i = (cy * cols + cx) * 4;
                const r0 = data[i];
                const g0 = data[i + 1];
                const b0 = data[i + 2];

                const bri = (r0 * 0.299 + g0 * 0.587 + b0 * 0.114);
                const c = punchColor(r0, g0, b0);

                // Осветляем сам символ (как charBright в Processing)
                const tr = Math.round(c.r + (255 - c.r) * 0.35);
                const tg = Math.round(c.g + (255 - c.g) * 0.35);
                const tb = Math.round(c.b + (255 - c.b) * 0.35);

                const baseIdx = Math.max(
                    0,
                    Math.min(
                        ramp.length - 1,
                        Math.round((1 - bri / 255) * (ramp.length - 1))
                    )
                );

                cells.push({
                    cx, cy,
                    x: sideX + cx * stepX + stepX / 2,
                    y: cy * stepY + stepY / 2,
                    color: `rgb(${tr},${tg},${tb})`,
                    bg: `rgba(${c.r},${c.g},${c.b},0.16)`,
                    baseIdx,
                    ox: 0, oy: 0,
                    vx: 0, vy: 0
                });
            }
        }

        return { x: sideX, width: sideWidth, cells };
    }

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = width + "px";
        canvas.style.height = height + "px";
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const site = getSiteArea();
        const leftW = Math.floor(site.left);
        const rightStart = Math.ceil(site.right);
        const rightW = width - rightStart;

        sides = [];
        if (leftW > 20) sides.push(buildSide(0, leftW, height));
        if (rightW > 20) sides.push(buildSide(rightStart, rightW, height));
    }

    function animate() {
        animationFrame = requestAnimationFrame(animate);
        frame++;

        ctx.fillStyle = "#050609";
        ctx.fillRect(0, 0, width, height);

        const phase0 = frame / flowSpeed;

        ctx.font = `bold ${fontSize}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        for (const side of sides) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(side.x, 0, side.width, height);
            ctx.clip();

            for (const p of side.cells) {
                const px = p.x + p.ox;
                const py = p.y + p.oy;

                if (!reducedMotion) {
                    const dx = px - mouseX;
                    const dy = py - mouseY;
                    const d = Math.hypot(dx, dy);

                    let fx = 0, fy = 0;
                    if (d < scatterR && d > 0.001) {
                        const f = (1 - d / scatterR) * scatterF;
                        fx = (dx / d) * f;
                        fy = (dy / d) * f;
                    }

                    p.vx = (p.vx + fx - p.ox * springK) * damp;
                    p.vy = (p.vy + fy - p.oy * springK) * damp;
                    p.ox += p.vx;
                    p.oy += p.vy;
                }

                const shift = reducedMotion ? 0 : Math.round(Math.sin(phase0 + p.cy * 0.3 + p.cx * 0.05) * flowAmp);
                const idx = Math.max(0, Math.min(ramp.length - 1, p.baseIdx + shift));
                const ch = ramp[idx];

                const drawX = p.x + p.ox;
                const drawY = p.y + p.oy;

                // Лёгкая цветная ячейка для читаемости силуэта
                ctx.fillStyle = p.bg;
                ctx.fillRect(drawX - stepX / 2, drawY - stepY / 2, stepX, stepY);

                // Сам символ/цифра
                ctx.fillStyle = p.color;
                ctx.fillText(ch, drawX, drawY);
            }

            ctx.restore();
        }
    }

    girl.onload = () => {
        resize();
        cancelAnimationFrame(animationFrame);
        animate();
    };

    girl.onerror = () => {
        console.error("Digital background: failed to load image", girl.src);
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
    }, { passive: true });
    window.addEventListener("pointerleave", () => {
        mouseX = -1000;
        mouseY = -1000;
    });
})();
