import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImageRequest, buildStory } from '../story.js';
import { replySegments } from '../director.js';
import { normalizePreferences, STORY_RULES } from '../preferences.js';
import { novelBalance, novelPacket } from '../providers.js';

const choices = '<ta_choices>\n<ta_plot>前行</ta_plot><ta_bond>留下</ta_bond>\n<ta_fun>唱歌</ta_fun><ta_explore>寻找</ta_explore></ta_choices>';
const state = '<details><summary>角色空间状态</summary>门边</details>';
const filter = text => STORY_RULES.reduce((s, r) => s.replace(new RegExp(r.pattern, r.flags), r.replacement), text);

test('metadata is independent of prose and choices are not director segments', () => {
    const lines = Array.from({ length: 31 }, (_, i) => '第' + (i + 1) + '句。').join('\n');
    const raw = '注释' + state + '<ta_zh>' + lines + '<bbi_image>插图</bbi_image></ta_zh>尾注' + choices;
    assert.equal(filter(raw), state + '<ta_zh>' + lines + '</ta_zh>' + choices);
    assert.equal(filter('无标签正文'), '无标签正文');
    const chat = [{ mes: raw }];
    const frames = buildStory(chat);
    assert.equal(chat[0].mes, raw);
    assert.equal(frames.length, 32);
    assert.equal(replySegments(frames, 0).length, 31);
    assert.equal(frames[0].spatialState, '门边');
    assert.deepEqual(frames.at(-1).choices.map(c => c.text), ['前行','留下','唱歌','寻找']);
    assert.equal(frames.at(-1).role, 'choices');
    assert.equal(buildStory([{mes: '<ta_zh>测试' + choices + '</ta_zh>'}]).length, 2);
    assert.equal(buildStory([{mes: choices, is_user: true}]).length, 0);
});

test('keep the two sets of prompt and sampling settings independent for the same model', () => {
    const { novel } = normalizePreferences({novel: {
        sampler: 'k_dpmpp_2m', scale: 4, steps: 17, backgroundModel: 'nai-diffusion-4-full',
        negative: 'char exclusion', positive: 'portrait style',
        backgroundPositive: 'ink style', backgroundNegative: 'people, blurry',
    }});
    assert.equal(novel.backgroundModel, 'nai-diffusion-4-full');
    assert.equal(novel.backgroundParams.steps, 17);
    Object.assign(novel.backgroundParams, {steps: 29, sampler: 'k_euler', scale: 5.5, cfgRescale: 0.4, varietyBoost: true});
    const config = normalizePreferences({novel}).novel;
    const model = 'nai-diffusion-4-5-full';
    const packet = kind => novelPacket(buildImageRequest({kind, model, seed: 42,
        prompt: 'scenery, scenery, palace, masterpiece', negative: 'blurry'}, config));
    const bg = packet('background'), cg = packet('cg');
    assert.match(cg.input,/portrait style/);
    assert.doesNotMatch(cg.parameters.negative_prompt,/people/);
    assert.match(cg.parameters.negative_prompt,/char exclusion/);
    assert.equal(cg.parameters.steps,17);
    assert.equal(cg.parameters.sampler,'k_dpmpp_2m');
    assert.equal(cg.parameters.scale,4);
    assert.equal(bg.parameters.steps,29);
    assert.equal(bg.parameters.cfg_rescale,0.4);
    assert.ok(bg.parameters.skip_cfg_above_sigma>0);
    assert.equal(bg.parameters.sampler,'k_euler');
    assert.equal(bg.parameters.scale,5.5);
    assert.equal(bg.parameters.negative_prompt,'people, blurry');
    assert.equal(bg.parameters.v4_negative_prompt.caption.base_caption, bg.parameters.negative_prompt);
    assert.equal(bg.input,bg.parameters.v4_prompt.caption.base_caption);
    assert.match(bg.input,/ink style/);
    assert.equal(bg.input, 'ink style, scenery, palace');
    assert.equal(bg.parameters.qualityToggle, false);
    assert.equal(cg.parameters.negative_prompt, 'char exclusion');
    assert.doesNotMatch(cg.input, /masterpiece|visual novel/i);
    const sprite = novelPacket(buildImageRequest({ kind:'sprite', prompt:'smile', model:novel.spriteModel, seed:1 },config));
    assert.equal(sprite.parameters.straight_alpha,true);
    assert.equal(sprite.parameters.steps,17);
    assert.equal(sprite.parameters.noise_schedule,'karras');
});

test('balance uses only the subscription GET, distinguishes 0 and missing, and hides errors', async () => {
    const read = data => novelBalance({},'test-only',undefined, async (url, init) => {
        assert.equal(url, 'https://image.novelai.net/user/subscription');
        assert.equal(init.method, 'GET');
        assert.equal(init.body,undefined);
        assert.equal(init.headers.Authorization,'Bearer test-only');
        return Response.json(data);
    });
    const account = await read({subscription:{trainingStepsLeft:{fixedTrainingStepsLeft:42,purchasedTrainingSteps:0},
        usage:{percent:54,purchasedPercent:6}}});
    assert.deepEqual(account,{fixed:42,purchased:0,total:42,percent:54,extra:6,unavailable:false});
    assert.equal((await read({usage:{percent:0}})).total,null);
    assert.equal((await read({usage:{percent:9,isNegative:true}})).percent,0);
    await assert.rejects(read({}),/未返回/);
    await assert.rejects(novelBalance({},'test-only',null,async()=>new Response('test-only',{status:401})),/密钥无效/);
    await assert.rejects(novelBalance({},'test-only',null,async()=>{throw new Error('test-only');}),/无法读取余额/);
});

test('Tauri subscription request falls back only to the fixed official endpoint', async t => {
    globalThis.__TAURITAVERN__ = {};
    t.after(() => { delete globalThis.__TAURITAVERN__; });
    const urls = [];
    const endpoint = 'https://image.novelai.net/user/subscription';
    const account = await novelBalance({getRequestHeaders: () => ({'X-CSRF-Token':'test'})}, 'mock', null, async (url, init) => {
        urls.push(url);
        if (urls.length === 1) return new Response('', {status:405});
        assert.equal(init.headers['X-CSRF-Token'], undefined);
        assert.equal(init.credentials, 'omit');
        return Response.json({trainingStepsLeft:{fixedTrainingStepsLeft:23,purchasedTrainingSteps:7}});
    });
    assert.deepEqual(urls, ['/proxy/' + encodeURIComponent(endpoint), endpoint]);
    assert.equal(account.total, 30);
});
