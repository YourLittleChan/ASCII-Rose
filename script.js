"use strict";

/* ---------- настройки (можно крутить) ---------- */
const HUD_NAME = "rose.py";   // подпись слева внизу
const HUD_YEAR = 2026;
const COLS = 92;              // ширина конверта в символах
const REVEAL_MS = 2200;       // сколько конверт «проявляется»
const READY_MS = REVEAL_MS + 600; // с этого момента на сердце можно нажимать

// тайминги после клика (мс)
const T_BURST = 380;
const T_FLAP = [300, 1500];
const T_DISSOLVE = [1500, 3700];
const T_STEM = [2900, 4000];
const T_LEAF_L = [3700, 4500];
const T_LEAF_R = [4000, 4800];
const T_BLOOM = [4200, 7800];
const T_TEXT = [6600, 8800];

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';
const SCRIPT = '"Pinyon Script", "Snell Roundhand", "Apple Chancery", "Lucida Calligraphy", "Monotype Corsiva", "URW Chancery L", cursive';

// наборы символов
const FLAP = "$&@8S%#B0QOsaceunrvxz";
const SIDE = "/\\|()[]{}";
const LOW = "<>-=+:;~_.,";
const BACK = "<>-=:+/\\{}|";
const DUST = "/\\'`.,:";
const HEARTCH = "$&8@S%#B0Q";
const BLOOM_SYM = "$&8@S%#QB0O";
const BLOOM_LET = "abcdefghijklmnopqrstuvwxyz";
const BLOOM_PUN = ".|()/-:";

// цвета
const PINK = [255, 105, 165];
const VIOLET = [218, 128, 236];
const RED = [236, 48, 64];
const RED_HI = [255, 120, 128];

/* ---------- утилиты ---------- */
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (t, r) => clamp01((t - r[0]) / (r[1] - r[0]));
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeIn = t => t * t;
const frac = v => v - Math.floor(v);
const hash = (a, b, c = 0) => frac(Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453);
const pick = (set, v) => set[Math.floor(frac(v) * set.length)];

function rgba(r, g, b, a) {
    a = a < 0 ? 0 : a > 1 ? 1 : a;
    return "rgba(" + (r | 0) + "," + (g | 0) + "," + (b | 0) + "," + a.toFixed(2) + ")";
}

/* ---------- состояние ---------- */
const canvas = document.getElementById("roseCanvas");
const ctx = canvas.getContext("2d");

let W = 0, H = 0, S = 0, dpr = 1;
let env = null;         // раскладка конверта
let rose = null;        // раскладка розы
let cells = [];         // клетки конверта
let aboveCells = [];    // клетки над конвертом (для поднятого клапана)
let stars = [];
let particles = [];

let startTime = performance.now();
let clickAt = 0;
let opened = false;

let lastTime = performance.now();
let fps = 60;
let glyphs = 0;
let hudGlyphs = 0;
let hudFps = 60;
let hudStamp = 0;

/* ============================================================
   раскладка
   ============================================================ */
function buildLayout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    S = Math.min(H, W * 1.25); // «рабочая» единица: на телефоне и на ПК композиция одинаковая

    /* --- конверт --- */
    const ew = Math.min(W * 0.84, S * 0.83);
    const eh = ew / 1.34;
    const cw = ew / COLS;
    const font = cw / 0.6;
    const chh = font * 1.05;
    const rows = Math.max(10, Math.floor(eh / chh));

    env = { w: ew, h: rows * chh, x: (W - ew) / 2, y: 0, cw, ch: chh, font, rows, cx: W / 2, cy: 0 };
    env.y = H * 0.42 - env.h / 2;
    env.cy = env.y + env.h / 2;

    cells = [];
    aboveCells = [];

    // обе складки конверта — это диагонали прямоугольника
    const K = (env.w * env.h) / Math.hypot(env.w, env.h);

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < COLS; c++) {
            const nx = (c + 0.5) / COLS;
            const ny = (r + 0.5) / rows;
            const d1 = Math.abs(ny - nx) * K;
            const d2 = Math.abs(ny - (1 - nx)) * K;

            cells.push({
                c, r,
                x: env.x + c * cw,
                y: env.y + r * chh,
                mx: env.x + (c + 0.5) * cw,
                my: env.y + (r + 0.5) * chh,
                edge: r === 0 || r === rows - 1 || c === 0 || c === COLS - 1,
                flapOrig: ny < Math.min(nx, 1 - nx),
                bottom: ny > Math.max(nx, 1 - nx),
                left: nx < 0.5,
                fold: Math.min(d1, d2) < chh * 0.55,
                foldCh: d1 < d2 ? "\\" : "/",
                r1: hash(c, r, 1),
                r2: hash(c, r, 2),
                r3: hash(c, r, 3)
            });
        }
    }

    const rowsAbove = Math.ceil(env.h / 2 / chh) + 1;
    for (let r = -rowsAbove; r < 0; r++) {
        for (let c = 0; c < COLS; c++) {
            aboveCells.push({
                above: true,
                c, r,
                x: env.x + c * cw,
                y: env.y + r * chh,
                mx: env.x + (c + 0.5) * cw,
                my: env.y + (r + 0.5) * chh,
                r1: hash(c, r, 1),
                r2: hash(c, r, 2),
                r3: hash(c, r, 3)
            });
        }
    }

    /* --- роза --- */
    const rf = Math.max(9, S * 0.0118);
    const offY = (H - 0.8 * S) * 0.25;

    rose = {
        cx: W / 2,
        font: rf,
        cw: rf * 0.62,
        ch: rf * 1.05,
        headTop: offY + S * 0.01,
        headW: Math.min(S * 0.35, W * 0.7),
        headH: S * 0.335,
        stemTop: offY + S * 0.03,
        stemBottom: offY + S * 0.665,
        textY: offY + S * 0.745,
        leaves: []
    };

    const lyL = offY + S * 0.465;
    const lyR = offY + S * 0.385;
    const lxL = stemX(lyL);
    const lxR = stemX(lyR);

    rose.leaves.push({
        bx: lxL, by: lyL,
        tx: lxL - S * 0.127, ty: lyL - S * 0.0625,
        w: S * 0.03, ch: "\\"
    });
    rose.leaves.push({
        bx: lxR, by: lyR,
        tx: lxR + S * 0.121, ty: lyR - S * 0.065,
        w: S * 0.03, ch: "/"
    });

    createStars();
}

function stemX(y) {
    const t = clamp01((y - rose.stemTop) / (rose.stemBottom - rose.stemTop));
    return rose.cx + S * (0.012 - 0.028 * t);
}

function createStars() {
    stars = [];
    const amount = Math.floor((W * H) / 8500);

    for (let i = 0; i < amount; i++) {
        stars.push({
            x: Math.random() * W,
            y: Math.random() * H,
            size: Math.random() * 1.5 + 0.3,
            alpha: Math.random() * 0.7 + 0.15,
            speed: Math.random() * 0.003 + 0.001,
            plus: Math.random() < 0.05
        });
    }
}

function drawStars(time) {
    for (const s of stars) {
        const flicker = Math.sin(time * s.speed + s.x) * 0.2;
        const a = Math.max(0.05, s.alpha + flicker);
        ctx.fillStyle = "rgba(210,210,225," + a.toFixed(2) + ")";

        if (s.plus) {
            ctx.fillRect(s.x - 2.5, s.y, 5, 1);
            ctx.fillRect(s.x, s.y - 2.5, 1, 5);
        } else {
            ctx.fillRect(s.x, s.y, s.size, s.size);
        }
    }
}

/* ============================================================
   конверт
   ============================================================ */

// лежит ли точка внутри поднятого клапана (f: 1 — закрыт, 0 — стоит ребром, -1 — откинут вверх)
function inFlap(px, py, f) {
    const a = (f * env.h) / 2;
    if (Math.abs(a) < 3) return false;

    const t = (py - env.y) / a;
    if (t < 0 || t > 1) return false;

    return Math.abs(px - env.cx) <= (env.w / 2) * (1 - t);
}

// розовое свечение вокруг конверта
function drawHalo(rv, a, time) {
    if (a <= 0.01) return;

    const glow = 0.8 + Math.sin(time * 0.003) * 0.2;

    ctx.save();
    ctx.shadowColor = "rgba(255,105,165," + (0.5 * a * glow).toFixed(3) + ")";
    ctx.shadowBlur = 42 * dpr;
    ctx.fillStyle = "#000";
    ctx.fillRect(env.x - 2, env.y - 2, env.w * rv + 4, env.h + 4);
    ctx.restore();
}

// rv — насколько проявлен конверт (0..1), f — клапан, d — рассыпание (0..1)
function drawEnvelope(rv, f, d, time) {
    ctx.font = env.font + "px " + MONO;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    const front = rv * COLS;
    const bucket = Math.floor(time / 200);

    const render = cell => {
        if (cell.c > front) return;
        if (cell.y < -env.ch) return;

        let ch, R, G, B, a;

        if (cell.above) {
            // откинутый клапан (вид с изнанки)
            if (f >= 0 || !inFlap(cell.mx, cell.my, f)) return;
            ch = pick(BACK, cell.r1 + bucket * 0.37);
            R = 196; G = 196; B = 206; a = 0.62;
        } else if (cell.edge) {
            ch = cell.r === 0 || cell.r === env.rows - 1 ? "/" : pick("/\\|", cell.r2);
            R = 205; G = 205; B = 214; a = 0.8;
        } else if (cell.fold) {
            ch = cell.foldCh;
            R = 96; G = 98; B = 108; a = 0.38;
        } else if (cell.flapOrig && inFlap(cell.mx, cell.my, f)) {
            // клапан: плотные «тяжёлые» символы
            ch = pick(FLAP, cell.r1 + bucket * 0.618);
            R = 226; G = 216; B = 218;
            a = 0.92 * (0.55 + 0.45 * Math.max(f, 0));
        } else if (cell.flapOrig) {
            // «карман» под поднятым клапаном
            ch = pick(LOW, cell.r2);
            R = 112; G = 114; B = 124; a = 0.24;
        } else if (cell.bottom) {
            ch = pick(LOW, cell.r1);
            R = 150; G = 153; B = 164; a = 0.36 + 0.2 * cell.r2;
        } else {
            ch = pick(SIDE, cell.r1);
            const k = cell.left ? 0.9 : 1;
            R = 168 * k; G = 171 * k; B = 182 * k;
            a = 0.48 + 0.28 * cell.r2;
        }

        // розовая кромка во время «проявления»
        if (rv < 1) {
            const dist = front - cell.c;
            if (dist < 9) {
                const t = Math.max(0, dist / 9);
                ch = pick(FLAP, cell.r1 + bucket * 0.618);
                R = PINK[0] + (R - PINK[0]) * t;
                G = PINK[1] + (G - PINK[1]) * t;
                B = PINK[2] + (B - PINK[2]) * t;
                a = 1 - (1 - a) * t;
            }
        }

        // редкие вспышки
        if (cell.r2 > 0.985 && ((bucket + cell.c) & 3) === 0) {
            a = Math.min(1, a * 1.7);
        }

        let x = cell.x;
        let y = cell.y;

        // рассыпание
        if (d > 0) {
            const local = clamp01((d - cell.r1 * 0.55) / 0.45);
            if (local >= 1) return;
            if (local > 0.2) ch = pick(DUST, cell.r2 * 7 + bucket * 0.2);
            a *= 1 - local;
            x += (cell.r2 - 0.5) * 34 * local;
            y += local * local * (24 + 70 * cell.r3) - local * 8 * cell.r1;
        }

        ctx.fillStyle = rgba(R, G, B, a);
        ctx.fillText(ch, x, y);
        glyphs++;
    };

    for (const cell of cells) render(cell);
    if (f < 0) for (const cell of aboveCells) render(cell);
}

// розовая «пыль» перед фронтом проявления
function drawFrontDust(rv) {
    ctx.font = env.font + "px " + MONO;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    const fx = env.x + rv * env.w;

    for (let k = 0; k < 26; k++) {
        const x = fx + Math.random() * env.cw * 8;
        const y = env.y + Math.random() * env.h;
        ctx.fillStyle = rgba(PINK[0], PINK[1], PINK[2], 0.15 + Math.random() * 0.5);
        ctx.fillText(pick(FLAP, Math.random()), x, y);
        glyphs++;
    }
}

/* ============================================================
   сердце
   ============================================================ */
function forEachHeartCell(scale, fn) {
    const hw = env.w * 0.265 * scale;
    const hh = env.h * 0.37 * scale;
    const hcx = env.cx;
    const hcy = env.y + env.h * 0.57;

    const cw = env.cw;
    const chh = env.ch;

    const r0 = Math.floor((hcy - hh * 0.65 - env.y) / chh);
    const r1 = Math.ceil((hcy + hh * 0.65 - env.y) / chh);
    const c0 = Math.floor((hcx - hw * 0.65 - env.x) / cw);
    const c1 = Math.ceil((hcx + hw * 0.65 - env.x) / cw);

    for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
            const px = env.x + c * cw;
            const py = env.y + r * chh;

            const X = ((px + cw / 2 - hcx) / (hw / 2)) * 1.14;
            const Y = -((py + chh / 2 - hcy) / (hh / 2)) * 1.12 + 0.12;

            const f = Math.pow(X * X + Y * Y - 1, 3) - X * X * Y * Y * Y;
            if (f <= 0) fn(px, py, c, r, f);
        }
    }
}

function drawHeart(scaleMul, alpha, time) {
    const pulse = 1 + Math.sin(time * 0.004) * 0.05;
    const bucket = Math.floor(time / 140);

    // мягкое сиреневое свечение
    const hcx = env.cx;
    const hcy = env.y + env.h * 0.57;
    const gr = env.h * 0.3 * scaleMul;

    if (gr > 1) {
        const g = ctx.createRadialGradient(hcx, hcy, 0, hcx, hcy, gr);
        g.addColorStop(0, "rgba(218,128,236," + (0.22 * alpha).toFixed(3) + ")");
        g.addColorStop(1, "rgba(218,128,236,0)");
        ctx.fillStyle = g;
        ctx.fillRect(hcx - gr, hcy - gr, gr * 2, gr * 2);
    }

    ctx.font = env.font + "px " + MONO;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    forEachHeartCell(pulse * scaleMul, (px, py, c, r, f) => {
        const r1 = hash(c, r, 5);
        const h = frac(r1 * 5.7 + bucket * 0.31);
        const ch = h < 0.13 ? "\u2665" : pick(HEARTCH, h * 3.1);

        const inner = Math.min(1, -f * 3);
        const R = 232 + (214 - 232) * inner;
        const G = 110 + (150 - 110) * inner;
        const B = 200 + (246 - 200) * inner;
        const a = (0.55 + 0.4 * inner) * alpha * (0.92 + 0.08 * Math.sin(time * 0.006 + r1 * 6));

        ctx.fillStyle = rgba(R, G, B, a);
        ctx.fillText(ch, px, py);
        glyphs++;
    });
}

// сердце лопается на символы
function spawnBurst(time) {
    particles = [];
    const pulse = 1 + Math.sin(time * 0.004) * 0.05;

    forEachHeartCell(pulse, (px, py) => {
        if (Math.random() > 0.8) return;

        const ang = Math.random() * Math.PI * 2;
        const sp = 30 + Math.random() * 150;

        particles.push({
            x: px,
            y: py,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp * 0.6 - 20,
            ch: Math.random() < 0.25 ? "\u2665" : pick(HEARTCH, Math.random()),
            life: 1.6 + Math.random() * 1.8,
            age: 0,
            hue: Math.random()
        });
    });
}

function updateParticles(dt) {
    for (const p of particles) {
        p.age += dt;
        p.vy += 140 * dt;
        p.vx *= 0.995;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
    }
    particles = particles.filter(p => p.age < p.life);
}

function drawParticles() {
    ctx.font = env.font + "px " + MONO;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    for (const p of particles) {
        const a = Math.pow(1 - p.age / p.life, 1.3);
        const R = VIOLET[0] + (PINK[0] - VIOLET[0]) * p.hue;
        const G = VIOLET[1] + (PINK[1] - VIOLET[1]) * p.hue;
        const B = VIOLET[2] + (PINK[2] - VIOLET[2]) * p.hue;

        ctx.fillStyle = rgba(R, G, B, a * 0.95);
        ctx.fillText(p.ch, p.x, p.y);
        glyphs++;
    }
}

/* ============================================================
   роза: стебель, листья, бутон
   ============================================================ */
function drawStem(p, bloomP) {
    const yBottom = rose.stemBottom;
    const yTop = rose.stemTop;
    const yReach = yBottom - (yBottom - yTop) * p;

    // стебель виден только ниже бутона
    const sB = 0.08 + 0.92 * easeOut(bloomP);
    const bloomBottom = bloomP > 0 ? rose.headTop + rose.headH * sB - rose.ch * 0.5 : -1e9;
    const y0 = Math.max(yReach, bloomBottom);

    ctx.save();
    ctx.font = rose.font + "px " + MONO;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = rgba(84, 206, 118, 0.85);

    for (let y = yBottom - rose.ch; y >= y0; y -= rose.ch) {
        ctx.fillText("|", stemX(y), y);
        glyphs++;
    }

    ctx.restore();
}

function drawLeaf(L, p) {
    if (p <= 0) return;

    const ax = L.tx - L.bx;
    const ay = L.ty - L.by;
    const len = Math.hypot(ax, ay);
    const ux = ax / len;
    const uy = ay / len;
    const nx = -uy;
    const ny = ux;

    const cw = rose.cw;
    const chh = rose.ch;

    const c0 = Math.floor((Math.min(L.bx, L.tx) - L.w) / cw);
    const c1 = Math.ceil((Math.max(L.bx, L.tx) + L.w) / cw);
    const r0 = Math.floor((Math.min(L.by, L.ty) - L.w) / chh);
    const r1 = Math.ceil((Math.max(L.by, L.ty) + L.w) / chh);

    ctx.save();
    ctx.font = rose.font + "px " + MONO;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
            const vx = (c + 0.5) * cw - L.bx;
            const vy = (r + 0.5) * chh - L.by;

            const t = (vx * ux + vy * uy) / len;
            if (t < 0 || t > p) continue;

            const dd = vx * nx + vy * ny;
            const w = L.w * Math.pow(Math.sin(Math.PI * t), 0.6);
            if (Math.abs(dd) > w) continue;

            const ch = hash(c, r, 11) < 0.13 ? "-" : L.ch;
            const a = 0.5 + 0.4 * (1 - Math.abs(dd) / w);

            ctx.fillStyle = rgba(66, 176, 98, a);
            ctx.fillText(ch, c * cw, r * chh);
            glyphs++;
        }
    }

    ctx.restore();
}

function drawBloom(p, time) {
    if (p <= 0) return;

    const s = 0.08 + 0.92 * easeOut(p);
    const bw = rose.headW * s;
    const bh = rose.headH * s;
    const left = rose.cx - bw / 2;
    const top = rose.headTop;

    // красное свечение
    const gcx = rose.cx;
    const gcy = top + bh * 0.5;
    const gr = bw * 0.85;
    const g = ctx.createRadialGradient(gcx, gcy, 0, gcx, gcy, gr);
    const ga = 0.3 * Math.min(1, p * 3);
    g.addColorStop(0, "rgba(255,40,70," + ga.toFixed(3) + ")");
    g.addColorStop(1, "rgba(255,40,70,0)");
    ctx.fillStyle = g;
    ctx.fillRect(gcx - gr, gcy - gr, gr * 2, gr * 2);

    ctx.save();
    ctx.font = rose.font + "px " + MONO;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    const cols = Math.max(1, Math.ceil(bw / rose.cw));
    const rowsN = Math.max(1, Math.ceil(bh / rose.ch));
    const bucket = Math.floor(time / 130);

    for (let r = 0; r < rowsN; r++) {
        for (let c = 0; c < cols; c++) {
            const u = ((c + 0.5) / cols) * 2 - 1;
            const v = (r + 0.5) / rowsN;

            const X = u * 1.16;
            const Y = 1.25 - v * 2.25;
            const f = Math.pow(X * X + Y * Y - 1, 3) - X * X * Y * Y * Y;
            if (f > 0) continue;

            const dens = Math.min(1, -f * 2.2);
            const r1 = hash(c, r, 7);
            if (r1 > 0.3 + 0.72 * dens) continue;

            // символы постоянно «переливаются»
            const h = frac(r1 * 7.3 + bucket * 0.37);
            let ch;
            if (h < 0.5) ch = pick(BLOOM_SYM, h * 2 * 3.7);
            else if (h < 0.88) ch = pick(BLOOM_LET, h * 11.3);
            else ch = pick(BLOOM_PUN, h * 9.1);

            const k = clamp01(dens * 0.6 + r1 * 0.5 - 0.15);
            const R = RED[0] + (RED_HI[0] - RED[0]) * k;
            const G = RED[1] + (RED_HI[1] - RED[1]) * k;
            const B = RED[2] + (RED_HI[2] - RED[2]) * k;
            const a = 0.55 + 0.4 * dens;

            ctx.fillStyle = rgba(R, G, B, a);
            ctx.fillText(ch, left + c * rose.cw, top + r * rose.ch);
            glyphs++;
        }
    }

    ctx.restore();
}

/* ============================================================
   «For You» — пишется от руки, впереди светится точка-перо
   ============================================================ */
function drawForYou(p, time) {
    const text = "For You";
    const targetW = Math.min(W * 0.56, S * 0.5);

    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    let size = 120;
    ctx.font = size + "px " + SCRIPT;
    const m = ctx.measureText(text).width || 1;
    size = Math.min((size * targetW) / m, S * 0.16);
    ctx.font = size + "px " + SCRIPT;

    const tw = ctx.measureText(text).width;
    const x0 = W / 2 - tw / 2;
    const y = rose.textY;

    const e = easeInOut(p);
    const frontX = x0 - size * 0.1 + (tw + size * 0.2) * e;
    const glow = 0.85 + Math.sin(time * 0.003) * 0.15;

    // открытая часть надписи
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y - size, frontX, size * 2);
    ctx.clip();

    ctx.shadowColor = "rgba(255,40,80,0.95)";
    ctx.shadowBlur = 22 * dpr;
    ctx.fillStyle = "rgba(255,70,100," + (0.95 * glow).toFixed(2) + ")";
    ctx.fillText(text, x0, y);
    ctx.fillText(text, x0, y);

    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,125,145," + (0.9 * glow).toFixed(2) + ")";
    ctx.fillText(text, x0, y);
    ctx.restore();

    // светящееся перо
    if (p < 1) {
        const py = y + size * (0.25 + 0.12 * Math.sin(e * 22));
        const rad = size * 0.22;
        const g = ctx.createRadialGradient(frontX, py, 0, frontX, py, rad);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.2, "rgba(255,190,205,0.85)");
        g.addColorStop(0.5, "rgba(255,60,90,0.35)");
        g.addColorStop(1, "rgba(255,60,90,0)");
        ctx.fillStyle = g;
        ctx.fillRect(frontX - rad, py - rad, rad * 2, rad * 2);
    }

    ctx.restore();
}

/* ============================================================
   HUD в левом нижнем углу
   ============================================================ */
function drawHud(label, now) {
    if (now - hudStamp > 120) {
        hudStamp = now;
        hudGlyphs = glyphs;
        hudFps = Math.round(fps);
    }

    const size = Math.min(13, Math.max(10, S * 0.0125));
    const lh = size * 1.55;
    const x = Math.max(14, W * 0.02);
    const y = H - 16;

    ctx.save();
    ctx.font = size + "px " + MONO;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";

    ctx.fillStyle = "rgba(235,235,240,0.8)";
    ctx.fillText(HUD_NAME, x, y);

    ctx.fillStyle = "rgba(200,200,210,0.6)";
    ctx.fillText("letters " + hudGlyphs.toLocaleString("en-US"), x, y - lh * 1.5);
    ctx.fillText("letter  " + label, x, y - lh * 2.5);
    ctx.fillText("for you \u00b7 " + HUD_YEAR, x, y - lh * 3.5);

    ctx.textAlign = "right";
    ctx.fillText("running \u00b7 " + hudFps, W - x, y);

    ctx.restore();
}

/* ============================================================
   главный цикл
   ============================================================ */
function frame(now) {
    const dt = Math.min(0.05, Math.max(0.0001, (now - lastTime) / 1000));
    lastTime = now;
    fps += (1 / dt - fps) * 0.05;
    glyphs = 0;

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);

    let label = "sealed";

    if (!opened) {
        const t = now - startTime;
        const rv = easeInOut(clamp01(t / REVEAL_MS));

        drawHalo(rv, 1, now);
        drawStars(now);
        drawEnvelope(rv, 1, 0, now);
        if (rv < 1) drawFrontDust(rv);

        const hp = clamp01((t - REVEAL_MS) / 600);
        if (hp > 0) drawHeart(1, hp, now);

        canvas.style.cursor = t >= READY_MS ? "pointer" : "default";
    } else {
        const T = now - clickAt;

        const f = Math.cos(Math.PI * easeInOut(span(T, T_FLAP)));
        const d = span(T, T_DISSOLVE);
        const haloA = 1 - clamp01((T - 800) / 2600);

        drawHalo(1, haloA, now);
        drawStars(now);

        if (d < 1) drawEnvelope(1, f, d, now);

        const hb = span(T, [0, T_BURST]);
        if (hb < 1) drawHeart(1 - 0.7 * easeIn(hb), 1 - hb, now);

        updateParticles(dt);
        drawParticles();

        const sp = span(T, T_STEM);
        const bp = span(T, T_BLOOM);

        if (sp > 0) {
            drawStem(easeOut(sp), bp);
            drawLeaf(rose.leaves[0], easeOut(span(T, T_LEAF_L)));
            drawLeaf(rose.leaves[1], easeOut(span(T, T_LEAF_R)));
            drawBloom(bp, now);
        }

        const tp = span(T, T_TEXT);
        if (tp > 0) drawForYou(tp, now);

        label = T < T_STEM[0] ? "opening" : T < T_TEXT[0] ? "blooming" : "for you";
        canvas.style.cursor = T > T_TEXT[1] + 400 ? "pointer" : "default";
    }

    drawHud(label, now);
    requestAnimationFrame(frame);
}

/* ============================================================
   ввод
   ============================================================ */
function press() {
    const now = performance.now();

    if (!opened) {
        if (now - startTime >= READY_MS) {
            opened = true;
            clickAt = now;
            spawnBurst(now);
        }
    } else if (now - clickAt > T_TEXT[1] + 400) {
        // клик в конце — начать сначала
        opened = false;
        startTime = now;
        particles = [];
    }
}

canvas.addEventListener("pointerdown", press);

window.addEventListener("keydown", e => {
    if (e.code === "Space" || e.code === "Enter") press();
});

window.addEventListener("resize", buildLayout);

if (document.fonts && document.fonts.load) {
    document.fonts.load('40px "Pinyon Script"').catch(() => {});
}

buildLayout();
requestAnimationFrame(frame);