(() => {
    "use strict";

    const canvas = document.getElementById("digital-portrait-bg");
    if (!canvas) return;

    const isMobile = window.matchMedia("(max-width: 768px)").matches;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // На телефонах полностью отключаем тяжёлый canvas — боковые полосы рисует CSS (0% нагрузки на CPU)
    if (isMobile) {
        canvas.style.display = "none";
        return;
    }

    const lowEndDevice =
        reducedMotion ||
        (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
        (navigator.deviceMemory && navigator.deviceMemory <= 4);

    const ctx = canvas.getContext("2d", { alpha: false });
    const scriptSrc = document.currentScript ? document.currentScript.src : "";
    const imgSrc = scriptSrc
        ? new URL("../images/favicon.jpg", scriptSrc).href
        : "images/favicon.jpg";

    const girl = new Image();

    // Спокойная палитра символов без резкого мельтешения
    const ramp = [" ", ".", ":", "-", "=", "+", "o", "0"];
    const stepX = lowEndDevice ? 22 : 14;
    const stepY = lowEndDevice ? 26 : 18;
    const fontSize = lowEndDevice ? 12 : 11;

    const scatterR = lowEndDevice ? 0 : 75;
    const scatterF = 0.45;
    const springK  = 0.05;
    const damp     = 0.88;
    const flowSpeed = 160.0;
    const flowAmp   = 0.35;

    let width = 0, height = 0;
    let cells = [];
    let animationFrame = 0;
    let frame = 0;
    let mouseX = -1000, mouseY = -1000;
    let lastTime = 0;
    const frameInterval = lowEndDevice ? 1000 / 12 : 1000 / 24;

    const staticCanvas = document.createElement("canvas");
    const staticCtx = staticCanvas.getContext("2d", { alpha: false });

    function drawSoftFallback() {
        staticCtx.fillStyle = "#0b101b";
        staticCtx.fillRect(0, 0, width, height);
        const g = staticCtx.createRadialGradient(
            width * 0.5, height * 0.3, 30,
            width * 0.5, height * 0.5, Math.max(width, height) * 0.7
        );
        g.addColorStop(0, "rgba(59, 130, 246, 0.16)");
        g.addColorStop(1, "rgba(10, 15, 26, 0.95)");
        staticCtx.fillStyle = g;
        staticCtx.fillRect(0, 0, width, height);
        ctx.drawImage(staticCanvas, 0, 0);
    }

    function buildGrid() {
        const srcW = girl.naturalWidth;
        const srcH = girl.naturalHeight;
        if (!srcW || !srcH) {
            drawSoftFallback();
            return;
        }

        const targetRatio = width / height;
        const srcRatio = srcW / srcH;
        let sx = 0, sy = 0, sw = srcW, sh = srcH;
        if (srcRatio > targetRatio) {
            sw = srcH * targetRatio;
            sx = (srcW - sw) / 2;
        } else {
            sh = srcW / targetRatio;
            sy = (srcH - sh) / 2;
        }

        const cols = Math.ceil(width / stepX);
        const rows = Math.ceil(height / stepY);

        const sample = document.createElement("canvas");
        sample.width = cols;
        sample.height = rows;
        const sctx = sample.getContext("2d", { willReadFrequently: true });
        sctx.drawImage(girl, sx, sy, sw, sh, 0, 0, cols, rows);

        const data = sctx.getImageData(0, 0, cols, rows).data;
        cells = [];

        staticCtx.fillStyle = "#0b101b";
        staticCtx.fillRect(0, 0, width, height);

        for (let cy = 0; cy < rows; cy++) {
            for (let cx = 0; cx < cols; cx++) {
                const i = (cy * cols + cx) * 4;
                const r0 = data[i], g0 = data[i + 1], b0 = data[i + 2];
                const bri = r0 * 0.299 + g0 * 0.587 + b0 * 0.114;

                // Мягкие приглушённые оттенки (не бьют по глазам)
                const r = Math.round(65 + (r0 / 255) * 95);
                const g = Math.round(85 + (g0 / 255) * 105);
                const b = Math.round(115 + (b0 / 255) * 115);

                const x = cx * stepX + stepX / 2;
                const y = cy * stepY + stepY / 2;

                const baseIdx = Math.max(0, Math.min(
                    ramp.length - 1,
                    Math.round((1 - bri / 255) * (ramp.length - 1))
                ));

                staticCtx.fillStyle = `rgba(${r},${g},${b},0.08)`;
                staticCtx.fillRect(x - stepX / 2, y - stepY / 2, stepX, stepY);

                cells.push({
                    cx, cy, x, y,
                    color: `rgb(${r},${g},${b})`,
                    baseIdx,
                    ox: 0, oy: 0, vx: 0, vy: 0
                });
            }
        }
    }

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;

        const dpr = 1;
        canvas.width = width;
        canvas.height = height;
        canvas.style.width = width + "px";
        canvas.style.height = height + "px";
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        staticCanvas.width = width;
        staticCanvas.height = height;

        buildGrid();
    }

    function animate(now) {
        if (document.hidden) {
            animationFrame = requestAnimationFrame(animate);
            return;
        }
        animationFrame = requestAnimationFrame(animate);
        if (now - lastTime < frameInterval) return;
        lastTime = now;
        frame++;

        ctx.drawImage(staticCanvas, 0, 0);

        const phase0 = frame / flowSpeed;
        ctx.font = `${fontSize}px Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        for (let i = 0; i < cells.length; i++) {
            const p = cells[i];

            if (!reducedMotion && scatterR > 0) {
                const dx = (p.x + p.ox) - mouseX;
                const dy = (p.y + p.oy) - mouseY;
                const dSq = dx * dx + dy * dy;

                let fx = 0, fy = 0;
                if (dSq < scatterR * scatterR && dSq > 0.01) {
                    const d = Math.sqrt(dSq);
                    const f = (1 - d / scatterR) * scatterF;
                    fx = (dx / d) * f;
                    fy = (dy / d) * f;
                }

                if (fx !== 0 || fy !== 0 || Math.abs(p.ox) > 0.05 || Math.abs(p.oy) > 0.05) {
                    p.vx = (p.vx + fx - p.ox * springK) * damp;
                    p.vy = (p.vy + fy - p.oy * springK) * damp;
                    p.ox += p.vx;
                    p.oy += p.vy;
                } else {
                    p.ox = 0; p.oy = 0; p.vx = 0; p.vy = 0;
                }
            }

            const wave = reducedMotion ? 0 : Math.sin(phase0 + p.cy * 0.1 + p.cx * 0.03) * flowAmp;
            const idx = Math.max(0, Math.min(ramp.length - 1, p.baseIdx + Math.round(wave)));
            const ch = ramp[idx];

            if (ch !== " ") {
                ctx.fillStyle = p.color;
                ctx.fillText(ch, p.x + p.ox, p.y + p.oy);
            }
        }
    }

    function start() {
        resize();
        cancelAnimationFrame(animationFrame);
        animationFrame = requestAnimationFrame(animate);
    }

    girl.onload = start;
    girl.onerror = () => {
        resize();
        drawSoftFallback();
    };
    girl.src = imgSrc;

    if (girl.complete && girl.naturalWidth) start();

    let resizeTimer;
    window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resize, 200);
    });

    if (!lowEndDevice) {
        window.addEventListener("pointermove", (e) => {
            mouseX = e.clientX;
            mouseY = e.clientY;
        }, { passive: true });
        window.addEventListener("pointerleave", () => {
            mouseX = -1000;
            mouseY = -1000;
        });
    }
})();
