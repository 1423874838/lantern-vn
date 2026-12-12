import { cgImg2ImgSettings } from './preferences.js';
import { cgBasePrompt, cgDeltaTags } from './tag-writing.js';
import { buildImageRequest } from './story.js';

// A group is one uninterrupted pose, never a global lookup by pose name.
// The group and seed are saved with the plan before remote tagging or drawing.
export const alternate = variant => variant === 'deep' ? 'shallow' : variant === 'shallow' ? 'deep' : null;

export function variantLabel(visual) {
    const oral = visual?.contact === 'oral';
    switch (visual?.variant) {
        case 'deep': return oral ? '深喉' : '完全插入';
        case 'shallow': return oral ? '刚含入' : '浅插入';
        case 'internal': return '内射';
        case 'external': return '外射';
        default: return '';
    }
}

const clean = value => typeof value === 'string' ? value.trim().slice(0, 120) : '';
const key = value => clean(value).normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
const isFinish = value => value === 'internal' || value === 'external';

function newGroup() {
    return { id: crypto.randomUUID(), seed: crypto.getRandomValues(new Uint32Array(1))[0] || 1 };
}

// A withdrawal may be the final paragraph of a reply. Remember its old
// group only for an immediate external result, never for the next cycle.
export function previousCgGroup(frames, limit, ledger) {
    let index = limit - 1;
    const jobs = Object.values(ledger || {});
    let withdrawn = false;
    while (index >= 0) {
        const frame = frames[index];
        if (frame.role === 'choices') { index--; continue; }
        if (!jobs.some(job => job.effects?.[frame.id]?.withdrawal)) break;
        withdrawn = true;
        index--;
    }
    if (index < 0) return null;
    const id = frames[index].id;
    for (const job of jobs) {
        const item = job.plan.find(entry => entry.cgGroup && entry.frames.includes(id));
        if (item) return { group: item.cgGroup, visual: item.visual, withdrawn };
    }
    return null;
}

// Return only the variants actually needed. Both movement frames are created
// together. Each ending is added once on the paragraph that calls for it.
export function cgTrack(previous, plan) {
    let active = previous?.withdrawn ? null : previous || null;
    let withdrawn = previous?.withdrawn ? previous : null;
    const items = new Map();

    function ensure(group, visual, variant, segment) {
        const signature = group.id + '/' + variant;
        if (!items.has(signature)) {
            const item = {
                id: segment.id + '-cg-' + variant, kind: 'cg', frame: segment.id, frames: [],
                signature, cgGroup: group, visual: { ...visual, variant },
            };
            items.set(signature, item);
            plan.push(item);
        }
        return items.get(signature);
    }

    return (row, segment, background) => {
        const cg = row.cg;
        const phase = cg?.phase;
        const finishing = isFinish(phase);
        if (phase === 'withdraw') {
            withdrawn = active || withdrawn;
            active = null;
            return 'withdraw';
        }
        const prior = active || (phase === 'external' ? withdrawn : null);
        withdrawn = null;
        const continuation = cg?.hold === true && cg.needed !== true && cg.nsfwActive !== false && prior;
        if (row.transition === true || (!cg?.nsfwActive && !continuation && !finishing && phase !== 'cycle')) {
            active = null;
            return null;
        }
        if (cg.adults === false || cg.photorealistic === true) {
            active = null;
            return 'stage';
        }
        const old = prior?.visual;
        const position = clean(cg.position) || old?.position || '当前体位';
        const location = clean(cg.location) || old?.location || background?.location || '';
        const contact = cg.contact === 'oral' || cg.contact === 'penetration' ? cg.contact
            : /口交|深喉|oral|fellatio/i.test(position) ? 'oral' : old?.contact || 'penetration';
        const same = old && !cg.restart && old.contact === contact
            && key(old.position) === key(position) && key(old.location) === key(location);
        const group = same ? prior.group : newGroup();
        const variant = finishing ? phase
            : same && continuation && !phase && isFinish(old.variant) ? old.variant
            : (same && alternate(old.variant)) || 'deep';
        const moment = (typeof cg.moment === 'string' && cg.moment.trim().slice(0, 230)) || (same && old.moment) || position;
        const visual = { nsfwActive: true, position, location, contact, moment, variant };
        const item = ensure(group, visual, variant, segment);
        if (alternate(variant)) ensure(group, visual, alternate(variant), segment);
        item.frames.push(...segment.frames);
        active = { group, visual };
        return isFinish(variant) ? (finishing && (!same || old.variant !== variant) ? 'peak' : 'still') : 'pair';
    };
}

// Link a continued floor to the same asset IDs, even if the preceding floor
// stopped at tags only. A new pose always has new IDs, even at the same place.
export function carryCgAssets(job, ledger) {
    const groups = new Map(job.plan.filter(item => item.cgGroup).map(item => [item.signature, item]));
    if (!groups.size) return;
    for (const prior of Object.values(ledger || {})) {
        for (const entry of prior.plan) {
            const item = entry.cgGroup && groups.get(entry.signature);
            if (!item) continue;
            const assetId = prior.done?.[entry.id] || entry.assetId;
            if (assetId) item.assetId = assetId;
            const tag = prior.tags?.[entry.id];
            if (tag?.positive) job.tags[item.id] = { ...tag };
            if (prior.done?.[entry.id] && !job.reused.includes(item.id)) job.reused.push(item.id);
        }
    }
}

// Resolve the same source for both tag generation and image generation.
// Older libraries are newest first and have no explicit reference ID.
function cgSource(group, library) {
    const members = library.filter(asset => asset.kind === 'cg'
        && asset.recipe?.cgGroup?.id === group.id && asset.recipe.cgGroup.seed === group.seed);
    const id = members.find(asset => asset.recipe.cgSourceId)?.recipe.cgSourceId || members.at(-1)?.id;
    return { id, asset: members.find(asset => asset.id === id) };
}

export function cgTagContext(item, ledger, library = []) {
    if (!item.cgGroup) return {};
    const { id, asset } = cgSource(item.cgGroup, library);
    if (asset) return {
        referenceVariant: asset.recipe.variant,
        cgReference: asset.recipe.cgSourcePrompt ?? asset.recipe.prompt,
    };
    // Before the first draw, use the planned first variant. Never pick
    // another pending sibling just because it already has a tag.
    for (const job of Object.values(ledger || {})) {
        const first = job.plan.find(entry => entry.cgGroup?.id === item.cgGroup.id
            && entry.cgGroup.seed === item.cgGroup.seed && (!id || (job.done?.[entry.id] || entry.assetId) === id));
        if (first) return { referenceVariant: first.visual.variant, cgReference: job.tags?.[first.id]?.positive };
    }
    return {};
}

export function cgReference(item, ledger, library) {
    return cgTagContext(item, ledger, library).cgReference;
}

function resolvePrompt(positive, weights, variant, source) {
    const base = cgBasePrompt(positive, weights);
    const reference = source?.recipe.cgSourcePrompt ?? source?.recipe.prompt;
    if (!source || source.recipe.variant === variant) return base;
    return cgDeltaTags(base, reference).positive;
}

export function pendingCgPrompt(item, tag, library) {
    const { asset } = cgSource(item.cgGroup, library);
    return asset ? resolvePrompt(tag.positive, tag.cgBaseWeights, item.visual.variant, asset) : tag.positive;
}

// The first saved image is the source even if the user drew the variants
// out of order. Save only its ID. Never attach image bytes to tags or recipes.
export async function generateArtwork(host, payload, recipe, assetId, settings, signal, cache) {
    const group = recipe.cgGroup;
    if (recipe.kind !== 'cg' || !recipe.nsfwActive || !group?.id) return host.generate(payload, signal);
    const { id, asset: source } = cgSource(group, host.library());
    const sourceId = id || assetId;
    recipe.cgSourceId = sourceId;
    if (sourceId !== assetId && !source) throw new Error('本组首图已移除，请先重新绘制首图。');
    const prompt = resolvePrompt(recipe.prompt, recipe.cgBaseWeights, recipe.variant, sourceId === assetId ? null : source);
    delete recipe.cgBaseWeights;
    delete recipe.cgSourcePrompt;
    if (prompt !== recipe.prompt) {
        recipe.prompt = prompt;
        payload = { ...payload, prompt: buildImageRequest(recipe, settings).prompt };
    }
    if (sourceId === assetId) {
        const image = await host.generate(payload, signal);
        if (cache) Object.assign(cache, { id: sourceId, image });
        return image;
    }
    let image;
    try {
        image = cache?.id === sourceId ? cache.image : await host.readCgReference(source.url, signal);
        signal?.throwIfAborted();
        if (!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(image)) throw new Error('Invalid PNG');
    } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error('无法读取本组首图「' + source.label + '」，请先同步或重绘首图。');
    }
    if (cache) Object.assign(cache, { id: sourceId, image });
    const img2img = { image: image.slice(image.indexOf(',') + 1), ...cgImg2ImgSettings(settings.cgImg2Img) };
    return host.generate({ ...payload, img2img }, signal);
}
