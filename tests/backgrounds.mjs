import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveCues, planReply, visualState } from '../director.js';
import { artworkFor, buildStory } from '../story.js';

const empty = { sprite: {}, background: null, cg: [] };
const planFor = (rows, previous = empty, memory = null, background = true) => planReply(
    async (_, data) => JSON.stringify({ segments: data.segments.map(({ id }, i) => ({ id, ...rows[i] })) }),
    rows.map((_, i) => ({ id: 's' + i, frames: ['s' + i], text: '第' + i + '段。' })),
    previous, memory, { background, cg: true },
);

test('establish a scene even with a false change flag, keep scene changes during transitions and CG holds', async () => {
    const rows = [
        { background: { changed: false, location: '书店' } },
        { transition: true, background: { changed: true, location: '月台' } },
        { cg: { needed: true, moment: '挥手' } },
        { cg: { hold: true }, background: { changed: true, location: '车厢' } },
        { background: { changed: true, location: '车厢' } },
    ];
    const plan = await planFor(rows);
    assert.deepEqual(plan.filter(i => i.kind === 'background').map(i => [i.frame, i.visual.location]),
        [['s0', '书店'], ['s1', '月台'], ['s3', '车厢']]);
    const cg = plan.find(i => i.kind === 'cg');
    assert.equal(cg.visual.location, '月台');
    assert.deepEqual(cg.frames, ['s2', 's3']);
    assert.equal((await planFor(rows, empty, null, false)).some(i => i.kind === 'background'), false);
});

test('use a known location for an incomplete first cue, without extra requests for existing or unspecified scenes', async () => {
    const book = { before: { location: '候车室' } };
    const plan = await planFor([{ background: { changed: true } }], empty, book);
    assert.equal(plan[0].visual.location, '候车室');
    assert.equal((await planFor([{}, { background: { changed: true } }])).length, 0);
    assert.equal((await planFor([{ background: { changed: false, location: '候车室' } }],
        { ...empty, background: { location: '候车室' } })).length, 0);
});

const frames = [
    { id: 'start', message: 0 }, { id: 'intro', message: 2 }, { id: 'shop', message: 2 },
    { id: 'jump', message: 2 }, { id: 'lost', message: 4 }, { id: 'train', message: 4 },
    { id: 'end', role: 'choices', message: 4 },
];
const plan = ['shop', 'lost', 'train'].map(frame => ({
    kind: 'background', frame, frames: [frame], id: 'bg-' + frame, assetId: 'asset-' + frame,
    visual: { location: frame },
}));
const ledger = { job: {
    plan, done: { 'bg-shop': 'reused', 'bg-lost': 'gone', 'bg-train': 'old-id' },
    effects: { jump: { transition: true } },
} };
const assets = ['reused', 'asset-train', 'manual'].map(id => ({ id, kind: 'background', label: id }));
const ids = new Set(assets.map(a => a.id));
const cues = cursor => effectiveCues(frames, cursor, ledger, false, ids);
const backdrop = (cursor, room = {}) => artworkFor(frames[cursor], room, assets, cues(cursor)).background?.id;

test('old replies can open with their own first scene only, respecting explicit backgrounds and hiding', () => {
    assert.equal(backdrop(0), undefined);
    assert.equal(backdrop(1), 'reused');
    assert.equal(backdrop(1, { background: 'manual' }), 'manual');
    assert.equal(backdrop(3, { scenes: { jump: { background: 'manual' } } }), 'manual');
    assert.equal(backdrop(3, { scenes: { jump: { background: null } } }), undefined);
    const [hidden] = buildStory([{ mes: '[[bg:off]]灯熄了。' }]);
    assert.equal(artworkFor(hidden, { background: 'manual' }, assets, cues(1)).background, null);
});

test('playback and planning skip missing files, prefer reused IDs and recover original IDs across replies', () => {
    assert.equal(cues(3).transition, true);
    assert.deepEqual([2, 3, 4, 5, 6, 4, 2].map(i => backdrop(i)),
        ['reused', 'reused', 'reused', 'asset-train', 'asset-train', 'reused', 'reused']);
    assert.equal(visualState(frames, 'train', ledger, ids).background.location, 'shop');
    assert.equal(visualState(frames, 'end', ledger, ids).background.location, 'train');
    assert.equal(visualState(frames, 'end', ledger, new Set()).background, null);
});
