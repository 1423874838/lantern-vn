import { artworkFor, buildImageRequest, buildStory, isViewerName, KINDS, MODELS, SIZE } from './story.js';
import { createHost, demoAssets, demoChat, readImage } from './host.js';
import { bookAt, describeVisual, effectiveCues, makeTags, planReply, previousSpriteId, replySegments, reusableAsset, reuseCatalog, stageSprites, VISUAL_FIELDS, visualState } from './director.js';
import { filterText } from './preferences.js';
import { isV5 } from './providers.js';
import { showSettings } from './settings-ui.js';

const markup = `
<div class="lv-app">
    <header class="lv-top">
        <div class="lv-brand"><span class="lv-logo" aria-hidden="true">✦</span><div><strong>灯影剧场</strong><span class="lv-english">LANTERN VN</span></div></div>
        <div class="lv-heading"><strong data-ui="title"></strong><span data-ui="source"></span></div>
        <nav class="lv-tools" aria-label="剧场工具">
            <button type="button" data-action="history">回看</button>
            <button type="button" data-action="library">素材<span class="lv-tool-suffix">库</span></button>
            <button type="button" class="lv-studio-button" data-action="studio"><span aria-hidden="true">✦</span> 生图</button>
            <button type="button" data-action="settings" aria-label="设置"><span class="lv-settings-word">设置</span><span class="lv-settings-icon" aria-hidden="true">⚙</span></button>
            <button type="button" class="lv-close" data-action="exit" aria-label="返回酒馆" title="返回酒馆（Esc）">×</button>
        </nav>
    </header>
    <main class="lv-stage" aria-label="演出舞台">
        <img class="lv-background" data-ui="background" alt="" hidden>
        <div class="lv-light"></div>
        <div class="lv-cast" data-ui="cast" aria-hidden="true"></div>
        <img class="lv-cg" data-ui="cg" alt="" hidden>
        <div class="lv-vignette"></div>
        <div class="lv-scene"><span class="lv-live-dot"></span><span data-ui="scene"></span></div>
        <button type="button" data-action="hideCg" class="lv-hide-cg" hidden>隐藏 CG</button>
        <div class="lv-story-area">
            <section class="lv-dialogue" aria-label="当前台词">
                <span class="lv-speaker" data-ui="speaker"></span>
                <div class="lv-line" data-ui="line" aria-live="polite"></div>
                <button type="button" class="lv-arrow" data-action="next" title="下一句（Space）" aria-label="下一句">⌄</button>
            </section>
        </div>
    </main>
    <footer class="lv-footer">
        <nav class="lv-playback" aria-label="播放控制">
            <button type="button" data-action="prev" title="上一句（←）" aria-label="上一句">‹</button>
            <span class="lv-counter" data-ui="counter"></span>
            <button type="button" data-action="next" title="下一句（→）" aria-label="下一句">›</button>
            <button type="button" data-action="auto" aria-pressed="false" title="自动播放（A）">自动</button>
        </nav>
        <form class="lv-composer" data-ui="composer">
            <input data-ui="input" aria-label="发言" placeholder="输入你的下一句话…" maxlength="10000" autocomplete="off">
            <button type="submit" class="lv-primary">发送 <span aria-hidden="true">↗</span></button>
        </form>
        <button type="button" class="lv-mode" data-action="demo">演示</button>
    </footer>
    <div class="lv-status" data-ui="status" aria-live="polite" hidden></div>
    <div class="lv-scrim" data-action="drawerClose" data-ui="scrim" hidden></div>
    <section class="lv-drawer" data-ui="drawer" aria-label="剧场面板" hidden>
        <div class="lv-drawer-head"><h2 data-ui="drawerTitle"></h2><button type="button" class="lv-close" data-action="drawerClose" aria-label="关闭面板">×</button></div>
        <div class="lv-drawer-body" data-ui="historyPane" hidden></div>
        <div class="lv-drawer-body" data-ui="settingsPane" hidden></div>
        <div class="lv-drawer-body" data-ui="libraryPane" hidden>
            <div class="lv-filter" aria-label="素材分类">
                <button type="button" data-filter="all" aria-pressed="true">全部</button>
                <button type="button" data-filter="sprite" aria-pressed="false">立绘</button>
                <button type="button" data-filter="background" aria-pressed="false">背景</button>
                <button type="button" data-filter="cg" aria-pressed="false">CG</button>
            </div>
            <label class="lv-check"><input type="checkbox" data-ui="cue"> 本聊天启用模型演出标记</label>
            <button type="button" class="lv-inline" data-action="clearScene" data-ui="clearScene" hidden>清除此幕的手动素材</button>
            <div data-ui="reusePanel" hidden></div>
            <div class="lv-gallery" data-ui="gallery"></div>
        </div>
        <div class="lv-drawer-body" data-ui="studioPane" hidden>
            <form class="lv-studio-form" data-ui="studioForm">
                <label class="lv-field">素材类型<select name="kind"><option value="sprite">角色立绘差分</option><option value="background">场景背景</option><option value="cg" selected>剧情 CG</option></select></label>
                <label class="lv-field">素材名<input name="label" maxlength="64" required placeholder="例如 微笑、车站夜景"></label>
                <label class="lv-field" data-ui="actorField" hidden>角色名<input name="actor" maxlength="64" placeholder="与酒馆角色名一致"></label>
                <label class="lv-field" data-ui="appearanceField">角色外观标签<textarea name="appearance" rows="2" maxlength="1000" placeholder="发色、发型、眼睛、服装。制作差分时保留这些标签。"></textarea></label>
                <label class="lv-field">画面提示词<textarea name="prompt" rows="3" maxlength="1500" placeholder="用英文标签描述构图、场景、表情或动作"></textarea></label>
                <button type="button" data-action="suggest" class="lv-inline">判定本段并生成标签</button>
                <details class="lv-advanced"><summary>NovelAI 参数</summary>
                    <label class="lv-field">模型<select name="model"></select></label>
                    <label class="lv-field">负向提示词<textarea name="negative" rows="2" maxlength="1000"></textarea></label>
                    <label class="lv-field">种子<input name="seed" type="number" min="0" max="4294967295" step="1" placeholder="留空随机"></label>
                </details>
                <div class="lv-actions">
                    <button type="submit" class="lv-primary" data-ui="generate">用 NovelAI 生成</button>
                    <button type="button" data-action="import" data-ui="import">导入图片</button>
                    <button type="button" data-action="cancelImage" data-ui="cancelImage" hidden>取消</button>
                    <input type="file" data-ui="file" accept="image/png,image/jpeg,image/webp" hidden>
                </div>
                <p class="lv-help" data-ui="studioHelp"></p>
            </form>
            <div class="lv-result" data-ui="result" hidden>
                <img alt="待保存素材预览" data-ui="resultImage">
                <p data-ui="resultInfo"></p>
                <div class="lv-actions"><button type="button" class="lv-primary" data-action="save" data-ui="save">保存到素材库</button><button type="button" data-action="discard">关闭预览</button></div>
            </div>
        </div>
    </section>
</div>`;

const paneTitles = { history: '剧情回看', library: '素材库', studio: 'NovelAI 生图', settings: '设置' };

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

function button(label, callback) {
    const node = element('button', '', label);
    node.type = 'button';
    node.onclick = callback;
    return node;
}

function showImage(node, asset) {
    const url = asset?.url;
    if (!url) {
        node.hidden = true;
        node.removeAttribute('src');
    } else if (node.getAttribute('src') !== url) {
        node.src = url;
        node.hidden = false;
    }
}

class Theater {
    constructor(host) {
        this.host = host;
        this.dialog = element('dialog', 'lv-root');
        this.dialog.setAttribute('aria-label', '灯影剧场');
        this.dialog.dataset.ttMobileSurface = 'fullscreen-window';
        this.dialog.innerHTML = markup;
        document.body.append(this.dialog);
        this.ui = Object.fromEntries(Array.from(this.dialog.querySelectorAll('[data-ui]'), node => [node.dataset.ui, node]));
        this.demo = false;
        this.previewChat = [...demoChat];
        this.frames = [];
        this.cursor = 0;
        this.cache = [];
        this.settings = host.preferences();
        this.settingsTab = 'general';
        this.lastRegex = '';
        this.filter = 'all';
        this.pending = null;
        this.awaiting = null;
        this.drafts = new Map();
        this.spriteNodes = new Map();
        const form = this.ui.studioForm.elements;
        this.setStudioModel(this.settings.novel.model);
        this.dialog.addEventListener('click', event => this.click(event));
        this.dialog.addEventListener('keydown', event => this.key(event));
        this.dialog.addEventListener('cancel', event => {
            event.preventDefault();
            this.drawer ? this.openPane(null) : this.close();
        });
        this.ui.composer.addEventListener('submit', event => {
            event.preventDefault();
            void this.send();
        });
        this.ui.studioForm.addEventListener('submit', event => {
            event.preventDefault();
            void this.generate();
        });
        form.kind.addEventListener('change', () => { this.setStudioModel(); this.syncForm(); });
        this.ui.cue.addEventListener('change', () => void this.mutateRoom(room => { room.cues = this.ui.cue.checked; }));
        this.ui.file.addEventListener('change', () => void this.importFile(this.ui.file.files[0]));
        for (const node of [this.ui.background, this.ui.cg]) {
            node.addEventListener('error', () => { node.hidden = true; });
        }
    }

    show({ demo = false } = {}) {
        this.demo = demo || !this.host.session();
        if (!this.dialog.open) this.dialog.showModal();
        this.refresh(true);
        clearInterval(this.poll);
        this.poll = setInterval(() => this.refresh(), 700);
        this.dialog.querySelector('[data-action="exit"]').focus();
    }

    close() {
        const standalone = !this.host.ready;
        this.setAuto(false);
        this.openPane(null);
        this.host.setPerformancePrompt('');
        clearInterval(this.poll);
        this.directionRequest?.abort();
        if (standalone) this.announce('此页面是独立演示。接入酒馆后可返回原聊天。');
        else this.dialog.close();
    }

    session() {
        if (!this.demo) return this.host.session();
        return {
            key: 'demo', title: '雨夜来信', chat: this.previewChat, actor: '林汐', viewer: '你',
            room: { sprite: 'demo-sprite', background: 'demo-bg' },
        };
    }

    library() { return this.demo ? demoAssets : this.host.library(); }
    frame() { return this.frames[this.cursor]; }

    savePreferences(settings) {
        this.settings = settings;
        this.host.setPreferences(settings);
        this.setStudioModel();
        this.refresh(true);
    }

    refresh(force = false, filtered = null) {
        if (!this.dialog.open) return;
        const session = this.session();
        const chat = session?.chat ?? [];
        const key = session?.key ?? '';
        const viewer = session?.viewer ?? '';
        const changed = this.keyId !== key;
        const messages = chat.map(item => [item?.mes, item?.name, item?.is_user, item?.is_system, item?.send_date]);
        const regexKey = JSON.stringify(this.settings.regex);
        const same = (left, right) => left.length === right.length && !left.some((row, i) => row.some((value, j) => value !== right[i]?.[j]));
        const edited = changed || viewer !== this.lastViewer || !same(messages, this.cache) || regexKey !== this.lastRegex;
        if (changed) this.directionRequest?.abort();
        if (edited && this.settings.regex.some(rule => rule.enabled) && !filtered) {
            if (this.filtering) return;
            this.filtering = true;
            filterText(chat.map(item => item?.is_system ? '' : item?.mes ?? ''), this.settings.regex)
                .then(values => ({ values }), error => ({ error }))
                .then(result => {
                    this.filtering = false;
                    const live = this.session();
                    const current = (live?.chat ?? []).map(item => [item?.mes, item?.name, item?.is_user, item?.is_system, item?.send_date]);
                    if ((live?.key ?? '') === key && JSON.stringify(this.settings.regex) === regexKey && same(messages, current)) this.refresh(force, result);
                });
            return;
        }
        if (edited || force) {
            const previous = this.frame()?.id;
            const latestMessage = this.frames.at(-1)?.message ?? -1;
            const atEnd = this.cursor >= this.frames.length - 1;
            const hadFrames = this.frames.length > 0;
            if (edited) {
                this.filteredChat = filtered?.values
                    ? chat.map((item, i) => item && ({ ...item, mes: filtered.values[i] }))
                    : chat;
                this.regexError = filtered?.error;
                this.lastRegex = regexKey;
                if (this.regexError) this.announce(this.regexError.message);
            }
            this.frames = buildStory(this.filteredChat ?? chat, this.library().filter(asset => asset.kind === 'sprite').map(asset => asset.actor), viewer);
            this.cache = messages;
            this.lastViewer = viewer;
            if (changed) {
                const saved = this.drafts.get(key) ?? '';
                if (this.keyId) this.drafts.set(this.keyId, this.ui.input.value);
                this.ui.input.value = saved;
                this.awaiting = null;
                this.hiddenCg = null;
                this.keyId = key;
                this.lastDirected = this.frames.filter(frame => frame.sourceRole === 'actor').at(-1)?.message;
                let position;
                try { position = localStorage.getItem(`lantern-vn:${key}`); } catch {}
                const remembered = this.frames.findIndex(frame => frame.id === position);
                const firstOfLatest = this.frames.findIndex(frame => frame.message === this.frames.at(-1)?.message);
                this.cursor = remembered >= 0 ? remembered : key === 'demo' ? 0 : Math.max(0, firstOfLatest);
            } else {
                const current = this.frames.findIndex(frame => frame.id === previous);
                this.cursor = current >= 0 ? current : Math.min(this.cursor, Math.max(0, this.frames.length - 1));
                if (this.awaiting) {
                    const next = this.frames.findIndex(frame => frame.message >= this.awaiting.from && frame.sourceRole === 'actor');
                    if (next >= 0) {
                        this.cursor = next;
                        this.awaiting = null;
                        this.announce('');
                    } else if (Date.now() > this.awaiting.deadline) {
                        this.awaiting = null;
                        this.announce('酒馆暂未返回回复。请检查连接，或返回酒馆查看当前状态。');
                    }
                } else if (atEnd && hadFrames) {
                    const next = this.frames.findIndex(frame => frame.message > latestMessage);
                    if (next >= 0) this.cursor = next;
                }
            }
            this.paint();
            if (this.drawer === 'history') this.renderHistory(this.historyPage);
            if (changed && this.drawer === 'library') this.renderLibrary();
        } else {
            if (this.awaiting && Date.now() > this.awaiting.deadline) {
                this.awaiting = null;
                this.announce('酒馆暂未返回回复。请检查连接，或返回酒馆查看当前状态。');
            }
            this.ui.composer.querySelector('button').disabled = this.host.busy || this.sending || !key;
        }
        this.observeReply();
    }

    observeReply() {
        if (this.demo || this.host.busy || this.directionRequest || this.sending || this.regexError) return;
        const newest = this.frames.findLast(frame => frame.sourceRole === 'actor');
        if (!newest || this.lastDirected != null && this.lastDirected >= newest.message) return;
        if (!this.settings.auto) { this.lastDirected = newest.message; return; }
        const next = this.frames.find(frame => frame.sourceRole === 'actor' && (this.lastDirected == null || frame.message > this.lastDirected));
        this.lastDirected = next.message;
        void this.directReply({ floor: next.message });
    }

    activeProfile() {
        const profile = this.settings.profiles.find(item => item.id === this.settings.activeProfile);
        if (!profile) throw new Error('请先在「设置 → 副 API」保存并选用配置。');
        return profile;
    }

    async directReply({ floor = this.frame()?.message, manual = false } = {}) {
        if (this.demo || this.directionRequest || this.imageRequest || this.host.busy) {
            if (manual) this.announce('请打开正在游玩的酒馆聊天，并等待当前任务结束。');
            return;
        }
        const session = this.session();
        if (!session || this.filtering || this.regexError) { this.announce('请先完成正文正则清理。'); return; }
        const segments = replySegments(this.frames, floor);
        if (!segments.length) { this.announce('请选中一条角色回复。'); return; }
        const origin = segments[0].id;
        const jobKey = origin.replace(/:\d+$/, '');
        const viewer = session.viewer || '';
        const settings = structuredClone(this.settings);
        let profile;
        try { profile = this.activeProfile(); }
        catch (error) { this.announce(error.message); return; }
        const controller = new AbortController();
        const { signal } = controller;
        this.directionRequest = controller;
        const complete = (...args) => this.host.complete(profile, ...args);
        const commit = async job => {
            signal.throwIfAborted();
            if (this.session()?.key !== session.key) throw new Error('聊天已切换，已结束本次编排。');
            const saved = await this.mutateRoom(room => {
                room.direction ||= {};
                room.direction[jobKey] = structuredClone(job);
            });
            if (!saved) throw new Error('编排进度未写入。可以重新打开当前回复重试。');
        };
        let job = structuredClone(session.room.direction?.[jobKey]);
        try {
            if (!job) {
                this.announce(`正在判定 ${segments.length} 段正文的演出变化…`);
                const previous = visualState(this.frames, origin, session.room.direction);
                const memory = bookAt(floor, settings.useBook);
                const reusable = reuseCatalog(this.host.library(), session.room.direction);
                const plan = await planReply(complete, segments, previous, memory, settings.kinds, signal, { guide: settings.directorGuide, reusable, viewer });
                job = { plan: plan.map(item => ({ ...item, assetId: crypto.randomUUID() })), done: {}, reused: [], tags: {}, complete: plan.length === 0 };
                await commit(job);
                if (!plan.length) { this.announce('本回复没有需要更新的立绘、场景或 CG。'); return; }
            } else if (job.complete) {
                if (manual) this.announce('本回复已编排完成。');
                return;
            }
            const memory = bookAt(floor, settings.useBook);
            for (const [i, item] of job.plan.entries()) {
                signal.throwIfAborted();
                if (job.done[item.id]) continue;
                if (item.kind === 'sprite' && isViewerName(item.visual.actor, viewer)) {
                    job.skipped ||= [];
                    if (!job.skipped.includes(item.id)) job.skipped.push(item.id);
                    continue;
                }
                const library = this.host.library();
                const cached = reusableAsset(item, reuseCatalog(library, this.session()?.room.direction));
                const candidate = library.find(asset => asset.id === cached);
                let assetId = library.find(asset => asset.id === item.assetId)?.id;
                if (!assetId && candidate && await this.host.hasImage(candidate.url, signal)) {
                    assetId = candidate.id;
                    (job.reused ||= []).push(item.id);
                }
                if (!assetId) {
                    const segment = segments.find(value => value.id === item.frame);
                    if (!segment) throw new Error('正文分段已变化，请保持原来的正则设置后重试。');
                    const kind = item.kind;
                    this.announce(`正在生成${KINDS[kind]}（${i + 1}/${job.plan.length}）…`);
                    const priorId = kind === 'sprite' ? previousSpriteId(this.frames, item, this.session()?.room ?? {}) : null;
                    const prior = this.host.library().find(asset => asset.id === priorId)?.recipe;
                    if (!job.tags[item.id]) {
                        const priorSprite = prior ? { appearance: prior.appearance?.slice(0, 1000), tags: prior.prompt?.slice(0, 1500) } : null;
                        const tags = await makeTags(complete, settings.templates[kind], item, segment, memory, signal, priorSprite, settings.tagGuide, viewer);
                        job.tags[item.id] = { ...tags, seed: prior?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0] };
                        await commit(job);
                    }
                    const tags = job.tags[item.id];
                    const label = (item.visual.moment || item.visual.location || [item.visual.actor, item.visual.expression || item.visual.action || item.visual.outfit].join(' · ')).slice(0, 64);
                    const model = kind === 'sprite' ? settings.novel.spriteModel : settings.novel.model;
                    const recipe = { kind, label, actor: item.visual.actor || '', prompt: tags.positive, negative: tags.negative, seed: tags.seed, model };
                    const payload = buildImageRequest(recipe, settings.novel);
                    const image = await this.host.generate(payload, signal);
                    signal.throwIfAborted();
                    const url = await this.host.saveImage(image, signal);
                    signal.throwIfAborted();
                    this.host.addAsset({ id: item.assetId, kind, label, actor: recipe.actor, url, recipe,
                        visual: describeVisual(kind, item.visual) });
                    assetId = item.assetId;
                }
                job.done[item.id] = assetId;
                await commit(job);
            }
            job.complete = true;
            await commit(job);
            const reused = job.reused?.length || 0;
            const applied = Object.keys(job.done).length;
            this.announce(reused ? `已应用 ${applied} 项演出素材，其中 ${reused} 项复用已有图片。`
                : applied ? `已应用 ${applied} 项演出素材。` : '本回复没有需要更新的立绘、场景或 CG。');
        } catch (error) {
            this.announce(signal.aborted ? '已取消编排，已保存的素材可继续使用。' : error.message || '编排失败。');
        } finally {
            this.directionRequest = null;
            this.paint();
        }
    }

    paint() {
        const frame = this.frame();
        const session = this.session();
        const assets = this.library();
        const room = session?.room ?? {};
        const directed = effectiveCues(this.frames, this.cursor, room.direction);
        const art = artworkFor(frame, room, assets, directed);
        if (this.hiddenCg === frame?.id) art.cg = null;
        const shown = art.cg || art.background;
        showImage(this.ui.background, art.background);
        this.ui.cast.hidden = !!art.cg;
        this.paintSprites(stageSprites(this.frames, this.cursor, room, assets, directed, session?.viewer));
        showImage(this.ui.cg, art.cg);
        this.ui.scene.textContent = shown?.label || '舞台';
        this.dialog.querySelector('[data-action="hideCg"]').hidden = !art.cg;
        this.ui.title.textContent = session?.title || '未打开聊天';
        this.ui.title.title = this.ui.title.textContent;
        this.ui.source.textContent = this.demo ? '示例剧本' : session?.actor || '当前酒馆聊天';
        this.ui.speaker.textContent = frame?.speaker || '';
        this.ui.speaker.hidden = !frame?.speaker;
        this.ui.line.textContent = frame?.text || (session ? '此处还没有可播放的台词。' : '请回到酒馆选择一个角色或群聊。');
        this.ui.line.dataset.role = frame?.role || 'narration';
        this.ui.line.scrollTop = 0;
        this.ui.counter.textContent = `${frame ? this.cursor + 1 : 0} / ${this.frames.length}`;
        for (const next of this.dialog.querySelectorAll('[data-action="next"]')) next.disabled = this.cursor >= this.frames.length - 1;
        this.dialog.querySelector('[data-action="prev"]').disabled = this.cursor <= 0;
        this.dialog.querySelector('[data-action="demo"]').textContent = this.demo ? '当前聊天' : '演示';
        this.dialog.querySelector('[data-action="demo"]').hidden = !this.host.ready;
        this.ui.input.disabled = !session?.key;
        this.ui.composer.querySelector('button').disabled = this.host.busy || this.sending || !session?.key;
        const labelText = value => String(value || '').replace(/[\r\n\[\]]/g, ' ').slice(0, 64);
        const labels = assets.slice(0, 30).map(asset => `${asset.kind === 'background' ? 'bg' : asset.kind}: ${asset.actor ? labelText(asset.actor) + '/' : ''}${labelText(asset.label)}`);
        this.host.setPerformancePrompt(!this.demo && session?.room.cues && labels.length
            ? `你正在为视觉小说编写剧情。仅在画面需要切换时，把标记放在相应句子之前：[[sprite:角色名/素材名]]、[[bg:素材名]]、[[cg:素材名]]。素材名请从下列已有素材中选，标签可省略。仍正常输出剧情正文，不要解释标记。\n${labels.join('\n')}` : '');
        if (this.auto) this.queueAuto();
    }

    paintSprites(views) {
        for (const [actor, img] of this.spriteNodes) {
            if (!views.some(view => view.actor === actor)) {
                img.remove();
                this.spriteNodes.delete(actor);
            }
        }
        const slots = views.length === 3 ? [27, 50, 73] : views.length === 2 ? [34, 66] : [50];
        this.ui.cast.dataset.count = String(views.length);
        for (const [i, view] of views.entries()) {
            let img = this.spriteNodes.get(view.actor);
            if (!img) {
                img = element('img', 'lv-sprite');
                img.alt = '';
                img.dataset.ui = 'sprite';
                img.dataset.actor = view.actor;
                img.addEventListener('error', () => { img.hidden = true; });
                this.spriteNodes.set(view.actor, img);
                this.ui.cast.append(img);
            }
            img.dataset.speaking = String(view.speaking);
            img.style.setProperty('--lv-sprite-x', `${slots[i]}%`);
            showImage(img, view.asset);
        }
    }

    jump(index) {
        this.cursor = Math.max(0, Math.min(index, this.frames.length - 1));
        this.hiddenCg = null;
        try { if (this.frame()) localStorage.setItem(`lantern-vn:${this.keyId}`, this.frame().id); } catch {}
        this.paint();
    }

    setAuto(value) {
        this.auto = value;
        this.dialog.querySelector('[data-action="auto"]').setAttribute('aria-pressed', String(value));
        this.queueAuto();
    }

    queueAuto() {
        clearTimeout(this.autoTimer);
        if (!this.auto || this.drawer || !this.frame()) return;
        if (this.cursor >= this.frames.length - 1) {
            this.setAuto(false);
            return;
        }
        this.autoTimer = setTimeout(() => this.jump(this.cursor + 1), Math.min(16000, this.settings.autoplayMs + 68 * this.frame().text.length));
    }

    announce(message) {
        this.ui.status.hidden = !message;
        this.ui.status.textContent = message;
        clearTimeout(this.notice);
        if (message) this.notice = setTimeout(() => { this.ui.status.hidden = true; }, 7200);
    }

    key(event) {
        if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.target.closest('input, textarea, select, button, summary, [contenteditable]') && event.key === ' ') return;
        if (this.drawer || event.target.closest('input, textarea, select, [contenteditable]')) return;
        if (event.key === ' ' || event.key === 'ArrowRight') {
            event.preventDefault();
            this.jump(this.cursor + 1);
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            this.jump(this.cursor - 1);
        } else if (event.key.toLowerCase() === 'a') this.setAuto(!this.auto);
    }

    click(event) {
        const control = event.target.closest('[data-action], [data-filter]');
        const action = control?.dataset.action;
        if (control?.dataset.filter) {
            this.filter = control.dataset.filter;
            this.renderLibrary();
        } else if (Object.hasOwn(paneTitles, action)) {
            control === this.drawerReturn && this.drawer === action ? this.openPane(null) : this.openPane(action, control);
        } else if (action === 'exit') this.close();
        else if (action === 'drawerClose') this.openPane(null);
        else if (action === 'next') this.jump(this.cursor + 1);
        else if (action === 'prev') this.jump(this.cursor - 1);
        else if (action === 'auto') this.setAuto(!this.auto);
        else if (action === 'hideCg') { this.hiddenCg = this.frame()?.id; this.paint(); }
        else if (action === 'clearScene') {
            const id = this.frame()?.id;
            void this.mutateRoom(room => { if (room.scenes && id) delete room.scenes[id]; });
        }
        else if (action === 'demo') { this.demo = !this.demo; this.announce(''); this.refresh(true); this.syncForm(); }
        else if (action === 'suggest') void this.suggest();
        else if (action === 'import' && this.ui.studioForm.reportValidity()) this.ui.file.click();
        else if (action === 'cancelImage') this.imageRequest?.abort();
        else if (action === 'save') void this.savePending();
        else if (action === 'discard' && !this.saving) { this.pending = null; this.renderPending(); }
    }

    async send() {
        const text = this.ui.input.value.trim();
        const session = this.session();
        if (!text || !session || this.sending) return;
        if (this.demo) {
            this.ui.input.value = '';
            const start = this.previewChat.length;
            this.previewChat.push({ name: '你', is_user: true, mes: text }, { name: '林汐', mes: '<林汐>「好。那就从写下这封信的那天说起吧。」</林汐>' });
            this.refresh(true);
            this.jump(this.frames.findIndex(frame => frame.message === start));
            return;
        }
        this.sending = true;
        this.paint();
        try {
            this.awaiting = { from: session.chat.length, deadline: Date.now() + 180000 };
            await this.host.send(text);
            if (this.keyId === session.key && this.ui.input.value.trim() === text) this.ui.input.value = '';
            if (this.awaiting) this.announce('已交给酒馆，等待下一幕…');
            this.refresh(true);
        } catch (error) {
            this.awaiting = null;
            this.announce(error.message);
        } finally {
            this.sending = false;
            this.paint();
        }
    }

    openPane(name, control) {
        const previous = this.drawer;
        if (control) this.drawerReturn = control;
        this.drawer = name;
        this.ui.drawer.hidden = !name;
        this.ui.scrim.hidden = !name;
        for (const region of this.dialog.querySelectorAll('.lv-top, .lv-stage, .lv-footer')) region.inert = !!name;
        for (const pane of Object.keys(paneTitles)) {
            this.ui[`${pane}Pane`].hidden = name !== pane;
            this.dialog.querySelector(`[data-action="${pane}"]`).classList.toggle('lv-active', name === pane);
        }
        if (name) {
            this.ui.drawerTitle.textContent = paneTitles[name];
            if (name === 'history') this.renderHistory();
            if (name === 'library') this.renderLibrary();
            if (name === 'studio') this.syncForm();
            if (name === 'settings') showSettings(this.ui.settingsPane, this, this.settingsTab);
            if (previous !== name) this.ui.drawer.querySelector('[data-action="drawerClose"]').focus();
        } else if (previous) this.drawerReturn?.focus();
        this.queueAuto();
    }

    renderHistory(page = Math.floor(this.cursor / 100)) {
        const list = this.ui.historyPane;
        const maxPage = Math.max(0, Math.ceil(this.frames.length / 100) - 1);
        this.historyPage = Math.max(0, Math.min(page, maxPage));
        const start = this.historyPage * 100;
        const entries = this.frames.slice(start, start + 100);
        if (!entries.length) {
            list.replaceChildren(element('p', 'lv-empty', '当前聊天还没有台词。'));
            return;
        }
        const pager = element('div', 'lv-history-pager');
        if (maxPage) {
            const older = button('较早', () => this.renderHistory(this.historyPage - 1));
            const later = button('较新', () => this.renderHistory(this.historyPage + 1));
            older.disabled = this.historyPage === 0;
            later.disabled = this.historyPage === maxPage;
            pager.append(older, element('span', '', `${this.historyPage + 1} / ${maxPage + 1}`), later);
        }
        const rows = entries.map((frame, i) => {
            const index = start + i;
            const row = button('', () => { this.jump(index); this.openPane(null); });
            row.className = 'lv-history-row';
            row.toggleAttribute('aria-current', index === this.cursor);
            row.append(element('strong', '', frame.speaker || (frame.role === 'inner' ? '内心话' : '旁白')), element('span', '', frame.text));
            return row;
        });
        list.replaceChildren(...(maxPage ? [pager, ...rows] : rows));
        list.scrollTop = 0;
        list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    }

    renderLibrary() {
        this.ui.cue.disabled = this.demo || !this.session();
        this.ui.cue.checked = !!this.session()?.room.cues;
        this.ui.clearScene.hidden = this.demo || !this.session()?.room.scenes?.[this.frame()?.id];
        for (const control of this.ui.libraryPane.querySelectorAll('[data-filter]')) {
            control.setAttribute('aria-pressed', String(control.dataset.filter === this.filter));
        }
        const all = this.library();
        const library = all.filter(asset => this.filter === 'all' || asset.kind === this.filter);
        this.renderReuseEditor(all.find(asset => asset.id === this.reuseAssetId));
        if (!library.length) {
            const empty = element('div', 'lv-empty', '这个分类还没有素材。');
            empty.append(button('前往生图或导入', () => this.openPane('studio')));
            this.ui.gallery.replaceChildren(empty);
            return;
        }
        this.ui.gallery.replaceChildren(...library.map(asset => {
            const tile = element('article', 'lv-card');
            const art = element('img', `lv-thumb lv-thumb-${asset.kind}`);
            art.loading = 'lazy';
            art.alt = '';
            art.src = asset.url;
            const detail = element('div', 'lv-card-info');
            detail.append(element('strong', '', asset.label), element('span', '', [KINDS[asset.kind], asset.actor].filter(Boolean).join(' · ')));
            const bar = element('div', 'lv-card-actions');
            const here = button('用于本幕', () => void this.applyAsset(asset, false));
            here.disabled = this.demo || !this.session() || !this.frame();
            bar.append(here);
            if (asset.kind !== 'cg') {
                const entire = button('设为默认', () => void this.applyAsset(asset, true));
                entire.disabled = this.demo || !this.session();
                bar.append(entire);
                if (!this.demo) bar.append(button('匹配描述', () => {
                    this.reuseAssetId = asset.id;
                    this.renderLibrary();
                    this.ui.reusePanel.querySelector('input')?.focus();
                }));
            }
            if (asset.recipe) bar.append(button('复用参数', () => this.reuse(asset)));
            tile.append(art, detail, bar);
            return tile;
        }));
    }

    renderReuseEditor(asset) {
        const panel = this.ui.reusePanel;
        panel.hidden = !asset || !VISUAL_FIELDS[asset.kind];
        if (panel.hidden) { panel.replaceChildren(); return; }
        const visual = reuseCatalog([asset], this.session()?.room.direction)[0]?.visual || {};
        const form = element('form', 'lv-reuse-form');
        form.append(element('strong', '', `匹配描述 · ${asset.label}`));
        const fields = Object.entries(VISUAL_FIELDS[asset.kind]).map(([key, label]) => {
            const field = element('label', 'lv-field', label);
            const input = element('input');
            input.name = key;
            input.maxLength = key === 'appearance' || key === 'layout' ? 400 : 200;
            input.value = visual[key] ?? (key === 'actor' ? asset.actor : key === 'location' ? asset.label : '');
            field.append(input);
            form.append(field);
            return input;
        });
        const actions = element('div', 'lv-actions');
        const submit = element('button', 'lv-primary', '保存描述');
        submit.type = 'submit';
        const dismiss = () => { this.reuseAssetId = null; this.renderLibrary(); };
        const done = value => {
            if (!this.host.setAssetVisual(asset.id, value)) return this.announce('找不到这张素材。');
            dismiss();
            this.announce(value ? '已保存匹配描述。' : '已清除匹配描述。');
        };
        actions.append(submit, button('清除描述', () => done(null)), button('关闭', dismiss));
        form.append(actions);
        form.onsubmit = event => {
            event.preventDefault();
            const input = Object.fromEntries(fields.map(field => [field.name, field.value]));
            const next = describeVisual(asset.kind, input);
            if (next) done(next);
            else this.announce('背景填写场景名；立绘填写角色名和至少一项可见特征。');
        };
        panel.replaceChildren(form);
    }

    async mutateRoom(change) {
        if (this.changeInProgress || this.demo || !this.session()) return false;
        this.changeInProgress = true;
        const session = this.session();
        try {
            const room = structuredClone(session.room);
            change(room);
            await this.host.updateRoom(session.key, room);
            this.paint();
            return true;
        } catch (error) {
            this.announce(error.message || '场景保存失败。');
            return false;
        } finally {
            this.changeInProgress = false;
            if (this.drawer === 'library') this.renderLibrary();
        }
    }

    async applyAsset(asset, asDefault) {
        const frame = this.frame();
        const applied = await this.mutateRoom(room => {
            if (asDefault && asset.kind === 'sprite' && asset.actor) {
                room.cast = (room.cast || []).filter(item => item.actor !== asset.actor);
                room.cast.push({ actor: asset.actor, id: asset.id });
            } else if (asDefault) room[asset.kind] = asset.id;
            else if (frame) {
                room.scenes ||= {};
                room.scenes[frame.id] ||= {};
                room.scenes[frame.id][asset.kind] = asset.id;
                this.hiddenCg = null;
            }
        });
        if (applied && !asDefault) this.openPane(null);
    }

    values() {
        const values = Object.fromEntries(new FormData(this.ui.studioForm));
        for (const name of ['label', 'actor', 'prompt', 'appearance', 'negative']) values[name] = values[name].trim();
        return values;
    }

    setStudioModel(preferred) {
        const form = this.ui.studioForm.elements;
        const sprite = form.kind.value === 'sprite';
        const supported = Object.entries(MODELS).filter(([id]) => !sprite || isV5(id));
        form.model.replaceChildren(...supported.map(([id, name]) => new Option(name, id)));
        form.model.value = supported.some(([id]) => id === preferred) ? preferred
            : sprite ? this.settings.novel.spriteModel : this.settings.novel.model;
    }

    syncForm() {
        const form = this.ui.studioForm.elements;
        const kind = form.kind.value;
        const sprite = kind === 'sprite';
        this.ui.actorField.hidden = !sprite;
        this.ui.appearanceField.hidden = kind === 'background';
        if (sprite && !form.actor.value) form.actor.value = this.frame()?.actor || '';
        const canWrite = !this.demo && this.host.ready;
        const working = !!this.imageRequest || this.saving || this.suggesting;
        this.ui.generate.disabled = !canWrite || working;
        this.ui.import.disabled = !canWrite || working;
        this.ui.studioPane.querySelector('[data-action="suggest"]').disabled = !canWrite || working || !this.frame();
        this.ui.cancelImage.hidden = !this.imageRequest;
        if (!canWrite) this.ui.studioHelp.textContent = '演示素材已内置。进入酒馆聊天后可导入图片或使用 NovelAI 生图。';
        else this.ui.studioHelp.textContent = `${(this.settings.novel.sizes[kind] || SIZE[kind]).join(' × ')} · ${sprite ? 'V5 原生透明底。' : '单张生成。'}生成可能消耗 Anlas。`;
        this.renderPending();
    }

    reuse(asset) {
        const form = this.ui.studioForm.elements;
        const values = asset.recipe;
        for (const name of ['kind', 'actor', 'appearance', 'prompt', 'negative', 'model', 'seed']) {
            if (values[name] != null) form[name].value = values[name];
        }
        this.setStudioModel(values.model);
        form.label.value = '';
        this.openPane('studio');
        form.label.focus();
    }

    async suggest() {
        const frame = this.frame();
        if (!frame || this.demo || this.suggesting || this.imageRequest) return;
        this.suggesting = true;
        this.syncForm();
        const form = this.ui.studioForm.elements;
        const original = form.prompt.value;
        const key = this.keyId;
        const kind = form.kind.value;
        try {
            if (this.regexError || this.filtering) throw new Error('请先完成正文正则清理。');
            const segments = replySegments(this.frames, frame.message);
            const segment = segments.find(item => item.frames.includes(frame.id));
            if (!segment) throw new Error('请定位到角色回复中的一段正文。');
            const profile = this.activeProfile();
            const viewer = this.session()?.viewer || '';
            const complete = (...args) => this.host.complete(profile, ...args);
            const memory = bookAt(frame.message, this.settings.useBook);
            const previous = visualState(this.frames, segment.id, this.session()?.room.direction);
            const reusable = reuseCatalog(this.library(), this.session()?.room.direction);
            const plan = await planReply(complete, [segment], previous, memory, { [kind]: true }, undefined,
                { guide: this.settings.directorGuide, reusable, viewer });
            if (!plan.length) { this.announce('这一段没有需要生成的同类画面。'); return; }
            const reused = this.library().find(asset => asset.id === reusableAsset(plan[0], reusable));
            if (reused && this.keyId === key && this.frame()?.id === frame.id && await this.host.hasImage(reused.url)) {
                if (this.keyId === key && this.frame()?.id === frame.id) {
                    await this.applyAsset(reused, false);
                    this.announce(`已复用素材「${reused.label}」。`);
                }
                return;
            }
            const tags = await makeTags(complete, this.settings.templates[kind], plan[0], segment, memory, undefined, null, this.settings.tagGuide, viewer);
            if (this.keyId === key && form.kind.value === kind && form.prompt.value === original) {
                form.prompt.value = tags.positive;
                form.negative.value = tags.negative;
            }
        } catch (error) {
            this.announce(error.message);
        } finally {
            this.suggesting = false;
            this.syncForm();
        }
    }

    async generate() {
        if (this.demo || !this.host.ready || this.imageRequest || this.saving || this.suggesting) return;
        const values = this.values();
        if (!values.label) { this.announce('请填写素材名。'); return; }
        if (values.kind === 'sprite' && isViewerName(values.actor, this.session()?.viewer)) {
            this.announce('当前玩家采用第一人称视角，无需生成玩家立绘。');
            return;
        }
        let payload;
        try { payload = buildImageRequest(values, this.settings.novel); }
        catch (error) { this.announce(error.message); return; }
        const controller = new AbortController();
        this.imageRequest = controller;
        this.syncForm();
        this.announce('正在请求 NovelAI 生成图片…');
        try {
            const dataUrl = await this.host.generate(payload, controller.signal);
            controller.signal.throwIfAborted();
            const recipe = { ...values, seed: payload.seed };
            this.pending = { dataUrl, recipe, values, transparent: payload.transparent };
            this.announce('已生成，请预览后保存。');
        } catch (error) {
            this.announce(controller.signal.aborted ? '已取消等待。' : error.message || '生图失败。');
        } finally {
            this.imageRequest = null;
            this.syncForm();
            if (this.pending && this.drawer === 'studio') this.ui.result.scrollIntoView({ block: 'nearest' });
        }
    }

    async importFile(file) {
        this.ui.file.value = '';
        if (!file || this.demo || this.imageRequest || this.saving) return;
        const values = this.values();
        if (!values.label) { this.announce('请填写素材名。'); return; }
        try {
            const dataUrl = await readImage(file);
            this.pending = { dataUrl, values };
            this.renderPending();
            if (this.drawer === 'studio') this.ui.result.scrollIntoView({ block: 'nearest' });
        } catch (error) {
            this.announce(error.message);
        }
    }

    renderPending() {
        const pending = this.pending;
        this.ui.result.hidden = !pending;
        if (!pending) {
            this.ui.resultImage.removeAttribute('src');
            return;
        }
        if (this.ui.resultImage.getAttribute('src') !== pending.dataUrl) this.ui.resultImage.src = pending.dataUrl;
        const extra = pending.transparent ? ' · V5 透明底请求' : '';
        this.ui.resultInfo.textContent = pending.recipe ? `种子 ${pending.recipe.seed}${extra}` : pending.values.label;
        this.ui.save.disabled = this.saving || this.demo;
    }

    async savePending() {
        if (!this.pending || this.saving || this.demo) return;
        const pending = this.pending;
        this.saving = true;
        this.syncForm();
        try {
            const url = await this.host.saveImage(pending.dataUrl);
            const { kind, label, actor } = pending.values;
            this.host.addAsset({ id: crypto.randomUUID(), kind, label, actor: kind === 'sprite' ? actor : '', url, recipe: pending.recipe });
            this.pending = null;
            this.filter = kind;
            this.openPane('library');
            this.announce('已保存到素材库。');
        } catch (error) {
            this.announce(error.message || '保存失败，可以从预览重试。');
        } finally {
            this.saving = false;
            this.syncForm();
        }
    }
}

export function createTheater(host) { return new Theater(host); }

export function startExtension(getContext = () => globalThis.SillyTavern?.getContext?.()) {
    let instance;
    const show = options => {
        instance ||= createTheater(createHost(getContext));
        instance.show(options);
    };
    const install = () => {
        const launcher = document.querySelector('#extensionsMenu');
        if (launcher && !document.querySelector('#lantern-vn-launcher')) {
            const entry = element('button', 'list-group-item flex-container flexGap5', '✦　灯影剧场');
            entry.id = 'lantern-vn-launcher';
            entry.type = 'button';
            entry.onclick = () => show();
            launcher.append(entry);
        }
        const context = getContext();
        if (!context || !launcher) return false;
        if (context.SlashCommandParser && context.SlashCommand && !install.registered) {
            context.SlashCommandParser.addCommandObject(context.SlashCommand.fromProps({
                name: 'lantern-vn', callback: () => { show(); return ''; }, helpString: '打开灯影剧场。',
            }));
            install.registered = true;
        }
        return true;
    };
    if (install()) return;
    let attempts = 0;
    const retry = setInterval(() => { if (install() || ++attempts >= 100) clearInterval(retry); }, 250);
}

if (typeof document !== 'undefined' && !document.documentElement.hasAttribute('data-lantern-preview')) startExtension();
