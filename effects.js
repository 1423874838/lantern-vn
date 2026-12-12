export const EMOTE_GLYPHS = {
    shock: { symbol: '!', tone: 'shock', label: '震惊' },
    heart: { symbol: '♥', tone: 'heart', label: '心动' },
    sweat: { symbol: '💧', tone: 'sweat', label: '汗颜' },
    anger: { symbol: '💢', tone: 'anger', label: '生气' },
    question: { symbol: '?', tone: 'question', label: '疑惑' },
    sparkle: { symbol: '✦', tone: 'sparkle', label: '闪耀' },
    music: { symbol: '♪', tone: 'music', label: '愉悦' },
    ellipsis: { symbol: '…', tone: 'ellipsis', label: '沉默' },
};

export function inferWeather(bgAsset) {
    const source = [bgAsset?.label, bgAsset?.visual?.location, bgAsset?.visual?.lighting].filter(Boolean).join(' ');
    if (!source) return null;
    if (/雨|rain|暴雨|细雨|骤雨|梅雨/i.test(source)) return 'rain';
    if (/雪|snow|风雪|初雪|飘雪/i.test(source)) return 'snow';
    if (/樱|花瓣|落花|sakura|petal/i.test(source)) return 'petals';
    if (/萤火|萤|夜林|森林夜|firefl/i.test(source)) return 'fireflies';
    if (/书店|夕阳|黄昏|暖灯|图书馆|午后|微尘|教室|咖啡|暖光|sunset|library|bookshop/i.test(source)) return 'dust';
    return null;
}

export function isTransitionNarration(frame) {
    if (!frame || frame.role !== 'narration' || frame.speaker) return false;
    const trimmed = (frame.text || '').trim().replace(/^[（(]|[)）]$/g, '').trim();
    if (!trimmed || trimmed.length > 48) return false;
    return /^(?:第[一二三四五六七八九十百\d]+[天日夜周月年]|[一二两三四五六七八九十百\d]+(?:个)?(?:天|日|夜|周|星期|月|年|小时|分钟)(?:之)?后|次日|隔天|翌日|数小时后|几小时后|几天后|数日后|几天之后|不知过了多久|转眼间|时光流逝|时间一分一秒过去|与此同时|另一边|画面一转|镜头一转)/.test(trimmed);
}

export function emoteCountForIntensity(intensity, raw = '') {
    if (Number.isFinite(Number(intensity)) && Number(intensity) >= 3) {
        return Math.max(3, Math.min(15, Math.round(Number(intensity))));
    }
    const level = Number(intensity) || 0;
    if (level === 1) return 4;
    if (level === 2) return 8;
    if (level >= 3) return 13;
    const bangs = (raw.match(/[！!♥♡❤♪♫？?]/g) || []).length;
    if (bangs >= 4) return 14;
    if (bangs >= 2) return 9;
    return 5;
}

export function inferBeatEffects(frame) {
    const raw = frame?.text || '';
    if (!raw) return {};
    const out = {};
    if (/达到高潮|绝顶|射精|高潮来临|攀上顶峰|脑海一片空白/.test(raw)) return { fx: 'peak' };
    if (/剧烈撞击|猛烈撞击|疯狂抽动|急速冲刺|剧烈颠簸|疾速奔跑/.test(raw)) out.rhythm = 3;
    else if (/缓慢抽动|插入|轻轻摇晃|摇摇晃晃|轻微颠簸/.test(raw)) out.rhythm = 1;
    else if (/反复撞击|节奏加快|连续抽动|奔跑|颠簸/.test(raw)) out.rhythm = 2;
    if (/！？|？！|\?!|!\?/.test(raw)) {
        out.fx = 'shake';
        out.motion = { actor: frame.actor || '', type: 'shake' };
        out.emote = { actor: frame.actor || '', type: 'shock', count: emoteCountForIntensity(0, raw) };
        return out;
    }
    if (/射了出来|射入|内射|颜射|口爆|高潮|达到顶峰|喷涌而出/.test(raw)) out.fx = 'peak';
    else if (/视线模糊|一阵眩晕|眼前一花/.test(raw)) out.fx = 'focus';
    else if (/暖光洒|回忆涌|阳光穿过/.test(raw)) out.fx = 'glow';
    else if (/剧烈撞击|猛烈撞击|狠狠撞|用力顶|猛地一顶|深处撞|撞得|轰隆|巨响|剧烈震动|雷鸣|砰！|啪！/.test(raw)) out.fx = 'shake';
    else if (/刺眼.*光|白光一闪|闪电划破|强光/.test(raw)) out.fx = 'flash';

    if (/[♥♡❤]/.test(raw)) {
        out.emote = { actor: frame.actor || '', type: 'heart', count: emoteCountForIntensity(0, raw) };
        out.motion = { actor: frame.actor || '', type: 'bounce' };
    } else if (/[♪♫]/.test(raw)) {
        out.emote = { actor: frame.actor || '', type: 'music', count: emoteCountForIntensity(0, raw) };
        out.motion = { actor: frame.actor || '', type: 'bounce' };
    } else if (/颤抖|发抖|浑身一震|哆嗦/.test(raw)) {
        out.motion = { actor: frame.actor || '', type: 'shiver' };
    } else if (/猛地站起|跳了起来|吓了一跳|惊呼/.test(raw)) {
        out.motion = { actor: frame.actor || '', type: 'jump' };
        out.emote = { actor: frame.actor || '', type: 'shock', count: 9 };
    } else if (/点了点头|微微点头|轻轻颔首/.test(raw)) {
        out.motion = { actor: frame.actor || '', type: 'nod' };
    } else if (/凑近|俯下身|探身|身体前倾/.test(raw)) {
        out.motion = { actor: frame.actor || '', type: 'lean' };
    } else if (/叹了口气|轻叹|垂下头|无奈地笑/.test(raw)) {
        out.motion = { actor: frame.actor || '', type: 'slump' };
        out.emote = { actor: frame.actor || '', type: 'sweat', count: 4 };
    } else if (frame.role === 'actor' && /^[「『“"]?[…\.。]{2,6}[」』”"]?$/.test(raw.trim())) {
        out.emote = { actor: frame.actor || '', type: 'ellipsis', count: 3 };
    } else if (frame.role === 'actor' && raw.length <= 24 && /[？?][」』”"]?$/.test(raw.trim())) {
        out.emote = { actor: frame.actor || '', type: 'question', count: 5 };
    }
    return out;
}

const mangaWords = {
    penetration: ['ぱちゅん', 'ずんっ', 'パンッ', 'ゆさっ', 'びくっ', 'ぱんっ', 'ずっ', 'どくん'],
    oral: ['ちゅっ', 'ちゅく', 'ちゅるっ', 'ちゅぷ', 'ちゅん', 'ぷはっ', 'ちゅう', 'こくっ'],
};
const glyphLifetime = 2000;
const pick = list => list[Math.floor(Math.random() * list.length)];

export class MangaOverlay {
    constructor(layer) {
        this.layer = layer;
        this.live = new Map();
        this.contact = null;
        this.timer = null;
        layer.style.setProperty('--lv-manga-life', glyphLifetime + 'ms');
    }

    setContact(contact) {
        const next = Object.hasOwn(mangaWords, contact) ? contact : null;
        if (next === this.contact) return;
        clearTimeout(this.timer);
        this.timer = null;
        for (const timeout of this.live.values()) clearTimeout(timeout);
        this.live.clear();
        this.layer.replaceChildren();
        this.contact = next;
        if (next) {
            this.add(false);
            this.add(true);
            this.schedule();
        }
    }

    schedule() {
        this.timer = setTimeout(() => {
            this.add(Math.random() < .34);
            this.schedule();
        }, 180 + Math.random() * 140);
    }

    add(heart) {
        if (this.live.size >= 10) return;
        // Jitter within free cells so a random burst doesn't pile up in one corner.
        const columns = this.layer.clientWidth > this.layer.clientHeight ? 6 : 4;
        const rows = columns === 6 ? 3 : 5;
        const cells = Array.from({ length: rows * columns }, (_, i) => i).filter(i => !this.live.has(i));
        const cell = pick(cells);
        const glyph = document.createElement('span');
        glyph.className = 'lv-manga-glyph';
        glyph.lang = 'ja';
        glyph.dataset.ink = Math.random() < .52 ? 'light' : 'dark';
        if (!heart && cell % columns > 0 && cell % columns < columns - 1 && Math.random() < .48) {
            glyph.dataset.horizontal = 'true';
        }
        glyph.style.left = (cell % columns + .3 + Math.random() * .4) * 100 / columns + '%';
        glyph.style.top = (Math.floor(cell / columns) + .42 + Math.random() * .16) * 100 / rows + '%';
        glyph.style.setProperty('--tilt', (Math.random() * 60 - 30) + 'deg');
        glyph.style.setProperty('--size', String(.76 + Math.random() * .48));
        const used = new Set(Array.from(this.layer.children, node => node.textContent));
        const fresh = mangaWords[this.contact].filter(word => !used.has(word));
        const word = heart || !fresh.length ? pick(['♡', '♥']) : pick(fresh);
        for (const char of word) {
            const letter = document.createElement('span');
            letter.textContent = char;
            letter.style.transform = 'rotate(' + (Math.random() * 26 - 13) + 'deg) skewX(-7deg)';
            glyph.append(letter);
        }
        this.layer.append(glyph);
        this.live.set(cell, setTimeout(() => {
            glyph.remove();
            this.live.delete(cell);
        }, glyphLifetime));
    }
}

export class AmbientCanvas {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.mode = null;
        this.paused = false;
        this.particles = [];
        this.raf = 0;
        this.lastTime = 0;
        this.width = 0;
        this.height = 0;
        this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
        this.resizeObserver = typeof ResizeObserver === 'function'
            ? new ResizeObserver(() => this.resize())
            : null;
        this.resizeObserver?.observe(canvas);
    }

    resize() {
        const rect = this.canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const w = Math.max(1, Math.floor(rect.width));
        const h = Math.max(1, Math.floor(rect.height));
        if (w === this.width && h === this.height) return;
        this.width = w;
        this.height = h;
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
        this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (this.mode) this.seed();
    }

    setMode(mode) {
        const next = this.reducedMotion ? null : mode || null;
        if (this.mode === next) {
            if (next && !this.paused && !this.raf) this.start();
            return;
        }
        this.mode = next;
        this.canvas.hidden = !next;
        if (!next) {
            this.stop();
            this.particles = [];
            this.ctx?.clearRect(0, 0, this.width, this.height);
            return;
        }
        this.resize();
        this.seed();
        if (!this.paused) this.start();
    }

    setPaused(paused) {
        this.paused = Boolean(paused);
        if (this.paused) this.stop();
        else if (this.mode) this.start();
    }

    seed() {
        const w = this.width || 960;
        const h = this.height || 540;
        const counts = { rain: 85, snow: 55, petals: 28, fireflies: 24, dust: 30 };
        const count = counts[this.mode] || 0;
        this.particles = Array.from({ length: count }, () => this.makeParticle(w, h, true));
    }

    makeParticle(w, h, scatter) {
        const rand = (min, max) => min + Math.random() * (max - min);
        if (this.mode === 'rain') {
            return {
                x: rand(-40, w + 80),
                y: scatter ? rand(0, h) : rand(-60, -10),
                vx: rand(-90, -55),
                vy: rand(580, 860),
                len: rand(14, 28),
                alpha: rand(0.18, 0.45),
            };
        }
        if (this.mode === 'snow') {
            return {
                x: rand(0, w),
                y: scatter ? rand(0, h) : rand(-20, -4),
                r: rand(1.4, 3.8),
                vy: rand(26, 62),
                drift: rand(10, 26),
                phase: rand(0, Math.PI * 2),
                alpha: rand(0.35, 0.8),
            };
        }
        if (this.mode === 'petals') {
            return {
                x: rand(-30, w + 30),
                y: scatter ? rand(0, h) : rand(-30, -6),
                vx: rand(-28, -10),
                vy: rand(34, 68),
                size: rand(5, 9),
                angle: rand(0, Math.PI * 2),
                spin: rand(-2.2, 2.2),
                phase: rand(0, Math.PI * 2),
                alpha: rand(0.55, 0.85),
            };
        }
        if (this.mode === 'fireflies') {
            return {
                x: rand(0, w),
                y: rand(h * 0.15, h * 0.92),
                vx: rand(-14, 14),
                vy: rand(-16, 10),
                r: rand(2.2, 4.4),
                phase: rand(0, Math.PI * 2),
                speed: rand(1.4, 2.8),
            };
        }
        // dust motes
        return {
            x: rand(0, w),
            y: rand(0, h),
            vx: rand(-8, 10),
            vy: rand(-14, -4),
            r: rand(1.2, 2.8),
            phase: rand(0, Math.PI * 2),
            alpha: rand(0.12, 0.36),
        };
    }

    start() {
        if (this.raf || !this.mode || this.paused) return;
        this.lastTime = performance.now();
        const loop = now => {
            this.raf = requestAnimationFrame(loop);
            const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
            this.lastTime = now;
            this.step(dt, now / 1000);
        };
        this.raf = requestAnimationFrame(loop);
    }

    stop() {
        if (this.raf) {
            cancelAnimationFrame(this.raf);
            this.raf = 0;
        }
    }

    step(dt, t) {
        const ctx = this.ctx;
        if (!ctx || !this.width || !this.height) return;
        const w = this.width;
        const h = this.height;
        ctx.clearRect(0, 0, w, h);

        if (this.mode === 'rain') {
            ctx.lineWidth = 1.1;
            ctx.lineCap = 'round';
            for (const p of this.particles) {
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                if (p.y > h + 30 || p.x < -60) Object.assign(p, this.makeParticle(w, h, false));
                ctx.strokeStyle = `rgba(212, 228, 255, ${p.alpha})`;
                ctx.beginPath();
                ctx.moveTo(p.x, p.y);
                ctx.lineTo(p.x + p.vx * 0.028, p.y + p.len);
                ctx.stroke();
            }
        } else if (this.mode === 'snow') {
            for (const p of this.particles) {
                p.y += p.vy * dt;
                p.x += Math.sin(t * 1.1 + p.phase) * p.drift * dt;
                if (p.y > h + 10) Object.assign(p, this.makeParticle(w, h, false));
                if (p.x < -10) p.x = w + 10;
                if (p.x > w + 10) p.x = -10;
                ctx.fillStyle = `rgba(245, 248, 255, ${p.alpha})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
            }
        } else if (this.mode === 'petals') {
            for (const p of this.particles) {
                p.x += (p.vx + Math.sin(t * 1.4 + p.phase) * 18) * dt;
                p.y += p.vy * dt;
                p.angle += p.spin * dt;
                if (p.y > h + 20 || p.x < -40) Object.assign(p, this.makeParticle(w, h, false));
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.angle);
                ctx.fillStyle = `rgba(255, 198, 214, ${p.alpha})`;
                ctx.beginPath();
                ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        } else if (this.mode === 'fireflies') {
            for (const p of this.particles) {
                p.x += (p.vx + Math.sin(t * 0.7 + p.phase) * 12) * dt;
                p.y += (p.vy + Math.cos(t * 0.9 + p.phase) * 10) * dt;
                if (p.x < -10) p.x = w + 10;
                if (p.x > w + 10) p.x = -10;
                if (p.y < 10) p.y = h - 20;
                if (p.y > h - 10) p.y = 20;
                const glow = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
                const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3.2);
                grad.addColorStop(0, `rgba(255, 236, 165, ${glow})`);
                grad.addColorStop(1, 'rgba(255, 210, 120, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r * 3.2, 0, Math.PI * 2);
                ctx.fill();
            }
        } else if (this.mode === 'dust') {
            for (const p of this.particles) {
                p.x += (p.vx + Math.sin(t * 0.5 + p.phase) * 6) * dt;
                p.y += p.vy * dt;
                if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
                if (p.x < -10) p.x = w + 10;
                if (p.x > w + 10) p.x = -10;
                const pulse = p.alpha * (0.65 + 0.35 * Math.sin(t * 1.2 + p.phase));
                ctx.fillStyle = `rgba(248, 224, 178, ${pulse})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
}
