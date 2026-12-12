import { apiEndpoint, readKey } from './preferences.js';

const NOVEL_URL = 'https://image.novelai.net/ai/generate-image';
export function isV5(model) { return /^nai-diffusion-5-(?:full|curated)$/.test(model); }

async function proxyRequest(context, target, key, body, signal, request) {
    const route = globalThis.__TAURITAVERN__ ? `/proxy/${encodeURIComponent(target)}` : target;
    const packet = {
        method: 'POST',
        headers: { ...(route.startsWith('/') ? context.getRequestHeaders() : {}), 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify(body), signal: AbortSignal.any([AbortSignal.timeout(120000), ...signal ? [signal] : []]),
        credentials: route.startsWith('/') ? 'same-origin' : 'omit',
    };
    return request(route, packet);
}

export async function sideCompletion(context, profile, system, data, signal, options = {}) {
    if (!profile || !profile.model?.trim()) throw new Error('请在「设置 → 副 API」保存并选用一个模型配置。');
    const payload = {
        model: profile.model.trim(), stream: false, temperature: 0.2, max_tokens: options.maxTokens || 2200,
        messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(data) }],
    };
    let response;
    try {
        response = await proxyRequest(context, apiEndpoint(profile.endpoint), options.key ?? readKey(profile.id), payload, signal, options.request ?? fetch);
    } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error('无法连接副 API，请检查地址、网络和宿主授权。');
    }
    if (!response.ok) throw new Error(`副 API 请求失败（HTTP ${response.status}）。请检查地址、模型、密钥和宿主授权。`);
    const dataOut = await response.json();
    const content = dataOut.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part?.text || '').join('') : '';
    if (!text.trim()) throw new Error('副 API 没有返回有效文本。');
    return text.trim();
}

function isPNG(bytes) {
    return bytes.length > 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte);
}

export async function novelPng(response) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (isPNG(bytes)) return bytes;
    if (bytes.length < 22 || bytes.length > 32 * 1024 * 1024) throw new Error('NovelAI 没有返回可读取的 PNG 或 ZIP。');
    const view = new DataView(bytes.buffer);
    const word = at => view.getUint16(at, true);
    const uint = at => view.getUint32(at, true);
    for (let eocd = bytes.length - 22; eocd >= Math.max(0, bytes.length - 65557); eocd--) {
        if (uint(eocd) !== 0x06054b50 || eocd + 22 + word(eocd + 20) !== bytes.length) continue;
        const count = word(eocd + 10);
        let entry = uint(eocd + 16);
        for (let i = 0; i < count && entry + 46 <= eocd; i++) {
            if (uint(entry) !== 0x02014b50) break;
            const nameLength = word(entry + 28);
            const next = entry + 46 + nameLength + word(entry + 30) + word(entry + 32);
            if (next > eocd) break;
            const name = new TextDecoder().decode(bytes.subarray(entry + 46, entry + 46 + nameLength));
            if (name.toLowerCase().endsWith('.png')) {
                const local = uint(entry + 42);
                const compressedLength = uint(entry + 20);
                const plainLength = uint(entry + 24);
                if (local + 30 > entry || uint(local) !== 0x04034b50 || plainLength > 32 * 1024 * 1024) break;
                const start = local + 30 + word(local + 26) + word(local + 28);
                if (start + compressedLength > entry) break;
                const packet = bytes.subarray(start, start + compressedLength);
                const method = word(entry + 10);
                let out = packet;
                if (method === 8) {
                    const reader = new Blob([packet]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
                    const buffer = new Uint8Array(plainLength);
                    let length = 0;
                    try {
                        for (;;) {
                            const chunk = await reader.read();
                            if (chunk.done) break;
                            if (length + chunk.value.length > buffer.length) throw new Error('NovelAI ZIP 声明的图片大小不符。');
                            buffer.set(chunk.value, length);
                            length += chunk.value.length;
                        }
                    } finally { await reader.cancel(); }
                    out = buffer.subarray(0, length);
                }
                if ((method === 0 || method === 8) && out.length === plainLength && isPNG(out)) return out;
            }
            entry = next;
        }
        break;
    }
    throw new Error('NovelAI 图包中没有可读取的 PNG。');
}

export function v5Packet(body) {
    const { prompt, negative_prompt, model, sampler, scheduler, steps, scale, width, height, seed, transparent } = body;
    const caption = value => ({ caption: { base_caption: value, char_captions: [] }, use_coords: false, use_order: true });
    const transparency = transparent ? { straight_alpha: true, tag_hint_transparent_background: true } : {};
    return {
        input: prompt, model, action: 'generate',
        parameters: {
            params_version: 4, width, height, scale, sampler, steps, seed, n_samples: 1, noise_schedule: scheduler,
            ucPreset: 0, qualityToggle: false, negative_prompt, v4_prompt: caption(prompt), v4_negative_prompt: caption(negative_prompt),
            ...transparency,
        },
    };
}

export async function generateV5(context, body, signal, request = fetch, key = readKey('novelai')) {
    if (!key) throw new Error('V5 原生生图请先在「设置 → NovelAI」填写本机 NovelAI Key。');
    const response = await proxyRequest(context, NOVEL_URL, key, v5Packet(body), signal, request);
    if (!response.ok) throw new Error(`NovelAI V5 请求失败（HTTP ${response.status}）。请检查密钥、订阅、参数及宿主授权。`);
    const png = await novelPng(response);
    let binary = '';
    for (let i = 0; i < png.length; i += 8192) binary += String.fromCharCode(...png.subarray(i, i + 8192));
    return `data:image/png;base64,${btoa(binary)}`;
}
