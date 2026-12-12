import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStory } from '../story.js';
import { effectiveCues, planReply, replySegments, reusableAsset, reuseCatalog, stageSprites, studioSprite } from '../director.js';
import { normalizePreferences, composeDecisionPrompt } from '../preferences.js';
import { sideCompletion } from '../providers.js';

const empty = { sprite: {}, background: null, cg: [] };
const local = (segments, viewer = '旅人') => planReply(assert.fail, segments, empty, {}, { sprite: true }, null, { viewer });
const poses = (content) => '<details><summary>角色空间状态</summary>' + content + '</details>\n';
const looks = (content) => '<details><summary>状态与衣着</summary><div>' + content + '</div></details>\n';

test('compare both state tables per actor even on narration and player turns', async () => {
    const first = poses('林汐：窗边｜站姿<br>乔：门边｜坐姿<br>旅人：屋里｜站姿') +
        looks('乔（原创）｜态：平静｜衣：毛衣<br>林汐（原作）｜态：笑｜衣：衬衫<br>旅人｜态：微笑｜衣：外套');
    const frames = buildStory([{ mes: [
        first, '外面下着雨。', '<乔>「请进。」</乔>',
        poses('旅人：桌旁｜坐姿\n乔：门边｜坐姿\n林汐：窗边｜站姿'), '只有玩家移动了。',
        poses('旅人：桌旁｜坐姿\n乔：门边｜坐姿\n林汐：窗边｜站姿稍微前倾'), '<旅人>「早。」</旅人>',
        looks('林汐（原作）｜态：笑｜衣：衬衫<br>乔（原创）｜态：惊讶｜衣：毛衣'), '一声惊雷。',
        looks('林汐（原作）｜态：笑｜衣：外套<br>乔（原创）｜态：平静｜衣：衬衫'), '<林汐>「出发吧。」</林汐>',
    ].join('\n') }], [], '旅人');
    const segments = replySegments(frames, 0);
    const plan = await local(segments);
    assert.deepEqual(plan.map(t => [segments.findIndex(s => s.id === t.frame), t.visual.actor]), [
        [0, '林汐'], [0, '乔'], [3, '林汐'], [4, '乔'], [5, '乔'], [5, '林汐'],
    ]);
    assert.equal(plan[2].visual.action, '窗边|站姿稍微前倾');
    assert.equal(plan[3].visual.expression, '惊讶');
    assert.equal(plan.at(-1).visual.outfit, '外套');
    assert.equal(new Set(plan.map(t => t.id)).size, plan.length);
    const assets = plan.map(({ id, kind, visual }) => ({ id, kind, actor: visual.actor, visual }));
    const ledger = { chapter: { plan, done: Object.fromEntries(plan.map(t => [t.id, t.id])) } };
    const directed = effectiveCues(frames, frames.length - 1, ledger);
    assert.equal(directed.sprites.get('乔'), plan[4].id);
    assert.equal(directed.sprites.get('林汐'), plan[5].id);
    const stage = stageSprites(frames, frames.length - 1, {}, assets, directed, '旅人');
    assert.equal(stage.length, 2);
    assert.equal(stage.find(s => s.speaking).asset.id, plan[5].id);
    assert.equal(reusableAsset(plan[2], reuseCatalog(assets.slice(0, 2), {})), undefined);
    assert.equal(reusableAsset(plan[2], reuseCatalog(assets, {})), plan[2].id);
    const legacy = structuredClone(assets[2]);
    delete legacy.visual.stateKey;
    assert.equal(reusableAsset(plan[2], reuseCatalog([legacy], {})), legacy.id);
});

test('carry state across replies, skip missing state and allow explicit studio requests', async () => {
    const frames = buildStory([
        { mes: '<林汐>「早。」</林汐>' },
        { mes: poses('林汐：站姿\n{{user}}：坐姿') + '风停了。' },
        { is_user: true, mes: '回信。' },
        { mes: '窗外静了。\n' + looks('林汐｜态：微笑｜衣：雨衣') + '她抬头。' },
    ]);
    assert.equal((await local(replySegments(frames, 0))).length, 0);
    assert.equal((await local(replySegments(frames, 1))).length, 1);
    const segments = replySegments(frames, 3);
    const plan = await local(segments);
    assert.deepEqual(plan.map(item => item.frame), [segments[1].id]);
    assert.equal(studioSprite(segments[0], '林汐', empty, null, '旅人', []).visual.action, '站姿');
    assert.equal(studioSprite(segments[0], '{{user}}', empty, null, '旅人', []), null);
});

test('ignore remote sprite instructions and preserve local changes during CG holds', async () => {
    const frames = buildStory([{ mes: poses('林汐：坐着') + '雨声。\n' + poses('林汐：站起') + '雷声。' }]);
    const segments = replySegments(frames, 0);
    const complete = async () => JSON.stringify({ segments: [
        { id: 's1', sprite: { changed: false }, cg: { needed: true, moment: '雨声' } },
        { id: 's2', sprite: { changed: true, actor: '其他人', action: '走路' }, cg: { hold: true } },
    ] });
    const plan = await planReply(complete, segments, empty, null, { sprite: true, cg: true });
    assert.deepEqual(plan.filter(t => t.kind === 'sprite').map(t => t.visual.action), ['坐着', '站起']);
    assert.equal(plan.find(t => t.kind === 'cg').frames.length, 2);
    const off = await planReply(complete, segments, empty, null, { sprite: false, cg: true });
    assert.deepEqual(off.map(t => t.kind), ['cg']);
    assert.doesNotMatch(composeDecisionPrompt(), /sprite\.action|"sprite":|唯一变化判据/);
    assert.equal(normalizePreferences({ directorGuide: 'custom' }).directorGuide, 'custom');
});

const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': 'fixture' };
const context = { getRequestHeaders: () => headers };
const profile = { model: 'fixture', endpoint: 'https://service.invalid/openai/v1/chat/completions/' };

test('forward only through Tavern with the selected side API base URL and key', async () => {
    for (const [endpoint, base] of [
        [profile.endpoint, 'https://service.invalid/openai/v1'],
        ['https://service.invalid', 'https://service.invalid/v1'],
        ['http://localhost:8080/custom/', 'http://localhost:8080/custom'],
    ]) {
        const request = async (url, init) => {
            assert.equal(url, '/api/backends/chat-completions/generate');
            assert.equal(init.method, 'POST');
            assert.equal(init.redirect, 'error');
            assert.equal(init.credentials, 'same-origin');
            assert.deepEqual(init.headers, headers);
            const payload = JSON.parse(init.body);
            assert.equal(payload.reverse_proxy, base);
            assert.equal(payload.proxy_password, 'fixture-key');
            assert.equal(payload.chat_completion_source, 'openai');
            assert.equal(payload.stream, false);
            assert.equal(payload.max_tokens, 16);
            assert.equal(payload.messages[0].content, 'test');
            assert.equal(payload.messages[1].content, '{"test":true}');
            return Response.json({ choices: [{ message: { content: 'OK' } }] });
        };
        assert.equal(await sideCompletion(context, { ...profile, endpoint }, 'test', { test: true }, null,
            { request, key: 'fixture-key', maxTokens: 16 }), 'OK');
    }
});

test('a backend failure never retries directly or reports a Tavern error completion as success', async () => {
    for (const response of [
        new Response(null, { status: 404 }),
        Response.json({ id: 'tauritavern-error-1', choices: [{ message: { content: 'fixture-key' } }] }),
        Response.json({ error: 'fixture-key' }),
    ]) {
        const calls = [];
        const request = async url => { calls.push(url); return response; };
        await assert.rejects(sideCompletion(context, profile, 'test', {}, null, { request, key: 'fixture-key' }),
            e => /酒馆后端/.test(e.message) && !e.message.includes('fixture-key'));
        assert.deepEqual(calls, ['/api/backends/chat-completions/generate']);
    }
});
