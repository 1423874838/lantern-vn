export const IMAGE_SIZES = { sprite: [832, 1216], background: [1344, 768], cg: [1216, 832] };
export const SAMPLERS = {
    k_euler_ancestral: 'Euler Ancestral',
    k_euler: 'Euler',
    k_dpmpp_2s_ancestral: 'DPM++ 2S Ancestral',
    k_dpmpp_2m: 'DPM++ 2M',
    k_dpmpp_sde: 'DPM++ SDE',
    k_dpmpp_2m_sde: 'DPM++ 2M SDE',
};
export const SCHEDULES = ['karras', 'native', 'exponential', 'polyexponential'];

const tagRules = 'Use concise English Danbooru tags for stable visual anchors, then short concrete English phrases for details that tags cannot express. Describe only visible facts. Keep known identity, hairstyle, eye color and clothing consistent unless the accepted change explicitly replaces them. Put subject and framing before lighting and small details. Do not translate dialogue into visible lettering. Return a JSON object with positive and negative strings only.';
export const DEFAULT_TEMPLATES = {
    sprite: `Create a single visual-novel character sprite on a genuinely transparent background. Show the identified character alone, centered, with consistent camera height and framing, head fully in view and no scenery. Use the provided character and outfit anchors; change only the newly approved expression, body pose or outfit. Name visible eye direction, expression and a physically clear pose. Avoid floor, cast shadow, props that are not held, extra people and decorative framing. ${tagRules}`,
    background: `Create an empty wide visual-novel background of the newly established location. Set eye-level perspective, architecture, spatial landmarks, time of day, weather and lighting if supported by the story. Use concrete foreground, middle distance and distance cues. Keep established landmarks and palette consistent when returning to a location. Exclude people, character silhouettes, subtitles and overlays. ${tagRules}`,
    cg: `Compile the accepted pivotal moment into a single cinematic visual-novel CG. Choose one clear camera angle and shot size. Anchor each visible character separately with consistent identifying features and current outfit. Describe the positions, gazes, interaction and physical support points clearly, then environment, depth and lighting. Use readable composition rather than a multi-panel layout. ${tagRules}`,
};

export function defaultPreferences() {
    return {
        autoplayMs: 1900, useBook: true, auto: false, kinds: { sprite: true, background: true, cg: true },
        regex: [], profiles: [], activeProfile: '',
        novel: {
            positive: '', negative: 'text, watermark, logo',
            model: 'nai-diffusion-4-5-full', spriteModel: 'nai-diffusion-5-full',
            sampler: 'k_euler_ancestral', scheduler: 'karras', steps: 28, scale: 5, sizes: structuredClone(IMAGE_SIZES),
        },
        templates: { ...DEFAULT_TEMPLATES },
    };
}

export function normalizePreferences(input) {
    const defaults = defaultPreferences();
    const data = input || {};
    return {
        ...defaults, ...data,
        novel: { ...defaults.novel, ...data.novel, sizes: { ...defaults.novel.sizes, ...data.novel?.sizes } },
        templates: { ...defaults.templates, ...data.templates },
        kinds: { ...defaults.kinds, ...data.kinds },
        profiles: Array.isArray(data.profiles) ? data.profiles : [],
        regex: Array.isArray(data.regex) ? data.regex : [],
    };
}

export function apiEndpoint(input) {
    let url;
    try { url = new URL(input); } catch { throw new Error('请填写完整的副 API 地址，例如 https://example.com/v1。'); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!(url.protocol === 'https:' || local && url.protocol === 'http:') || url.username || url.password || url.search || url.hash) {
        throw new Error('副 API 使用 HTTPS，或本机 localhost 的 HTTP 地址。地址中请勿包含密钥、查询参数或片段。');
    }
    url.pathname = url.pathname.replace(/\/+$/, '');
    if (url.pathname === '/') url.pathname = '/v1';
    if (!url.pathname.endsWith('/chat/completions')) url.pathname += '/chat/completions';
    return url.href;
}

function secretName(id) { return `lantern-vn:key:${id}`; }
export function readKey(id) {
    try { return sessionStorage.getItem(secretName(id)) || localStorage.getItem(secretName(id)) || ''; }
    catch { return ''; }
}
export function saveKey(id, key, remember) {
    sessionStorage.removeItem(secretName(id));
    localStorage.removeItem(secretName(id));
    if (key) (remember ? localStorage : sessionStorage).setItem(secretName(id), key);
}
export function remembersKey(id) {
    try { return Boolean(localStorage.getItem(secretName(id))); } catch { return false; }
}

export function validateRegex(pattern, flags) {
    if (!pattern || pattern.length > 1000 || !/^[gimsuyd]*$/.test(flags)) throw new Error('正则不能为空，且标志应从 gimsuyd 中选择。');
    try { return new RegExp(pattern, flags); } catch (error) { throw new Error(`正则无效：${error.message}`); }
}

export function regexProgram(event) {
    const { inputs, rules } = event.data;
    const compiled = rules.map(rule => [new RegExp(rule.pattern, rule.flags), rule.replacement]);
    const values = inputs.map(text => compiled.reduce((value, [regex, replacement]) => value.replace(regex, replacement), text));
    self.postMessage(values);
}

export function filterText(inputs, rules) {
    const active = rules.filter(rule => rule.enabled);
    if (!active.length || !inputs.length) return Promise.resolve(inputs);
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(new Blob([`self.onmessage = ${regexProgram.toString()};`], { type: 'application/javascript' }));
        let worker;
        let timer;
        const end = (callback, result) => {
            clearTimeout(timer);
            worker?.terminate();
            URL.revokeObjectURL(url);
            callback(result);
        };
        try {
            worker = new Worker(url);
            worker.onmessage = event => end(resolve, event.data);
            worker.onerror = () => end(reject, new Error('正则处理失败，请检查各条规则。'));
            timer = setTimeout(() => end(reject, new Error('正则处理超时。请禁用耗时规则或缩小匹配范围。')), 3200);
            worker.postMessage({ inputs, rules: active });
        } catch (error) { end(reject, error); }
    });
}
