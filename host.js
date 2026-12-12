import { DEMO_ACTOR, KINDS } from './story.js';
import { normalizePreferences, readKey } from './preferences.js';
import { generateNovelDirect, isV5, novelBalance, sideCompletion, sideModels } from './providers.js';

const STORE = 'lantern-vn';
const PROMPT_KEY = 'lantern-vn-performance';
export const assetFile = name => new URL(`./assets/${name}`, import.meta.url).href;

const shop = (mes, cast = { 林汐: true }, cat = 'open') => ({ name: DEMO_ACTOR, mes, cast, cat });
const both = { 林汐: true, 墨点: true };
export const demoChat = Object.freeze([
    shop('[[weather:rain]]雨把招牌上的「夜航书店」晕成了四团金光。\n门还没推开，门后就有人替我说了声「欢迎光临」。'),
    shop('[[motion:nod]][[emote:sparkle]]<林汐>「你终于来了。今晚的最后一封信，是寄给你的。」</林汐>'),
    shop('[[emote:墨点/question]]一只系着红领结的黑猫跳上柜台，爪子按住了信封。', both),
    shop('[[motion:墨点/bounce]]<林汐>「这是墨点，我们的邮差。它只肯把信交给睡着的人。」</林汐>', both),
    shop('林汐绕到我背后，把一条暖和的毯子搭在我肩上。', { 林汐: false, 墨点: true }),
    shop('门铃响了一声。她出门去收雨棚，墨点也眯上了眼。', { 墨点: true }, 'nap'),
    shop('[[fx:sleep]]我闭上眼，听着雨落在帆布上的声音。', { 墨点: true }, 'nap'),
    shop('<ta_inner>奇怪，雨声怎么变成了火车的车轮声？</ta_inner>', { 墨点: true }, 'nap'),
    shop('[[fx:wake]][[weather:fireflies]]我睁开眼。窗外的街灯正在向后飞。', { 墨点: true }),
    shop('[[rhythm:1]]身后响起林汐压低的声音。\n<林汐>「坐稳了。我们要去七年前的今天。」</林汐>', { 林汐: false, 墨点: true }),
    shop('[[rhythm:2]][[motion:林汐/lean]]林汐走回灯下，指了指猫爪下的信。', both),
    shop('[[rhythm:3]]车轮越来越快，书架上的书一本接一本地翻开。', both),
    shop('[[fx:peak]]列车冲出隧道。窗外的星光一层层漫进车厢。', both),
    shop('[[weather:dust]][[fx:glow]][[cg:月下的信]]信封上那枚月亮形的火漆，分明是我小时候刻的。\n<ta_inner>寄信人那一栏，写着我自己的名字。</ta_inner>', both),
    shop('[[cg:月下的信]][[fx:heartbeat]]<林汐>「有些信要绕很远的路，才能送到自己手上。」</林汐>', both),
    shop('[[fx:focus]]铃铛轻轻一响。墨点衔着一张旧车票，钻进书架后面。', { 林汐: true, 墨点: false }),
    shop('[[emote:heart]]<林汐>「下一站就到了。要和我一起打开它吗？」</林汐>'
        + '<ta_choices><ta_plot>一起拆开这封信。</ta_plot><ta_bond>问林汐这七年去了哪里。</ta_bond>'
        + '<ta_fun>先问问墨点要收多少邮费。</ta_fun><ta_explore>看看那张旧车票的背面。</ta_explore></ta_choices>'),
]);

export function demoReply(text) {
    if (text.includes('邮费')) return shop('[[emote:墨点/music]]墨点探出头，用爪子在菜单上的小鱼干旁边按了两下。', both);
    if (text.includes('车票')) return shop('[[fx:glow]]车票背面有一行小字。\n「凭此票可携一位朋友回家。猫咪免票。」', both);
    if (text.includes('七年')) return shop('[[motion:lean]]<林汐>「我一直在这趟车上。每到一站，就去找找有没有你落下的东西。」</林汐>');
    return shop('[[cg:月下的信]][[fx:glow]]信上只有一句话。\n「要是有一天忘了回家的路，就去找那家雨夜里开门的书店。」');
}

export const demoAssets = Object.freeze([
    { id: 'demo-sprite', kind: 'sprite', actor: DEMO_ACTOR, label: '静候', url: assetFile('bookseller.webp') },
    { id: 'demo-cat', kind: 'sprite', actor: '墨点', label: '好奇', url: assetFile('ink.svg') },
    { id: 'demo-nap', kind: 'sprite', actor: '墨点', label: '打盹', url: assetFile('ink.svg') + '#nap' },
    { id: 'demo-bg', kind: 'background', label: '雨夜书店', url: assetFile('bookshop.webp') },
    { id: 'demo-cg', kind: 'cg', label: '月下的信', url: assetFile('letter.svg') },
]);

export function safeHostImage(path) {
    if (typeof path !== 'string') return '';
    try {
        const url = new URL(path, location.href);
        if (url.protocol === location.protocol && url.host === location.host &&
            /^\/user\/images\/.+\.(?:png|webp|jpe?g)$/i.test(url.pathname)) return url.pathname;
    } catch {
        // Invalid stored data can be ignored while the rest of the gallery remains usable.
    }
    return '';
}

export async function post(context, endpoint, body, signal, request = fetch) {
    const response = await request(endpoint, {
        method: 'POST', headers: context.getRequestHeaders(), body: JSON.stringify(body), signal,
    });
    if (!response.ok) {
        if (endpoint.includes('/novelai/')) {
            if (response.status === 404) {
                throw new Error('当前酒馆未提供 /api/novelai/generate-image 接口（HTTP 404）。请在「设置 → NovelAI」填写 NovelAI Key，插件将直连官方接口生成 V5/V4 图片。');
            }
            if ([401, 403].includes(response.status)) throw new Error('NovelAI 鉴权失败。请检查酒馆里已保存的 NovelAI 密钥及订阅权限。');
            if (response.status === 402) throw new Error('NovelAI 返回余额或订阅错误，请在账户页面检查 Anlas。');
            if (response.status === 429) throw new Error('NovelAI 请求过多。请稍等后手动重试。');
            const reason = await response.text();
            if (/missing.{0,25}(?:key|secret)|(?:key|secret).{0,25}(?:missing|not found|not set)|api key is required/i.test(reason)) {
                throw new Error('请先在「设置 → NovelAI」填写 NovelAI Key，或在酒馆内置「图像生成」扩展保存密钥。');
            }
            throw new Error(`NovelAI 生图失败（HTTP ${response.status}）。请检查酒馆的后端日志、密钥、订阅和模型设置。`);
        }
        throw new Error(`酒馆保存图片失败（HTTP ${response.status}）。`);
    }
    return response;
}

export async function generateImage(context, body, signal, request = fetch) {
    const response = await post(context, '/api/novelai/generate-image', body, signal, request);
    const result = (await response.text()).trim().replace(/^"|"$/g, '');
    if (!/^iVBORw0KGgo[A-Za-z0-9+/=\r\n]*$/.test(result)) throw new Error('酒馆没有返回可识别的 PNG 图片。');
    return `data:image/png;base64,${result.replace(/\s/g, '')}`;
}

export async function saveImage(context, dataUrl, signal, request = fetch) {
    const match = /^data:image\/(png|webp|jpeg);base64,([a-z0-9+/=]+)$/i.exec(dataUrl);
    if (!match) throw new Error('请选择 PNG、JPEG 或 WebP 图片。');
    const json = await post(context, '/api/images/upload', {
        image: match[2], format: match[1] === 'jpeg' ? 'jpg' : match[1],
        ch_name: 'LanternVN', filename: `lantern-${crypto.randomUUID()}`,
    }, signal, request);
    const url = safeHostImage((await json.json()).path);
    if (!url) throw new Error('酒馆返回了无效的图片保存路径。');
    return url;
}

export async function readImage(file) {
    if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('请选择 PNG、JPEG 或 WebP 图片。');
    if (file.size > 12 * 1024 * 1024) throw new Error('单张素材请控制在 12 MB 以内。');
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('无法读取这张图片。'));
        reader.readAsDataURL(file);
    });
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    return dataUrl;
}

function extractCardHints(context) {
    const hints = [];
    const summarize = card => {
        if (!card || typeof card.name !== 'string' || !card.name.trim()) return;
        const tags = Array.isArray(card.data?.tags) ? card.data.tags : Array.isArray(card.tags) ? card.tags : [];
        const description = typeof card.description === 'string' ? card.description
            : typeof card.data?.description === 'string' ? card.data.description : '';
        hints.push({
            name: card.name.trim().slice(0, 80),
            tags: tags.filter(t => typeof t === 'string').slice(0, 16),
            summary: description.trim().slice(0, 500),
        });
    };
    if (context?.groupId != null && Array.isArray(context.groups) && Array.isArray(context.characters)) {
        const group = context.groups.find(g => String(g?.id) === String(context.groupId));
        const members = Array.isArray(group?.members) ? group.members : [];
        for (const avatar of members.slice(0, 8)) {
            const card = context.characters.find(c => c?.avatar === avatar);
            if (card) summarize(card);
        }
    } else if (context?.characters && context.characterId != null) {
        summarize(context.characters[context.characterId]);
    }
    return hints;
}

export function createHost(getContext) {
    let promptInUse = '';
    const host = {
        getContext,
        get ready() { return Boolean(getContext()?.extensionSettings); },
        get busy() { return document.body?.dataset.generating === 'true'; },
        session() {
            const context = getContext();
            const id = context?.getCurrentChatId?.() ?? context?.chatId;
            if (id == null || id === '' || (context.groupId == null && (context.characterId == null || context.characterId === ''))) return null;
            const character = context.characters?.[context.characterId];
            const owner = context.groupId != null ? `group:${context.groupId}` : `card:${character?.avatar ?? context.characterId}`;
            return {
                key: JSON.stringify([owner, id]), title: String(id),
                actor: context.name2 || character?.name || '',
                viewer: typeof context.name1 === 'string' ? context.name1.trim() : '',
                cardHints: extractCardHints(context),
                chat: context.chat ?? [], room: context.chatMetadata?.[STORE] ?? {},
            };
        },
        library() {
            const stored = getContext()?.extensionSettings?.[STORE];
            return Array.isArray(stored?.assets) ? stored.assets
                .filter(asset => asset && Object.hasOwn(KINDS, asset.kind) && typeof asset.id === 'string' && safeHostImage(asset.url)) : [];
        },
        addAsset(asset) {
            const context = getContext();
            const library = host.library();
            context.extensionSettings[STORE] = { ...context.extensionSettings[STORE], assets: [asset, ...library] };
            context.saveSettingsDebounced();
        },
        setAssetVisual(id, visual) {
            const context = getContext();
            const stored = context?.extensionSettings?.[STORE];
            if (!stored?.assets?.some(asset => asset.id === id)) return false;
            context.extensionSettings[STORE] = {
                ...stored, assets: stored.assets.map(asset => asset.id === id
                    ? { ...asset, visual, actor: asset.kind === 'sprite' && visual?.actor ? visual.actor : asset.actor } : asset),
            };
            context.saveSettingsDebounced();
            return true;
        },
        updateAsset(id, patch) {
            const context = getContext();
            const stored = context?.extensionSettings?.[STORE];
            if (!stored?.assets?.some(asset => asset.id === id)) return false;
            context.extensionSettings[STORE] = {
                ...stored, assets: stored.assets.map(asset => asset.id === id ? { ...asset, ...patch } : asset),
            };
            context.saveSettingsDebounced();
            return true;
        },
        deleteAsset(id) {
            const context = getContext();
            const stored = context?.extensionSettings?.[STORE];
            if (!stored?.assets?.some(asset => asset.id === id)) return false;
            context.extensionSettings[STORE] = {
                ...stored, assets: stored.assets.filter(asset => asset.id !== id),
            };
            context.saveSettingsDebounced();
            return true;
        },
        async listWorldbooks() {
            const context = getContext();
            const names = new Set();
            try {
                const fromCtx = context?.getWorldInfoNames?.();
                if (Array.isArray(fromCtx)) fromCtx.forEach(n => { if (typeof n === 'string' && n.trim()) names.add(n.trim()); });
            } catch {}
            if (!names.size) {
                try {
                    const mod = await import(/* @vite-ignore */ '/scripts/world-info.js');
                    if (Array.isArray(mod?.world_names)) mod.world_names.forEach(n => { if (typeof n === 'string' && n.trim()) names.add(n.trim()); });
                } catch {}
            }
            if (!names.size && context?.getRequestHeaders) {
                try {
                    const res = await fetch('/api/worldinfo/list', { method: 'POST', headers: context.getRequestHeaders(), body: '{}' });
                    if (res.ok) {
                        const data = await res.json();
                        const list = Array.isArray(data) ? data : Array.isArray(data?.world_names) ? data.world_names : [];
                        list.forEach(n => { if (typeof n === 'string' && n.trim()) names.add(n.trim()); });
                    }
                } catch {}
            }
            return Array.from(names).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
        },
        async readWorldbooks(selectedNames = [], scanTexts = []) {
            if (!Array.isArray(selectedNames) || !selectedNames.length) return null;
            const context = getContext();
            let loader = typeof context?.loadWorldInfo === 'function' ? name => context.loadWorldInfo(name) : null;
            if (!loader) {
                try {
                    const mod = await import(/* @vite-ignore */ '/scripts/world-info.js');
                    if (typeof mod?.loadWorldInfo === 'function') loader = name => mod.loadWorldInfo(name);
                } catch {}
            }
            if (!loader && context?.getRequestHeaders) {
                loader = async name => {
                    const res = await fetch('/api/worldinfo/get', {
                        method: 'POST', headers: context.getRequestHeaders(), body: JSON.stringify({ name }),
                    });
                    return res.ok ? res.json() : null;
                };
            }
            if (!loader) return null;
            const corpus = scanTexts.filter(Boolean).join('\n').toLowerCase();
            const entries = [];
            let budget = 8000;
            for (const name of selectedNames.slice(0, 10)) {
                if (budget <= 0) break;
                let data;
                try { data = await loader(name); } catch { continue; }
                const rawEntries = data?.entries && typeof data.entries === 'object' ? Object.values(data.entries) : [];
                for (const entry of rawEntries) {
                    if (!entry || entry.disable) continue;
                    const rawContent = typeof entry.content === 'string' ? entry.content.trim() : '';
                    if (!rawContent) continue;
                    const keys = [
                        ...(Array.isArray(entry.key) ? entry.key : []),
                        ...(Array.isArray(entry.keysecondary) ? entry.keysecondary : []),
                    ].filter(k => typeof k === 'string' && k.trim()).map(k => k.trim().toLowerCase());
                    const matched = !corpus || entry.constant === true || !keys.length || keys.some(k => corpus.includes(k));
                    if (!matched) continue;
                    const rendered = (typeof context?.substituteParams === 'function' ? context.substituteParams(rawContent) : rawContent).trim();
                    if (!rendered) continue;
                    const clipped = rendered.slice(0, Math.min(1200, budget));
                    budget -= clipped.length;
                    entries.push({ world: name, title: typeof entry.comment === 'string' ? entry.comment.trim().slice(0, 80) : '', content: clipped });
                    if (budget <= 0) break;
                }
            }
            return entries.length ? { books: selectedNames.slice(0, 10), entries } : null;
        },
        preferences() {
            return normalizePreferences(getContext()?.extensionSettings?.[STORE]?.preferences);
        },
        setPreferences(preferences) {
            const context = getContext();
            if (!context?.extensionSettings) return;
            context.extensionSettings[STORE] = { ...context.extensionSettings[STORE], preferences };
            context.saveSettingsDebounced();
        },
        models(endpoint, key, signal) { return sideModels(getContext(), endpoint, key, signal); },
        complete(profile, system, data, signal, options) {
            return sideCompletion(getContext(), profile, system, data, signal, options);
        },
        async updateRoom(key, next) {
            const context = getContext();
            if (!context?.chatMetadata || host.session()?.key !== key) throw new Error('聊天已切换，请回到刚才的聊天再应用素材。');
            const previous = context.chatMetadata[STORE];
            context.chatMetadata[STORE] = next;
            try {
                if (context.saveMetadata) await context.saveMetadata();
                else await context.saveChat();
            } catch (error) {
                if (context.chatMetadata[STORE] === next) {
                    if (previous === undefined) delete context.chatMetadata[STORE];
                    else context.chatMetadata[STORE] = previous;
                }
                throw error;
            }
        },
        setPerformancePrompt(value) {
            if (value === promptInUse) return;
            getContext()?.setExtensionPrompt?.(PROMPT_KEY, value, 1, 0, false, 0);
            promptInUse = value;
        },
        async send(text) {
            const input = document.querySelector('#send_textarea');
            const button = document.querySelector('#send_but');
            if (!input || !button || button.disabled || host.busy) throw new Error('酒馆当前无法发送消息。');
            if (input.value.trim()) throw new Error('酒馆输入框里有未发送的草稿，请先处理它。');
            if (text.trimStart().startsWith('/')) throw new Error('剧场输入框用于发台词。斜杠命令请在酒馆输入框执行。');
            input.value = text;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            button.click();
            try {
                await new Promise((resolve, reject) => {
                    const deadline = performance.now() + 3500;
                    function check() {
                        if (!input.value.trim()) resolve();
                        else if (performance.now() > deadline) reject(new Error('酒馆没有接受消息，请检查模型连接。'));
                        else setTimeout(check, 60);
                    }
                    check();
                });
            } catch (error) {
                if (input.value === text) {
                    input.value = '';
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                }
                throw error;
            }
        },
        novelBalance(key, signal) { return novelBalance(getContext(), key, signal); },
        generate(body, signal) {
            const key = readKey('novelai');
            // Always route V5 via official NovelAI API; also route V4/V4.5/V3 directly when a NovelAI Key is configured
            // (avoids 404 on TauriTavern where /api/novelai/generate-image is not implemented).
            if (body.img2img && !key) throw new Error('CG 差分图生图需要在「设置 → NovelAI」填写本机 Key。');
            if (isV5(body.model) || key) return generateNovelDirect(getContext(), body, signal, fetch, key);
            return generateImage(getContext(), body, signal);
        },
        saveImage(data, signal) { return saveImage(getContext(), data, signal); },
        async readCgReference(path, signal) {
            const url = safeHostImage(path);
            if (!url) throw new Error('首图路径无效。');
            const response = await fetch(url, { signal, redirect: 'error', credentials: 'same-origin' });
            if (!response.ok) throw new Error('无法读取首图。');
            const file = await response.blob();
            // Some local asset servers omit the PNG content type.
            const image = await readImage(file.type === 'image/png' ? file : file.slice(0, file.size, 'image/png'));
            signal?.throwIfAborted();
            return image;
        },
        async hasImage(path, signal) {
            const url = safeHostImage(path);
            if (!url) return false;
            try { return (await fetch(url, { method: 'HEAD', signal })).ok; }
            catch (error) { if (signal?.aborted) throw error; return false; }
        },
    };
    return host;
}
