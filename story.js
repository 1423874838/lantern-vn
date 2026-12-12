import { filterText, IMAGE_SIZES, QUALITY_TAGS, SAMPLERS, SCHEDULES } from './preferences.js';

export const KINDS = { sprite: '立绘差分', background: '场景背景', cg: '剧情 CG' };
export const MODELS = {
    'nai-diffusion-5-full': 'Anime V5 Full',
    'nai-diffusion-5-curated': 'Anime V5 Curated',
    'nai-diffusion-4-5-full': 'Anime V4.5 Full',
    'nai-diffusion-4-5-curated': 'Anime V4.5 Curated',
    'nai-diffusion-4-full': 'Anime V4 Full',
    'nai-diffusion-4-curated': 'Anime V4 Curated',
    'nai-diffusion-3': 'Anime V3',
};
export const SIZE = IMAGE_SIZES;
export const DEMO_ACTOR = '林汐';

export const FX_TYPES = new Set(['shake', 'heavy-shake', 'flash', 'rapid-flash', 'red-flash', 'fade', 'sepia', 'mono', 'blur', 'heartbeat', 'sleep', 'wake', 'peak', 'focus', 'glow']);
export const WEATHER_TYPES = new Set(['rain', 'snow', 'petals', 'fireflies', 'dust']);
export const MOTION_TYPES = new Set(['jump', 'shake', 'nod', 'shiver', 'lean', 'slump', 'bounce', 'enter-left', 'enter-right']);
export const EMOTE_TYPES = new Set(['shock', 'heart', 'sweat', 'anger', 'question', 'sparkle', 'music', 'ellipsis']);

const cuePattern = /\[\[(bg|background|sprite|cg|fx|weather|motion|emote|exit|transition|rhythm)\s*:\s*([^\]\r\n]{1,100})\]\]/gi;
const spokenBlock = /<([\p{L}\p{N}_][\p{L}\p{M}\p{N}_ .·'’\-]{0,63}|\{\{\s*user\s*\}\})\s*>([\s\S]*?)\\?<\/\1\s*>/giu;
const controls = /<(think|analysis|ta_time|bbs_start|bbs_end|bbi_image|ournotes)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const detailsBlockPattern = /<details\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary\s*>([\s\S]*?)(?:<\/details\s*>|(?=<details\b)|$)/gi;
const stateMarkerPattern = /\[\[__lv_state__(spatial|appearance):(\d+)__\]\]/g;
const choicesBlockPattern = /<ta_choices\b[^>]*>([\s\S]*?)\\?<\/ta_choices\s*>/gi;
const choiceTagMeta = {
    ta_plot: { kind: 'plot', label: '剧情' },
    ta_bond: { kind: 'bond', label: '羁绊' },
    ta_fun: { kind: 'fun', label: '趣味' },
    ta_explore: { kind: 'explore', label: '探索' },
};

function extractChoices(input) {
    const choices = [];
    const stripped = String(input ?? '').replace(choicesBlockPattern, (_, inner) => {
        const tagPattern = /<(ta_plot|ta_bond|ta_fun|ta_explore)\b[^>]*>([\s\S]*?)\\?<\/\1\s*>/gi;
        for (const match of inner.matchAll(tagPattern)) {
            const tag = match[1].toLowerCase();
            const text = cleanStateContent(match[2]);
            if (!text) continue;
            const meta = choiceTagMeta[tag];
            choices.push({ kind: meta.kind, label: meta.label, text });
        }
        return '';
    });
    return { text: stripped, choices };
}

function cleanStateContent(raw) {
    return String(raw ?? '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/?(?:div|p|li|tr)\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .join('\n');
}

function extractDetailsBlocks(input, stateStore) {
    return input.replace(detailsBlockPattern, (full, summaryRaw, bodyRaw) => {
        const summary = cleanStateContent(summaryRaw);
        const isSpatial = /角色空间状态/.test(summary);
        const isAppearance = /状态与衣着/.test(summary);
        if (!isSpatial && !isAppearance) {
            // Only strip closed non-state <details> blocks; if unclosed without </details>, stop at </div> if present.
            if (/<\/details\s*>$/i.test(full)) return '';
            const divEnd = full.search(/<\/div\s*>/i);
            return divEnd >= 0 ? full.slice(divEnd + full.slice(divEnd).indexOf('>') + 1) : '';
        }
        let body = bodyRaw;
        let trailing = '';
        if (!/<\/details\s*>$/i.test(full)) {
            // Gracefully handle unclosed <details><summary>...</summary><div>...</div> followed by prose
            const divMatch = /^\s*<div\b[^>]*>([\s\S]*?)<\/div\s*>([\s\S]*)$/i.exec(bodyRaw);
            if (divMatch) {
                body = divMatch[1];
                trailing = divMatch[2] || '';
            }
        }
        const cleaned = cleanStateContent(body);
        const kind = isSpatial ? 'spatial' : 'appearance';
        const idx = stateStore.length;
        stateStore.push(cleaned);
        return `\n[[__lv_state__${kind}:${idx}__]]\n${trailing}`;
    });
}
const markupNames = new Set(['a', 'b', 'blockquote', 'body', 'code', 'details', 'summary', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'i', 'li', 'main',
    'ol', 'p', 'pre', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'table', 'td', 'th', 'tr', 'u', 'ul']);

export function isViewerName(name, viewer = '') {
    const target = normalizeLabel(name);
    return Boolean(target && (target === normalizeLabel(viewer) || /^\{\{\s*user\s*\}\}$/i.test(target)
        || ['user', 'player', 'viewer', '玩家', '用户', '我', '你'].includes(target)));
}

const storyBlock = /<ta_zh(?:\s[^>]*)?>([\s\S]*?)<\/ta_zh\s*>/gi;

// Read metadata from the original reply, before a user rule can strip the text
// outside ta_zh or replace characters inside a state or a choice.
function readReply(raw) {
    const { text, choices } = extractChoices(raw);
    const states = [];
    let prose = extractDetailsBlocks(text, states).replace(/<details\b[^>]*>[\s\S]*?<\/details\s*>/gi, '');
    const blocks = [...prose.matchAll(storyBlock)];
    if (blocks.length && states.length) {
        // A state before a block belongs at its start. A trailing update carries
        // forward to the next reply and must not retroactively change this one.
        const markers = str => (str.match(stateMarkerPattern) || []).join('\n');
        let end = 0;
        const parts = blocks.map((block, index) => {
            const before = markers(prose.slice(end, block.index));
            end = block.index + block[0].length;
            const tail = index === blocks.length - 1 ? markers(prose.slice(end)) : '';
            if (!before && !tail) return block[0];
            const opening = block[0].slice(0, block[0].indexOf('>') + 1);
            const closing = block[0].slice(block[0].lastIndexOf('<'));
            return opening + [before, block[1], tail].filter(Boolean).join('\n') + closing;
        });
        prose = parts.join('\n');
    }
    return { prose, states, choices };
}

export async function filterStory(chat, rules) {
    const raw = chat.map(item => item && !item.is_system && !item.is_user && typeof item.mes === 'string' ? item.mes : '');
    const replies = raw.map(readReply);
    // Keep the former filtered message key for already saved direction jobs,
    // per-page artwork and reading positions. Do both passes in one bounded worker.
    const inputs = raw.slice();
    const offsets = replies.map((reply, i) => reply.prose === raw[i] ? i : inputs.push(reply.prose) - 1);
    const values = await filterText(inputs, rules);
    return replies.map((reply, i) => ({
        ...reply, keyText: values[i], prose: values[offsets[i]],
    }));
}

function sentenceText(input) {
    const groups = Array.from(input.matchAll(storyBlock), match => match[1]);
    return (groups.length ? groups.join('\n') : input).replace(controls, '');
}

function clearFormatting(segment) {
    return segment.replace(/!\[.*?\]\([^\r\n]*?\)/g, '').replace(/<br\s*\/?>|<\/?(?:p|div)\b[^>]*>/gi, '\n')
        .replace(/<\/?(?:em|strong|b|i|span|small|q)\b[^>]*>/gi, '')
        .replace(/(^|\s)(?:#{1,6}|>)\s+/gm, '$1').trim();
}

function dialogueBlocks(raw) {
    const blocks = [];
    let start = 0;
    for (const match of raw.matchAll(spokenBlock)) {
        const [, name, contents] = match;
        const lower = name.toLowerCase();
        if (markupNames.has(lower)) continue;
        const inner = lower === 'ta_inner';
        if (!inner && /^(ta_|bbs_|bbi_)/i.test(name)) continue;
        const cleaned = clearFormatting(contents);
        const quoted = /^(?:「[\s\S]*」|『[\s\S]*』|“[\s\S]*”|"[\s\S]*")$/u.test(cleaned);
        if (!inner && !quoted) continue;
        blocks.push({ text: raw.slice(start, match.index) }, { text: cleaned, type: inner ? 'inner' : 'speech', name: name.trim() });
        start = match.index + match[0].length;
    }
    blocks.push({ text: raw.slice(start) });
    return blocks;
}

function splitBeats(text, speakers = new Map()) {
    const paragraphs = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
    const beats = [];
    for (const [segment, paragraph] of paragraphs.entries()) {
        const labelled = /^(?:\*\*)?([^：:\r\n*]{1,40})[：:](?:\*\*)?\s*/u.exec(paragraph);
        const label = normalizeLabel(labelled?.[1]);
        const narrator = ['旁白', 'narrator', 'narration'].includes(label);
        const speaker = speakers.get(label);
        let spoken = narrator || speaker ? paragraph.slice(labelled[0].length) : paragraph;
        const wrapped = /^\*[^*]+\*$/s.test(spoken) || /^（[^）]+）$/s.test(spoken);
        if (wrapped) spoken = spoken.slice(1, -1);
        const append = value => beats.push({ text: value.trim(), segment, narration: narrator || wrapped, speaker });
        let current = '';
        const sentences = spoken.match(/.+?(?:[。！？!?…]+[”’」』】]*|\.\s+|$)/gu) || [spoken];
        for (const sentence of sentences) {
            if (current && current.length + sentence.length > 120) {
                append(current);
                current = '';
            }
            current += sentence;
            if (current.length >= 65 || /[”’」』]$/u.test(current) && /^[“「『]/u.test(current.trim())) {
                append(current);
                current = '';
            }
        }
        if (current.trim()) append(current);
    }
    return beats;
}

function messageKey(source, text = source.mes) {
    const input = JSON.stringify([source.send_date ?? '', source.name ?? '', !!source.is_user, text]);
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
    return (hash >>> 0).toString(36);
}

export function normalizeLabel(name) {
    return String(name ?? '').normalize('NFKC').trim().toLowerCase();
}

function parseTargetedCue(value, allowedSet) {
    if (!value) return null;
    if (value.includes('/')) {
        const [actor, action] = value.split(/\/(.*)/s, 2);
        const cleanAction = normalizeLabel(action);
        return allowedSet.has(cleanAction) ? { actor: actor.trim(), type: cleanAction } : null;
    }
    const clean = normalizeLabel(value);
    return allowedSet.has(clean) ? { actor: '', type: clean } : null;
}

function inferEyes(text, role) {
    if (role === 'actor' || role === 'player') return;
    const line = text.trim().replace(/^[（(【\s]+/, '');
    if (/^(?:我|你|自己|始终|终于|再次|缓缓|慢慢|不知不觉|疲惫|意识|眼前|闭|睁|醒|睡|入睡)/.test(line)) {
        if (/(?:睁开|睁眼|醒来|苏醒|醒了|恢复意识)/.test(line)) return 'wake';
        if (/(?:闭(?:上|起|合)?(?:了)?(?:双|两)?眼|睡着|睡去|入睡|陷入沉睡|意识渐渐模糊)/.test(line)) return 'sleep';
    }
}

export function buildStory(messages, otherActors = [], viewer = '', filtered = null) {
    const frames = [];
    const repeats = new Map();
    const speakers = new Map([...messages.filter(item => item && !item.is_user && !item.is_system).map(item => item.name), ...otherActors]
        .filter(Boolean).map(name => [normalizeLabel(name), name]));
    let recentSpeaker = '';
    let background;
    let sprite;
    let spriteActor = '';
    let weather = null;
    let screenFilter = null;
    let spatialState = '';
    let appearanceState = '';
    for (const [message, source] of messages.entries()) {
        if (!source || source.is_system || source.is_user || typeof source.mes !== 'string') continue;
        const reply = filtered?.[message] ?? readReply(source.mes);
        const key = messageKey(source, reply.keyText);
        const occurrence = repeats.get(key) || 0;
        repeats.set(key, occurrence + 1);
        const { states: stateStore, choices: replyChoices } = reply;
        const text = sentenceText(reply.prose);
        let part = 0;
        let segmentOffset = 0;
        let end = 0;
        let cg;
        let pendingFx = null;
        let pendingMotion = null;
        let pendingEmote = null;
        let pendingExit = null;
        let pendingTransition = false;
        let rhythm = 0;
        let hasVisualCue = false;
        function push(segment) {
            for (const block of dialogueBlocks(clearFormatting(segment))) {
                const beats = splitBeats(clearFormatting(block.text), block.type ? undefined : speakers);
                for (const { text: beat, segment, narration, speaker: identified } of beats) {
                    let name = block.type === 'speech' ? block.name : narration ? '' : identified || '';
                    const player = name && isViewerName(name, viewer);
                    if (player && viewer) name = viewer;
                    if (name && !player && normalizeLabel(name) !== normalizeLabel(recentSpeaker)) {
                        if (spriteActor && spriteActor !== normalizeLabel(name)) sprite = undefined;
                        recentSpeaker = name;
                    }
                    if (name && !player && sprite !== undefined) spriteActor = normalizeLabel(name);
                    const kind = block.type === 'inner' ? 'inner' : name ? player ? 'player' : 'actor' : 'narration';
                    frames.push({
                        id: `${key}-${occurrence}:${part++}`, message, segment: segmentOffset + segment,
                        speaker: kind === 'inner' ? '' : name, role: kind, sourceRole: 'actor', actor: recentSpeaker,
                        text: beat.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, '$1$2'),
                        background, sprite, cg, rhythm, eyeCue: inferEyes(beat, kind),
                        weather, screenFilter,
                        fx: pendingFx, motion: pendingMotion, emote: pendingEmote,
                        exit: pendingExit, transition: pendingTransition,
                        spatialState, appearanceState,
                    });
                    pendingFx = null;
                    pendingMotion = null;
                    pendingEmote = null;
                    pendingExit = null;
                    pendingTransition = false;
                }
                if (beats.length) segmentOffset += beats.at(-1).segment + 1;
            }
        }
        const combinedPattern = new RegExp(`${stateMarkerPattern.source}|${cuePattern.source}`, 'gi');
        for (const match of text.matchAll(combinedPattern)) {
            push(text.slice(end, match.index));
            end = match.index + match[0].length;
            if (match[1]) {
                const stateKind = match[1].toLowerCase();
                const stateVal = stateStore[Number(match[2])] ?? '';
                if (stateKind === 'spatial') spatialState = stateVal;
                else if (stateKind === 'appearance') appearanceState = stateVal;
                continue;
            }
            hasVisualCue = true;
            const kind = match[3].toLowerCase();
            const value = match[4].trim();
            const norm = normalizeLabel(value);
            const clear = ['none', 'off', '无', 'clear'].includes(norm);
            const cue = clear ? null : value;
            if (kind === 'sprite') {
                sprite = cue;
                spriteActor = cue?.includes('/') ? normalizeLabel(cue.split('/')[0]) : '';
            } else if (kind === 'cg') cg = cue;
            else if (kind === 'bg' || kind === 'background') background = cue;
            else if (kind === 'weather') weather = clear ? null : WEATHER_TYPES.has(norm) ? norm : weather;
            else if (kind === 'fx') {
                if (clear) {
                    screenFilter = null;
                    pendingFx = null;
                } else if (['sepia', 'mono', 'blur'].includes(norm)) {
                    screenFilter = norm;
                } else if (FX_TYPES.has(norm)) {
                    pendingFx = norm;
                }
            } else if (kind === 'rhythm') rhythm = [1, 2, 3].includes(+value) ? +value : 0;
            else if (kind === 'motion') pendingMotion = clear ? null : parseTargetedCue(value, MOTION_TYPES);
            else if (kind === 'emote') pendingEmote = clear ? null : parseTargetedCue(value, EMOTE_TYPES);
            else if (kind === 'exit') pendingExit = clear ? null : value;
            else if (kind === 'transition') pendingTransition = !clear && !['false', '0'].includes(norm);
        }
        push(text.slice(end));
        if (!part && hasVisualCue) push('（场景切换）');
        if (replyChoices.length) {
            frames.push({
                id: `${key}-${occurrence}:choices`,
                message,
                segment: segmentOffset,
                speaker: '',
                role: 'choices',
                sourceRole: 'choices',
                actor: recentSpeaker,
                text: '',
                choices: replyChoices,
                background, sprite, cg,
                weather, screenFilter,
                fx: null, motion: null, emote: null,
                exit: null, transition: false,
                spatialState, appearanceState,
            });
        }
    }
    return frames;
}

export function artworkFor(frame, room, assets, directed = {}) {
    const byId = id => assets.find(asset => asset.id === id);
    const find = (kind, label, actor) => {
        const [who, what] = kind === 'sprite' && label?.includes('/') ? label.split(/\/(.*)/s, 2) : [actor, label];
        return label && assets.find(asset => asset.kind === kind && normalizeLabel(asset.label) === normalizeLabel(what)
            && (!who || kind !== 'sprite' || normalizeLabel(asset.actor) === normalizeLabel(who)));
    };
    const scene = room.scenes?.[frame?.id];
    const actor = frame?.actor;
    const sprite = frame?.sprite === null ? null : byId(directed.sprite) || find('sprite', frame?.sprite, actor)
        || byId(room.cast?.find(item => item.actor === actor)?.id) || byId(room.sprite);
    const background = frame?.background === null ? null : byId(directed.background) || find('background', frame?.background) || byId(room.background);
    return {
        sprite: scene?.sprite === null ? null : byId(scene?.sprite) || sprite,
        background: scene?.background === null ? null : byId(scene?.background) || background,
        cg: scene?.cg === null ? null : byId(scene?.cg) || byId(directed.cg) || find('cg', frame?.cg),
    };
}

export function sanitizeNaiPrompt(input) {
    if (typeof input !== 'string') return '';
    // Prevent NAI V5 weight parser corruption from bare trailing numbers.
    return input.trim().replace(/(?:,\s*|\s+)\d+(?:\.\d+)?$/u, '').trim();
}

// Background templates can repeat the entire fixed prefix, suffix and negative list.
// Collapse only simple tags. Preserve the order and syntax of weighted groups.
function backgroundTags(parts, tail = '') {
    const unique = new Set();
    const suffix = tail.split(',').map(tag => tag.trim()).filter(Boolean);
    const tags = [];
    for (const part of parts.filter(Boolean)) {
        if (/[{}[\]]|::/.test(part)) { tags.push(part); continue; }
        for (const tag of part.split(',').map(value => value.trim())) {
            const key = tag.toLowerCase().replace(/\s+/g, ' ');
            if (!key || unique.has(key) || suffix.includes(key)) continue;
            unique.add(key);
            tags.push(tag);
        }
    }
    return [...tags, ...suffix].join(', ');
}

export function buildImageRequest(values, settings = {}) {
    const { kind, model, prompt, appearance, negative } = values;
    if (!Object.hasOwn(KINDS, kind) || !Object.hasOwn(MODELS, model)) throw new Error('请选择有效的素材类型和模型。');
    if (!prompt?.trim()) throw new Error('请填写画面提示词。');
    // Only V5 standing sprites request transparent alpha; CG and backgrounds are always opaque full scenes.
    const transparent = kind === 'sprite' && model.startsWith('nai-diffusion-5-');
    const nsfwCg = kind === 'cg' && Boolean(values.nsfwActive);
    const hints = {
        sprite: ['solo, visual novel character sprite',
            transparent ? 'transparent background, has alpha, no floor, no cast shadow' : 'simple background'],
        background: ['no humans, scenery, detailed background, wide shot'],
        cg: nsfwCg ? ['visual novel cg'] : ['visual novel cg, pov, first-person perspective'],
    };
    const [width, height] = settings.sizes?.[kind] ?? SIZE[kind];
    if (![width, height].every(n => Number.isInteger(n) && n >= 64 && n <= 2048 && n % 64 === 0) || width * height > 3145728) {
        throw new Error('生图宽高须为 64 的倍数，单边不超过 2048 且总像素不超过 3,145,728。');
    }
    const seed = kind === 'sprite' ? Number(values.seed ?? 0) : 0;
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error('种子必须是 0 到 4294967295 的整数。');
    const useBgPrompt = kind === 'background';
    const params = useBgPrompt && settings.backgroundParams ? settings.backgroundParams : settings;
    const fixed = useBgPrompt ? settings.backgroundPositive?.trim() : settings.positive?.trim();
    const base = kind === 'cg' ? [...hints.cg, fixed] : [fixed, ...hints[kind]];
    const qualityTail = QUALITY_TAGS[model] || '';
    const hasQuality = qualityTail && /masterpiece/i.test(prompt);
    const positiveJoined = useBgPrompt
        ? backgroundTags([...base, prompt.trim()], qualityTail)
        : [...base, appearance?.trim(), prompt.trim(), !hasQuality && qualityTail].filter(Boolean).join(', ');
    const baseNegative = useBgPrompt
        ? (settings.backgroundNegative?.trim() ?? 'person, people, 1girl, 1boy, character, silhouette, crowd, portrait, text, watermark, signature, logo, ui, dialogue box, frame, border, comic, speech bubble, blurry, blurry background, depth of field, bokeh, deformed architecture, crooked walls, perspective error, sketch, flat color, unfinished, lowres, worst quality, bad quality, jpeg artifacts')
        : (settings.negative?.trim() ?? 'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, multiple views, logo, text, watermark, signature, speech bubble, comic, 4koma');
    const negativeJoined = useBgPrompt ? backgroundTags([baseNegative, negative?.trim()]) : [
        baseNegative,
        kind === 'sprite' && 'scenery, detailed background, floor, cast shadow, multiple views, duplicate figures',
        kind === 'cg' && (nsfwCg
            ? 'transparent background, simple background, white background, 2koma, 4koma, multi-panel'
            : 'transparent background, simple background, white background, third-person view, over-the-shoulder shot, reflection of the viewpoint character, 2koma, 4koma, multi-panel'),
        negative?.trim(),
    ].filter(Boolean).join(', ');
    return {
        prompt: sanitizeNaiPrompt(positiveJoined),
        negative_prompt: sanitizeNaiPrompt(negativeJoined),
        model, width, height, seed, transparent, scale: params.scale ?? 5, steps: params.steps ?? 28,
        sampler: Object.hasOwn(SAMPLERS, params.sampler) ? params.sampler : 'k_euler_ancestral',
        scheduler: model.startsWith('nai-diffusion-5-') ? 'karras' : SCHEDULES.includes(params.scheduler) ? params.scheduler : 'karras',
        cfg_rescale: params.cfgRescale ?? 0,
        variety_boost: useBgPrompt && Boolean(params.varietyBoost) && !model.startsWith('nai-diffusion-5-'),
        upscale_ratio: 1, decrisper: false, sm: false, sm_dyn: false,
    };
}
