import assert from 'node:assert/strict';
import test from 'node:test';
import { carryCgAssets, cgReference, variantLabel } from '../cg-variants.js';
import { effectiveCues, makeBatchTags, makeTags, planReply, visualState } from '../director.js';
import { artworkFor, buildImageRequest } from '../story.js';
import { novelPacket } from '../providers.js';
import { composeBatchTagPrompt, composeDecisionPrompt, composeTagPrompt } from '../preferences.js';

const start = { needed: true, nsfwActive: true, position: 'A', phase: 'cycle', contact: 'penetration' };
const hold = { hold: true };
const withdraw = { phase: 'withdraw' };
const inside = { hold: true, phase: 'internal' };
const outside = { hold: true, phase: 'external' };
const oral = { ...start, position: 'B', contact: 'oral' };
const initial = { sprite: {}, cg: [], background: { location: 'room' } };
const model = 'nai-diffusion-5-full';

async function direct(cues, { previous = initial, prefix = 'p', pages = [], adjust, enabled = true } = {}) {
    const segments = cues.map((_, i) => {
        const id = prefix + i;
        return { id, text: '段落' + i, frames: [id, ...(pages.includes(i) ? [id + '-2'] : [])] };
    });
    const frames = segments.flatMap(s => s.frames.map(id => ({ id })));
    let calls = 0;
    const plan = await planReply(async (system, data) => {
        calls++;
        const rows = data.segments.map(({id}, i) => ({ id, cg: cues[i], rhythm: 2, present: {} }));
        adjust?.(rows, data);
        return JSON.stringify({ segments: rows });
    }, segments, previous, null, { cg: enabled, background: true });
    assert.equal(calls, 1);
    const job = { plan, effects: plan.effects, tags: {}, done: {}, reused: [] };
    plan.forEach(item => {
        item.assetId = 'asset-' + item.id;
        job.done[item.id] = item.assetId;
    });
    const at = i => effectiveCues(frames, i, { job });
    return { plan, job, frames, segments, at };
}

test('one motion pair per uninterrupted pose, alternating per paragraph, one task per requested ending', async () => {
    const {plan, at} = await direct([start, hold, start, inside, hold, start, outside, null], { pages: [0, 3] });
    assert.deepEqual(plan.map(i => i.visual.variant), ['deep','shallow','internal','external']);
    assert.equal(new Set(plan.map(i => i.signature)).size, 4);
    assert.equal(new Set(plan.map(i => i.cgGroup.seed)).size, 1);
    assert.ok(plan[0].cgGroup.seed > 0);
    const [a,b,c,d] = plan.map(i => i.assetId);
    assert.deepEqual(Array.from({length:10},(_,i)=>at(i).cg), [a,a,b,a,c,c,c,a,d,undefined]);
    assert.deepEqual([at(0).cgAlt,at(2).cgAlt,at(4).cgAlt], [b,a,undefined]);
    assert.equal(at(4).fx, 'peak');
    assert.equal(at(5).fx, undefined);
    assert.equal(at(6).cgStill, true);
    assert.equal(at(4).rhythm, undefined);
    assert.equal(at(6).rhythm, undefined);
    assert.equal(at(8).fx, 'peak');
});

test('exit shows the stage and lets background changes through; returning starts a fresh pair', async () => {
    const {plan,at} = await direct([start,hold,withdraw,start,oral,hold,inside], {
        adjust(rows) {
            rows[2].transition = true;
            rows[2].background = {changed:true, location:'other room'};
        },
    });
    assert.equal(at(2).stageOnly, true);
    assert.equal(at(2).transition, false);
    assert.equal(at(2).cg, undefined);
    assert.equal(at(2).cgAlt, undefined);
    assert.equal(at(2).rhythm, undefined);
    const library = [{kind:'sprite',id:'p'}, {kind:'cg',id:'override'}, {kind:'background',id:at(2).background}];
    const stage = artworkFor({id:'p2'}, {sprite:'p',scenes:{p2:{cg:'override'}}}, library, at(2));
    assert.equal(stage.cg, null);
    assert.equal(stage.sprite.id,'p');
    assert.ok(stage.background);
    const cg = plan.filter(i=>i.kind==='cg');
    assert.equal(cg.length, 7);
    assert.equal(new Set(cg.map(item=>item.cgGroup.id)).size, 3);
    assert.notEqual(cg[0].cgGroup.id,cg[2].cgGroup.id);
    assert.deepEqual(cg.slice(4).map(i=>variantLabel(i.visual)), ['深喉','刚含入','内射']);
    assert.deepEqual(cg.slice(4).map(i=>i.cgGroup.seed),Array(3).fill(cg[4].cgGroup.seed));
});

test('withdrawal before explicit external ending retains the old seed only for the ending', async () => {
    const {plan,at} = await direct([oral, withdraw, outside, withdraw, oral]);
    assert.deepEqual(plan.map(i=>i.visual.variant),['deep','shallow','external','deep','shallow']);
    assert.equal(at(1).cg,undefined);
    assert.equal(plan[0].cgGroup.id,plan[2].cgGroup.id);
    assert.notEqual(plan[0].cgGroup.id,plan[3].cgGroup.id);
});

test('ordinary CG, disabled CG, and an unspecified peak do not create result variants', async () => {
    const first = await direct([{needed:true,moment:'key'}, hold, null, start, hold], {
        adjust(rows){ rows[4].fx='peak'; },
    });
    assert.deepEqual(first.plan.map(i=>i.visual.variant), [undefined,'deep','shallow']);
    assert.equal(first.at(0).cg,first.at(1).cg);
    assert.equal(first.at(1).cgAlt,undefined);
    assert.equal(first.at(2).cg,undefined);
    assert.equal((await direct([start,hold,inside],{enabled:false})).plan.length,0);
    assert.equal((await direct([{...start,adults:false}, {...oral,photorealistic:true}])).plan.length,0);
});

test('manga follows the active pair, including before drawing and on backward navigation', async () => {
    const { at, job } = await direct([start, hold, inside, hold, null, oral, withdraw, outside, hold, oral, null],
        { pages: [1, 2], adjust(rows) { rows[4].rhythm = 3; rows[10].fx = 'rapid-flash'; } });
    job.done = {};
    const expected = ['penetration', 'penetration', 'penetration', null, null, null, null, 'oral', null, null, null, 'oral', null];
    for (let i = expected.length - 1; i >= 0; i--) assert.equal(at(i).mangaContact ?? null, expected[i], 'page ' + i);
    const ordinary = await direct([{ needed:true, moment:'key' }, hold, {...start, adults:false}, {...oral, photorealistic:true}]);
    for (let i = 0; i < 4; i++) assert.equal(ordinary.at(i).mangaContact, undefined);
});

test('a stage-only direction can cue lettering without creating CG tasks', async () => {
    const { at, plan } = await direct([null, null, outside, null, null], { enabled: false, pages:[0], adjust(rows) {
        rows[0].mangaContact = 'oral';
        rows[1].mangaContact = 'other';
        rows[2].mangaContact = 'oral';
        rows[3].transition = true;
        rows[3].mangaContact = 'penetration';
    } });
    assert.equal(plan.length, 0);
    assert.deepEqual(Array.from({length:6},(_,i)=>at(i).mangaContact ?? null), ['oral','oral',null,null,null,null]);
    assert.match(composeDecisionPrompt(undefined, true), /mangaContact/);
    assert.doesNotMatch(composeDecisionPrompt(), /mangaContact/);
});

test('continuation across replies ignores choices, reuses both images and carries the seed into a later result', async () => {
    const prev = await direct([start]);
    for (const item of prev.plan) prev.job.tags[item.id] = {positive:'pose ' + item.visual.variant};
    const ledger = {prev:prev.job};
    const frames = [...prev.frames, {id:'options',role:'choices'}, {id:'next'}];
    const previous = visualState(frames,'next',ledger);
    const next = await direct([hold,hold,outside],{prefix:'q', previous, adjust(rows,data){
        assert.equal(data.previous.activeCg.variant,'deep');
        assert.equal(data.previous.activeNsfwPosition,'A');
        assert.ok(!JSON.stringify(data).includes(prev.plan[0].cgGroup.id));
    }});
    next.job.done = {};
    carryCgAssets(next.job,ledger);
    assert.deepEqual(next.plan.slice(0,2).map(i=>i.assetId),prev.plan.map(i=>i.assetId).reverse());
    assert.equal(Object.keys(next.job.tags).length,2);
    assert.equal(next.plan[2].cgGroup.seed,prev.plan[0].cgGroup.seed);
    assert.equal(cgReference(next.plan[2],ledger),'pose deep');
    assert.equal(effectiveCues(next.frames,0,{...ledger,next:next.job}).cg,prev.plan[1].assetId);
    assert.equal(visualState([...frames,{id:'after'}],'after',ledger).activeCg,null);
});

test('withdrawal on a floor boundary allows an immediate external result but breaks the next cycle', async () => {
    const prev = await direct([start,withdraw],{pages:[1]});
    const previous = visualState([...prev.frames,{id:'next'}],'next',{p:prev.job});
    assert.equal(previous.activeNsfwPosition,'');
    const next = await direct([outside],{prefix:'q',previous,adjust(rows,data){
        assert.equal(data.previous.activeCg,undefined);
        assert.equal(data.previous.withdrawnCg.position,'A');
    }});
    assert.equal(next.plan[0].cgGroup.id,prev.plan[0].cgGroup.id);
    const again = await direct([start],{prefix:'q',previous});
    assert.notEqual(again.plan[0].cgGroup.id,prev.plan[0].cgGroup.id);
});

test('a duplicate motion prompt is rejected before spending on two identical frames', async () => {
    const {plan,segments} = await direct([start]);
    const requests = plan.map(item=>({item,segment:segments[0],model}));
    await assert.rejects(makeBatchTags(async ()=>JSON.stringify({tags:[
        {id:'t1',positive:'lamp, window, masterpiece'}, {id:'t2',positive:'1.4::window::, Lamp'},
    ]}),requests), /完全相同/);
});

test('tags use one batch, distinguish group and variant, and keep the shared seed local', async () => {
    const {plan,segments} = await direct([start,inside,withdraw,oral,outside]);
    const requests = plan.map(item=>({item,segment:segments.find(s=>s.id===item.frame),model}));
    let count=0;
    const tags = await makeBatchTags(async (prompt,data)=>{
        count++;
        assert.match(prompt,/同体位差分/);
        assert.match(prompt,/任何画风 Tag/);
        assert.deepEqual(data.tasks.map(t=>t.group),['g1','g1','g1','g2','g2','g2']);
        assert.deepEqual(data.tasks.map(t=>t.acceptedChange.variant),['deep','shallow','internal','deep','shallow','external']);
        assert.ok(data.tasks.every(t=>t.camera==='third-person-allowed'));
        assert.ok(!JSON.stringify(data).includes(plan[0].cgGroup.id));
        return JSON.stringify({tags:data.tasks.map(t=>({id:t.id,positive:'window, '+t.acceptedChange.variant})).reverse()});
    },requests);
    assert.equal(count,1);
    assert.equal(tags.size,6);
    await makeTags(async (prompt,data)=>{
        assert.equal(data.acceptedChange.variant,'internal');
        assert.equal(data.cgReference,'window');
        return '{"positive":"lamp"}';
    },undefined,plan[2],segments[1],{},null,null,undefined,'',{model,cgReference:'window, masterpiece'});
    assert.match(composeDecisionPrompt('custom'),/withdraw/);
    assert.match(composeTagPrompt('custom','guide','cg'),/同体位差分/);
    assert.doesNotMatch(composeBatchTagPrompt(undefined,undefined,['sprite']),/同体位差分/);
});

test('actual request and redraw keep the planned seed even after serialization and out-of-order image generation', async () => {
    const {plan,job,at} = await direct([start,hold,inside,start,outside]);
    const shared = plan[0].cgGroup.seed;
    for (const item of JSON.parse(JSON.stringify(plan)).reverse()) {
        const recipe = {kind:'cg',model,seed:0,cgGroup:item.cgGroup,nsfwActive:true,prompt:'window'};
        const payload = novelPacket(buildImageRequest(recipe));
        assert.equal(payload.parameters.seed,shared);
        assert.doesNotMatch(payload.input,/first-person perspective/);
    }
    delete job.done[plan[0].id];
    assert.equal(at(0).cg,plan[1].assetId);
    assert.equal(at(0).cgAlt,undefined);
    assert.equal(buildImageRequest({model,kind:'cg',nsfwActive:true,prompt:'window',seed:shared}).seed,0);
    assert.equal(buildImageRequest({model,kind:'background',prompt:'sky',cgGroup:plan[0].cgGroup,seed:shared}).seed,0);
});
