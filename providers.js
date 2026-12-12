import { apiEndpoint, readKey } from './preferences.js';

const NOVEL_URL = 'https://image.novelai.net/ai/generate-image';
export function isV5(model) { return /^nai-diffusion-5-(?:full|curated)$/.test(model); }
export function isV4(model) { return /^nai-diffusion-4(?:-5)?-(?:full|curated)$/.test(model); }

async function novelRequest(context, target, key, body, signal, request) {
    const query = body === undefined;
    const useProxy = Boolean(globalThis.__TAURITAVERN__ || globalThis.__TAURI_RUNNING__ || globalThis.__TAURI_INTERNALS__);
    const send = (url, viaProxy) => request(url, {
        method: query ? 'GET' : 'POST',
        headers: {
            ...(viaProxy ? context?.getRequestHeaders?.() : {}),
            ...(!query ? { 'Content-Type': 'application/json' } : {}),
            ...(key ? { Authorization: `Bearer ${key}` } : {}),
        },
        body: JSON.stringify(body),
        ...(query ? { cache: 'no-store', redirect: 'error' } : {}),
        signal: AbortSignal.any([AbortSignal.timeout(query ? 15000 : 120000), ...signal ? [signal] : []]),
        credentials: viaProxy ? 'same-origin' : 'omit',
    });

    if (useProxy) {
        const proxied = await send(`/proxy/${encodeURIComponent(target)}`, true);
        if (proxied.status !== 404 && !(query && proxied.status === 405)) return proxied;
        // Older TauriTavern builds without /proxy/* return 404; fall back to direct fetch.
        return send(target, false);
    }
    return send(target, false);
}

export async function novelBalance(context, key, signal, request = fetch) {
    if (!key?.trim()) throw new Error('请先填写 NovelAI Key。');
    let response, result;
    try {
        response = await novelRequest(context, 'https://image.novelai.net/user/subscription', key.trim(), undefined, signal, request);
        if (response.ok) result = await response.json();
    } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error(error.name === 'TimeoutError' ? '余额查询超时，请重试。' : '无法读取余额，请检查网络或代理。');
    }
    if ([401, 403].includes(response.status)) throw new Error('NovelAI 密钥无效或无账户读取权限。');
    if (response.status === 429) throw new Error('查询过于频繁，请稍后刷新。');
    if (!response.ok) throw new Error(`余额查询失败（HTTP ${response.status}）。`);
    const data = result?.subscription ?? result;
    const amount = n => Number.isFinite(n) && n >= 0 ? n : null;
    const fixed = amount(data?.trainingStepsLeft?.fixedTrainingStepsLeft);
    const purchased = amount(data?.trainingStepsLeft?.purchasedTrainingSteps);
    const usage = data?.usage;
    const percent = usage?.isNegative ? 0 : amount(usage?.percent);
    const extra = amount(usage?.purchasedPercent);
    if ([fixed, purchased, percent, extra].every(n => n === null)) throw new Error('账户未返回免费额度或点数信息。');
    return { fixed, purchased, total: fixed === null || purchased === null ? null : fixed + purchased,
        percent, extra, unavailable: usage?.isNegative === true };
}

function sideEndpoint(endpoint, key) {
    return {
        chat_completion_source: 'openai',
        reverse_proxy: apiEndpoint(endpoint).replace(/\/chat\/completions$/, ''),
        proxy_password: key,
    };
}

export async function sideModels(context, endpoint, key, signal, request = fetch) {
    const body = sideEndpoint(endpoint, key);
    const timeout = AbortSignal.timeout(30000);
    let response;
    try {
        response = await request('/api/backends/chat-completions/status', {
            method: 'POST', credentials: 'same-origin', redirect: 'error',
            headers: context.getRequestHeaders(), body: JSON.stringify(body),
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
    } catch {
        throw new Error('无法通过酒馆获取模型，请检查后端连接。');
    }
    if (!response.ok) throw new Error(`获取模型失败（HTTP ${response.status}），请检查地址和密钥。`);
    const result = await response.json().catch(() => null);
    const rows = Array.isArray(result) ? result : result?.data ?? result?.models;
    if (result?.error || !Array.isArray(rows)) throw new Error('酒馆未返回模型列表，可手动填写模型 ID。');
    const ids = rows.map(row => typeof row === 'string' ? row : row?.id || row?.name)
        .filter(id => typeof id === 'string' && id.trim() && id.length <= 256).map(id => id.trim());
    if (!ids.length) throw new Error('该端点未列出可用模型，可手动填写模型 ID。');
    return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

export async function sideCompletion(context, profile, system, data, signal, options = {}) {
    if (!profile || !profile.model?.trim()) throw new Error('请在「设置 → 副 API」保存并选用一个模型配置。');
    // The Tavern OpenAI adapter appends /chat/completions to the configured base URL.
    // Keep this call on the same-origin generation route even if the backend fails.
    const payload = {
        type: 'quiet', ...sideEndpoint(profile.endpoint, options.key ?? readKey(profile.id)),
        model: profile.model.trim(), stream: false, temperature: 0.2, max_tokens: options.maxTokens || 4096,
        messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(data) }],
    };
    let response;
    try {
        const request = options.request ?? fetch;
        signal?.throwIfAborted();
        response = await request('/api/backends/chat-completions/generate', {
            method: 'POST', credentials: 'same-origin', redirect: 'error',
            headers: context.getRequestHeaders(), body: JSON.stringify(payload),
            signal: AbortSignal.any([AbortSignal.timeout(options.timeoutMs ?? 120000), ...signal ? [signal] : []]),
        });
    } catch (error) {
        if (signal?.aborted) throw error;
        if (error.name === 'TimeoutError') throw new Error('副 API 等待超时。请检查模型速度或缩短正文。');
        throw new Error('无法通过酒馆后端调用副 API，请检查酒馆连接和网络。');
    }
    if (!response.ok) throw new Error(`酒馆后端调用副 API 失败（HTTP ${response.status}）。请检查地址、模型、密钥和宿主授权。`);
    const dataOut = await response.json().catch(() => null);
    if (!dataOut || dataOut.error || String(dataOut.id || '').startsWith('tauritavern-error-')) {
        throw new Error('酒馆后端未返回有效的副 API 响应，请检查地址、模型、密钥和后端日志。');
    }
    const choice = dataOut?.choices?.[0];
    if (choice?.finish_reason === 'length' || choice?.finish_reason === 'max_tokens') {
        throw new Error('副 API 输出达到长度上限，请换用支持更长输出的模型或缩短正文后重试。');
    }
    const message = choice?.message;
    const content = message?.content ?? choice?.text ?? dataOut?.output_text ?? '';
    let text = typeof content === 'string'
        ? content
        : Array.isArray(content)
            ? content.map(part => (typeof part === 'string' ? part : part?.text || part?.content || '')).join('')
            : '';
    if (!text.trim() && typeof message?.reasoning_content === 'string') {
        const jsonMatch = message.reasoning_content.match(/\{[\s\S]*\}/);
        if (jsonMatch) text = jsonMatch[0];
    }
    if (!text.trim()) {
        const reason = choice?.finish_reason ? `（finish_reason: ${choice.finish_reason}）` : '';
        throw new Error(`副 API 没有返回有效文本${reason}。`);
    }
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

export function novelPacket(body) {
    const { prompt, negative_prompt, model, sampler, scheduler, steps, scale, width, height, seed, transparent } = body;
    const action = body.img2img ? 'img2img' : 'generate';
    const sampling = {
        ...(body.img2img ? {
            image: body.img2img.image, strength: body.img2img.strength, noise: body.img2img.noise,
            extra_noise_seed: seed,
        } : {}),
        cfg_rescale: body.cfg_rescale ?? 0,
        ...(sampler === 'k_euler_ancestral' ? { deliberate_euler_ancestral_bug: false, prefer_brownian: true } : {}),
    };
    if (body.variety_boost && !isV5(model)) {
        sampling.skip_cfg_above_sigma = Math.sqrt(width * height / 1011712) * (model.startsWith('nai-diffusion-4-5-') ? 58 : 19);
    }
    const caption = value => ({ caption: { base_caption: value, char_captions: [] }, use_coords: false, use_order: true });
    const negCaption = value => ({ caption: { base_caption: value, char_captions: [] }, legacy_uc: false });
    if (isV5(model)) {
        const transparency = transparent ? { straight_alpha: true, tag_hint_transparent_background: true } : {};
        return {
            input: prompt, model, action,
            parameters: {
                params_version: 4, width, height, scale, sampler, steps, seed, n_samples: 1, noise_schedule: 'karras',
                ucPreset: 0, qualityToggle: false, negative_prompt,
                v4_prompt: caption(prompt), v4_negative_prompt: negCaption(negative_prompt),
                ...sampling, ...transparency,
            },
        };
    }
    if (isV4(model)) {
        return {
            input: prompt, model, action,
            parameters: {
                params_version: 3, width, height, scale, sampler, steps, seed, n_samples: 1, noise_schedule: scheduler,
                ucPreset: 3, qualityToggle: false, ...sampling, dynamic_thresholding: false, controlnet_strength: 1,
                add_original_image: true, reference_strength_multiple: [], reference_image_multiple_cached: [],
                legacy: false, legacy_v3_extend: false, use_coords: false, legacy_uc: false, characterPrompts: [],
                negative_prompt, v4_prompt: caption(prompt), v4_negative_prompt: negCaption(negative_prompt),
            },
        };
    }
    return {
        input: prompt, model, action,
        parameters: {
            params_version: 1, width, height, scale, sampler, steps, seed, n_samples: 1, noise_schedule: scheduler,
            ucPreset: 0, qualityToggle: false, ...sampling, sm: false, sm_dyn: false, negative_prompt,
        },
    };
}

export function v5Packet(body) { return novelPacket(body); }

export async function generateNovelDirect(context, body, signal, request = fetch, key = readKey('novelai')) {
    if (!key) throw new Error('请先在「设置 → NovelAI」填写本机 NovelAI Key。');
    const response = await novelRequest(context, NOVEL_URL, key, novelPacket(body), signal, request);
    if (!response.ok) {
        if ([401, 403].includes(response.status)) throw new Error('NovelAI 鉴权失败（HTTP 401/403）。请检查「设置 → NovelAI」中的 NovelAI Key 与订阅权限。');
        if (response.status === 402) throw new Error('NovelAI 余额或订阅不足（HTTP 402），请检查账户 Anlas。');
        if (response.status === 429) throw new Error('NovelAI 请求过于频繁（HTTP 429），请稍后重试。');
        throw new Error(`NovelAI 生图请求失败（HTTP ${response.status}）。请检查密钥、模型参数、网络代理及宿主授权。`);
    }
    const png = await novelPng(response);
    let binary = '';
    for (let i = 0; i < png.length; i += 8192) binary += String.fromCharCode(...png.subarray(i, i + 8192));
    return `data:image/png;base64,${btoa(binary)}`;
}

export async function generateV5(context, body, signal, request = fetch, key = readKey('novelai')) {
    return generateNovelDirect(context, body, signal, request, key);
}
