import assert from 'node:assert/strict';
import test from 'node:test';
import { generateArtwork } from '../cg-variants.js';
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
