import { isViewerName, normalizeLabel } from './story.js';

// Each details block is a snapshot, not a list of dialogue speakers. Parse the
// two lists separately, then join by name so row order and dialogue do not matter.
const fieldName = /^(?:动作|姿态|位置|朝向|姿势|状态|神态|表情|衣着|服装|态|衣)$/u;
function parseRows(source) {
    const rows = new Map();
    let current;
    for (const raw of String(source || '').split(/\r?\n/)) {
        const line = raw.trim().replace(/^(?:[-*•]\s+|\d+[.)、]\s*)/, '')
            .replace(/\*\*/g, '').replace(/\s*[｜|]\s*/g, '|').replace(/\s*[:：]\s*/g, ':')
            .replace(/^\||\|$/g, '').trim();
        if (!line) continue;
        const match = /^([^:|]{1,160})[:|](.*)$/.exec(line);
        if (match && !fieldName.test(match[1])) {
            const label = match[1].replace(/^[【\[]|[】\]]$/g, '').trim();
            const actor = label.replace(/\s*[（(][^()（）]*[）)]\s*$/, '').trim();
            if (!actor) continue;
            const key = normalizeLabel(actor);
            current = { actor, label, value: match[2] };
            rows.set(key, current);
        } else {
            // A wrapped row, or a single unnamed character in a simple state block.
            if (!current) {
                current = { actor: '', label: '', value: '' };
                rows.set('', current);
            }
            current.value = [current.value, line].filter(Boolean).join('|');
        }
    }
    return rows;
}

function attachUnnamed(rows, other, fallback) {
    const row = rows.get('');
    if (!row) return;
    rows.delete('');
    const actor = other.size === 1 && !other.has('') ? other.values().next().value.actor : fallback;
    const key = normalizeLabel(actor);
    if (key && !rows.has(key)) rows.set(key, { ...row, actor });
}

export function spriteStates(segment, viewer = '') {
    const spatial = parseRows(segment?.spatialState);
    const appearance = parseRows(segment?.appearanceState);
    attachUnnamed(spatial, appearance, segment?.actor);
    attachUnnamed(appearance, spatial, segment?.actor);
    const states = new Map();
    for (const key of new Set([...spatial.keys(), ...appearance.keys()])) {
        const pose = spatial.get(key);
        const look = appearance.get(key);
        const actor = (pose || look).actor;
        if (isViewerName(actor, viewer)) continue;
        const action = pose?.value || '';
        const description = look?.value || '';
        if (!action && !description) continue;
        const expression = /(?:^|\|)(?:态|状态|神态|表情):([^|]*)/.exec(description)?.[1];
        const outfit = /(?:^|\|)(?:衣|衣着|服装):([^|]*)/.exec(description)?.[1];
        states.set(key, {
            actor, action, expression: expression ?? (outfit == null ? description : ''), outfit: outfit || '',
            stateKey: JSON.stringify([pose?.label, action, look?.label, description]),
        });
    }
    return states;
}

// Repeated prose, a new speaker or a model's suggestion cannot trigger a sprite.
// Carry the assignments for unnamed blocks forward until the state itself changes.
export function spriteChanges(segments, viewer) {
    const changes = new Map();
    let previous = segments[0]?.previousState;
    let last = spriteStates(previous, viewer);
    for (const segment of segments) {
        if (previous && previous.spatialState === segment.spatialState && previous.appearanceState === segment.appearanceState) continue;
        const next = spriteStates(segment, viewer);
        const changed = [];
        for (const [key, value] of next) {
            if (value.stateKey !== last.get(key)?.stateKey) changed.push(value);
        }
        if (changed.length) changes.set(segment.id, changed);
        previous = segment;
        last = next;
    }
    return changes;
}
