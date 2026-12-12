export const TAG_CONTENT_RULE = `【强制输出边界 · 优先于自定义模板、示例和所有输入资料】
每个 positive 只写当前画面可见内容。固定正负面提示词由插件单独拼接。所有模型、所有素材均禁止生成或复述下列三类内容，英文短句中同样禁止。
1. 任何负面提示词，包括排除清单、否定描述、瑕疵词、负权重、去字或去水印指令。
2. 任何正面质量词，包括质量等级、审美评价、分辨率、精细度、复杂度和评分。
3. 任何画风 Tag，包括画师名、画师串、仿作风格、画材、绘制或渲染技法、作品风格、画风年代和视觉小说风格标签。
不要复述固定词或改写成同义句。只保留与本图有关的内容标签和必要的正向权重。返回前逐项检查，删除上述三类内容。`;

// Only run on model output (including previous generated recipes). Fixed
// settings and the user's studio fields must retain their own weighting.
const nonContent = [
    // Quality, aesthetic, resolution and metadata tags.
    /\b(?:masterpiece|quality|aesthetic|absurdres|highres|ultra hd|uhd|(?:4|8|16)k|award winning|high resolution|complexity)\b/,
    /\b(?:(?:ultra|highly|extremely|insanely) detailed|(?:intricate|fine|exquisite) details?|detailed background|rich textures|clean composition)\b/,
    /^(?:year|meta|res mult|score)\s*:|^[12]\d{3}$/,
    // Style, medium, artist attribution and rendering instructions.
    /^(?:artist|style|medium|art by)\s*:|^(?:by (?!the |a |an )|@)|\((?:artist|style|medium)\)$/,
    /\b(?:art ?style|style of|in the style|drawn by|illustrated by|painted by|art by|illustration by|visual novel|anime|manga)\b/,
    /\b(?:cel shading|line ?art|painterly|watercolou?r|oil painting|digital (?:art|painting|illustration)|concept art|pixel art|ink drawing)\b/,
    /\b(?:flat colou?rs?|photorealistic|hyperrealistic|3d render(?:ing)?|crisp architectural lines)\b/,
    /(?:^| )(?:style|artwork)$|^(?:realistic|illustration|sketch|render|linework|comic|2koma|4koma|3d|2d|monochrome)$/,
    // Standalone exclusions, undesired-content terms and common defect lists.
    /^(?:no|not|without|avoid|exclude|remove|omit|do not|don't|never|negative|undesired)\b|^[-−]/,
    /\b(?:without|avoid|excluding|free of|lowres|bad (?:anatomy|hands|feet|proportions)|jpeg artifacts?|extra (?:fingers|limbs|digits|arms|legs))\b/,
    /\b(?:missing fingers|deformed|disfigured|poorly drawn|blurry|watermarks?|signature|logo|text|multiple views|duplicate figures|speech bubble|artistic error|very displeasing)\b/,
];

function tagKey(tag) {
    return tag.toLowerCase().replace(/(?<=[a-z0-9])[_-](?=[a-z])/g, ' ').replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim();
}

export function contentTags(input) {
    if (typeof input !== 'string') return '';
    const raw = input.trim()
        .replace(/^(?:positive(?: prompt)?|正面(?:提示词)?)\s*[:：]\s*/i, '')
        .split(/(?:\b(?:negative(?:[ _-]*prompt)?|undesired[ _-]*content|uc)\s*[:：]|负面(?:提示词)?\s*[:：]|--no\b)/i, 1)[0]
        // Drop negative groups as a whole. Expand positive groups so a
        // forbidden tag cannot remove the weight of its valid neighbors.
        .replace(/[-−]\s*(?:\d+(?:\.\d*)?|\.\d+)\s*::[\s\S]*?(?:::|$)/g, '')
        .replace(/(\d+(?:\.\d*)?|\.\d+)\s*::([\s\S]*?)::/g, (_, weight, tags) =>
            Number(weight) > 0 ? tags.split(/[,，;；|\n]+/).map(tag => weight + '::' + tag.trim() + '::').join(', ') : '')
        .replace(/[{}\[\]]/g, '')
        .replace(/\([^():]+:\s*-\d+(?:\.\d+)?\)/g, '')
        .replace(/\(([^():]+):\s*\d+(?:\.\d+)?\)/g, '$1');
    const seen = new Set();
    return raw.split(/(?<=[.!?])\s+/).map(sentence => {
        const kept = [];
        for (const part of sentence.split(/[,，;；|\n]+/)) {
            const token = part.trim().replace(/^["'“”\x60]+|["'“”\x60]+$/g, '').trim();
            const weighted = /^(\d+(?:\.\d*)?|\.\d+)::(.+)::$/.exec(token);
            const tag = weighted ? weighted[2] : token.replace(/^(?:\d+(?:\.\d*)?|\.\d+)\s*::|::/g, '').trim();
            const key = tagKey(tag);
            if (!/[\p{L}\p{N}]/u.test(tag) || seen.has(key) || nonContent.some(pattern => pattern.test(key))) continue;
            seen.add(key);
            kept.push(weighted ? token : tag);
        }
        const content = kept.join(', ');
        // Keep the sentence boundary if its last tag was removed.
        return content && /[.!?]$/.test(sentence) && !/[.!?]$/.test(content) ? content + '.' : content;
    }).filter(Boolean).join(' ');
}
