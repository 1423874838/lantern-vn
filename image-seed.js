import { normalizeLabel } from './story.js';

function validSeed(value) {
    if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
    return Number.isInteger(value) && value > 0 && value <= 0xffffffff ? value : 0;
}

// stateKey stores the full per-character rows, even when the displayed fields
// have been shortened. A missing row is not enough evidence to lock a seed.
function poseAndLook(visual) {
    if (!visual?.actor || !visual.stateKey) return null;
    try {
        const row = JSON.parse(visual.stateKey);
        if (!Array.isArray(row) || row.length !== 4) return null;
        const [, pose, , look] = row;
        if (typeof pose !== 'string' || !pose.trim() || typeof look !== 'string' || !look.trim()) return null;
        return { actor: normalizeLabel(visual.actor), pose, look };
    } catch { return null; }
}

export function imageSeed(kind, visual, library, excludeId) {
    if (kind !== 'sprite') return 0;
    const current = poseAndLook(visual);
    if (!current) return 0;
    // The library is newest first. Never use an actor-wide lock or the image being redrawn.
    for (const asset of library) {
        if (asset.kind !== 'sprite' || (excludeId && asset.id === excludeId)) continue;
        const seed = validSeed(asset.recipe?.actualSeed) || validSeed(asset.recipe?.seed);
        if (!seed) continue;
        const other = poseAndLook(asset.visual ?? asset.recipe?.spriteState);
        if (other && other.actor === current.actor && other.pose === current.pose && other.look !== current.look) return seed;
    }
    return 0;
}

// Read only PNG text metadata. Malformed or stripped metadata must never
// discard a paid image or turn the random-request sentinel into a fixed seed.
async function inflateText(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let length = 0, text = '';
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) return text + decoder.decode();
            length += value.length;
            if (length > 1024 * 1024) return '';
            text += decoder.decode(value, { stream: true });
        }
    } finally { await reader.cancel(); }
}

async function chunkSeed(type, bytes) {
    const decoder = new TextDecoder();
    const end = bytes.indexOf(0);
    if (end < 1 || end > 79) return 0;
    const key = decoder.decode(bytes.subarray(0, end)).toLowerCase();
    if (!['comment', 'seed', 'parameters'].includes(key)) return 0;
    let start = end + 1;
    let compressed = false;
    if (type === 'iTXt') {
        compressed = bytes[start] === 1;
        start += 2;
        // Skip language and translated keyword.
        for (let i = 0; i < 2; i++) {
            const zero = bytes.indexOf(0, start);
            if (zero < 0) return 0;
            start = zero + 1;
        }
    } else if (type === 'zTXt') {
        compressed = true;
        start++;
    }
    const content = bytes.subarray(start);
    const raw = compressed ? await inflateText(content) : decoder.decode(content);
    if (key === 'seed') return validSeed(raw.trim());
    const data = JSON.parse(raw);
    return validSeed(data?.seed) || validSeed(data?.parameters?.seed);
}

export async function pngSeed(dataUrl) {
    const prefix = 'data:image/png;base64,';
    if (!dataUrl?.startsWith(prefix + 'iVBORw0KGgo')) return 0;
    try {
        const binary = atob(dataUrl.slice(prefix.length));
        const bytes = new Uint8Array(binary.length);
        for (let n = 0; n < bytes.length; n++) bytes[n] = binary.charCodeAt(n);
        const view = new DataView(bytes.buffer);
        for (let pos = 8; pos + 12 <= bytes.length;) {
            const size = view.getUint32(pos);
            if (pos + 12 + size > bytes.length) break;
            const type = binary.slice(pos + 4, pos + 8);
            if (type === 'IEND') break;
            if (size <= 1024 * 1024 && ['tEXt', 'iTXt', 'zTXt'].includes(type)) {
                const seed = await chunkSeed(type, bytes.subarray(pos + 8, pos + 8 + size)).catch(() => 0);
                if (seed) return seed;
            }
            pos += 12 + size;
        }
    } catch { /* Unavailable metadata leaves this seed unknown. */ }
    return 0;
}

export async function recordImageSeed(recipe, dataUrl) {
    delete recipe.actualSeed;
    if (recipe.kind !== 'sprite') return;
    const seed = validSeed(recipe.seed) || await pngSeed(dataUrl);
    if (seed) recipe.actualSeed = seed;
}
