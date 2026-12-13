import { artworkFor, EMOTE_TYPES, FX_TYPES, isViewerName, MOTION_TYPES, normalizeLabel, WEATHER_TYPES } from './story.js';
import { composeBatchTagPrompt, composeDecisionPrompt, composeTagPrompt, modelForKind } from './preferences.js';
import { cgDeltaTags, cgTagSignature, contentTags } from './tag-writing.js';
import { alternate, cgTrack, previousCgGroup } from './cg-variants.js';
import { spriteChanges, spriteStates } from './sprite-state.js';

const text = (value, limit = 200) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
export const VISUAL_FIELDS = {
    sprite: { actor: '角色名', canonTag: '同人角色/作品标签（可选）', appearance: '固定外貌', outfit: '服装', expression: '表情', action: '动作或姿态' },
    background: { location: '场景名', layout: '布局和地标', lighting: '时间、天气与光线' },
};

export function describeVisual(kind, input) {
    const names = Object.keys(VISUAL_FIELDS[kind] || {});
    const visual = Object.fromEntries(names.map(key => [key, text(input?.[key], key === 'appearance' || key === 'layout' ? 400 : key === 'canonTag' ? 300 : 200)]));
    if (kind === 'sprite' && visual.actor && names.slice(1).some(key => visual[key])) {
        // Retain the complete per-person state for reuse, including changes past the display limits.
        if (typeof input.stateKey === 'string') visual.stateKey = input.stateKey;
        return visual;
    }
    if (kind === 'background' && visual.location) return visual;
    return null;
}

function visualSignature(kind, input) {
    const visual = describeVisual(kind, input);
    if (!visual) return '';
    const canonical = value => normalizeLabel(value).replace(/[,，、;；。]+/g, ',').replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').replace(/,$/, '');
    const { stateKey, ...fields } = visual;
    return JSON.stringify([kind, ...Object.values(fields).map(canonical), ...(stateKey ? [stateKey] : [])]);
}

export function actorNamesMatch(left, right) {
    const a = normalizeLabel(left);
    const b = normalizeLabel(right);
    if (!a || !b) return false;
    if (a === b) return true;
    return a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a));
}

export function matchFanwork(actor, roster = []) {
    const target = normalizeLabel(actor);
    if (!target || !Array.isArray(roster) || !roster.length) return null;
    return roster.find(entry => normalizeLabel(entry?.name) === target)
        || roster.find(entry => actorNamesMatch(target, entry?.name))
        || null;
}

export function reuseCatalog(assets, ledger) {
    const legacy = new Map();
    for (const job of Object.values(ledger || {})) for (const item of job.plan) {
        const id = job.done?.[item.id];
        if (id && !legacy.has(id)) legacy.set(id, item.visual);
    }
    return assets.flatMap(asset => {
        const visual = describeVisual(asset.kind, Object.hasOwn(asset, 'visual') ? asset.visual : legacy.get(asset.id));
        return visual ? [{ id: asset.id, kind: asset.kind, visual }] : [];
    });
}

export function reusableAsset(item, catalog) {
    const match = visualSignature(item.kind, item.visual);
    if (!match) return undefined;
    const exact = catalog.find(entry => entry.kind === item.kind && visualSignature(entry.kind, entry.visual) === match);
    if (exact || item.kind !== 'sprite' || !item.visual.stateKey) return exact?.id;
    // Earlier releases and manually edited assets have only the visible fields.
    const legacy = visualSignature('sprite', tagVisual(item.visual));
    return catalog.find(entry => entry.kind === 'sprite' && !entry.visual.stateKey && visualSignature('sprite', entry.visual) === legacy)?.id;
}

export function parseJson(input) {
    let raw = String(input ?? '').trim();
    const thinkClose = /<\/(?:thinking|think)\s*>/gi;
    let lastEnd = -1;
    for (const match of raw.matchAll(thinkClose)) {
        lastEnd = match.index + match[0].length;
    }
    if (lastEnd !== -1) raw = raw.slice(lastEnd).trim();
    raw = raw.replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/i, '').trim();
    try { return JSON.parse(raw); } catch {}
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) {
        try { return JSON.parse(raw.slice(start, end + 1)); } catch {}
    }
    throw new Error('副 API 返回的 JSON 无法解析。请检查模型及提示词格式。');
}

function bookFields(snapshot) {
    if (!snapshot) return null;
    const participants = Array.isArray(snapshot.npcs) ? snapshot.npcs.slice(0, 20) : [];
    const scenes = Array.isArray(snapshot.scenes) ? snapshot.scenes.slice(0, 6) : [];
    const state = snapshot.state || {};
    const protagonist = snapshot.protagonist || {};
    return {
        coverageComplete: snapshot.coverage?.complete === true,
        location: text(state.location, 320), time: text(state.time, 120),
        protagonist: { appearance: text(protagonist.appearance, 400), outfit: text(protagonist.outfit, 320) },
        npcs: participants.map(npc => ({
            name: text(npc?.name, 100), appearance: text(npc?.appearance, 400), outfit: text(npc?.outfit ?? npc?.clothing, 320),
            location: text(npc?.location, 200),
        })).filter(npc => npc.name),
        scenes: scenes.map(scene => ({ name: text(scene?.name ?? scene?.location ?? scene?.title, 140),
            description: text(scene?.description ?? scene?.summary ?? scene?.text, 320) })).filter(scene => scene.name || scene.description),
    };
}

export function bookAt(floor, enabled, api = globalThis.STBaiBaiBook) {
    if (!enabled || !api || api.apiVersion !== 1 || typeof api.getSnapshot !== 'function') return null;
    try {
        return { before: bookFields(api.getSnapshot({ floor, at: 'before' })),
            after: bookFields(api.getSnapshot({ floor, at: 'after' })) };
    } catch { return null; }
}

export function replySegments(frames, floor) {
    const beats = frames.filter(frame => frame.message === floor && frame.sourceRole === 'actor');
    const groups = [];
    for (const beat of beats) {
        const spatial = beat.spatialState || '';
        const appearance = beat.appearanceState || '';
        const previous = groups.at(-1);
        if (previous?.segment === beat.segment && previous.spatialState === spatial && previous.appearanceState === appearance) {
            previous.text += '\n' + beat.text;
            previous.frames.push(beat.id);
        } else groups.push({ id: beat.id, segment: beat.segment, actor: beat.role === 'player' ? '' : beat.actor,
            speaker: beat.speaker, viewerSpeaking: beat.role === 'player', inner: beat.role === 'inner',
            text: beat.text, frames: [beat.id], spatialState: spatial, appearanceState: appearance });
    }
    // Only the previous narrative paragraph counts, not user messages or the choices screen.
    const prior = groups.length && frames.findLast(frame => frame.message < floor && frame.sourceRole === 'actor');
    if (prior) groups[0].previousState = {
        actor: prior.actor, spatialState: prior.spatialState, appearanceState: prior.appearanceState,
    };
    return groups;
}

// Reuse can give a task a different saved ID from the one in its plan.
// Use the same usable background for planning and playback.
function resolvedAssetId(job, item, availableBackgrounds) {
    const id = job.done?.[item.id];
    if (item.kind !== 'background' || !availableBackgrounds || availableBackgrounds.has(id)) return id;
    return availableBackgrounds.has(item.assetId) ? item.assetId : undefined;
}

export function visualState(frames, origin, ledger, availableBackgrounds) {
    const states = { sprite: {}, background: null, cg: [], activeNsfwPosition: '' };
    const indices = new Map(frames.map((frame, index) => [frame.id, index]));
    const limit = indices.get(origin) ?? 0;
    let lastCast = -1;
    for (const job of Object.values(ledger || {})) {
        for (const [id, effect] of Object.entries(job.effects || {})) {
            const index = indices.get(id);
            if (index > lastCast && index < limit && Array.isArray(effect?.present)) {
                states.present = Object.fromEntries(effect.present.map(p => [p.actor, (p.visible ? '在' : '不在') + '{{user}}视线内']));
                lastCast = index;
            }
        }
    }
    const events = Object.values(ledger || {}).flatMap(job => job.plan.filter(item =>
        indices.get(item.frame) < limit && resolvedAssetId(job, item, availableBackgrounds)));
    events.sort((a, b) => indices.get(a.frame) - indices.get(b.frame));
    for (const item of events) if (!item.cgGroup) applyState(states, item);
    states.activeCg = previousCgGroup(frames, limit, ledger);
    if (states.activeCg) states.activeNsfwPosition = states.activeCg.withdrawn ? '' : states.activeCg.visual.position;
    return states;
}

function applyState(state, item) {
    if (item.kind === 'sprite') {
        Object.defineProperty(state.sprite, normalizeLabel(item.visual.actor), {
            value: item.visual, enumerable: true, configurable: true, writable: true,
        });
        state.activeNsfwPosition = '';
    } else if (item.kind === 'background') {
        state.background = item.visual;
        state.activeNsfwPosition = '';
    } else {
        state.cg.push(item.signature);
        state.activeNsfwPosition = item.visual?.nsfwActive ? normalizeLabel(item.visual.position) : '';
    }
}

// A missing snapshot means an older plan. An explicit empty snapshot clears the cast.
export function parsePresence(raw, viewer = '') {
    if (raw == null) return undefined;
    const entries = typeof raw === 'string' ? raw.split(/\r?\n/).map(line => line.split(/[:：]/, 2))
        : Array.isArray(raw) ? raw.map(p => typeof p === 'string' ? p.split(/[:：]/, 2) : [p?.actor || p?.name, p?.visible])
        : typeof raw === 'object' ? Object.entries(raw) : [];
    const result = new Map();
    for (const [name, status] of entries) {
        const actor = text(name, 80);
        if (!actor || isViewerName(actor, viewer)) continue;
        const state = String(status).replace(/\s/g, '');
        const visible = status === true || /^(?:visible|在.*视线内|视线内)$/i.test(state);
        if (!visible && status !== false && !/^(?:hidden|不在.*视线内|视线外)$/i.test(state)) continue;
        result.set(normalizeLabel(actor), { actor, visible });
    }
    return [...result.values()];
}

const mangaContacts = new Set(['penetration', 'oral']);

function parseSegmentEffect(row, segment, viewer, allowMangaCue) {
    const effect = {};
    if (allowMangaCue && mangaContacts.has(row.mangaContact) && !row.transition
        && row.cg?.adults !== false && !row.cg?.photorealistic
        && !['withdraw', 'internal', 'external'].includes(row.cg?.phase)) {
        effect.mangaContact = row.mangaContact;
    }
    const present = parsePresence(row?.present ?? row?.['在场角色'], viewer);
    if (present) effect.present = present;
    if ([1, 2, 3].includes(Number(row.rhythm))) effect.rhythm = Number(row.rhythm);
    if (row?.transition === true) effect.transition = true;
    if (Array.isArray(row?.exit)) {
        const exits = row.exit.filter(name => typeof name === 'string' && name.trim()).map(name => name.trim().slice(0, 80));
        if (exits.length) effect.exit = exits;
    } else if (typeof row?.exit === 'string' && row.exit.trim()) {
        effect.exit = [row.exit.trim().slice(0, 80)];
    }
    const fx = normalizeLabel(row?.fx);
    if (FX_TYPES.has(fx)) effect.fx = fx;
    const weather = normalizeLabel(row?.weather);
    if (weather === 'none' || weather === 'off' || weather === '无') effect.weather = null;
    else if (WEATHER_TYPES.has(weather)) effect.weather = weather;
    const motion = normalizeLabel(row?.motion);
    if (MOTION_TYPES.has(motion)) effect.motion = { actor: segment.actor || '', type: motion };
    const emote = normalizeLabel(row?.emote);
    if (EMOTE_TYPES.has(emote)) {
        const rawCount = Number(row?.emoteCount);
        const count = Number.isFinite(rawCount) ? Math.max(3, Math.min(15, Math.round(rawCount))) : undefined;
        effect.emote = { actor: segment.actor || '', type: emote, ...(count ? { count } : {}) };
    }
    return Object.keys(effect).length ? effect : null;
}

// Send long state blocks once per request. The short IDs only exist on the wire;
// all persisted jobs, effects, CG spans and artwork still use the original IDs.
function packSegments(segments) {
    const refs = new Map();
    const stateTexts = {};
    function ref(value) {
        if (!value) return undefined;
        if (!refs.has(value)) {
            const id = 'r' + (refs.size + 1);
            refs.set(value, id);
            stateTexts[id] = value;
        }
        return refs.get(value);
    }
    const rows = segments.map((segment, index) => ({
        id: 's' + (index + 1), actor: segment.actor || undefined, speaker: segment.speaker || undefined,
        viewerSpeaking: segment.viewerSpeaking || undefined, inner: segment.inner || undefined,
        spatialState: ref(segment.spatialState), appearanceState: ref(segment.appearanceState),
        text: segment.text,
    }));
    return { stateTexts, segments: rows };
}

function orderedResults(rows, ids, label) {
    if (!Array.isArray(rows)) throw new Error('副 API 未返回' + label + '数组。');
    const expected = new Set(ids);
    const indexed = new Map();
    for (const row of rows) {
        if (!expected.has(row?.id)) throw new Error(label + '含有未知编号，已停止处理。');
        if (indexed.has(row.id)) throw new Error(label + '编号重复（' + row.id + '），已停止处理。');
        indexed.set(row.id, row);
    }
    const missing = ids.filter(id => !indexed.has(id));
    if (missing.length) throw new Error(label + '缺少 ' + missing.length + ' 项（' + missing.slice(0, 5).join('、') + '）。');
    return ids.map(id => indexed.get(id));
}

function spriteVisual(change, previous, memory, roster) {
    const actor = change.actor;
    const prior = previous.sprite?.[normalizeLabel(actor)];
    const entry = matchFanwork(actor, roster);
    const identity = [memory?.after, memory?.before].flatMap(book => book?.npcs || [])
        .find(person => actorNamesMatch(person.name, actor));
    return {
        ...change,
        canonTag: text(entry?.canonTag, 300) || prior?.canonTag || '',
        appearance: text(entry?.traits || identity?.appearance, 400) || prior?.appearance || '',
    };
}

// A manual studio request can target an unchanged character without consulting the director.
export function studioSprite(segment, actor, previous, memory, viewer, roster) {
    const states = spriteStates(segment, viewer);
    const target = actor?.trim() || segment.actor;
    if (isViewerName(target, viewer)) return null;
    const current = states.get(normalizeLabel(target))
        || [...states.values()].find(s => actorNamesMatch(s.actor, target))
        || (!target && states.size === 1 ? states.values().next().value : null);
    if (!current && !target) return null;
    return { kind: 'sprite', visual: spriteVisual(current || { actor: target }, previous, memory, roster) };
}

function tagVisual(visual) {
    const { stateKey, ...fields } = visual;
    return fields;
}

function localSprites(segments, previous, memory, viewer, fanworkRoster) {
    const changes = spriteChanges(segments, viewer);
    const result = new Map();
    for (const segment of segments) {
        const changed = changes.get(segment.id);
        if (!changed) continue;
        result.set(segment.id, changed.map((change, n) => {
            const visual = spriteVisual(change, previous, memory, fanworkRoster);
            return {
                id: segment.id + '-sprite' + (n ? '-' + (n + 1) : ''),
                frame: segment.id, frames: [...segment.frames], kind: 'sprite',
                signature: visualSignature('sprite', visual), visual,
            };
        }));
    }
    return result;
}

export function validatePlan(raw, segments, previous, kinds, memory, viewer, { fanworkRoster = [], effectsOut = null, inputIds, sprites } = {}) {
    const parsed = parseJson(raw);
    const rows = orderedResults(parsed?.segments, inputIds ?? segments.map(s => s.id), '逐段编排');
    const state = structuredClone(previous);
    const plan = [];
    const local = sprites ?? (kinds.sprite ? localSprites(segments, previous, memory, viewer, fanworkRoster) : new Map());
    let activeCgItem = null;
    const track = cgTrack(previous.activeCg, plan);
    for (const [index, segment] of segments.entries()) {
        let row = rows[index];
        const mode = kinds.cg && track(row, segment, state.background);
        const stageOnly = mode === 'stage' || mode === 'withdraw';
        if (stageOnly) row = { ...row, cg: null, transition: false, rhythm: 0 };
        if (mode === 'peak' || mode === 'still') row = { ...row, rhythm: 0, fx: mode === 'peak' ? 'peak' : undefined };
        // Stage effects and CG coverage control display only. They cannot veto a local change.
        if (local.has(segment.id)) plan.push(...local.get(segment.id));
        if (effectsOut) {
            const effect = parseSegmentEffect(row, segment, viewer, !kinds.cg) || (mode ? {} : null);
            if (stageOnly) effect.stageOnly = true;
            if (mode === 'withdraw') effect.withdrawal = true;
            if (mode === 'peak' || mode === 'still') effect.cgStill = true;
            if (effect) {
                effectsOut[segment.id] = effect;
                // A long paragraph may span multiple dialogue pages. Do not replay one-shot cues.
                for (const id of segment.frames.slice(1)) {
                    const ongoing = {};
                    if (effect.present) ongoing.present = effect.present;
                    if (effect.rhythm) ongoing.rhythm = effect.rhythm;
                    if (effect.mangaContact) ongoing.mangaContact = effect.mangaContact;
                    if (effect.transition) ongoing.transition = true;
                    if (effect.stageOnly) ongoing.stageOnly = true;
                    if (effect.cgStill) ongoing.cgStill = true;
                    if (effect.withdrawal) ongoing.withdrawal = true;
                    if (Object.keys(ongoing).length) effectsOut[id] = ongoing;
                }
            }
        }
        // Scene changes have their own timeline. Transitions and held CGs
        // can hide actors, but must not swallow a supplied background cue.
        const scene = row.background;
        if (kinds.background && scene && (scene.changed === true || !state.background)) {
            const prior = state.background;
            const location = text(scene.location) || prior?.location || text(memory?.before?.location) || text(memory?.after?.location);
            const same = normalizeLabel(location) === normalizeLabel(prior?.location);
            const visual = { location, layout: text(scene.layout, 400) || (same ? prior?.layout : '') || '',
                lighting: text(scene.lighting) || (same ? prior?.lighting : '') || '' };
            const signature = visualSignature('background', visual);
            if (signature && signature !== visualSignature('background', prior)) {
                const item = { id: segment.id + '-background', frame: segment.id, frames: [...segment.frames], kind: 'background', signature, visual };
                plan.push(item);
                applyState(state, item);
            }
        }
        if (mode && !stageOnly) {
            activeCgItem = null;
            continue;
        }
        if (row.transition === true) {
            activeCgItem = null;
            state.activeNsfwPosition = '';
            continue;
        }
        const cgRow = row.cg;
        if (cgRow?.hold === true && cgRow?.needed !== true && activeCgItem) {
            for (const fid of segment.frames) {
                if (!activeCgItem.frames.includes(fid)) activeCgItem.frames.push(fid);
            }
            continue;
        }
        if (cgRow?.needed !== true && cgRow?.hold !== true) {
            activeCgItem = null;
            state.activeNsfwPosition = '';
        }
        if (!kinds.cg || cgRow?.needed !== true) continue;
        const position = text(cgRow.position, 120);
        const moment = text(cgRow.moment, 230);
        if (!moment && !position) continue;
        const visual = {
            location: text(cgRow.location) || state.background?.location || '',
            moment: moment || position,
            ...(position ? { position } : {}),
        };
        const signature = [visual.location, visual.position || visual.moment, ''].map(normalizeLabel).join('|');
        if (state.cg.includes(signature)) continue;
        activeCgItem = { id: segment.id + '-cg', frame: segment.id, frames: [...segment.frames], kind: 'cg', signature, visual };
        plan.push(activeCgItem);
        applyState(state, activeCgItem);
    }
    return plan;
}

// Reserve output for the whole response without silently splitting a long job.
function batchOptions(count, perItem) {
    return { maxTokens: Math.min(32768, Math.max(4096, 512 + count * perItem)), timeoutMs: 300000 };
}

export async function planReply(completion, segments, state, memory, kinds, signal, { guide, reusable = [], viewer = '', fanworkRoster = [], cardHints = [], worldInfo = null, trackCast = false } = {}) {
    signal?.throwIfAborted();
    const effects = {};
    if (!segments.length) return Object.assign([], { effects });
    const sprites = kinds.sprite ? localSprites(segments, state, memory, viewer, fanworkRoster) : new Map();
    if (!kinds.background && !kinds.cg && !trackCast) return Object.assign([...sprites.values()].flat(), { effects });
    const reusableVisuals = reusable.filter(entry => entry.kind === 'background')
        .slice(0, 35).map(({ kind, visual }) => ({ kind, ...visual }));
    const packed = packSegments(segments);
    const allowedKinds = { background: !!kinds.background, cg: !!kinds.cg };
    const result = await completion(composeDecisionPrompt(guide, !kinds.cg && trackCast), {
        allowedKinds, previous: { present: state.present, background: state.background, cg: state.cg.slice(-18), activeNsfwPosition: state.activeNsfwPosition,
            activeCg: state.activeCg?.withdrawn ? undefined : state.activeCg?.visual,
            withdrawnCg: state.activeCg?.withdrawn ? state.activeCg.visual : undefined }, visualMemory: memory,
        worldInfo: worldInfo || undefined, cardHints: cardHints.slice(0, 8), fanworkRoster: fanworkRoster.slice(0, 24),
        viewer: { name: viewer }, reusableVisuals, ...packed,
    }, signal, batchOptions(segments.length, 160));
    signal?.throwIfAborted();
    const plan = validatePlan(result, segments, state, kinds, memory, viewer, {
        sprites, effectsOut: effects, inputIds: packed.segments.map(row => row.id),
    });
    plan.effects = effects;
    return plan;
}

function priorContent(prior) {
    return prior && {
        appearance: contentTags(prior.appearance).slice(0, 1000),
        tags: contentTags(prior.tags).slice(0, 1500),
    };
}

export async function makeBatchTags(completion, requests, signal, {
    templates, guide, memory, viewer = '', fanworkRoster = [], cardHints = [], worldInfo = null,
} = {}) {
    signal?.throwIfAborted();
    if (!requests.length) return new Map();
    const kinds = [...new Set(requests.map(({ item }) => item.kind))];
    const segments = [...new Map(requests.map(({ segment }) => [segment.id, segment])).values()];
    const packed = packSegments(segments);
    const segmentIds = new Map(segments.map((s, i) => [s.id, packed.segments[i].id]));
    const priorIds = new Map();
    const priorSprites = {};
    const roster = new Set(kinds.includes('cg') ? fanworkRoster.slice(0, 24) : []);
    const groupIds = new Map();
    const references = {};
    const referenceVariants = {};
    for (const { item, cgReference, referenceVariant } of requests) {
        if (!item.cgGroup) continue;
        if (!groupIds.has(item.cgGroup.id)) groupIds.set(item.cgGroup.id, 'g' + (groupIds.size + 1));
        const group = groupIds.get(item.cgGroup.id);
        if (cgReference) references[group] = contentTags(cgReference);
        if (referenceVariant) referenceVariants[group] = referenceVariant;
        else if (!cgReference) referenceVariants[group] ??= item.visual.variant;
    }
    const tasks = requests.map(({ item, segment, model, prior }, index) => {
        const group = groupIds.get(item.cgGroup?.id);
        if (item.kind === 'sprite') {
            const match = matchFanwork(item.visual.actor, fanworkRoster);
            if (match) roster.add(match);
            if (prior && !priorIds.has(prior.id)) {
                const id = 'p' + (priorIds.size + 1);
                priorIds.set(prior.id, id);
                priorSprites[id] = priorContent({ appearance: prior.recipe.appearance, tags: prior.recipe.prompt });
            }
        }
        return {
            id: 't' + (index + 1), kind: item.kind, targetModel: model || modelForKind(null, item.kind), acceptedChange: tagVisual(item.visual),
            segmentId: segmentIds.get(segment.id), group, referenceVariant: referenceVariants[group], priorSprite: priorIds.get(prior?.id),
            camera: item.kind === 'cg' ? (item.visual.nsfwActive ? 'third-person-allowed' : 'first-person') : undefined,
        };
    });
    const raw = await completion(composeBatchTagPrompt(templates, guide, kinds), {
        viewer: { name: viewer }, visualMemory: memory, worldInfo: worldInfo || undefined,
        cardHints: kinds.some(kind => kind !== 'background') ? cardHints.slice(0, 8) : undefined,
        fanworkRoster: roster.size ? [...roster] : undefined, priorSprites: priorIds.size ? priorSprites : undefined,
        cgReferences: Object.keys(references).length ? { ...references } : undefined,
        ...packed, tasks,
    }, signal, batchOptions(tasks.length, 512));
    signal?.throwIfAborted();
    const rows = orderedResults(parseJson(raw)?.tags, tasks.map(task => task.id), '批量标签');
    // Validate the complete set before saving any tags or spending Anlas.
    const groupPrompts = new Set();
    const prompts = rows.map((row, i) => {
        const positive = contentTags(text(row.positive, 3500));
        if (!positive || (row.kind != null && row.kind !== tasks[i].kind)) {
            throw new Error('任务 ' + row.id + ' 的画面内容或素材类型无效，请检查 Tag 后重试。');
        }
        if (tasks[i].group) {
            const key = tasks[i].group + ':' + cgTagSignature(positive);
            if (groupPrompts.has(key)) throw new Error('同组 CG 差分的 Tag 完全相同，请重新生成。');
            groupPrompts.add(key);
            if (tasks[i].acceptedChange.variant === tasks[i].referenceVariant) references[tasks[i].group] ||= positive;
        }
        return positive;
    });
    return new Map(prompts.map((positive, i) => {
        const { group, referenceVariant, acceptedChange } = tasks[i];
        const delta = group && acceptedChange.variant !== referenceVariant;
        if (delta && !references[group]) throw new Error('同组 CG 缺少首图 Tag，请先生成首图 Tag。');
        return [requests[i].item.id, delta ? cgDeltaTags(positive, references[group]) : { positive }];
    }));
}

export async function makeTags(completion, template, item, segment, memory, signal, priorSprite = null, guide, viewer = '', options = {}) {
    const { fanworkRoster = [], cardHints = [], model = '', worldInfo = null } = options;
    const fanworkMatch = item.kind === 'sprite' ? matchFanwork(item.visual?.actor, fanworkRoster) : null;
    const nsfwCg = item.kind === 'cg' && Boolean(item.visual?.nsfwActive);
    const targetModel = model || modelForKind(null, item.kind);
    const raw = await completion(composeTagPrompt(template, guide, item.kind), {
        kind: item.kind,
        targetModel,
        acceptedChange: tagVisual(item.visual),
        fanworkMatch: fanworkMatch || undefined,
        fanworkRoster: item.kind === 'cg' ? fanworkRoster.slice(0, 24) : undefined,
        cardHints: item.kind !== 'background' ? cardHints.slice(0, 8) : undefined,
        visualMemory: memory,
        worldInfo: worldInfo || undefined,
        priorSprite: priorContent(priorSprite),
        referenceVariant: item.cgGroup ? options.referenceVariant ?? (options.cgReference ? undefined : item.visual.variant) : undefined,
        cgReference: item.cgGroup && options.cgReference ? contentTags(options.cgReference) : undefined,
        spatialState: segment.spatialState || undefined,
        appearanceState: segment.appearanceState || undefined,
        viewer: { name: viewer, camera: item.kind === 'cg' ? (nsfwCg ? 'third-person-allowed' : 'first-person') : undefined },
        text: segment.text.slice(0, 2800),
    }, signal);
    const parsed = parseJson(raw);
    const positive = contentTags(text(parsed?.positive, 3500));
    if (!positive) throw new Error('副 API 未返回有效的画面内容，请检查 Tag 后重试。');
    if (item.cgGroup && options.referenceVariant !== item.visual.variant) {
        if (options.cgReference) return cgDeltaTags(positive, options.cgReference);
        if (options.referenceVariant) throw new Error('同组 CG 缺少首图 Tag，请先生成首图 Tag。');
    }
    return { positive };
}

export function previousSpriteId(frames, item, room) {
    const indices = new Map(frames.map((frame, index) => [frame.id, index]));
    const limit = indices.get(item.frame) ?? 0;
    const actor = item.visual.actor;
    let previous;
    let closest = -1;
    for (const job of Object.values(room.direction || {})) for (const candidate of job.plan) {
        if (candidate.kind !== 'sprite' || !actorNamesMatch(candidate.visual.actor, actor)) continue;
        const asset = job.done?.[candidate.id];
        const position = indices.get(candidate.frame);
        if (!asset || position == null || position >= limit || position <= closest) continue;
        previous = asset;
        closest = position;
    }
    return previous || room.cast?.find(member => actorNamesMatch(member.actor, actor))?.id;
}

export function effectiveCues(frames, cursor, ledger, inferEyes = false, availableBackgrounds) {
    const marks = new Map();
    const effectMarks = new Map();
    const variants = new Map();
    let currentCg;
    for (const job of Object.values(ledger || {})) {
        for (const item of job.plan) {
            const asset = resolvedAssetId(job, item, availableBackgrounds);
            if (item.cgGroup) {
                if (asset) variants.set(item.signature, asset);
                if (item.frames.includes(frames[cursor]?.id)) currentCg = item;
                continue;
            }
            if (!asset) continue;
            for (const id of item.kind === 'cg' ? item.frames : [item.frame]) {
                if (!marks.has(id)) marks.set(id, {});
                const mark = marks.get(id);
                if (item.kind === 'sprite') (mark.sprites ??= []).push({ id: asset, actor: item.visual.actor });
                else mark[item.kind] = asset;
            }
        }
        if (job.effects && typeof job.effects === 'object') {
            for (const [id, fxObj] of Object.entries(job.effects)) {
                if (fxObj && typeof fxObj === 'object') effectMarks.set(id, fxObj);
            }
        }
    }
    let background, cg, weather;
    let hasWeather = false;
    const actor = frames[cursor]?.actor;
    const sprites = new Map();
    const currentEffects = frames[cursor] ? effectMarks.get(frames[cursor].id) : null;
    let present = currentEffects?.present ?? frames[cursor]?.present;
    let eyeState;
    const exited = [];
    const seenPresence = [];
    const hasSeen = name => seenPresence.some(item => actorNamesMatch(item, name));
    const isExited = name => exited.some(item => actorNamesMatch(item, name));
    for (let index = cursor; index >= 0; index--) {
        const frame = frames[index];
        const cue = marks.get(frame.id);
        const eff = effectMarks.get(frame.id);
        if (index === cursor) cg = cue?.cg;
        if (present === undefined && frames[cursor]?.role === 'choices' && frame.message === frames[cursor].message) {
            present = eff?.present ?? frame.present;
        }
        if (!eyeState) {
            const fx = frame.fx || eff?.fx;
            if (fx === 'sleep' || fx === 'wake') eyeState = { fx, index };
            else if (inferEyes && frame.eyeCue) eyeState = { fx: frame.eyeCue, index };
        }
        if (!background) background = cue?.background;
        if (!hasWeather && eff && Object.hasOwn(eff, 'weather')) {
            weather = eff.weather;
            hasWeather = true;
        }
        if (!present && eff?.exit?.length) {
            for (const leaving of eff.exit) {
                if (!hasSeen(leaving) && !isExited(leaving)) exited.push(leaving);
            }
        }
        if (frame.role === 'actor' && frame.speaker && !hasSeen(frame.speaker) && !isExited(frame.speaker)) {
            seenPresence.push(frame.speaker);
        }
        for (const sprite of cue?.sprites || []) {
            const key = normalizeLabel(sprite.actor || frame.actor);
            if (!isExited(key)) {
                if (!hasSeen(key)) seenPresence.push(key);
                if (!sprites.has(key)) sprites.set(key, sprite.id);
            }
        }
    }
    // Some saved replies start with dialogue and place their first backdrop
    // a few beats later. Never take an establishing shot from another reply.
    let openingBackground;
    if (!background && frames[cursor]?.message != null) {
        for (let i = cursor + 1; frames[i]?.message === frames[cursor].message; i++) {
            openingBackground = marks.get(frames[i].id)?.background;
            if (openingBackground) break;
        }
    }
    let cgAlt;
    // A directed pair is active even before the artwork is ready. Result
    // variants and their holds never inherit the previous motion cue.
    let mangaContact = currentEffects?.mangaContact;
    if (currentCg) {
        const other = alternate(currentCg.visual.variant);
        mangaContact = other && currentCg.visual.nsfwActive ? currentCg.visual.contact : undefined;
        cg = variants.get(currentCg.signature);
        cgAlt = other ? variants.get(currentCg.cgGroup.id + '/' + other) : undefined;
        if (!cg) { cg = cgAlt; cgAlt = undefined; }
    }
    return {
        mangaContact: mangaContacts.has(mangaContact) && !currentEffects?.stageOnly && !currentEffects?.cgStill
            && !currentEffects?.transition && frames[cursor]?.role !== 'choices' ? mangaContact : undefined,
        cgAlt, cgStill: currentEffects?.cgStill, stageOnly: currentEffects?.stageOnly,
        background, openingBackground, sprite: sprites.get(normalizeLabel(actor)), sprites, cg,
        exited, present, eyeState, rhythm: currentEffects?.rhythm,
        transition: Boolean(currentEffects?.transition),
        weather: hasWeather ? weather : undefined,
        fx: currentEffects?.fx,
        motion: currentEffects?.motion,
        emote: currentEffects?.emote,
    };
}

export function stageSprites(frames, cursor, room, assets, directed, viewer = '') {
    const frame = frames[cursor];
    if (directed?.transition) return [];
    const exited = directed?.exited || [];
    const isExited = name => exited.some(item => actorNamesMatch(item, name));
    const active = normalizeLabel(frame?.actor);
    const talking = frame?.role === 'actor' ? normalizeLabel(frame.speaker || frame.actor) : '';
    const directedSpriteFor = who => {
        if (!directed?.sprites || !who) return undefined;
        if (directed.sprites.has(who)) return directed.sprites.get(who);
        for (const [key, id] of directed.sprites) {
            if (actorNamesMatch(key, who)) return id;
        }
        return undefined;
    };

    // Collect candidates with their most recent spoken/appearance index so that when >3 characters
    // exist in a scene, the 3 most recently spoken characters remain and the least-recently spoken exits.
    const candidates = [];
    const findCandidate = actor => candidates.find(entry => actorNamesMatch(entry.actor, actor));
    const byId = new Map(assets.map(asset => [asset.id, asset]));

    const register = (asset, recency, spokenAt) => {
        if (!asset || isViewerName(asset.actor, viewer)) return;
        const actor = normalizeLabel(asset.actor) || active;
        if (!actor || isExited(actor)) return;
        const existing = findCandidate(actor);
        if (existing) {
            if (spokenAt > existing.spokenAt) existing.spokenAt = spokenAt;
            if (recency > existing.recency) existing.recency = recency;
            return;
        }
        candidates.push({
            asset,
            actor,
            speaking: Boolean(talking && actorNamesMatch(talking, actor)),
            recency,
            spokenAt,
        });
    };

    const suppressed = [];
    const isSuppressed = who => suppressed.some(item => actorNamesMatch(item, who));

    for (let i = cursor; i >= 0; i--) {
        const beat = frames[i];
        const who = normalizeLabel(beat.role === 'actor' ? (beat.speaker || beat.actor) : beat.actor);
        const scene = room.scenes?.[beat.id];
        if (i === cursor && scene?.sprite) register(byId.get(scene.sprite), i, beat.role === 'actor' ? i : -1);
        if (!who || isExited(who)) continue;
        if (scene?.sprite === null || beat.sprite === null) {
            if (!findCandidate(who) && !isSuppressed(who)) suppressed.push(who);
            continue;
        }
        if (isSuppressed(who)) continue;
        const spokenAt = beat.role === 'actor' ? i : -1;
        const existing = findCandidate(who);
        if (existing) {
            if (spokenAt > existing.spokenAt) existing.spokenAt = spokenAt;
            continue;
        }
        const scopedRoom = actorNamesMatch(who, active) ? room : { ...room, sprite: undefined };
        const art = artworkFor(beat, scopedRoom, assets, { sprite: directedSpriteFor(who) }).sprite;
        if (art) register(art, i, spokenAt);
    }

    if (frame?.sprite !== null && room.scenes?.[frame?.id]?.sprite !== null) {
        for (const [actor, id] of directed?.sprites ?? []) {
            if (!isSuppressed(actor) && !isExited(actor) && !findCandidate(actor)) {
                register(byId.get(id), -1, -1);
            }
        }
    }
    if (!frame) register(byId.get(room.sprite), 0, -1);

    if (directed?.present && frame?.sprite !== null && room.scenes?.[frame?.id]?.sprite !== null) {
        for (const { actor } of directed.present) {
            if (findCandidate(actor) || isSuppressed(actor)) continue;
            const id = directedSpriteFor(normalizeLabel(actor)) || room.cast?.find(p => actorNamesMatch(p.actor, actor))?.id;
            register(byId.get(id || room.sprite), -1, -1);
        }
    }

    // Keep strictly top 3 by most-recent speaking turn (falling back to appearance recency)
    candidates.sort((a, b) => (b.spokenAt - a.spokenAt) || (b.recency - a.recency) || a.actor.localeCompare(b.actor));
    return candidates.filter(view => !directed?.present || directed.present.some(p => actorNamesMatch(p.actor, view.actor))).slice(0, 3)
        .sort((a, b) => a.actor.localeCompare(b.actor))
        .map(({ asset, actor, speaking }) => ({
            asset, actor, speaking,
            visible: directed?.present?.find(p => actorNamesMatch(p.actor, actor))?.visible ?? true,
        }));
}
