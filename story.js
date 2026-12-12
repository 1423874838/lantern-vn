export const KINDS = { sprite: '立绘差分', background: '场景背景', cg: '剧情 CG' };
export const MODELS = {
    'nai-diffusion-4-5-full': 'Anime V4.5 Full',
    'nai-diffusion-4-5-curated': 'Anime V4.5 Curated',
    'nai-diffusion-4-full': 'Anime V4 Full',
    'nai-diffusion-3': 'Anime V3',
};
export const SIZE = { sprite: [832, 1216], background: [1344, 768], cg: [1216, 832] };
export const DEFAULT_MODEL = Object.keys(MODELS)[0];
export const DEMO_ACTOR = '林汐';

const cuePattern = /\[\[(bg|background|sprite|cg)\s*:\s*([^\]\r\n]{1,100})\]\]/gi;

function splitBeats(text) {
    const paragraphs = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
    const beats = [];
    for (const paragraph of paragraphs) {
        let current = '';
        const sentences = paragraph.match(/.+?(?:[。！？!?…]+[”’」』】]*|\.\s+|$)/gu) || [paragraph];
        for (const sentence of sentences) {
            if (current && current.length + sentence.length > 120) {
                beats.push(current.trim());
                current = '';
            }
            current += sentence;
            if (current.length >= 65 || /[”’」』]$/u.test(current) && /^[“「『]/u.test(current.trim())) {
                beats.push(current.trim());
                current = '';
            }
        }
        if (current.trim()) beats.push(current.trim());
    }
    return beats;
}

function messageKey(source) {
    const input = JSON.stringify([source.send_date ?? '', source.name ?? '', !!source.is_user, source.mes]);
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36);
}

export function normalizeLabel(name) {
    return String(name ?? '').normalize('NFKC').trim().toLowerCase();
}

export function buildStory(messages) {
    const frames = [];
    const repeats = new Map();
    let recentSpeaker = '';
    let background;
    let sprite;
    for (const [message, source] of messages.entries()) {
        if (!source || source.is_system || typeof source.mes !== 'string') continue;
        const key = messageKey(source);
        const occurrence = repeats.get(key) || 0;
        repeats.set(key, occurrence + 1);
        const role = source.is_user ? 'player' : 'actor';
        const speaker = source.name || (role === 'player' ? '你' : '角色');
        const text = source.mes.replace(/<(details|think|analysis)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
        let part = 0;
        let end = 0;
        let cg;
        let hasVisualCue = false;
        function push(segment) {
            const clean = segment.replace(/!\[.*?\]\([^\r\n]*?\)/g, '').replace(/<br\s*\/?>/gi, '\n')
                .replace(/<\/?(?:em|strong|b|i|span|p|div|small|q)(?:\s[^>]*?)?>/gi, '')
                .replace(/(^|\s)(?:#{1,6}|>)\s+/gm, '$1').trim();
            for (const beat of splitBeats(clean)) {
                let narration = false;
                let display = beat;
                if (/^\*[^*]+\*$/s.test(beat) || /^（[^）]+）$/s.test(beat)) {
                    narration = true;
                    display = beat.slice(1, -1);
                }
                frames.push({
                    id: `${key}-${occurrence}:${part++}`, message, speaker: narration ? '旁白' : speaker,
                    role: narration ? 'narration' : role, actor: recentSpeaker,
                    text: display.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, '$1$2'),
                    background, sprite, cg,
                });
            }
        }
        if (role === 'actor' && recentSpeaker !== speaker) {
            recentSpeaker = speaker;
            sprite = undefined;
        }
        for (const match of text.matchAll(cuePattern)) {
            push(text.slice(end, match.index));
            end = match.index + match[0].length;
            if (role !== 'actor') continue;
            hasVisualCue = true;
            const kind = match[1].toLowerCase();
            const value = match[2].trim();
            const key = normalizeLabel(value);
            const cue = ['none', 'off', '无'].includes(key) ? null : value;
            if (kind === 'sprite') sprite = cue;
            else if (kind === 'cg') cg = cue;
            else background = cue;
        }
        push(text.slice(end));
        if (!part && hasVisualCue) push('（场景切换）');
    }
    return frames;
}

export function artworkFor(frame, room, assets) {
    const byId = id => assets.find(asset => asset.id === id);
    const find = (kind, label, actor) => {
        const [who, what] = kind === 'sprite' && label?.includes('/') ? label.split(/\/(.*)/s, 2) : [actor, label];
        return label && assets.find(asset => asset.kind === kind && normalizeLabel(asset.label) === normalizeLabel(what)
            && (!who || kind !== 'sprite' || normalizeLabel(asset.actor) === normalizeLabel(who)));
    };
    const scene = room.scenes?.[frame?.id];
    const actor = frame?.actor;
    const sprite = frame?.sprite === null ? null : find('sprite', frame?.sprite, actor)
        || byId(room.cast?.find(item => item.actor === actor)?.id) || byId(room.sprite);
    const background = frame?.background === null ? null : find('background', frame?.background) || byId(room.background);
    return {
        sprite: scene?.sprite === null ? null : byId(scene?.sprite) || sprite,
        background: scene?.background === null ? null : byId(scene?.background) || background,
        cg: scene?.cg === null ? null : byId(scene?.cg) || find('cg', frame?.cg),
    };
}

export function buildImageRequest(values) {
    const { kind, model, prompt, appearance, negative, cutout } = values;
    if (!Object.hasOwn(KINDS, kind) || !Object.hasOwn(MODELS, model)) throw new Error('请选择有效的素材类型和模型。');
    if (!prompt?.trim()) throw new Error('请填写画面提示词。');
    const hints = {
        sprite: ['solo, visual novel character sprite, centered, cowboy shot, front view',
            cutout ? 'solid pure chroma key green background, flat #00ff00 background, no shadow, no scenery' : 'simple background'],
        background: ['visual novel background, scenery, establishing shot, no humans'],
        cg: ['visual novel cg, cinematic composition, expressive lighting'],
    };
    const [width, height] = SIZE[kind];
    const seed = values.seed === '' || values.seed == null ? crypto.getRandomValues(new Uint32Array(1))[0] : Number(values.seed);
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error('种子必须是 0 到 4294967295 的整数。');
    return {
        prompt: [...hints[kind], kind !== 'background' && appearance?.trim(), prompt.trim()].filter(Boolean).join(', '),
        negative_prompt: ['text, watermark, logo', kind === 'background' && 'person, people, character',
            kind === 'sprite' && cutout && 'green clothing, green hair, green eyes, green accessories', negative?.trim()].filter(Boolean).join(', '),
        model, width, height, seed, scale: 5, steps: 28, sampler: 'k_euler_ancestral', scheduler: 'karras',
        upscale_ratio: 1, decrisper: false, variety_boost: false, sm: false, sm_dyn: false,
    };
}

export function stripGreenPixels(pixels, width, height) {
    const size = width * height;
    const queue = new Uint32Array(size);
    const seen = new Uint8Array(size);
    let head = 0;
    let tail = 0;
    function enqueue(i) {
        if (seen[i]) return;
        seen[i] = 1;
        const offset = i * 4;
        const [r, g, b, a] = pixels.subarray(offset, offset + 4);
        if (a < 24 || g > 55 && g - Math.max(r, b) > 24 && g > (r + b) * 0.76) queue[tail++] = i;
    }
    for (let x = 0; x < width; x++) {
        enqueue(x);
        enqueue(size - width + x);
    }
    for (let y = 0; y < height; y++) {
        enqueue(y * width);
        enqueue(y * width + width - 1);
    }
    while (head < tail) {
        const i = queue[head++];
        const p = 4 * i;
        const chroma = pixels[p + 1] - Math.max(pixels[p], pixels[p + 2]);
        const alpha = Math.max(0, Math.min(1, (88 - chroma) / 64));
        pixels[p + 3] = Math.round(pixels[p + 3] * alpha);
        if (alpha < 1) pixels[p + 1] = Math.min(pixels[p + 1], Math.max(pixels[p], pixels[p + 2]) + 24);
        if (i % width) enqueue(i - 1);
        if (i % width !== width - 1) enqueue(i + 1);
        if (i >= width) enqueue(i - width);
        if (i < size - width) enqueue(i + width);
    }
    return tail / size;
}
