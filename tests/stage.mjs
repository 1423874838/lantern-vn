import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStory } from '../story.js';
import { demoChat, demoReply } from '../host.js';
import { effectiveCues, makeTags, parsePresence, planReply, replySegments, stageSprites, visualState } from '../director.js';
import { composeBatchTagPrompt, composeDecisionPrompt, normalizePreferences } from '../preferences.js';
import { sideModels } from '../providers.js';
import { inferBeatEffects } from '../effects.js';

test('user floors cannot add pages, choices, state or scene changes, and AI floor numbers are preserved', () => {
    const frames = buildStory([
        { mes: '甲。\n乙。' },
        { is_user: true, mes: '[[weather:rain]]<details><summary>角色空间状态</summary>临时角色：窗边</details><ta_choices><ta_plot>不显示</ta_plot></ta_choices>' },
        { is_system: true, mes: '系统消息' },
        { mes: '<玩家>「你好。」</玩家>' },
    ], [], '玩家');
    assert.deepEqual(frames.map(f => f.message), [0, 0, 3]);
    assert.equal(frames.at(-1).spatialState, '');
    assert.equal(frames.at(-1).weather, null);
    assert.equal(frames.at(-1).role, 'player');
    assert.equal(replySegments(frames, 1).length, 0);
});

test('present is a per-paragraph snapshot with distinct visible, behind and absent states', async () => {
    const visible = { 林汐: '在{{user}}视线内', 玩家甲: '在{{user}}视线内' };
    const behind = { 林汐: '不在{{user}}视线内' };
    const snapshots = [visible, behind, visible, {}, behind, {}, visible];
    const frames = buildStory([{ mes: snapshots.map((_,i) => '旁白' + i + '。').join('\n') }]);
    const segments = replySegments(frames, 0);
    const items = await planReply(async (system, data) => JSON.stringify({
        segments: data.segments.map((s,i) => ({ id:s.id, present:snapshots[i], rhythm: i===1 ? 2 : 0 })),
    }), segments, { sprite:{}, cg:[] }, null, { background:true }, null, { viewer:'玩家甲' });
    const ledger = { turn: { plan:[], effects:items.effects } };
    const assets = [{ id:'p', kind:'sprite', actor:'林汐' }];
    const room = {cast:[{actor:'林汐',id:'p'}]};
    const states = frames.map((frame,i) => {
        const directed = effectiveCues(frames, i, ledger);
        assert.ok(!directed.present.some(p => p.actor === '玩家甲'));
        const cast = stageSprites(frames, i, room, assets, directed, '玩家甲');
        if (i === 1) assert.equal(directed.rhythm, 2);
        return cast[0]?.visible ?? null;
    });
    assert.deepEqual(states,[true,false,true,null,false,null,true]);
    assert.deepEqual(visualState(frames, frames[2].id, ledger).present, behind);
    assert.deepEqual(parsePresence('小甲：在{{user}}视线内\n小乙：不在{{user}}视线内\n{{user}}：在视线内'),
        [{actor:'小甲',visible:true},{actor:'小乙',visible:false}]);
    assert.deepEqual(parsePresence({}), []);
    assert.equal(parsePresence(undefined), undefined);
    assert.match(composeDecisionPrompt(), /present/);
});

test('hold the cast across split pages and choices without repeating one-shot effects', async () => {
    const frames = ['f1','f2','end'].map((id,i) => ({id, message:0, role:i===2?'choices':'narration'}));
    const plan = await planReply(async () => JSON.stringify({segments:[{
        id:'s1', present:{ 乔:'不在{{user}}视线内' }, fx:'sleep',
    }]}), [{id:'f1',frames:['f1','f2'],text:'晚安。'}], {sprite:{},cg:[]}, null, {cg:true});
    for (const index of [1,2]) {
        const cue = effectiveCues(frames,index,{ job:{plan:[],effects:plan.effects} });
        assert.equal(cue.present[0].visible,false);
        assert.equal(cue.eyeState.fx,'sleep');
        assert.equal(cue.fx,undefined);
    }
});

test('model lookup always goes through Tavern status with a base URL, and accepts mixed model lists', async () => {
    const headers = { 'X-CSRF-Token':'csrf' };
    const context = {getRequestHeaders:()=>headers};
    const calls=[];
    const request = async (url,init) => {
        calls.push([url,init.headers,JSON.parse(init.body)]);
        return Response.json({data:[{id:'bravo'},'alpha',{id:'alpha'},null,{},'']});
    };
    const models = await sideModels(context,'https://example.invalid/v1/chat/completions','mock',null,request);
    assert.deepEqual(models,['alpha','bravo']);
    assert.deepEqual(calls,[['/api/backends/chat-completions/status', headers,{
        chat_completion_source:'openai',reverse_proxy:'https://example.invalid/v1',proxy_password:'mock',
    }]]);
    await assert.rejects(sideModels(context,'https://example.invalid','mock',null,async()=>Response.json({error:'mock'})),/模型列表/);
    const legacy = normalizePreferences({activeProfile:'p',profiles:[{id:'p'}]});
    assert.equal(legacy.directionProfile,'p');
    assert.equal(legacy.tagProfile,'p');
    assert.equal(normalizePreferences({...legacy,tagProfile:'other'}).directionProfile,'p');
});

test('both Tag paths omit the generated negative field without changing fixed settings', async () => {
    assert.doesNotMatch(composeBatchTagPrompt(),/negative/i);
    const result = await makeTags(async system=>{
        assert.doesNotMatch(system,/negative/i);
        return '{"positive":"sunset","negative":"ignored"}';
    },'test',{kind:'background',visual:{}},{text:'夕阳'},null);
    assert.deepEqual(result,{positive:'sunset'});
    assert.ok(normalizePreferences({}).novel.negative);
});

test('demo starts with prose, contains CG and sleep/wake, and offers four playable endings', () => {
    const frames=buildStory(demoChat);
    assert.ok(frames.length>15);
    assert.equal(frames[0].role,'narration');
    assert.ok(frames.some(f=>f.cg));
    assert.ok(frames.some(f=>f.fx==='sleep'));
    assert.ok(frames.some(f=>f.fx==='wake'));
    assert.equal(new Set(frames.at(-1).choices.map(c=>demoReply(c.text).mes)).size,4);
    assert.equal(inferBeatEffects({text:'轻微颠簸'}).rhythm,1);
    assert.equal(inferBeatEffects({text:'节奏加快'}).rhythm,2);
    assert.equal(inferBeatEffects({text:'剧烈颠簸'}).rhythm,3);
    assert.equal(inferBeatEffects({text:'达到高潮'}).fx,'peak');
});
