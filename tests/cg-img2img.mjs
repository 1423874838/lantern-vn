import assert from 'node:assert/strict';
import test from 'node:test';
import { cgTagContext, generateArtwork, pendingCgPrompt } from '../cg-variants.js';
import { makeBatchTags, makeTags } from '../director.js';
import { cgDeltaTags, contentTags } from '../tag-writing.js';
import { buildImageRequest } from '../story.js';
import { novelPacket } from '../providers.js';
import { normalizePreferences } from '../preferences.js';

const group = { id: 'one', seed: 38431 };
const settings = normalizePreferences({ novel: {cgImg2Img: {strength: 0.56, noise: 0.12}} }).novel;
const mock = () => {
    const assets = [], packets = [], images = new Map(), reads = [];
    const host = {
        library: () => assets,
        readCgReference: async url => { reads.push(url); return images.get(url); },
        async generate(payload) {
            packets.push(novelPacket(payload));
            return 'data:image/png;base64,iVBORw0KGgoAAA' + packets.length;
        },
    };
    async function draw(id, cache, options = {}) {
        const recipe = {kind:'cg', model:'nai-diffusion-5-full', nsfwActive:true,
            cgGroup:group, variant:id, prompt:'window, ' + id, ...options};
        const body = buildImageRequest(recipe, settings);
        const image = await generateArtwork(host, body, recipe, id, settings, null, cache);
        const url = '/user/images/' + packets.length + '.png';
        const asset = { id, kind:recipe.kind, url, recipe };
        images.set(url,image);
        const old = assets.find(a => a.id === id);
        if (old) Object.assign(old, asset);
        else assets.unshift(asset);
        return packets.at(-1);
    }
    return {draw,packets,assets,reads,images};
};

test('all three later variants use the first PNG and same seed, with no image bytes in storage', async () => {
    const {draw,packets,assets,reads} = mock();
    const cache = {};
    for (const id of ['deep','shallow','internal','external']) await draw(id,cache);
    assert.equal(packets[0].action,'generate');
    assert.deepEqual(assets.map(a => a.recipe.prompt).reverse(), [
        'window, deep', 'window, 1.4::shallow::', 'window, 1.4::internal::', 'window, 1.4::external::',
    ]);
    assert.ok(!('image' in packets[0].parameters));
    for (const { action, parameters:p } of packets.slice(1)) {
        assert.equal(action,'img2img');
        assert.equal(p.image,'iVBORw0KGgoAAA1');
        assert.equal(p.seed,group.seed);
        assert.equal(p.extra_noise_seed,group.seed);
        assert.equal(p.strength,0.56);
        assert.equal(p.noise,0.12);
    }
    assert.deepEqual(reads,[]);
    assert.ok(assets.every(a=>a.recipe.cgSourceId==='deep'));
    assert.doesNotMatch(JSON.stringify(assets),/iVBOR/);
});

test('manual ordering, restart, reference redraw and group isolation', async () => {
    const {draw,assets,reads} = mock();
    await draw('shallow');
    assert.equal((await draw('deep')).parameters.image,'iVBORw0KGgoAAA1');
    assert.equal((await draw('internal')).parameters.image,'iVBORw0KGgoAAA1');
    assert.deepEqual(reads,[assets.at(-1).url,assets.at(-1).url]);
    assert.equal((await draw('shallow')).action,'generate');
    assert.equal((await draw('deep')).parameters.image,'iVBORw0KGgoAAA4');
    assert.equal((await draw('other',{},{cgGroup:{...group,id:'two'}})).action,'generate');
    assert.equal((await draw('normal',{},{nsfwActive:false,cgGroup:null})).action,'generate');
    assert.equal((await draw('sprite',{},{kind:'sprite'})).action,'generate');
    assert.equal((await draw('background',{},{kind:'background'})).action,'generate');
});

test('old groups start from oldest asset, missing images fail before another request', async () => {
    const {draw,assets,images,packets} = mock();
    await draw('a');
    await draw('b');
    for (const a of assets) delete a.recipe.cgSourceId;
    assert.equal((await draw('c')).parameters.image,'iVBORw0KGgoAAA1');
    images.clear();
    await assert.rejects(draw('d'),/首图/);
    assets.pop();
    await assert.rejects(draw('d'),/首图/);
    assert.equal(packets.length,3);
});

test('settings preserve zero and recover missing or invalid ratios',()=>{
    const prefs = cgImg2Img => normalizePreferences({novel:{cgImg2Img}}).novel.cgImg2Img;
    assert.deepEqual(prefs(), {strength:0.45,noise:0});
    assert.deepEqual(prefs({strength:0,noise:1}),{strength:0,noise:1});
    assert.deepEqual(prefs({strength:1.1,noise:-1}),prefs());
});

test('only new content gains weight, with normalized comparison and no nesting', () => {
    const first = '1.2::Blue eyes::, side view, window, warm light';
    const raw = '1.7::side_view::, blue-eyes, WINDOW, 1.1::open hands::, 1.6::smile::, masterpiece, -1::bad hands::';
    const expected = 'side_view, 1.2::blue-eyes::, WINDOW, 1.4::open hands::, 1.6::smile::';
    const tag = cgDeltaTags(raw, first);
    assert.equal(tag.positive, expected);
    assert.equal(contentTags(expected), expected);
    assert.equal(cgDeltaTags(expected, first).positive, expected);
    assert.throws(() => cgDeltaTags('1.4::WINDOW::, blue_eyes, Side-view', first), /差异/);
    assert.throws(() => cgDeltaTags('window', 'masterpiece'), /首图/);
});

test('one shuffled batch weights three variants and rechecks the first image chosen manually', async () => {
    const variants = ['deep', 'shallow', 'internal', 'external'];
    const plan = variants.map(variant => ({ id: variant, kind: 'cg', cgGroup: group,
        visual: { variant, nsfwActive: true, contact: 'oral' } }));
    const segment = { id:'frame', text:'A' };
    let calls = 0;
    const tags = await makeBatchTags(async (system, data) => {
        calls++;
        assert.match(system, /1\.4::tag::/);
        assert.ok(data.tasks.every(task => task.referenceVariant === 'deep'));
        return JSON.stringify({tags:data.tasks.map(({id, acceptedChange: { variant }}) => ({
            id, positive: 'window, ' + (variant === 'shallow' ? '1.4::shallow::' : variant),
        })).reverse()});
    }, plan.map(item => ({ item, segment })));
    assert.equal(calls, 1);
    assert.deepEqual([...tags.values()].map(t=>t.positive), [
        'window, deep', 'window, 1.4::shallow::', 'window, 1.4::internal::', 'window, 1.4::external::',
    ]);
    const {draw, assets, packets} = mock();
    const first = JSON.parse(JSON.stringify(tags.get('shallow')));
    await draw('shallow', null, {prompt:first.positive, cgBaseWeights:first.cgBaseWeights});
    assert.equal(assets[0].recipe.prompt, 'window, shallow');
    assert.equal(pendingCgPrompt(plan[0], tags.get('deep'), assets), 'window, 1.4::deep::');
    await draw('deep', null, {prompt:tags.get('deep').positive});
    assert.ok(packets[1].input.endsWith('window, 1.4::deep::'));
    assert.equal(packets[1].parameters.v4_prompt.caption.base_caption, packets[1].input);
    const ledger = { job: {plan,tags:Object.fromEntries(tags)} };
    const context = cgTagContext(plan[2], ledger, assets);
    assert.deepEqual(context, {cgReference:'window, shallow',referenceVariant:'shallow'});
    const result = await makeTags(async (_, data) => {
        assert.equal(data.referenceVariant, 'shallow');
        assert.equal(data.cgReference, 'window, shallow');
        return JSON.stringify({positive:'window, internal'});
    }, undefined, plan[2], segment, {}, undefined, null, undefined, '', context);
    assert.equal(result.positive, 'window, 1.4::internal::');
    const later = await makeBatchTags(async (_, data) => {
        assert.deepEqual(data.cgReferences, {g1:'window, shallow'});
        return JSON.stringify({tags:[{id:'t1',positive:'window, external'}]});
    }, [{item:plan[3], segment, ...context}]);
    assert.equal(later.get('external').positive, 'window, 1.4::external::');
});

test('a pending source edit waits for a redraw, and no-change variants cannot spend credits', async () => {
    const {draw, assets, packets} = mock();
    await draw('deep');
    const source = assets[0].recipe;
    source.cgSourcePrompt = source.prompt;
    source.prompt = 'desk, deep';
    assert.equal(cgTagContext({cgGroup:group}, {}, assets).cgReference, 'window, deep');
    await assert.rejects(draw('shallow', null, {prompt:'1.4::window::, deep'}), /差异/);
    assert.equal(packets.length, 1);
    await draw('deep', null, {...source});
    assert.equal(cgTagContext({cgGroup:group}, {}, assets).cgReference, 'desk, deep');
    const result = await draw('external', null, {prompt:'desk, window, 1.6::external::'});
    assert.ok(result.input.endsWith('desk, 1.4::window::, 1.6::external::'));
});
