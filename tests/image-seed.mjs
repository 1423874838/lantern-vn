import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { imageSeed, pngSeed, recordImageSeed } from '../image-seed.js';
import { spriteStates } from '../sprite-state.js';
import { buildImageRequest } from '../story.js';
import { novelPacket } from '../providers.js';

function visual(pose, look, actor = '林汐') {
    return [...spriteStates({
        spatialState: pose && actor + '：' + pose,
        appearanceState: look && actor + '（原创）｜态：' + look + '｜衣：毛衣',
    }).values()][0];
}

const first = visual('窗边｜站立', '微笑');
const changed = visual('窗边｜站立', '惊讶');
const moved = visual('窗边｜坐下', '微笑');
const asset = { kind: 'sprite', id: 'a', visual: first, recipe: { seed: 0, actualSeed: 12345 } };

test('only reuse a seed for the same actor, identical space state and a different appearance row', () => {
    const choose = v => imageSeed('sprite', v, [asset]);
    assert.equal(choose(changed), 12345);
    assert.equal(choose(first), 0);
    assert.equal(choose(moved), 0);
    assert.equal(choose(visual('门边｜站立', '惊讶')), 0);
    assert.equal(choose(visual('窗边｜站立', '惊讶', '林汐子')), 0);
    assert.equal(choose(visual('', '微笑')), 0);
    assert.equal(choose(visual('窗边｜站立', '')), 0);
    assert.equal(imageSeed('sprite', changed, [asset], 'a'), 0);
    assert.equal(imageSeed('sprite', changed, [{ ...asset, recipe: { seed: 0 } }]), 0);
    assert.equal(imageSeed('sprite', changed, [{ ...asset, recipe: { seed: 37 } }]), 37);
    assert.equal(imageSeed('sprite', changed, [{ ...asset, visual: { actor: '林汐', action: first.action } }]), 0);
    assert.equal(imageSeed('sprite', changed, [{ ...asset, visual: undefined, recipe: { spriteState: first, seed: 37 } }]), 37);
});

test('use complete spatial rows, even for a change beyond the shortened display field', () => {
    const row = '同一位置'.repeat(80);
    const prior = { ...asset, visual: visual(row + '面向北', '微笑') };
    assert.equal(imageSeed('sprite', visual(row + '面向南', '惊讶'), [prior]), 0);
    assert.equal(imageSeed('sprite', visual(row + '面向北', '惊讶'), [prior]), 12345);
});

test('NovelAI receives numeric zero for fresh images, backgrounds and CG even with stale settings', () => {
    for (const model of ['nai-diffusion-5-full', 'nai-diffusion-4-5-full', 'nai-diffusion-3']) {
        const packetSeed = (kind, seed) => novelPacket(buildImageRequest({ model, kind, prompt: 'sky', seed })).parameters.seed;
        assert.equal(packetSeed('sprite'), 0);
        assert.equal(packetSeed('sprite', 12345), 12345);
        for (const kind of ['background', 'cg']) {
            assert.equal(imageSeed(kind, changed, [asset]), 0);
            assert.equal(packetSeed(kind, 12345), 0);
        }
    }
});

// These fixtures contain the signature and metadata chunks, no image pixels.
function metadata(type, content) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(content.length);
    const bytes = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), len, Buffer.from(type), content, Buffer.alloc(4)]);
    return 'data:image/png;base64,' + bytes.toString('base64');
}

test('recover positive seeds from PNG text metadata and discard a stale result when unavailable', async () => {
    const data = Buffer.from('{"seed":3217}');
    for (const url of [
        metadata('tEXt', Buffer.concat([Buffer.from('Comment\0'), data])),
        metadata('iTXt', Buffer.concat([Buffer.from('Comment\0\0\0\0\0'), data])),
        metadata('zTXt', Buffer.concat([Buffer.from('Comment\0\0'), deflateSync(data)])),
    ]) {
        assert.equal(await pngSeed(url), 3217);
        const recipe = { kind: 'sprite', seed: 0 };
        await recordImageSeed(recipe, url);
        assert.equal(recipe.seed, 0);
        assert.equal(imageSeed('sprite', changed, [{ ...asset, recipe }]), 3217);
        await recordImageSeed(recipe, 'unknown');
        assert.equal(imageSeed('sprite', changed, [{ ...asset, recipe }]), 0);
    }
    for (const seed of [0, -1, 4294967296, 1.5, null, 'wrong']) {
        assert.equal(await pngSeed(metadata('tEXt', Buffer.from('Comment\0' + JSON.stringify({ seed })))), 0);
    }
});
