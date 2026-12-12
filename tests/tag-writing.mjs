import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBatchTags, makeTags } from '../director.js';
import { composeBatchTagPrompt, composeTagPrompt, DEFAULT_TEMPLATES, normalizePreferences } from '../preferences.js';
import { novelPacket } from '../providers.js';
import { buildImageRequest, MODELS } from '../story.js';
import { contentTags } from '../tag-writing.js';

const v5 = 'nai-diffusion-5-full';
const v45 = 'nai-diffusion-4-5-curated';
const v4 = 'nai-diffusion-4-full';
const segment = { id: 'a', text: '她递过了车票。' };
const tasks = [
    { item: { id: 's', kind: 'sprite', visual: { actor: '岚' } }, model: v5, segment,
        prior: { id: 'old', recipe: { prompt: 'short hair, clean lineart, smile', appearance: 'blue eyes, masterpiece' } } },
    { item: { id: 'b', kind: 'background', visual: { location: '车站' } }, model: v45, segment },
    { item: { id: 'c', kind: 'cg', visual: { moment: '递票' } }, model: v4, segment },
];

function checkRules(system) {
    for (const boundary of ['任何负面提示词', '任何正面质量词', '任何画风 Tag']) {
        assert.equal(system.split(boundary).length, 2);
    }
    assert.doesNotMatch(system, /masterpiece|best quality|very aesthetic|no text|clean lineart|anime coloring|anime background|visual novel (?:cg|character sprite|background)|"negative"/i);
    assert.doesNotMatch(system, /根据每项 targetModel 单独选择写法|一两句英语现在时|先锁定 acceptedChange|示例片段/);
}

test('restore 1.13 templates and keep the same restrictions on every tag request', () => {
    for (const [kind, template] of Object.entries(DEFAULT_TEMPLATES)) {
        const system = composeTagPrompt(template, undefined, kind);
        checkRules(system);
        assert.match(system, /ST-BaiBai-Image 插画模式 · NovelAI/);
        assert.match(system, /严格使用标准表情与视线词表/);
        assert.match(system, /1\.2::tag::/);
        assert.equal(system.includes('【CG 视角规则】'), kind === 'cg');
    }
    assert.match(DEFAULT_TEMPLATES.sprite, /可见服装视觉指纹[\s\S]+transparent background, has alpha/);
    assert.match(DEFAULT_TEMPLATES.background, /35~55 个精准英文[\s\S]+主动补全 V4\.5 光影/);
    assert.match(DEFAULT_TEMPLATES.cg, /镜头与单一景别[\s\S]+source# \/ target# \/ mutual#/);
    const prefs = normalizePreferences({ templates: { cg: '用户模板' }, tagGuide: '用户指导词' });
    const batch = composeBatchTagPrompt(prefs.templates, prefs.tagGuide);
    checkRules(batch);
    assert.match(batch, /用户指导词[\s\S]*用户模板[\s\S]*强制输出边界/);
});

test('one mixed-model batch strips unwanted tags and reuses only prior content', async () => {
    let calls = 0;
    const result = await makeBatchTags(async (system, data) => {
        calls++;
        checkRules(system);
        for (const template of Object.values(DEFAULT_TEMPLATES)) assert.ok(system.includes(template));
        assert.deepEqual(data.tasks.map(t => t.targetModel), [v5, v45, v4]);
        assert.deepEqual(data.priorSprites.p1, { appearance: 'blue eyes', tags: 'short hair, smile' });
        return JSON.stringify({ tags: [
            { id: 't3', positive: 'pov, masterpiece, 1girl, train ticket, artist: Example', negative: 'old' },
            { id: 't2', positive: 'scenery, empty platform, no text, 1.2::anime background, best quality::, dusk' },
            { id: 't1', positive: '1girl, solo, blue eyes, highly detailed, clean lineart, -0.8::feet::, smile' },
        ] });
    }, tasks);
    assert.equal(calls, 1);
    assert.deepEqual(result.get('s'), { positive: '1girl, solo, blue eyes, smile' });
    assert.deepEqual(result.get('b'), { positive: 'scenery, empty platform, dusk' });
    assert.deepEqual(result.get('c'), { positive: 'pov, 1girl, train ticket' });
});

test('single tag suggestion uses the selected model and preserves relationships', async () => {
    const sentence = 'The woman in blue hands a ticket to the boy on the right.';
    const result = await makeTags(async (system, data) => {
        checkRules(system);
        assert.match(system, /我的单图模板[\s\S]*自定义[\s\S]*强制输出边界/);
        assert.equal(data.targetModel, v45);
        assert.equal(data.priorSprite.tags, 'smile');
        return JSON.stringify({ positive: '1boy, 1girl, ticket. ' + sentence + '\nNegative prompt: hat, bag', negative: 'old' });
    }, '我的单图模板', tasks[0].item, segment, {}, null, { tags: 'anime, smile' }, '自定义', '', { model: v45 });
    assert.deepEqual(result, { positive: '1boy, 1girl, ticket. ' + sentence });
});

test('weighted exclusions, common style and quality variants are removed without altering identity, clothing or light', () => {
    const content = '1girl, alice (example), black hair, blue wool coat, closed eyes, by the window, sunlight, long shadows';
    const dirty = 'Positive: ' + content + ', 1.4::MASTERPIECE, very_aesthetic::, {highres}, (best quality:1.1), ' +
        'year:2024, high complexity, visual novel character sprite, artist:abc, by Example, ' +
        'oil painting (medium), anime-style, 8k, detailed background, no floor, no cast shadow, bad hands, ' +
        '-1.3::red dress, hair ornament::, -0.8::feet::, signature, UC: bench, bicycle';
    assert.equal(contentTags(dirty), content);
    assert.equal(contentTags(contentTags(dirty)), content);
    assert.equal(contentTags('station, masterpiece. A coat hangs by the window.'), 'station. A coat hangs by the window.');
});

test('keep 1.13 content ratings and positive weights while filtering inside groups', () => {
    const raw = 'sfw, rating:general, 1girl, 1.2::blue eyes, masterpiece, smile::, 1.5::artist:Bob::, -0.8::feet::';
    const expected = 'sfw, rating:general, 1girl, 1.2::blue eyes::, 1.2::smile::';
    assert.equal(contentTags(raw), expected);
    assert.equal(contentTags(expected), expected);
    const packet = buildImageRequest({ kind: 'sprite', prompt: expected, model: v5 });
    assert.ok(packet.prompt.endsWith(expected));
    assert.match(packet.prompt, /transparent background/);
});

test('empty content fails before any image generation', async () => {
    const positive = 'masterpiece, watercolor, -1::frame::, no text';
    await assert.rejects(makeTags(async () => JSON.stringify({ positive }), 't', tasks[1].item, segment), /有效的画面内容/);
    await assert.rejects(makeBatchTags(async () => JSON.stringify({ tags: [
        { id: 't1', positive: 'blue eyes' }, { id: 't2', positive },
    ] }), tasks.slice(0, 2)), /t2/);
    assert.throws(() => buildImageRequest({ kind: 'cg', model: v5, prompt: positive }), /重新生成 Tag/);
});

test('V5, V4.5 and V4 packets depend on fixed prompts only for quality, style and exclusions', () => {
    const fixed = {
        positive: '1.3::artist:alice, masterpiece::, -1::logo::', negative: 'hat, bad hands, [feet]',
        backgroundPositive: '1.4::watercolor, scenery::, highres', backgroundNegative: '1girl, text, 1.1::logo::',
    };
    for (const model of Object.keys(MODELS).filter(m => !m.endsWith('-3'))) {
        for (const kind of ['sprite', 'background', 'cg']) {
            const bg = kind === 'background';
            const values = { kind, model, prompt: 'window, masterpiece, anime coloring, no text, visual novel cg, watercolor', negative: 'legacy' };
            const packet = novelPacket(buildImageRequest(values, fixed));
            const prefix = bg ? fixed.backgroundPositive : fixed.positive;
            assert.ok(packet.input.startsWith(prefix + ', '));
            assert.equal(packet.parameters.negative_prompt, bg ? fixed.backgroundNegative : fixed.negative);
            assert.equal(packet.parameters.qualityToggle, false);
            assert.equal(packet.parameters.v4_prompt.caption.base_caption, packet.input);
            assert.equal(packet.parameters.v4_negative_prompt.caption.base_caption, packet.parameters.negative_prompt);
            assert.doesNotMatch(packet.input.slice(prefix.length), /masterpiece|anime|no text|watercolor|visual novel|negative|logo/);
            assert.match(packet.input, /window/);
            if (kind === 'cg') assert.match(packet.input, /pov/);
            if (kind === 'sprite' && model.startsWith('nai-diffusion-5-')) {
                assert.match(packet.input, /transparent background/);
                assert.equal(packet.parameters.straight_alpha, true);
            }
            const blank = buildImageRequest(values, {});
            assert.equal(blank.negative_prompt, '');
            assert.doesNotMatch(blank.prompt, /quality|masterpiece|watercolor|visual novel/);
        }
    }
});

test('manual studio fields keep their own positive and negative prompts', () => {
    const request = buildImageRequest({ kind: 'cg', model: v5, manual: true, appearance: 'blue hair',
        prompt: '1.2::oil painting::, smile', negative: 'hat' }, { positive: 'artist:a', negative: 'logo' });
    assert.match(request.prompt, /artist:a, pov, first-person perspective, blue hair, 1.2::oil painting::, smile/);
    assert.equal(request.negative_prompt, 'logo, hat');
});
