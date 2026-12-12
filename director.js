import { artworkFor, EMOTE_TYPES, FX_TYPES, isViewerName, KINDS, MOTION_TYPES, normalizeLabel, WEATHER_TYPES } from './story.js';
import { composeDecisionPrompt, composeTagPrompt } from './preferences.js';

const text = (value, limit = 200) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
export const VISUAL_FIELDS = {
    sprite: { actor: '角色名', canonTag: '同人角色/作品标签（可选）', appearance: '固定外貌', outfit: '服装', expression: '表情', action: '动作或姿态' },
    background: { location: '场景名', layout: '布局和地标', lighting: '时间、天气与光线' },
};

export function describeVisual(kind, input) {
    const names = Object.keys(VISUAL_FIELDS[kind] || {});
    const visual = Object.fromEntries(names.map(key => [key, text(input?.[key], key === 'appearance' || key === 'layout' ? 400 : key === 'canonTag' ? 300 : 200)]));
    if (kind === 'sprite' && visual.actor && names.slice(1).some(key => visual[key])) return visual;
    if (kind === 'background' && visual.location) return visual;
    return null;
}

function visualSignature(kind, input) {
    const visual = describeVisual(kind, input);
    if (!visual) return '';
    const canonical = value => normalizeLabel(value).replace(/[,，、;；。]+/g, ',').replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').replace(/,$/, '');
    return JSON.stringify([kind, ...Object.values(visual).map(canonical)]);
}

export function actorNamesMatch(left, right) {
    const a = normalizeLabel(left);
    const b = normalizeLabel(right);
    if (!a || !b) return false;
    if (a === b) return true;
    return a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a));
}

export function normalizeSpriteAction(raw) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) return '双手正常垂下';
    if (/招手|挥手|举手打招呼|wav(?:e|ing)/i.test(value)) return '招手';
    if (/抱胸|双手交叉|双臂交叉|交抱|arms?\s*crossed|crossed\s*arms?/i.test(value)) return '抱胸';
    if (/摸头|摸自己头|摸着头|挠头|按着头|摸头发|撩头发|hand on own head|touching (?:own )?(?:head|hair)|scratching head/i.test(value)) return '摸自己头';
    return '双手正常垂下';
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
    return match ? catalog.find(entry => entry.kind === item.kind && visualSignature(entry.kind, entry.visual) === match)?.id : undefined;
}

export function parseJson(input) {
    let raw = input.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/i, '');
    try { return JSON.parse(raw); }
    catch { throw new Error('副 API 返回的 JSON 无法解析。请检查模型及提示词格式。'); }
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
        const previous = groups.at(-1);
        if (previous?.segment === beat.segment) {
            previous.text += '\n' + beat.text;
            previous.frames.push(beat.id);
        } else groups.push({ id: beat.id, segment: beat.segment, actor: beat.role === 'player' ? '' : beat.actor,
            speaker: beat.speaker, viewerSpeaking: beat.role === 'player', inner: beat.role === 'inner',
            text: beat.text, frames: [beat.id] });
    }
    return groups;
}

export function visualState(frames, origin, ledger) {
    const states = { sprite: {}, background: null, cg: [] };
    const indices = new Map(frames.map((frame, index) => [frame.id, index]));
    const limit = indices.get(origin) ?? 0;
    const events = Object.values(ledger || {}).flatMap(job => job.plan
        .filter(item => job.done?.[item.id] && indices.has(item.frame) && indices.get(item.frame) < limit));
    events.sort((a, b) => indices.get(a.frame) - indices.get(b.frame));
    for (const item of events) applyState(states, item);
    return states;
}

function applyState(state, item) {
    if (item.kind === 'sprite') Object.defineProperty(state.sprite, normalizeLabel(item.visual.actor), {
        value: item.visual, enumerable: true, configurable: true, writable: true,
    });
    else if (item.kind === 'background') state.background = item.visual;
    else state.cg.push(item.signature);
}

function parseSegmentEffect(row, segment) {
    const effect = {};
    const fx = normalizeLabel(row?.fx);
    if (FX_TYPES.has(fx)) effect.fx = fx;
    const weather = normalizeLabel(row?.weather);
    if (weather === 'none' || weather === 'off' || weather === '无') effect.weather = null;
    else if (WEATHER_TYPES.has(weather)) effect.weather = weather;
    const motion = normalizeLabel(row?.motion);
    if (MOTION_TYPES.has(motion)) effect.motion = { actor: segment.actor || '', type: motion };
    const emote = normalizeLabel(row?.emote);
    if (EMOTE_TYPES.has(emote)) effect.emote = { actor: segment.actor || '', type: emote };
    return Object.keys(effect).length ? effect : null;
}

export function validatePlan(raw, segments, previous, kinds, memory, viewer, { fanworkRoster = [], effectsOut = null } = {}) {
    const parsed = parseJson(raw);
    if (!Array.isArray(parsed?.segments)) throw new Error('副 API 未返回逐段演出判定。');
    const rows = new Map(parsed.segments.filter(row => row && typeof row.id === 'string').map(row => [row.id, row]));
    if (segments.some(segment => !rows.has(segment.id))) throw new Error('副 API 漏判了正文段落，请重试或更换模型。');
    const state = structuredClone(previous);
    const plan = [];
    const spriteCountByActor = new Map();
    const MAX_SPRITE_DIFFS_PER_ACTOR = 2;
    for (const segment of segments) {
        const row = rows.get(segment.id);
        if (effectsOut) {
            const effect = parseSegmentEffect(row, segment);
            if (effect) effectsOut[segment.id] = effect;
        }
        for (const kind of Object.keys(KINDS)) {
            if (!kinds[kind]) continue;
            const result = row[kind];
            if (kind === 'cg' ? result?.needed !== true : result?.changed !== true) continue;
            let visual, prior;
            if (kind === 'sprite') {
                const actor = text(result.actor, 80) || segment.actor;
                if (isViewerName(actor, viewer)) continue;
                const priorKey = Object.keys(state.sprite).find(key => actorNamesMatch(key, actor));
                prior = priorKey ? state.sprite[priorKey] : null;
                const canonicalActor = prior?.actor || actor;
                const rosterEntry = matchFanwork(canonicalActor, fanworkRoster);
                const identity = [memory?.after, memory?.before].flatMap(book => book?.npcs || [])
                    .find(person => actorNamesMatch(person.name, canonicalActor))?.appearance;
                const canonTag = text(rosterEntry?.canonTag || result.canonTag, 300) || prior?.canonTag || '';
                const appearance = text(rosterEntry?.traits || identity || result.appearance, 400) || prior?.appearance || '';
                const outfit = text(result.outfit) || prior?.outfit || '';
                const action = normalizeSpriteAction(result.action || prior?.action);
                visual = {
                    actor: canonicalActor, canonTag, appearance,
                    expression: text(result.expression) || prior?.expression || '',
                    action,
                    outfit,
                };
                if (!describeVisual(kind, visual)) continue;
                const actorKey = normalizeLabel(canonicalActor);
                const usedCount = spriteCountByActor.get(actorKey) || 0;
                const majorChange = !prior
                    || normalizeLabel(outfit) !== normalizeLabel(prior.outfit)
                    || normalizeLabel(appearance) !== normalizeLabel(prior.appearance);
                if (usedCount >= MAX_SPRITE_DIFFS_PER_ACTOR && !majorChange) continue;
            } else if (kind === 'background') {
                prior = state.background;
                const location = text(result.location) || prior?.location || '';
                const sameLocation = normalizeLabel(location) === normalizeLabel(prior?.location);
                visual = { location, layout: text(result.layout, 400) || (sameLocation ? prior?.layout : '') || '',
                    lighting: text(result.lighting) || (sameLocation ? prior?.lighting : '') || '' };
                if (!visual.location) continue;
            } else {
                visual = { location: text(result.location) || state.background?.location || '', moment: text(result.moment, 230) };
                if (!visual.moment) continue;
            }
            const signature = kind === 'cg' ? Object.values(visual).map(normalizeLabel).join('|') : visualSignature(kind, visual);
            if (prior && visualSignature(kind, prior) === signature || kind === 'cg' && state.cg.includes(signature)) continue;
            const item = { id: `${segment.id}-${kind}`, frame: segment.id, frames: segment.frames, kind, signature, visual };
            plan.push(item);
            if (kind === 'sprite') {
                const actorKey = normalizeLabel(visual.actor);
                spriteCountByActor.set(actorKey, (spriteCountByActor.get(actorKey) || 0) + 1);
            }
            applyState(state, item);
        }
    }
    return plan;
}

export async function planReply(completion, segments, state, memory, kinds, signal, { guide, reusable = [], viewer = '', fanworkRoster = [], cardHints = [] } = {}) {
    const plan = [];
    const effects = {};
    const working = structuredClone(state);
    for (let i = 0; i < segments.length; i += 12) {
        signal?.throwIfAborted();
        const batch = segments.slice(i, i + 12);
        const actors = new Set(batch.map(segment => normalizeLabel(segment.actor)));
        const reusableVisuals = reusable.filter(entry => entry.kind !== 'sprite' || actors.has(normalizeLabel(entry.visual.actor)))
            .slice(0, 35).map(({ kind, visual }) => ({ kind, ...visual }));
        const result = await completion(composeDecisionPrompt(guide), {
            allowedKinds: kinds, previous: { ...working, cg: working.cg.slice(-18) }, visualMemory: memory,
            cardHints: cardHints.slice(0, 8),
            fanworkRoster: fanworkRoster.slice(0, 24),
            viewer: { name: viewer },
            reusableVisuals,
            segments: batch.map(segment => ({ id: segment.id, actor: segment.actor, speaker: segment.speaker,
                viewerSpeaking: segment.viewerSpeaking, inner: segment.inner, text: segment.text.slice(0, 2200) })),
        }, signal, { maxTokens: 4200 });
        const approved = validatePlan(result, batch, working, kinds, memory, viewer, { fanworkRoster, effectsOut: effects });
        for (const item of approved) applyState(working, item);
        plan.push(...approved);
    }
    plan.effects = effects;
    return plan;
}

export async function makeTags(completion, template, item, segment, memory, signal, priorSprite = null, guide, viewer = '', options = {}) {
    const { fanworkRoster = [], cardHints = [], model = '' } = options;
    const fanworkMatch = item.kind === 'sprite' ? matchFanwork(item.visual?.actor, fanworkRoster) : null;
    const raw = await completion(composeTagPrompt(template, guide, item.kind), {
        kind: item.kind,
        targetModel: model || undefined,
        acceptedChange: item.visual,
        fanworkMatch: fanworkMatch || undefined,
        fanworkRoster: item.kind === 'cg' ? fanworkRoster.slice(0, 24) : undefined,
        cardHints: item.kind !== 'background' ? cardHints.slice(0, 8) : undefined,
        visualMemory: memory,
        priorSprite,
        viewer: { name: viewer, camera: item.kind === 'cg' ? 'first-person' : undefined },
        text: segment.text.slice(0, 2800),
    }, signal);
    const parsed = parseJson(raw);
    const positive = text(parsed?.positive, 3500);
    if (!positive) throw new Error('副 API 没有生成有效的正面标签。');
    return { positive, negative: text(parsed.negative, 1400) };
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

export function actorSpriteSeed(actor, room = {}, library = []) {
    if (room?.actorSeeds && typeof room.actorSeeds === 'object') {
        for (const [key, seed] of Object.entries(room.actorSeeds)) {
            if (actorNamesMatch(key, actor) && Number.isInteger(seed) && seed >= 0 && seed <= 4294967295) {
                return seed;
            }
        }
    }
    for (let i = library.length - 1; i >= 0; i--) {
        const asset = library[i];
        const seed = asset?.recipe?.seed;
        if (asset?.kind === 'sprite' && actorNamesMatch(asset.actor, actor) && Number.isInteger(seed) && seed >= 0 && seed <= 4294967295) {
            return seed;
        }
    }
    return null;
}

export function effectiveCues(frames, cursor, ledger) {
    const marks = new Map();
    const effectMarks = new Map();
    for (const job of Object.values(ledger || {})) {
        for (const item of job.plan) {
            const asset = job.done?.[item.id];
            if (!asset) continue;
            for (const id of item.kind === 'cg' ? item.frames : [item.frame]) {
                if (!marks.has(id)) marks.set(id, {});
                marks.get(id)[item.kind] = item.kind === 'sprite' ? { id: asset, actor: item.visual.actor } : asset;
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
    for (let index = cursor; index >= 0; index--) {
        const frame = frames[index];
        const cue = marks.get(frame.id);
        const eff = effectMarks.get(frame.id);
        if (index === cursor) cg = cue?.cg;
        if (!background) background = cue?.background;
        if (!hasWeather && eff && Object.hasOwn(eff, 'weather')) {
            weather = eff.weather;
            hasWeather = true;
        }
        if (cue?.sprite) {
            const key = normalizeLabel(cue.sprite.actor || frame.actor);
            if (!sprites.has(key)) sprites.set(key, cue.sprite.id);
        }
    }
    return {
        background, sprite: sprites.get(normalizeLabel(actor)), sprites, cg,
        weather: hasWeather ? weather : undefined,
        fx: currentEffects?.fx,
        motion: currentEffects?.motion,
        emote: currentEffects?.emote,
    };
}

export function stageSprites(frames, cursor, room, assets, directed, viewer = '') {
    const frame = frames[cursor];
    const views = new Map();
    const active = normalizeLabel(frame?.actor);
    const talking = frame?.role === 'actor' ? normalizeLabel(frame.speaker || frame.actor) : '';
    const hasMatchedView = actor => Array.from(views.keys()).some(existing => actorNamesMatch(existing, actor));
    const directedSpriteFor = who => {
        if (!directed.sprites || !who) return undefined;
        if (directed.sprites.has(who)) return directed.sprites.get(who);
        for (const [key, id] of directed.sprites) {
            if (actorNamesMatch(key, who)) return id;
        }
        return undefined;
    };
    const pick = asset => {
        if (!asset || isViewerName(asset.actor, viewer)) return;
        const actor = normalizeLabel(asset.actor) || active;
        if (!hasMatchedView(actor) && views.size < 3) {
            views.set(actor, { asset, actor, speaking: Boolean(talking && actorNamesMatch(talking, actor)) });
        }
    };
    const considered = [];
    const wasConsidered = who => considered.some(item => actorNamesMatch(item, who));
    const byId = new Map(assets.map(asset => [asset.id, asset]));
    for (let i = cursor; i >= 0 && views.size < 3; i--) {
        const beat = frames[i];
        const who = normalizeLabel(beat.actor);
        const scene = room.scenes?.[beat.id];
        if (i === cursor && scene?.sprite) pick(byId.get(scene.sprite));
        if (wasConsidered(who)) continue;
        if (who) considered.push(who);
        if (scene?.sprite === null || beat.sprite === null) continue;
        const scopedRoom = actorNamesMatch(who, active) ? room : { ...room, sprite: undefined };
        pick(artworkFor(beat, scopedRoom, assets, { sprite: directedSpriteFor(who) }).sprite);
    }
    if (frame?.sprite !== null && room.scenes?.[frame?.id]?.sprite !== null) {
        for (const [actor, id] of directed.sprites ?? []) {
            if (!wasConsidered(actor)) pick(byId.get(id));
        }
    }
    if (!frame) pick(byId.get(room.sprite));
    return Array.from(views.values()).sort((a, b) => a.actor.localeCompare(b.actor));
}
