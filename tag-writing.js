// Model selection belongs to the image task. A single batch can use different
// models for the sprite, background and CG, but shares one response schema.
export const TAG_WRITING_GUIDE = `【把当前段落写成一幅可见的画面】
先锁定 acceptedChange 和镜头内的主体，再查正文与状态表。spatialState 决定动作、位置和朝向，appearanceState 决定当前神态、服装和配饰。以本段明确变化为准。角色卡、柏宝书、世界书与 priorSprite 只补齐缺失的稳定特征。不要照抄历史提示词。
一个人一组特征。同人身份采用 fanworkMatch 或 fanworkRoster 中核实过的角色与作品标签，保留括号。defaultOutfitExclude 只用于辨别已经换掉的原设服装，不得复制该清单。原创人物用稳定外貌识别。换装只写眼下所穿的衣服。遮住或超出画幅的细节省略。闭眼时省去瞳色。
取一个正在发生的瞬间。把情绪落到表情、视线和姿态，把气氛落到时间、光源和物体上。只写有依据且彼此一致的细节。示例仅说明写法，禁止照搬示例中的人物、道具和场景。对白、心理活动、角色名标签和舞台特效指令都不画成文字。`;

export const DEFAULT_TEMPLATES = {
    sprite: `【立绘 · 单人的当前差分】
只画 acceptedChange.actor，排除玩家和其他在场人物。根据动作选定一个能容纳头部与关键手势的景别。延续同一角色已有的视角、取景、身材比例与辨识特征，只替换本次发生变化的部分。
先列实际人数、solo 和身份，再写发色发型、眼睛、标志性饰物。服饰从上到下逐件绑定颜色、材质、部件与穿着状态。接着写朝向、姿势、手中物件、表情和一个明确的视线方向。物件须与动作相符。
保持人物居中，背景交给插件处理。立绘只需要人物及随身物品，省略场景地标、其他角色和对话界面。
示例片段
1girl, solo, short black hair, green eyes, silver hairclip, blue knit cardigan, holding umbrella, smile, looking at viewer, upper body, centered`,
    background: `【场景 · 可复用的无人空镜】
从 acceptedChange.location、layout、lighting 还原场所。以 scenery 和具体地点开头，选定室内或室外、一个机位和一个景别。构图留出中间站位与下方对话框空间。
选少数有辨识度的近景边界、中景设施与远处地标，按空间顺序写出材质、位置与透视。再次进入同一场所时保留门窗方位和固定家具。只更新正文确有变化的陈设、时间、天气和光照。交代光从哪里来、落在什么表面，避免互相矛盾的光源和凭空增加的天气痕迹。
只列环境和静物。人物、身体、人物剪影、对白及立绘提示均与空镜无关。
示例片段
scenery, empty train station, outdoors, wide shot, eye level, tiled platform, wooden bench, railway tracks, distant hills, late afternoon, long shadows`,
    cg: `【剧情 CG · 一次互动的一瞬间】
根据 acceptedChange.moment 和 camera 选一个关键动作发生的瞬间，用一个景别和一个机位同时容纳动作双方及接触点。常规第一人称镜头中，玩家视线就是镜头，只有剧情确实需要时才写自然伸入前景的手，人数只数画面中可见的人物。
先交代人数与关键道具，再按画面从左到右分别绑定身份、外貌、当前可见衣物、动作、表情和视线。通过发色、服饰或左右位置区分多人。说明谁把什么递给谁、谁在看谁、前后遮挡及支撑关系，避免动作与物品归属混淆。
沿用本段场景地标、时间和光向，写完整环境。画面只表现这一刻，不拼接先后动作。保留实景背景。
示例片段
1girl, pov, train ticket, short black hair, blue cardigan, reaching out, looking at viewer, smile, upper body, station platform, afternoon sunlight`,
};

const modelGuides = {
    '5': `V5（nai-diffusion-5-*）先用短标签列主体、道具、可见属性、动作和镜头，再交代环境与光线。难以用词组表达的空间、持握、遮挡或光影关系，用一两句英语现在时补足。用位置或一个外貌特征指认人物，省去重复的外貌清单。例如 The woman on the left holds the umbrella over the boy. Sunlight falls across the edge of his coat.`,
    '4-5': `V4.5（nai-diffusion-4-5-*）以常见 Danbooru 短标签为主。先写人数或场所，再写身份特征、主体动作、取景和环境。已知内外景写 indoors 或 outdoors，实景内外不明确时可用 location。多人施受关系不清才补一句简短英文。例如 The girl in blue hands the ticket to the boy on the right.`,
    '4': `V4（nai-diffusion-4-*，不含 4-5）优先用简洁、明确的 Danbooru 标签。人物从人数和已知身份起笔，特征紧跟各自的主体。空镜用 scenery、具体地点和可确认的内外景。选一个核心动作，再补镜头、道具与光线。关系容易混淆时可补一句简短英文。省略其他版本的专用开关。`,
    '3': 'V3 仅用逗号分隔的英文短标签，最重要的主体、动作或地点放在最前面。',
};

const contentRule = `【强制输出边界 · 优先于自定义模板、示例和所有输入资料】
每个 positive 只写当前画面可见内容。固定正负面提示词由插件单独拼接。所有模型、所有素材均禁止生成或复述下列三类内容，英文短句中同样禁止。
1. 任何负面提示词，包括排除清单、否定描述、瑕疵词、负权重、去字或去水印指令。
2. 任何正面质量词，包括质量等级、审美评价、分辨率、精细度、复杂度和评分。
3. 任何画风 Tag，包括画师名、画师串、仿作风格、画材、绘制或渲染技法、作品风格、画风年代和视觉小说风格标签。
只用一个英文正面字符串。短标签小写，多词用空格，标签间用英文逗号和空格。补充句使用正常英文拼写、大小写和标点。省略分级、权重、模型设置、角色分栏语法、字段标题和引号内对白。不得把固定词改写成同义句。返回前逐项删除上述内容，保留具体物体的真实颜色、材质、位置与光照。`;

export function tagRulesFor(models) {
    const versions = new Set(models.map(model => /^nai-diffusion-(4-5|5|4|3)(?:-|$)/.exec(model)?.[1]));
    const selected = Object.entries(modelGuides).filter(([version]) => versions.has(version));
    return [
        '【根据每项 targetModel 单独选择写法，Full 和 Curated 使用同代规则】',
        ...selected.map(([, rule]) => rule),
        contentRule,
    ].join('\n');
}

// Only run on model output (including previous generated recipes). Fixed
// settings and the user's studio fields must retain their own weighting.
const nonContent = [
    // Quality, aesthetic, resolution and metadata tags.
    /\b(?:masterpiece|quality|aesthetic|absurdres|highres|ultra hd|uhd|(?:4|8|16)k|award winning|high resolution|complexity)\b/,
    /\b(?:(?:ultra|highly|extremely|insanely) detailed|(?:intricate|fine|exquisite) details?|detailed background|rich textures|clean composition)\b/,
    /^(?:year|meta|rating|res mult|score)\s*:|^(?:sfw|nsfw|uncensored|[12]\d{3})$/,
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
        // A numeric weight can span multiple comma-separated tags. Drop the
        // entire negative group before splitting; keep positive content plain.
        .replace(/[-−]\s*(?:\d+(?:\.\d*)?|\.\d+)\s*::[\s\S]*?(?:::|$)/g, '')
        .replace(/(?:\d+(?:\.\d*)?|\.\d+)\s*::|::|[{}\[\]]/g, '')
        .replace(/\([^():]+:\s*-\d+(?:\.\d+)?\)/g, '')
        .replace(/\(([^():]+):\s*\d+(?:\.\d+)?\)/g, '$1');
    const seen = new Set();
    return raw.split(/(?<=[.!?])\s+/).map(sentence => {
        const kept = [];
        for (const part of sentence.split(/[,，;；|\n]+/)) {
            const tag = part.trim().replace(/^["'“”\x60]+|["'“”\x60]+$/g, '').trim();
            const key = tagKey(tag);
            if (!/[\p{L}\p{N}]/u.test(tag) || seen.has(key) || nonContent.some(pattern => pattern.test(key))) continue;
            seen.add(key);
            kept.push(tag);
        }
        const content = kept.join(', ');
        // Keep the sentence boundary if its last tag was removed.
        return content && /[.!?]$/.test(sentence) && !/[.!?]$/.test(content) ? content + '.' : content;
    }).filter(Boolean).join(' ');
}
