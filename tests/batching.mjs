import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBatchTags, planReply } from '../director.js';
import { sideCompletion } from '../providers.js';

const state = { sprite: {}, background: null, cg: [] };
const kinds = { sprite: true, background: true, cg: true };
const templates = { sprite: 'SPRITE_ONLY', background: 'BACKGROUND_ONLY', cg: 'CG_ONLY' };
const segments = Array.from({ length: 31 }, (_, i) => ({
    id: 'frame-' + i, frames: ['frame-' + i], actor: '林汐', speaker: '林汐',
    spatialState: '站在窗前', appearanceState: '林汐｜态：表情' + Math.min(i, 7) + '｜衣：蓝围巾', text: '台词 ' + i,
}));
const requests = segments.slice(0, 2).map(segment => ({
    segment, item: { id: segment.id + '-background', kind: 'background', visual: { location: '书店' } },
    model: 'background-model',
}));

test('31 segments and 13 new images use one request per stage, including an extended CG', async () => {
    const calls = [];
    const complete = async (system, data, signal, options) => {
        calls.push(data.tasks ? 'tags' : 'plan');
        assert.equal(Object.keys(data.stateTexts).length, 9);
        assert.ok(data.segments.every(s => s.spatialState === 'r1' && data.stateTexts[s.appearanceState].includes('蓝围巾')));
        assert.ok(options.maxTokens > 4096);
        if (!data.tasks) {
            assert.ok(system.includes('CUSTOM_PLAN'));
            assert.doesNotMatch(system, /"sprite"\s*:/);
            assert.deepEqual(data.allowedKinds, { background: true, cg: true });
            assert.ok(!Object.hasOwn(data.previous, 'sprite'));
            assert.equal(data.segments.length, 31);
            return JSON.stringify({ segments: data.segments.map(({ id }, i) => ({
                id,
                sprite: { changed: i >= 8, actor: '误报角色', expression: '忽略' },
                background: [0, 5, 8].includes(i) ? { changed: true, location: '房间' + i } : undefined,
                cg: [11, 20].includes(i) ? { needed: true, moment: '画面' + i } : i === 12 ? { hold: true } : undefined,
                emote: i === 3 ? 'heart' : undefined,
            })).reverse() });
        }
        assert.equal(data.tasks.length, 13);
        assert.equal(data.segments.length, 11);
        assert.equal(Object.keys(data.priorSprites).length, 1);
        for (const marker of ['CUSTOM_TAG', ...Object.values(templates)]) {
            assert.equal(system.split(marker).length, 2);
        }
        for (const task of data.tasks) {
            assert.ok(data.segments.some(s => s.id === task.segmentId));
            assert.equal(task.targetModel, task.kind + '-model');
            if (task.kind === 'sprite') {
                assert.equal(data.priorSprites[task.priorSprite].tags, 'blue scarf');
                assert.equal(task.acceptedChange.actor, '林汐');
                assert.equal(task.acceptedChange.outfit, '蓝围巾');
                assert.ok(!('stateKey' in task.acceptedChange));
            }
            if (task.kind === 'cg') assert.equal(task.camera, 'first-person');
        }
        return JSON.stringify({ tags: data.tasks.map(({ id }, i) => ({
            id, positive: 'image ' + i, negative: '',
        })).reverse() });
    };
    const plan = await planReply(complete, segments, state, {}, kinds, null, { guide: 'CUSTOM_PLAN' });
    assert.equal(plan.length, 13);
    assert.deepEqual(plan.find(p => p.kind === 'cg').frames, ['frame-11', 'frame-12']);
    assert.equal(plan.effects['frame-3'].emote.type, 'heart');
    const prior = { id: 'old', recipe: { prompt: 'blue scarf' } };
    const tasks = plan.map(item => ({
        item, segment: segments.find(s => s.id === item.frame), model: item.kind + '-model',
        prior: item.kind === 'sprite' ? prior : null,
    }));
    const tags = await makeBatchTags(complete, tasks, null, { templates, guide: 'CUSTOM_TAG' });
    assert.deepEqual(calls, ['plan', 'tags']);
    plan.forEach((item, i) => assert.deepEqual(tags.get(item.id), { positive: 'image ' + i, negative: '' }));
});

test('skip empty batches and include only the needed template for one remaining task', async () => {
    assert.equal((await makeBatchTags(assert.fail, [], null)).size, 0);
    const result = await makeBatchTags(async (system, data) => {
        assert.match(system, /BACKGROUND_ONLY/);
        assert.doesNotMatch(system, /SPRITE_ONLY|CG_ONLY/);
        assert.equal(data.tasks.length, 1);
        return JSON.stringify({ tags: [{ id: data.tasks[0].id, positive: 'bookshop', negative: 'people' }] });
    }, requests.slice(1), null, { templates });
    assert.deepEqual(result.get(requests[1].item.id), { positive: 'bookshop', negative: 'people' });
});

test('reject malformed batches before returning any tags', async () => {
    const a = { id: 't1', positive: 'sky', negative: '' };
    const b = { ...a, id: 't2' };
    for (const [tags, expected] of [
        [[a], /缺少/], [[a, a], /重复/], [[a, { ...b, id: 's2' }], /未知/],
        [[a, { ...b, positive: ' ' }], /无效/], [[a, { ...b, kind: 'sprite' }], /无效/],
        [[a, { ...b, negative: [] }], /无效/],
    ]) {
        await assert.rejects(makeBatchTags(async () => JSON.stringify({ tags }), requests, null), expected);
    }
    await assert.rejects(planReply(async () => '{"segments":[{"id":"s1"}]}', segments, state, {}, kinds, null), /缺少/);
    await assert.rejects(makeBatchTags(assert.fail, requests, AbortSignal.abort()), { name: 'AbortError' });
});

test('truncated model output fails even if the partial JSON is parseable', async () => {
    let calls = 0;
    const request = async () => {
        calls++;
        return Response.json({ choices: [{ finish_reason: 'length', message: { content: '{"tags":[]}' } }] });
    };
    const profile = { endpoint: 'https://test.invalid/v1', model: 'fixture' };
    await assert.rejects(sideCompletion({ getRequestHeaders: () => ({}) }, profile, 'test', {}, null, { request, key: '' }), /长度上限/);
    assert.equal(calls, 1);
});
