import { artworkFor, buildImageRequest, buildStory, filterStory, isViewerName, KINDS, MODELS, normalizeLabel, SIZE } from './story.js';
import { createHost, demoAssets, demoChat, readImage } from './host.js';
import { actorNamesMatch, actorSpriteSeed, bookAt, describeVisual, effectiveCues, makeBatchTags, makeTags, planReply, previousSpriteId, replySegments, reusableAsset, reuseCatalog, stageSprites, studioSprite, VISUAL_FIELDS, visualState } from './director.js';
import { modelForKind } from './preferences.js';
import { isV5 } from './providers.js';
import { showSettings } from './settings-ui.js';
import { AmbientCanvas, EMOTE_GLYPHS, emoteCountForIntensity, inferBeatEffects, inferWeather, isTransitionNarration } from './effects.js';

const markup = `
<div class="lv-app">
    <header class="lv-top">
        <div class="lv-brand">
            <svg class="lv-logo" viewBox="0 0 36 48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 1v5m-6 0h12l8 8v13l-8 8H12l-8-8V14zM12 6 9 15v11l3 9m12-29 3 9v11l-3 9M14 38h8m-4 0v8"/>
                <path d="M18 11c.8 6 1.8 8.1 6 9.5-4.2 1.4-5.2 3.5-6 9.5-.8-6-1.8-8.1-6-9.5 4.2-1.4 5.2-3.5 6-9.5Z" fill="currentColor" stroke="none"/>
            </svg>
            <div><strong>灯影剧场</strong><span class="lv-english">LANTERN VN</span></div>
        </div>
        <div class="lv-heading">
            <strong data-ui="title"></strong>
            <div class="lv-caption"><span data-ui="source"></span><span class="lv-scene" data-ui="scene"></span></div>
        </div>
        <nav class="lv-tools" aria-label="剧场工具">
            <button type="button" data-action="hideUi" title="隐藏界面纯享画面（H）">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M9.5 5.3A10 10 0 0 1 12 5c6.5 0 10 7 10 7a19 19 0 0 1-3 4M6 6.7C3.4 8.5 2 12 2 12s3.5 7 10 7q3.2 0 5.2-1.8M10 10a3 3 0 0 0 4 4"/></svg>
                隐藏
            </button>
            <button type="button" data-action="history" title="剧情回看">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v5h5M3.5 9a9 9 0 1 1 .4 7M12 7v5l3 2"/></svg>
                回看
            </button>
            <button type="button" data-action="direction" aria-label="当前编排" title="查看正则处理后的文本与当前编排结果">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10l-1-5 18-3 1 5zM7 4l3 4.8m3-5.5L16 8"/></svg>
                <span><span class="lv-tool-suffix">当前</span>编排</span>
            </button>
            <button type="button" data-action="library" aria-label="素材库" title="素材库">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9" r="1.5"/><path d="m3 17 4-4 4 4 6-7 4 5"/></svg>
                <span>素材<span class="lv-tool-suffix">库</span></span>
            </button>
            <button type="button" class="lv-studio-button" data-action="studio" title="NovelAI 生图">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4q.9 8 8 9-7.1 1-8 9-.9-8-8-9 7.1-1 8-9ZM19 2v6m-3-3h6"/></svg>
                生图
            </button>
            <button type="button" data-action="settings" aria-label="设置" title="设置">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2h4l.8 2.6 2 .9 2.6-.8 2 3.5-1.9 2v3.6l1.9 2-2 3.5-2.6-.8-2 .9L14 22h-4l-.8-2.6-2-.9-2.6.8-2-3.5 1.9-2v-3.6l-1.9-2 2-3.5 2.6.8 2-.9Z"/><circle cx="12" cy="12" r="3.5"/></svg>
                设置
            </button>
            <button type="button" class="lv-close" data-action="exit" aria-label="返回酒馆" title="返回酒馆（Esc）">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>
                <span class="lv-exit-label">返回</span>
            </button>
        </nav>
    </header>
    <main class="lv-stage" data-ui="stage" aria-label="演出舞台">
        <img class="lv-background lv-background-prev" data-ui="backgroundPrev" alt="" hidden>
        <img class="lv-background" data-ui="background" alt="" hidden>
        <div class="lv-light"></div>
        <div class="lv-cast" data-ui="cast" aria-hidden="true"></div>
        <img class="lv-cg lv-cg-prev" data-ui="cgPrev" alt="" hidden>
        <img class="lv-cg" data-ui="cg" alt="" hidden>
        <canvas class="lv-particles" data-ui="particles" aria-hidden="true" hidden></canvas>
        <div class="lv-vignette"></div>
        <div class="lv-fx-overlay" data-ui="fxOverlay" aria-hidden="true"></div>
        <div class="lv-progress-pill" data-ui="progress" aria-live="polite" hidden><span class="lv-progress-dot" aria-hidden="true"></span><span data-ui="progressText"></span></div>
        <button type="button" data-action="hideCg" class="lv-hide-cg" hidden>隐藏 CG</button>
        <div class="lv-choices" data-ui="choices" role="group" aria-label="剧情选项" hidden></div>
        <div class="lv-story-area">
            <section class="lv-dialogue" data-ui="dialogue" aria-label="当前台词">
                <span class="lv-speaker" data-ui="speaker"></span>
                <div class="lv-line" data-ui="line" aria-live="polite"></div>
                <span class="lv-arrow" data-ui="arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 6 7 6 7-6m-14 6 7 6 7-6"/></svg></span>
            </section>
        </div>
    </main>
    <footer class="lv-footer">
        <nav class="lv-playback" aria-label="播放控制">
            <button type="button" data-action="prev" title="上一句（←）" aria-label="上一句"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>
            <span class="lv-counter" data-ui="counter"></span>
            <button type="button" data-action="next" title="下一句（→）" aria-label="下一句"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>
            <button type="button" data-action="auto" aria-pressed="false" title="自动播放（A）">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4 19 12 6 20Z"/></svg>自动
            </button>
            <button type="button" data-action="skip" aria-pressed="false" title="快进（按住 Ctrl）">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 5 9 7-9 7zM12 5l9 7-9 7z"/></svg>快进
            </button>
        </nav>
        <form class="lv-composer" data-ui="composer">
            <input data-ui="input" aria-label="发言" placeholder="输入你的下一句话…" maxlength="10000" autocomplete="off">
            <button type="submit" class="lv-primary">发送<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 3-7 18-4-8-8-4zM10 13 21 3"/></svg></button>
        </form>
        <button type="button" class="lv-redraw" data-action="redraw" title="重绘当前页素材">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v6h6m12 10v-6h-6M4 9a8.5 8.5 0 0 1 15-2m1 8a8.5 8.5 0 0 1-15 2"/></svg>重绘
        </button>
        <button type="button" class="lv-mode" data-action="demo">演示</button>
    </footer>
    <div class="lv-status" data-ui="status" aria-live="polite" hidden></div>
    <div class="lv-scrim" data-action="drawerClose" data-ui="scrim" hidden></div>
    <section class="lv-drawer" data-ui="drawer" aria-label="剧场面板" hidden>
        <div class="lv-drawer-head"><h2 data-ui="drawerTitle"></h2><button type="button" class="lv-close" data-action="drawerClose" aria-label="关闭面板"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg></button></div>
        <div class="lv-drawer-body" data-ui="historyPane" hidden></div>
        <div class="lv-drawer-body" data-ui="directionPane" hidden></div>
        <div class="lv-drawer-body" data-ui="redrawPane" hidden></div>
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
                <label class="lv-field" data-ui="appearanceField">角色外观与同人标签<textarea name="appearance" rows="2" maxlength="1000" placeholder="同人可写 character tag, copyright tag；辅以发色、发型、眼睛、服装。"></textarea></label>
                <label class="lv-field">画面提示词<textarea name="prompt" rows="3" maxlength="1500" placeholder="用英文 Danbooru 标签与紧凑物理短语描述构图、场景、表情或动作"></textarea></label>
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

const paneTitles = { history: '剧情回看', direction: '当前编排', redraw: '重绘当前页', library: '素材库', studio: 'NovelAI 生图', settings: '设置' };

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
        return false;
    }
    if (node.getAttribute('src') !== url) {
        node.src = url;
        node.hidden = false;
        return true;
    }
    node.hidden = false;
    return false;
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
        this.showDirectionStates = false;
        this.cgFadeTimer = 0;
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
        this.uiHidden = false;
        this.skipping = false;
        this.ctrlSkipping = false;
        this.typing = null;
        this.lastPaintedFrameId = null;
        this.bgFadeTimer = null;
        this.fxTimer = null;
        this.activeDirectionJobKey = null;
        this.discardedJobs = new Set();
        this.ambient = new AmbientCanvas(this.ui.particles);
        const form = this.ui.studioForm.elements;
        this.setStudioModel(modelForKind(this.settings.novel, form.kind.value));
        this.bindStageAdvance();
        this.dialog.addEventListener('click', event => this.click(event));
        this.dialog.addEventListener('keydown', event => this.key(event));
        this.dialog.addEventListener('keyup', event => this.keyUp(event));
        this.dialog.addEventListener('cancel', event => {
            event.preventDefault();
            if (this.uiHidden) this.setUiHidden(false);
            else if (this.drawer) this.openPane(null);
            else this.close();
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
        form.model.addEventListener('change', () => this.syncForm());
        this.ui.cue.addEventListener('change', () => void this.mutateRoom(room => { room.cues = this.ui.cue.checked; }));
        this.ui.file.addEventListener('change', () => void this.importFile(this.ui.file.files[0]));
        for (const node of [this.ui.background, this.ui.backgroundPrev, this.ui.cg]) {
            node.addEventListener('error', () => { node.hidden = true; });
        }
    }

    show({ demo = false } = {}) {
        this.demo = demo || !this.host.session();
        if (!this.dialog.open) this.dialog.showModal();
        this.setUiHidden(false);
        this.ambient.setPaused(false);
        this.refresh(true);
        clearInterval(this.poll);
        this.poll = setInterval(() => this.refresh(), 700);
        this.dialog.querySelector('[data-action="exit"]').focus();
    }

    close() {
        const standalone = !this.host.ready;
        this.setAuto(false);
        this.setSkip(false);
        this.stopTypewriter(true);
        this.setUiHidden(false);
        this.ambient.setPaused(true);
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
            cardHints: [],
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
            filterStory(chat, this.settings.regex)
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
                this.filteredStory = filtered?.values;
                this.regexError = filtered?.error;
                this.lastRegex = regexKey;
                if (this.regexError) this.announce(this.regexError.message);
            }
            this.frames = buildStory(chat, this.library().filter(asset => asset.kind === 'sprite').map(asset => asset.actor), viewer, this.filteredStory);
            this.cache = messages;
            this.lastViewer = viewer;
            if (changed) {
                const saved = this.drafts.get(key) ?? '';
                if (this.keyId) this.drafts.set(this.keyId, this.ui.input.value);
                this.ui.input.value = saved;
                this.awaiting = null;
                this.hiddenCg = null;
                this.lastPaintedFrameId = null;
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
            if (this.demo && this.demoSentAt != null) {
                const start = this.frames.findIndex(frame => frame.message >= this.demoSentAt);
                if (start >= 0) this.cursor = start;
                this.demoSentAt = null;
            }
            this.paint();
            if (this.drawer === 'history') this.renderHistory(this.historyPage);
            if (this.drawer === 'redraw') this.renderRedraw();
            if (this.drawer === 'direction') this.renderDirection();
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

    activeProfile(settings = this.settings) {
        const profile = settings.profiles.find(item => item.id === settings.activeProfile);
        if (!profile) throw new Error('请先在「设置 → 副 API」保存并选用配置。');
        return profile;
    }

    currentDirectionFloor() {
        const current = this.frame();
        if (current?.sourceRole === 'actor' || current?.sourceRole === 'choices') return current.message;
        const latest = this.frames.findLast(frame => frame.sourceRole === 'actor');
        return latest?.message ?? current?.message ?? null;
    }

    directionJobKeyFor(floor = this.currentDirectionFloor()) {
        if (floor == null) return null;
        const segments = replySegments(this.frames, floor);
        if (!segments.length) return null;
        return segments[0].id.replace(/:\d+$/, '');
    }

    async discardDirectionJob(jobKey) {
        if (!jobKey || this.demo || !this.session()) return false;
        return this.mutateRoom(room => {
            if (room.direction && Object.hasOwn(room.direction, jobKey)) {
                delete room.direction[jobKey];
            }
        });
    }

    async cancelDirection({ floor = this.currentDirectionFloor() } = {}) {
        if (this.directionRequest) {
            const activeKey = this.activeDirectionJobKey || this.directionJobKeyFor(floor);
            if (activeKey) this.discardedJobs.add(activeKey);
            this.directionRequest.abort();
            return;
        }
        const session = this.session();
        if (this.demo || !session) {
            this.announce('演示模式或未打开聊天时无需取消编排。');
            return;
        }
        const jobKey = this.directionJobKeyFor(floor);
        if (!jobKey || !session.room?.direction?.[jobKey]) {
            this.announce('当前回复还没有已保存的编排记录。');
            if (this.drawer === 'direction') this.renderDirection();
            return;
        }
        const discarded = await this.discardDirectionJob(jobKey);
        if (discarded) {
            this.announce('已取消并丢弃当前编排。再次点击「编排当前回复」将重新调用副 API。');
        }
        if (this.drawer === 'direction') this.renderDirection();
    }

    async directReply({ floor = this.currentDirectionFloor(), manual = false } = {}) {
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
        const cardHints = session.cardHints || [];
        const settings = structuredClone(this.settings);
        const controller = new AbortController();
        const { signal } = controller;
        this.discardedJobs.delete(jobKey);
        this.activeDirectionJobKey = jobKey;
        this.directionRequest = controller;
        if (this.drawer === 'direction') this.renderDirection();
        // Planning and tagging use one snapshot. A pure image retry needs neither
        // a side API profile nor another worldbook lookup.
        let context;
        const loadContext = async () => {
            if (!context) {
                let profile;
                const memory = bookAt(floor, settings.useBook);
                const worldInfo = await this.host.readWorldbooks(settings.worldbooks, [session.chat[floor]?.mes]);
                context = { complete: (...args) => this.host.complete(profile ??= this.activeProfile(settings), ...args), memory, worldInfo };
            }
            signal.throwIfAborted();
            return context;
        };
        const commit = async (job, seeds = null) => {
            if (this.discardedJobs.has(jobKey)) throw new DOMException('Aborted', 'AbortError');
            signal.throwIfAborted();
            if (this.session()?.key !== session.key) throw new Error('聊天已切换，已结束本次编排。');
            const saved = await this.mutateRoom(room => {
                room.direction ||= {};
                room.direction[jobKey] = structuredClone(job);
                if (seeds?.size) room.actorSeeds = { ...room.actorSeeds, ...Object.fromEntries(seeds) };
            });
            if (!saved) throw new Error('编排进度未写入。可以重新打开当前回复重试。');
        };
        let job = structuredClone(session.room.direction?.[jobKey]);
        try {
            // 阶段 1：编排中
            if (!job) {
                this.setProgress(`整条编排中 · ${segments.length} 段`);
                this.announce(`编排中：正在判定 ${segments.length} 段正文的演出变化…`);
                const previous = visualState(this.frames, origin, session.room.direction);
                const { complete, memory, worldInfo } = await loadContext();
                const reusable = reuseCatalog(this.host.library(), session.room.direction);
                const plan = await planReply(complete, segments, previous, memory, settings.kinds, signal, {
                    guide: settings.directorGuide, reusable, viewer, stageEffects: settings.stageEffects,
                    fanworkRoster: settings.fanworkRoster, cardHints, worldInfo,
                });
                const effects = plan.effects && Object.keys(plan.effects).length ? plan.effects : undefined;
                job = { plan: plan.map(item => ({ ...item, assetId: crypto.randomUUID() })), effects, done: {}, reused: [], tags: {}, complete: plan.length === 0 };
                await commit(job);
                if (!plan.length) { this.announce(effects ? '已应用本回复的演出特效，无需重绘素材。' : '本回复没有需要更新的立绘、场景或 CG。'); return; }
            } else if (job.complete) {
                if (manual) this.announce('本回复已编排完成。如需重新编排，请先点击「取消当前编排」。');
                return;
            }

            // 预筛选：跳过玩家自身立绘、复用已有素材，得到实际需要生成的新图列表
            const pendingItems = [];
            const pendingSprites = new Map();
            const library = this.host.library();
            const catalog = reuseCatalog(library, this.session()?.room.direction);
            for (const item of job.plan) {
                if (this.discardedJobs.has(jobKey)) throw new DOMException('Aborted', 'AbortError');
                signal.throwIfAborted();
                if (job.done[item.id]) continue;
                if (item.kind === 'sprite' && isViewerName(item.visual.actor, viewer)) {
                    job.skipped ||= [];
                    if (!job.skipped.includes(item.id)) job.skipped.push(item.id);
                    continue;
                }
                const cached = reusableAsset(item, catalog);
                const candidate = library.find(asset => asset.id === cached);
                let assetId = library.find(asset => asset.id === item.assetId)?.id;
                if (!assetId && candidate && await this.host.hasImage(candidate.url, signal)) {
                    assetId = candidate.id;
                    (job.reused ||= []).push(item.id);
                }
                if (assetId) {
                    job.done[item.id] = assetId;
                    await commit(job);
                } else {
                    // A → B → A in one batch: keep both cues, generate the first state once.
                    if (item.kind === 'sprite' && item.visual.stateKey) {
                        const source = pendingSprites.get(item.signature);
                        if (source && !job.tags?.[item.id]) {
                            source.repeats.push(item.id);
                            continue;
                        }
                        if (!source) pendingSprites.set(item.signature, { id: item.id, repeats: [] });
                    }
                    pendingItems.push(item);
                }
            }

            const totalNeeded = pendingItems.length;

            // 阶段 2：整批生成缺少的标签，校验完成后一次保存。兼容旧版逐项保存的任务。
            if (totalNeeded > 0) {
                job.tags ||= {};
                const missing = pendingItems.filter(item => !job.tags[item.id]?.positive);
                if (missing.length) {
                    this.setProgress(`批量生成 Tag · ${missing.length} 张`);
                    const { complete, memory, worldInfo } = await loadContext();
                    const room = this.session().room;
                    const byFrame = new Map(segments.map(segment => [segment.id, segment]));
                    const requests = missing.map(item => {
                        const segment = byFrame.get(item.frame);
                        if (!segment) throw new Error('正文分段已变化，请保持原来的正则设置后重试。');
                        const priorId = item.kind === 'sprite' ? previousSpriteId(this.frames, item, room) : null;
                        const prior = priorId ? library.find(asset => asset.id === priorId && asset.recipe) : null;
                        return { item, segment, model: modelForKind(settings.novel, item.kind), prior };
                    });
                    let tags;
                    try {
                        tags = await makeBatchTags(complete, requests, signal, {
                            templates: settings.templates, guide: settings.tagGuide, memory, viewer,
                            fanworkRoster: settings.fanworkRoster, cardHints, worldInfo,
                        });
                    } catch (err) {
                        if (signal.aborted) throw err;
                        throw new Error(`批量 Tag 生成失败。编排已保留，本次未出图。${err.message}`);
                    }
                    const seeds = new Map();
                    for (const { item, prior } of requests) {
                        const actor = item.kind === 'sprite' ? item.visual.actor : '';
                        const key = normalizeLabel(actor);
                        const locked = key ? seeds.get(key) ?? actorSpriteSeed(actor, room, library) ?? prior?.recipe.seed : null;
                        const seed = locked ?? crypto.getRandomValues(new Uint32Array(1))[0];
                        if (key) seeds.set(key, seed);
                        job.tags[item.id] = { ...tags.get(item.id), seed };
                    }
                    await commit(job, seeds);
                }

                // 阶段 3：NAI 出图中（仅调用 NovelAI 接口，绝不再调用副 API）
                let doneImages = 0;
                this.setProgress(`NAI 出图中 (${doneImages}/${totalNeeded})`);
                for (const item of pendingItems) {
                    if (this.discardedJobs.has(jobKey)) throw new DOMException('Aborted', 'AbortError');
                    signal.throwIfAborted();
                    if (job.done[item.id]) { doneImages += 1; continue; }
                    const kind = item.kind;
                    const model = modelForKind(settings.novel, kind);
                    const tags = job.tags[item.id];
                    if (!tags?.positive) throw new Error(`第 ${doneImages + 1}/${totalNeeded} 张缺少生图 Tag，请重试。`);
                    const label = (item.visual.moment || item.visual.location || [item.visual.actor, item.visual.expression || item.visual.action || item.visual.outfit].join(' · ')).slice(0, 64);
                    const recipe = { kind, label, actor: item.visual.actor || '', prompt: tags.positive, negative: tags.negative, seed: tags.seed, model, ...(item.visual.nsfwActive ? { nsfwActive: true } : {}) };
                    this.setProgress(`NAI 出图中 (${doneImages}/${totalNeeded})`);
                    try {
                        const payload = buildImageRequest(recipe, settings.novel);
                        const image = await this.host.generate(payload, signal);
                        signal.throwIfAborted();
                        const url = await this.host.saveImage(image, signal);
                        signal.throwIfAborted();
                        this.host.addAsset({ id: item.assetId, kind, label, actor: recipe.actor, url, recipe,
                            visual: describeVisual(kind, item.visual) });
                    } catch (err) {
                        if (signal.aborted) throw err;
                        throw new Error(`NAI 出图失败（第 ${doneImages + 1}/${totalNeeded} 张 · ${KINDS[kind]}）：${err.message}`);
                    }
                    job.done[item.id] = item.assetId;
                    const source = pendingSprites.get(item.signature);
                    if (source?.id === item.id) {
                        for (const repeat of source.repeats) {
                            job.done[repeat] = item.assetId;
                            (job.reused ||= []).push(repeat);
                        }
                    }
                    doneImages += 1;
                    await commit(job);
                    this.setProgress(`NAI 出图中 (${doneImages}/${totalNeeded})`);
                    this.paint();
                    if (this.drawer === 'direction') this.renderDirection();
                }
            }

            job.complete = true;
            await commit(job);
            const reused = job.reused?.length || 0;
            const applied = Object.keys(job.done).length;
            this.announce(reused ? `已应用 ${applied} 项演出素材，其中 ${reused} 项复用已有图片。`
                : applied ? `已应用 ${applied} 项演出素材。` : '本回复没有需要更新的立绘、场景或 CG。');
        } catch (error) {
            if (!this.discardedJobs.has(jobKey)) {
                this.announce(signal.aborted ? '已暂停编排。' : error.message || '编排失败。');
            }
        } finally {
            const wasDiscarded = this.discardedJobs.has(jobKey);
            this.setProgress('');
            this.directionRequest = null;
            this.activeDirectionJobKey = null;
            if (wasDiscarded) {
                this.discardedJobs.delete(jobKey);
                await this.discardDirectionJob(jobKey);
                this.announce('已取消并丢弃当前编排。再次点击「编排当前回复」将重新调用副 API。');
            }
            this.paint();
            if (this.drawer === 'direction') this.renderDirection();
            if (this.drawer === 'redraw') this.renderRedraw();
        }
    }

    paintBackground(asset) {
        const curr = this.ui.background;
        const prev = this.ui.backgroundPrev;
        const nextUrl = asset?.url || '';
        const oldUrl = curr.getAttribute('src') || '';
        if (!nextUrl) {
            curr.hidden = true;
            curr.removeAttribute('src');
            prev.hidden = true;
            prev.removeAttribute('src');
            return;
        }
        if (oldUrl === nextUrl) {
            curr.hidden = false;
            return;
        }
        if (oldUrl && this.settings.stageEffects) {
            prev.src = oldUrl;
            prev.hidden = false;
            curr.classList.remove('lv-bg-fadein');
            curr.src = nextUrl;
            curr.hidden = false;
            void curr.offsetWidth;
            curr.classList.add('lv-bg-fadein');
            clearTimeout(this.bgFadeTimer);
            this.bgFadeTimer = setTimeout(() => {
                prev.hidden = true;
                prev.removeAttribute('src');
                curr.classList.remove('lv-bg-fadein');
            }, 620);
        } else {
            prev.hidden = true;
            prev.removeAttribute('src');
            curr.src = nextUrl;
            curr.hidden = false;
        }
    }

    paintCg(asset) {
        const curr = this.ui.cg;
        const prev = this.ui.cgPrev;
        const nextUrl = asset?.url || '';
        const oldUrl = curr.getAttribute('src') || '';
        if (!nextUrl) {
            curr.hidden = true;
            curr.removeAttribute('src');
            curr.classList.remove('lv-cg-enter');
            if (oldUrl && this.settings.stageEffects && prev) {
                clearTimeout(this.cgFadeTimer);
                prev.classList.remove('lv-cg-leave');
                prev.src = oldUrl;
                prev.hidden = false;
                void prev.offsetWidth;
                prev.classList.add('lv-cg-leave');
                this.cgFadeTimer = setTimeout(() => {
                    prev.hidden = true;
                    prev.removeAttribute('src');
                    prev.classList.remove('lv-cg-leave');
                }, 460);
            } else if (prev) {
                clearTimeout(this.cgFadeTimer);
                prev.hidden = true;
                prev.removeAttribute('src');
                prev.classList.remove('lv-cg-leave');
            }
            return;
        }
        if (oldUrl === nextUrl) {
            curr.hidden = false;
            return;
        }
        clearTimeout(this.cgFadeTimer);
        if (this.settings.stageEffects) {
            if (oldUrl && prev) {
                prev.classList.remove('lv-cg-leave');
                prev.src = oldUrl;
                prev.hidden = false;
                this.cgFadeTimer = setTimeout(() => {
                    prev.hidden = true;
                    prev.removeAttribute('src');
                }, 660);
            } else if (prev) {
                prev.hidden = true;
                prev.removeAttribute('src');
                prev.classList.remove('lv-cg-leave');
            }
            curr.classList.remove('lv-cg-enter');
            curr.src = nextUrl;
            curr.hidden = false;
            void curr.offsetWidth;
            curr.classList.add('lv-cg-enter');
        } else {
            if (prev) {
                prev.hidden = true;
                prev.removeAttribute('src');
                prev.classList.remove('lv-cg-leave');
            }
            curr.src = nextUrl;
            curr.hidden = false;
        }
    }

    triggerStageFx(fx) {
        const stage = this.ui.stage;
        const overlay = this.ui.fxOverlay;
        stage.classList.remove('lv-fx-shake', 'lv-fx-heavy-shake', 'lv-fx-heartbeat');
        overlay.classList.remove('lv-fx-flash', 'lv-fx-rapid-flash', 'lv-fx-red-flash', 'lv-fx-fade');
        clearTimeout(this.fxTimer);
        if (!fx || !this.settings.stageEffects) return;
        void stage.offsetWidth;
        if (fx === 'shake' || fx === 'heavy-shake' || fx === 'heartbeat') {
            stage.classList.add(`lv-fx-${fx}`);
            this.fxTimer = setTimeout(() => stage.classList.remove(`lv-fx-${fx}`), 680);
        } else if (fx === 'flash' || fx === 'rapid-flash' || fx === 'red-flash' || fx === 'fade') {
            overlay.classList.add(`lv-fx-${fx}`);
            this.fxTimer = setTimeout(() => overlay.classList.remove(`lv-fx-${fx}`), 760);
        }
    }

    paint() {
        const frame = this.frame();
        const session = this.session();
        const assets = this.library();
        const room = session?.room ?? {};
        const directed = effectiveCues(this.frames, this.cursor, room.direction);
        const isTransition = Boolean(directed.transition || (this.settings.autoInferEffects && isTransitionNarration(frame)));
        const art = isTransition ? { sprite: null, background: null, cg: null } : artworkFor(frame, room, assets, directed);
        if (this.hiddenCg === frame?.id) art.cg = null;
        const shown = art.cg || art.background;
        const frameChanged = frame?.id !== this.lastPaintedFrameId;
        this.lastPaintedFrameId = frame?.id ?? null;

        this.ui.stage.dataset.hasCg = String(Boolean(art.cg));
        this.paintBackground(art.background);
        this.ui.cast.dataset.hiddenByCg = String(Boolean(art.cg));
        const inferred = frameChanged && this.settings.autoInferEffects ? inferBeatEffects(frame) : {};
        const activeMotion = frameChanged ? (frame?.motion || directed.motion || inferred.motion || null) : null;
        const activeEmote = frameChanged ? (frame?.emote || directed.emote || inferred.emote || null) : null;
        const activeFx = frameChanged ? (frame?.fx || directed.fx || inferred.fx || null) : null;

        const views = isTransition ? [] : stageSprites(this.frames, this.cursor, room, assets, directed, session?.viewer);
        this.pageAssets = [...new Map([art.cg, ...views.map(view => view.asset), art.background]
            .filter(Boolean).map(asset => [asset.id, asset])).values()];
        this.paintSprites(views, activeMotion, activeEmote);
        this.paintCg(art.cg);

        const screenFilter = frame?.screenFilter || null;
        this.ui.stage.dataset.filter = this.settings.stageEffects && screenFilter ? screenFilter : '';
        if (frameChanged && activeFx) this.triggerStageFx(activeFx);

        const explicitWeather = frame?.weather !== undefined && frame?.weather !== null
            ? frame.weather
            : directed.weather !== undefined
                ? directed.weather
                : undefined;
        const weather = !this.settings.ambientParticles
            ? null
            : explicitWeather !== undefined
                ? explicitWeather
                : this.settings.autoInferEffects
                    ? inferWeather(art.background)
                    : null;
        this.ambient.setMode(weather);

        this.ui.scene.textContent = shown?.label || '舞台';
        this.dialog.querySelector('[data-action="hideCg"]').hidden = !art.cg;
        this.ui.title.textContent = session?.title || '未打开聊天';
        this.ui.title.title = this.ui.title.textContent;
        this.ui.source.textContent = this.demo ? '示例剧本' : session?.actor || '当前酒馆聊天';
        const isChoicePage = frame?.role === 'choices' && Array.isArray(frame.choices) && frame.choices.length > 0;
        this.ui.stage.dataset.hasChoices = String(isChoicePage);
        this.ui.dialogue.hidden = isChoicePage;
        if (this.ui.choices) {
            this.ui.choices.hidden = !isChoicePage;
            if (isChoicePage) {
                this.stopTypewriter(false);
                if (frameChanged || this.ui.choices.dataset.source !== JSON.stringify(frame.choices)) {
                    this.ui.choices.dataset.source = JSON.stringify(frame.choices);
                    this.ui.choices.replaceChildren(...frame.choices.map((choice, idx) => {
                        const btn = element('button', 'lv-choice-btn');
                        btn.type = 'button';
                        btn.dataset.choiceKind = choice.kind || 'option';
                        const badge = element('span', 'lv-choice-badge', choice.label || `选项 ${idx + 1}`);
                        const body = element('span', 'lv-choice-text', choice.text);
                        btn.append(badge, body);
                        btn.onclick = () => {
                            for (const peer of this.ui.choices.querySelectorAll('.lv-choice-btn')) {
                                peer.dataset.selected = String(peer === btn);
                            }
                            this.ui.input.value = choice.text;
                            this.ui.input.focus();
                            this.announce('已将选项填入下方输入框，点击右侧「发送」即可提交。');
                        };
                        return btn;
                    }));
                }
            } else {
                this.ui.choices.replaceChildren();
            }
        }

        if (!isChoicePage) {
            this.ui.speaker.textContent = frame?.speaker || '';
            this.ui.speaker.hidden = !frame?.speaker;
            this.ui.line.dataset.role = frame?.role || 'narration';

            const fullText = frame?.text || (session ? '此处还没有可播放的台词。' : '请回到酒馆选择一个角色或群聊。');
            if (frameChanged) {
                this.renderLineText(fullText);
            } else if (!this.typing) {
                this.ui.line.textContent = fullText;
                this.ui.arrow.classList.toggle('lv-arrow-ready', this.cursor < this.frames.length - 1);
            }
        }

        this.ui.counter.textContent = `${frame ? this.cursor + 1 : 0} / ${this.frames.length}`;
        for (const next of this.dialog.querySelectorAll('[data-action="next"]')) next.disabled = this.cursor >= this.frames.length - 1 && !this.typing;
        this.dialog.querySelector('[data-action="prev"]').disabled = this.cursor <= 0;
        this.dialog.querySelector('[data-action="demo"]').textContent = this.demo ? '当前聊天' : '演示';
        this.dialog.querySelector('[data-action="demo"]').hidden = !this.host.ready;
        this.ui.input.disabled = !session?.key;
        this.ui.composer.querySelector('button').disabled = this.host.busy || this.sending || !session?.key;
        const labelText = value => String(value || '').replace(/[\r\n\[\]]/g, ' ').slice(0, 64);
        const labels = assets.slice(0, 30).map(asset => `${asset.kind === 'background' ? 'bg' : asset.kind}: ${asset.actor ? labelText(asset.actor) + '/' : ''}${labelText(asset.label)}`);
        this.host.setPerformancePrompt(!this.demo && session?.room.cues && labels.length
            ? `你正在为视觉小说编写剧情。仅在画面或演出需要变化时，把标记放在相应句子之前：[[sprite:角色名/素材名]]、[[bg:素材名]]、[[cg:素材名]]；也可按需使用演出标记 [[fx:shake/heavy-shake/flash/rapid-flash/red-flash/fade/sepia/none]]、[[weather:rain/snow/petals/fireflies/dust/none]]、[[motion:jump/shake/nod/shiver/lean/slump]]、[[emote:shock/heart/sweat/anger/question/sparkle/music/ellipsis]]。素材名请从下列已有素材中选，标签可省略。仍正常输出剧情正文，不要解释标记。\n${labels.join('\n')}` : '');
        if (this.auto && !this.typing) this.queueAuto();
    }

    stopTypewriter(reveal = false) {
        if (!this.typing) return false;
        clearTimeout(this.typing.timer);
        const { full } = this.typing;
        this.typing = null;
        if (reveal) {
            this.ui.line.textContent = full;
            this.ui.arrow.classList.toggle('lv-arrow-ready', this.cursor < this.frames.length - 1);
            for (const next of this.dialog.querySelectorAll('[data-action="next"]')) next.disabled = this.cursor >= this.frames.length - 1;
            if (this.auto) this.queueAuto();
        }
        return true;
    }

    renderLineText(fullText) {
        this.stopTypewriter(false);
        this.ui.line.scrollTop = 0;
        const speed = this.skipping || this.ctrlSkipping ? 0 : Number(this.settings.typewriterSpeed || 0);
        if (!speed || fullText.length <= 1) {
            this.ui.line.textContent = fullText;
            this.ui.arrow.classList.toggle('lv-arrow-ready', this.cursor < this.frames.length - 1);
            return;
        }
        const chars = Array.from(fullText);
        let index = 0;
        this.ui.line.textContent = '';
        this.ui.arrow.classList.remove('lv-arrow-ready');
        const step = () => {
            if (!this.typing) return;
            index += 1;
            this.ui.line.textContent = chars.slice(0, index).join('');
            this.ui.line.scrollTop = this.ui.line.scrollHeight;
            if (index >= chars.length) {
                this.stopTypewriter(true);
                return;
            }
            const ch = chars[index - 1];
            const multiplier = /[。！？!?…\n]/.test(ch) ? 3.2 : /[，、；,;：:]/.test(ch) ? 1.8 : 1;
            this.typing.timer = setTimeout(step, Math.round(speed * multiplier));
        };
        this.typing = { full: fullText, timer: setTimeout(step, speed) };
    }

    spawnEmoteBurst(container, glyph, totalCount = 5) {
        if (!container || !glyph) return;
        const count = Math.max(3, Math.min(15, Number(totalCount) || 5));
        if (container._burstTimer) clearInterval(container._burstTimer);
        if (container._clearTimer) clearTimeout(container._clearTimer);
        container.replaceChildren();
        container.hidden = false;
        // Follow the rendered image (bottom-aligned object-fit:contain), not the
        // slot width. Alternate across a broad arc, leaving the face clear.
        const portrait = container.parentElement.querySelector('.lv-sprite:not(.lv-sprite-ghost)');
        const angles = [158, 26, 115, -4, 191, 65, 139, 9, 170, 46];
        const lifetime = 960;
        container.style.setProperty('--lv-glyph-time', lifetime + 'ms');
        let emitted = 0;
        const emitOne = () => {
            if (!container.isConnected) { clearInterval(container._burstTimer); return; }
            const height = Math.min(portrait.clientHeight, portrait.naturalWidth
                ? portrait.clientWidth * portrait.naturalHeight / portrait.naturalWidth : portrait.clientHeight);
            const radius = Math.max(48, Math.min(165, height * .185, this.ui.stage.clientWidth * .24));
            const angle = (angles[emitted % angles.length] + Math.random() * 8 - 4) * Math.PI / 180;
            container.style.bottom = (height * .875) + 'px';
            emitted += 1;
            while (container.children.length >= 5) {
                container.firstElementChild?.remove();
            }
            const item = element('span', 'lv-emote-glyph', glyph.symbol);
            item.dataset.tone = glyph.tone;
            const dx = Math.round(Math.cos(angle) * radius);
            const dy = Math.round(-Math.sin(angle) * radius * .65);
            const rot = Math.round((Math.random() - 0.5) * 26);
            item.style.setProperty('--lv-ex', `${dx}px`);
            item.style.setProperty('--lv-ey', `${dy}px`);
            item.style.setProperty('--lv-erot', `${rot}deg`);
            container.append(item);
            setTimeout(() => item.remove(), lifetime);
            if (emitted >= count) {
                clearInterval(container._burstTimer);
                container._burstTimer = null;
                container._clearTimer = setTimeout(() => {
                    if (!container.children.length) container.hidden = true;
                }, lifetime + 50);
            }
        };
        emitOne();
        if (count > 1) {
            container._burstTimer = setInterval(emitOne, 205);
        }
    }

    paintSprites(views, motion = null, emote = null) {
        let someoneLeft = false;
        for (const [actor, slot] of this.spriteNodes) {
            if (!views.some(view => view.actor === actor)) {
                someoneLeft = true;
                this.spriteNodes.delete(actor);
                if (this.settings.stageEffects) {
                    slot.dataset.leaving = 'true';
                    clearTimeout(slot._leaveTimer);
                    slot._leaveTimer = setTimeout(() => slot.remove(), 400);
                } else {
                    slot.remove();
                }
            }
        }
        // Equal horizontal spacing: 1 -> 50%, 2 -> 33.33%/66.67%, 3 -> 25%/50%/75%
        const slots = views.length === 3 ? [25, 50, 75] : views.length === 2 ? [33.33, 66.67] : [50];
        this.ui.cast.dataset.count = String(views.length);
        const motionTarget = motion ? normalizeLabel(motion.actor) : '';
        const emoteTarget = emote ? normalizeLabel(emote.actor) : '';
        for (const [i, view] of views.entries()) {
            let slot = this.spriteNodes.get(view.actor);
            let isNew = false;
            if (!slot) {
                isNew = true;
                slot = element('div', 'lv-sprite-slot');
                slot.dataset.actor = view.actor;
                const img = element('img', 'lv-sprite');
                img.alt = '';
                img.dataset.ui = 'sprite';
                img.addEventListener('error', () => { img.hidden = true; });
                const burst = element('div', 'lv-emote-burst');
                burst.hidden = true;
                slot.append(img, burst);
                this.spriteNodes.set(view.actor, slot);
                this.ui.cast.append(slot);
            }
            const img = slot.querySelector('.lv-sprite');
            const burst = slot.querySelector('.lv-emote-burst');
            if (burst.dataset.frame !== this.frame()?.id) {
                clearInterval(burst._burstTimer);
                clearTimeout(burst._clearTimer);
                burst.replaceChildren();
                burst.hidden = true;
                burst.dataset.frame = this.frame()?.id || '';
            }
            slot.dataset.speaking = String(view.speaking);
            slot.dataset.breathe = String(Boolean(this.settings.stageEffects && (view.speaking || views.length === 1)));
            slot.style.setProperty('--lv-sprite-x', `${slots[i]}%`);
            const prevUrl = img.getAttribute('src') || '';
            const swapped = showImage(img, view.asset);
            if (this.settings.stageEffects && isNew) {
                slot.classList.remove('lv-sprite-enter', 'lv-sprite-enter-delayed');
                void slot.offsetWidth;
                slot.classList.add(someoneLeft ? 'lv-sprite-enter-delayed' : 'lv-sprite-enter');
                clearTimeout(slot._enterTimer);
                slot._enterTimer = setTimeout(() => slot.classList.remove('lv-sprite-enter', 'lv-sprite-enter-delayed'), 620);
            } else if (this.settings.stageEffects && swapped) {
                if (prevUrl && view.asset?.url && prevUrl !== view.asset.url) {
                    const ghost = element('img', 'lv-sprite lv-sprite-ghost');
                    ghost.alt = '';
                    ghost.src = prevUrl;
                    slot.insertBefore(ghost, img);
                    setTimeout(() => ghost.remove(), 380);
                }
                img.classList.remove('lv-sprite-fade');
                void img.offsetWidth;
                img.classList.add('lv-sprite-fade');
            }
            const shouldMove = motion && this.settings.stageEffects && (motionTarget ? actorNamesMatch(motionTarget, view.actor) : view.speaking || views.length === 1);
            if (shouldMove) {
                slot.dataset.motion = '';
                void slot.offsetWidth;
                slot.dataset.motion = motion.type;
                clearTimeout(slot._motionTimer);
                slot._motionTimer = setTimeout(() => { slot.dataset.motion = ''; }, 760);
            }
            const shouldEmote = emote && this.settings.stageEffects && (emoteTarget ? actorNamesMatch(emoteTarget, view.actor) : view.speaking || views.length === 1);
            if (shouldEmote && EMOTE_GLYPHS[emote.type]) {
                const glyph = EMOTE_GLYPHS[emote.type];
                const count = emote.count || emoteCountForIntensity(emote.intensity, this.frame()?.text || '');
                this.spawnEmoteBurst(burst, glyph, count);
            }
        }
    }

    bindStageAdvance() {
        // Match controls within our stage only. Host wrappers can have
        // contenteditable="false" and host gesture handlers may swallow click.
        const { stage } = this.ui;
        const onStage = target => !this.drawer && stage.contains(target)
            && !stage.contains(target.closest('button, input, select, textarea, a, summary, [contenteditable="true"]'));
        let down, tap;
        this.dialog.addEventListener('pointerdown', event => {
            tap = null;
            down = event.isPrimary && event.button === 0 && onStage(event.target)
                ? { id: event.pointerId, x: event.clientX, y: event.clientY, start: event.timeStamp } : null;
        }, true);
        this.dialog.addEventListener('pointercancel', () => { down = null; }, true);
        this.dialog.addEventListener('pointerup', event => {
            const press = down;
            down = null;
            if (!press || press.id !== event.pointerId || !onStage(event.target)) return;
            tap = event.timeStamp;
            if (event.timeStamp - press.start > 650 || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) return;
            this.advance();
        }, true);
        this.dialog.addEventListener('click', event => {
            if (tap != null && event.detail && event.timeStamp - tap < 750) {
                tap = null;
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            if (onStage(event.target)) {
                event.stopPropagation();
                this.advance();
            }
        }, true);
    }

    advance() {
        if (this.uiHidden) { this.setUiHidden(false); return; }
        if (this.drawer) return;
        if (this.typing) { this.stopTypewriter(true); return; }
        if (this.cursor < this.frames.length - 1) this.jump(this.cursor + 1);
    }

    jump(index) {
        const next = Math.max(0, Math.min(index, this.frames.length - 1));
        this.cursor = next;
        this.hiddenCg = null;
        try { if (this.frame()) localStorage.setItem(`lantern-vn:${this.keyId}`, this.frame().id); } catch {}
        this.paint();
        if (this.drawer === 'direction') this.renderDirection();
    }

    setUiHidden(value) {
        this.uiHidden = Boolean(value);
        this.dialog.classList.toggle('lv-ui-hidden', this.uiHidden);
    }

    setAuto(value) {
        this.auto = value;
        if (value) this.setSkip(false);
        this.dialog.querySelector('[data-action="auto"]').setAttribute('aria-pressed', String(value));
        this.queueAuto();
    }

    setSkip(value) {
        this.skipping = Boolean(value);
        if (this.skipping) this.setAuto(false);
        this.dialog.querySelector('[data-action="skip"]')?.setAttribute('aria-pressed', String(this.skipping));
        clearInterval(this.skipTimer);
        if (this.skipping || this.ctrlSkipping) {
            this.stopTypewriter(true);
            this.skipTimer = setInterval(() => {
                if (this.drawer || this.frame()?.role === 'choices' || this.cursor >= this.frames.length - 1) {
                    this.setSkip(false);
                    this.ctrlSkipping = false;
                    return;
                }
                this.jump(this.cursor + 1);
            }, 130);
        }
    }

    queueAuto() {
        clearTimeout(this.autoTimer);
        if (!this.auto || this.drawer || !this.frame() || this.typing) return;
        if (this.cursor >= this.frames.length - 1 || this.frame()?.role === 'choices') {
            this.setAuto(false);
            return;
        }
        this.autoTimer = setTimeout(() => this.jump(this.cursor + 1), Math.min(16000, this.settings.autoplayMs + 68 * this.frame().text.length));
    }

    setProgress(message) {
        if (!this.ui.progress) return;
        this.ui.progress.hidden = !message;
        if (this.ui.progressText) this.ui.progressText.textContent = message || '';
    }

    announce(message) {
        this.ui.status.hidden = !message;
        this.ui.status.textContent = message;
        clearTimeout(this.notice);
        if (message) this.notice = setTimeout(() => { this.ui.status.hidden = true; }, 7200);
    }

    key(event) {
        if (event.isComposing || event.altKey || event.metaKey) return;
        if (event.key === 'Control' && !this.drawer && !event.target.closest('input, textarea, select, [contenteditable]')) {
            if (!this.ctrlSkipping) {
                this.ctrlSkipping = true;
                this.setSkip(true);
            }
            return;
        }
        if (event.ctrlKey) return;
        if (event.target.closest('input, textarea, select, button, summary, [contenteditable]') && event.key === ' ') return;
        if (this.drawer || event.target.closest('input, textarea, select, [contenteditable]')) return;
        if (event.key.toLowerCase() === 'h') {
            event.preventDefault();
            this.setUiHidden(!this.uiHidden);
        } else if (event.key === ' ' || event.key === 'ArrowRight') {
            event.preventDefault();
            this.advance();
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            this.setSkip(false);
            this.jump(this.cursor - 1);
        } else if (event.key.toLowerCase() === 'a') this.setAuto(!this.auto);
    }

    keyUp(event) {
        if (event.key === 'Control' && this.ctrlSkipping) {
            this.ctrlSkipping = false;
            this.setSkip(false);
        }
    }

    click(event) {
        if (this.uiHidden) {
            this.setUiHidden(false);
            return;
        }
        const target = event.target instanceof Element ? event.target : event.target?.parentElement;
        if (!target) return;
        const control = target.closest('[data-action], [data-filter]');
        const action = control?.dataset.action;
        if (control?.dataset.filter) {
            this.filter = control.dataset.filter;
            this.renderLibrary();
        } else if (Object.hasOwn(paneTitles, action)) {
            control === this.drawerReturn && this.drawer === action ? this.openPane(null) : this.openPane(action, control);
        } else if (action === 'exit') this.close();
        else if (action === 'drawerClose') this.openPane(null);
        else if (action === 'hideUi') this.setUiHidden(true);
        else if (action === 'next') this.advance();
        else if (action === 'prev') { this.setSkip(false); this.jump(this.cursor - 1); }
        else if (action === 'auto') this.setAuto(!this.auto);
        else if (action === 'skip') this.setSkip(!this.skipping);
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
            this.demoSentAt = this.previewChat.length;
            this.previewChat.push({ name: '你', is_user: true, mes: text }, { name: '林汐', mes: '[[motion:nod]][[emote:sparkle]]<林汐>「好。那就从写下这封信的那天说起吧。」</林汐>' });
            this.refresh(true);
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
        if (name !== 'settings') this.balanceRequest?.abort();
        const previous = this.drawer;
        if (control) this.drawerReturn = control;
        this.drawer = name;
        this.ui.drawer.hidden = !name;
        this.ui.scrim.hidden = !name;
        this.ambient.setPaused(Boolean(name));
        for (const region of this.dialog.querySelectorAll('.lv-top, .lv-stage, .lv-footer')) region.inert = !!name;
        for (const pane of Object.keys(paneTitles)) {
            this.ui[`${pane}Pane`].hidden = name !== pane;
            this.dialog.querySelector(`[data-action="${pane}"]`).classList.toggle('lv-active', name === pane);
        }
        if (name) {
            this.setSkip(false);
            this.ui.drawerTitle.textContent = paneTitles[name];
            if (name === 'history') this.renderHistory();
            if (name === 'direction') this.renderDirection();
            if (name === 'redraw') this.renderRedraw();
            if (name === 'library') this.renderLibrary();
            if (name === 'studio') this.syncForm();
            if (name === 'settings') showSettings(this.ui.settingsPane, this, this.settingsTab);
            if (previous !== name) this.ui.drawer.querySelector('[data-action="drawerClose"]').focus();
        } else if (previous) this.drawerReturn?.focus();
        this.queueAuto();
    }


    renderDirection() {
        const pane = this.ui.directionPane;
        const session = this.session();
        const floor = this.currentDirectionFloor();
        const segments = floor != null ? replySegments(this.frames, floor) : [];
        const jobKey = segments.length ? segments[0].id.replace(/:\d+$/, '') : null;
        const job = jobKey ? session?.room?.direction?.[jobKey] : null;
        const isRunning = Boolean(this.directionRequest && (!this.activeDirectionJobKey || this.activeDirectionJobKey === jobKey));
        const activeFrameId = this.frame()?.id;
        const assets = this.library();
        const enabledRegex = (this.settings.regex || []).filter(rule => rule.enabled && rule.pattern).length;

        const bar = element('div', 'lv-direction-actions');
        const runBtn = button(isRunning ? '正在编排中…' : '编排当前回复', () => void this.directReply({ floor, manual: true }));
        runBtn.className = 'lv-primary';
        runBtn.disabled = this.demo || !session || !segments.length || Boolean(this.directionRequest || this.imageRequest || this.host.busy);
        const cancelBtn = button('取消当前编排', () => void this.cancelDirection({ floor }));
        cancelBtn.disabled = this.demo || !session || (!this.directionRequest && !job);
        const stateToggleBtn = button(this.showDirectionStates ? '隐藏角色状态' : '显示角色状态', () => {
            this.showDirectionStates = !this.showDirectionStates;
            this.renderDirection();
        });
        stateToggleBtn.setAttribute('aria-pressed', String(this.showDirectionStates));
        const autoWrap = element('label', 'lv-dir-auto-toggle');
        const autoCheck = element('input');
        autoCheck.type = 'checkbox';
        autoCheck.checked = Boolean(this.settings.auto);
        autoCheck.disabled = this.demo;
        autoCheck.onchange = () => {
            this.savePreferences({ ...this.settings, auto: autoCheck.checked });
            this.announce(autoCheck.checked
                ? '已开启「自动编排并生图」：酒馆正文输出完成后将自动调用副 API 编排并调用 NovelAI 生图。'
                : '已关闭「自动编排并生图」：后续回复将改为手动点击编排。');
            if (this.drawer === 'direction') this.renderDirection();
        };
        autoWrap.append(autoCheck, element('span', '', '自动编排并生图'));
        bar.append(runBtn, cancelBtn, stateToggleBtn, autoWrap);

        if (!session || !segments.length) {
            pane.replaceChildren(bar, element('p', 'lv-empty', this.demo ? '演示模式内置固定剧本，切回真实聊天后可查看正则正文与副 API 编排结果。' : '当前聊天还没有可编排的角色回复。'));
            return;
        }

        const plan = job?.plan || [];
        const spriteCount = plan.filter(item => item.kind === 'sprite').length;
        const bgCount = plan.filter(item => item.kind === 'background').length;
        const cgCount = plan.filter(item => item.kind === 'cg').length;
        const fxCount = job?.effects ? Object.keys(job.effects).length : 0;

        const head = element('div', 'lv-direction-head');
        const floorSpeaker = segments.find(seg => seg.speaker)?.speaker || session.actor || '角色回复';
        head.append(
            element('strong', '', `第 ${floor + 1} 楼 · ${floorSpeaker}（共 ${segments.length} 段）`),
            element('p', 'lv-dir-meta', this.regexError
                ? `正则处理出错：${this.regexError.message}`
                : enabledRegex > 0
                    ? `正则处理：已启用 ${enabledRegex} 条规则，下方显示清理后传给剧场与副 API 的正文。`
                    : '正则处理：未启用规则，下方显示原始分段正文。'),
            element('p', 'lv-dir-meta', isRunning
                ? '编排状态：正在调用副 API / NovelAI 编排中…'
                : !job
                    ? '编排状态：尚未编排（点击「编排当前回复」调用副 API 生成）。'
                    : job.complete
                        ? `编排状态：已完成 · 立绘 ${spriteCount} · 场景 ${bgCount} · CG ${cgCount}${fxCount ? ` · 特效 ${fxCount}` : ''}`
                        : `编排状态：未完成（已完成 ${Object.keys(job.done || {}).length}/${plan.length}）· 可继续编排或取消后重新生成。`),
        );

        const describeCue = item => {
            const v = item.visual || {};
            const parts = [];
            if (item.kind === 'sprite') {
                if (v.actor) parts.push(`角色：${v.actor}`);
                if (v.canonTag) parts.push(`同人：${v.canonTag}`);
                if (v.expression) parts.push(`表情：${v.expression}`);
                if (v.action) parts.push(`动作：${v.action}`);
                if (v.outfit) parts.push(`服装：${v.outfit}`);
                if (v.appearance) parts.push(`外观：${v.appearance}`);
            } else if (item.kind === 'background') {
                if (v.location) parts.push(`地点：${v.location}`);
                if (v.lighting) parts.push(`光照：${v.lighting}`);
                if (v.mood) parts.push(`氛围：${v.mood}`);
                if (v.layout) parts.push(`构图：${v.layout}`);
            } else {
                if (v.position) parts.push(`体位/姿势：${v.position}`);
                if (v.moment) parts.push(`瞬间：${v.moment}`);
                if (v.location) parts.push(`场景：${v.location}`);
                if (v.nsfwActive) parts.push('模式：NSFW 全 CG');
            }
            return parts.join(' ｜ ') || '（无详细视觉描述）';
        };

        const cueStatus = item => {
            if (job?.skipped?.includes(item.id)) return { text: '已跳过（第一人称玩家）', state: 'skipped' };
            if (job?.done?.[item.id] && job?.reused?.includes(item.id)) return { text: '已复用素材', state: 'reused' };
            if (job?.done?.[item.id]) return { text: '已生成并应用', state: 'done' };
            if (job?.tags?.[item.id]) return { text: '已出标签，待生图', state: 'tagged' };
            return { text: '待生成', state: 'pending' };
        };

        const list = element('div', 'lv-dir-list');
        for (const [index, segment] of segments.entries()) {
            const card = element('article', 'lv-dir-segment');
            const isCurrent = Boolean(activeFrameId && segment.frames.includes(activeFrameId));
            card.dataset.current = String(isCurrent);
            const items = plan.filter(item => item.frame === segment.id);
            const heldCg = !items.some(item => item.kind === 'cg')
                ? plan.find(item => item.kind === 'cg' && item.frame !== segment.id && item.frames?.includes(segment.id))
                : null;
            const effect = job?.effects?.[segment.id];
            if (items.length || effect) card.dataset.triggered = 'true';

            const segHead = element('div', 'lv-dir-seg-head');
            const roleText = segment.speaker || (segment.role === 'inner' ? '内心话' : '旁白');
            const title = element('strong', '', `段落 #${index + 1} · ${roleText}${isCurrent ? '（当前）' : ''}`);
            const jumpBtn = button('跳到此段', () => {
                const target = this.frames.findIndex(frame => frame.id === segment.id);
                if (target >= 0) {
                    this.jump(target);
                    this.openPane(null);
                }
            });
            segHead.append(title, jumpBtn);

            const textNode = element('div', 'lv-dir-text', segment.text);
            const cues = element('div', 'lv-dir-cues');

            if (!items.length && !heldCg && !effect) {
                cues.append(element('span', 'lv-dir-none', job ? '本段未触发立绘、场景或 CG 生成' : '尚未编排'));
            } else {
                if (heldCg) {
                    const holdRow = element('div', 'lv-dir-cue');
                    const holdTop = element('div', 'lv-dir-cue-top');
                    const holdBadge = element('span', 'lv-dir-badge', '延续当前 CG');
                    holdBadge.dataset.kind = 'cg';
                    holdTop.append(holdBadge, element('span', 'lv-dir-status', heldCg.visual?.nsfwActive ? '体位未变，保持画面' : '延续当前剧情 CG'));
                    holdRow.append(holdTop, element('p', 'lv-dir-desc', describeCue(heldCg)));
                    cues.append(holdRow);
                }
                for (const item of items) {
                    const row = element('div', 'lv-dir-cue');
                    const top = element('div', 'lv-dir-cue-top');
                    const badge = element('span', 'lv-dir-badge', KINDS[item.kind] || item.kind);
                    badge.dataset.kind = item.kind;
                    const status = cueStatus(item);
                    const stateNode = element('span', 'lv-dir-status', status.text);
                    stateNode.dataset.state = status.state;
                    top.append(badge, stateNode);
                    const assetId = job?.done?.[item.id];
                    const linked = assetId ? assets.find(asset => asset.id === assetId) : null;
                    if (!this.demo && jobKey) {
                        const regenTagBtn = button('重新生成 Tag', () => void this.regenerateTagsForItem(jobKey, item, floor));
                        regenTagBtn.disabled = Boolean(this.imageRequest || this.directionRequest || this.saving || this.suggesting);
                        top.append(regenTagBtn);
                    }
                    if (linked) {
                        top.append(element('span', 'lv-dir-asset', `素材：${linked.label}`));
                        if (linked.recipe && !this.demo) {
                            const redrawBtn = button('重绘', () => void this.redrawAsset(linked));
                            redrawBtn.disabled = Boolean(this.imageRequest || this.directionRequest || this.saving || this.suggesting);
                            top.append(redrawBtn);
                        }
                    }
                    row.append(top, element('p', 'lv-dir-desc', describeCue(item)));
                    const tag = job?.tags?.[item.id];
                    if (tag) {
                        const details = element('details', 'lv-dir-tags');
                        details.append(element('summary', '', `查看生图提示词${tag.seed != null ? `（Seed ${tag.seed}）` : ''}`));
                        details.append(
                            element('pre', '', `Positive:
${tag.positive || ''}`),
                            element('pre', '', `Negative:
${tag.negative || ''}`),
                        );
                        row.append(details);
                    }
                    cues.append(row);
                }
                if (effect) {
                    const fxRow = element('div', 'lv-dir-cue');
                    const fxTop = element('div', 'lv-dir-cue-top');
                    const fxBadge = element('span', 'lv-dir-badge', '演出特效');
                    fxBadge.dataset.kind = 'fx';
                    fxTop.append(fxBadge);
                    const fxParts = [];
                    if (effect.fx) fxParts.push(`画面：${effect.fx}`);
                    if (effect.weather) fxParts.push(`天气：${effect.weather}`);
                    if (effect.motion) fxParts.push(`动作：${effect.motion.type}${effect.motion.actor ? `(${effect.motion.actor})` : ''}`);
                    if (effect.emote) fxParts.push(`情绪：${effect.emote.type}${effect.emote.actor ? `(${effect.emote.actor})` : ''}`);
                    fxRow.append(fxTop, element('p', 'lv-dir-desc', fxParts.join(' ｜ ')));
                    cues.append(fxRow);
                }
            }

            if (this.showDirectionStates) {
                const statesBox = element('div', 'lv-dir-states');
                const spatialBox = element('div', 'lv-dir-state-block');
                spatialBox.append(
                    element('span', 'lv-dir-state-label', '角色空间状态（动作）'),
                    element('pre', 'lv-dir-state-body', segment.spatialState || '（无）'),
                );
                const appearBox = element('div', 'lv-dir-state-block');
                appearBox.append(
                    element('span', 'lv-dir-state-label', '状态与衣着（外貌）'),
                    element('pre', 'lv-dir-state-body', segment.appearanceState || '（无）'),
                );
                statesBox.append(spatialBox, appearBox);
                card.append(segHead, statesBox, textNode, cues);
            } else {
                card.append(segHead, textNode, cues);
            }
            list.append(card);
        }

        pane.replaceChildren(bar, head, list);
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
            row.append(element('strong', '', frame.role === 'choices' ? '分支选项' : (frame.speaker || (frame.role === 'inner' ? '内心话' : '旁白'))), element('span', '', frame.role === 'choices' ? (frame.choices || []).map(c => c.text).join(' / ') : frame.text));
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
            if (asset.recipe) {
                if (!this.demo) {
                    const redraw = button('按最新设置重绘', () => void this.redrawAsset(asset));
                    redraw.disabled = Boolean(this.imageRequest || this.directionRequest || this.saving || this.suggesting);
                    bar.append(redraw);
                }
                bar.append(button('复用参数', () => this.reuse(asset)));
            }
            if (!this.demo) {
                const del = button('删除', () => void this.deleteLibraryAsset(asset));
                del.className = 'lv-danger';
                del.disabled = Boolean(this.imageRequest || this.directionRequest || this.saving);
                bar.append(del);
            }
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
            input.maxLength = key === 'appearance' || key === 'layout' ? 400 : key === 'canonTag' ? 300 : 200;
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
            if (this.drawer === 'direction') this.renderDirection();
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
        const kind = form.kind.value;
        const sprite = kind === 'sprite';
        const supported = Object.entries(MODELS).filter(([id]) => !sprite || isV5(id));
        form.model.replaceChildren(...supported.map(([id, name]) => new Option(name, id)));
        const fallback = modelForKind(this.settings.novel, kind);
        form.model.value = supported.some(([id]) => id === preferred) ? preferred : fallback;
    }

    syncForm() {
        if (this.drawer === 'redraw') this.renderRedraw();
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
        const activeModel = MODELS[form.model.value] || form.model.value;
        if (!canWrite) this.ui.studioHelp.textContent = '演示素材已内置。进入酒馆聊天后可导入图片或使用 NovelAI 生图。';
        else this.ui.studioHelp.textContent = `${(this.settings.novel.sizes[kind] || SIZE[kind]).join(' × ')} · ${activeModel}${sprite ? '（V5 原生透明底）' : ''}。生成可能消耗 Anlas。`;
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
            const session = this.session();
            const viewer = session?.viewer || '';
            const cardHints = session?.cardHints || [];
            const complete = (...args) => this.host.complete(profile, ...args);
            const memory = bookAt(frame.message, this.settings.useBook);
            const worldInfo = await this.host.readWorldbooks(this.settings.worldbooks, [session.chat[frame.message]?.mes]);
            const previous = visualState(this.frames, segment.id, session?.room.direction);
            const reusable = reuseCatalog(this.library(), session?.room.direction);
            const plan = kind === 'sprite'
                ? [studioSprite(segment, form.actor.value, previous, memory, viewer, this.settings.fanworkRoster)].filter(Boolean)
                : await planReply(complete, [segment], previous, memory, { [kind]: true }, undefined, {
                    guide: this.settings.directorGuide, reusable, viewer,
                    fanworkRoster: this.settings.fanworkRoster, cardHints, worldInfo,
                });
            if (!plan.length) { this.announce('这一段没有需要生成的同类画面。'); return; }
            const reused = this.library().find(asset => asset.id === reusableAsset(plan[0], reusable));
            if (reused && this.keyId === key && this.frame()?.id === frame.id && await this.host.hasImage(reused.url)) {
                if (this.keyId === key && this.frame()?.id === frame.id) {
                    await this.applyAsset(reused, false);
                    this.announce(`已复用素材「${reused.label}」。`);
                }
                return;
            }
            const tags = await makeTags(complete, this.settings.templates[kind], plan[0], segment, memory, undefined, null, this.settings.tagGuide, viewer, {
                fanworkRoster: this.settings.fanworkRoster, cardHints, model: form.model.value, worldInfo,
            });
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



    async regenerateTagsForItem(jobKey, item, floor) {
        if (this.demo || !this.host.ready || this.directionRequest || this.imageRequest || this.suggesting || this.saving) {
            this.announce('请等待当前任务完成后再重新生成 Tag。');
            return;
        }
        const session = this.session();
        if (!session) return;
        let profile;
        try { profile = this.activeProfile(); }
        catch (error) { this.announce(error.message); return; }
        const segments = replySegments(this.frames, floor);
        const segment = segments.find(s => s.id === item.frame);
        if (!segment) { this.announce('找不到对应的正文段落。'); return; }
        this.suggesting = true;
        if (this.drawer === 'direction') this.renderDirection();
        const kind = item.kind;
        const model = modelForKind(this.settings.novel, kind);
        this.announce(`正在按最新设置重新生成${KINDS[kind]} Tag…`);
        try {
            const complete = (...args) => this.host.complete(profile, ...args);
            const memory = bookAt(floor, this.settings.useBook);
            const worldInfo = await this.host.readWorldbooks(this.settings.worldbooks, [session.chat[floor]?.mes]);
            const priorId = kind === 'sprite' ? previousSpriteId(this.frames, item, session.room ?? {}) : null;
            const prior = this.host.library().find(asset => asset.id === priorId)?.recipe;
            const priorSprite = prior ? { appearance: prior.appearance?.slice(0, 1000), tags: prior.prompt?.slice(0, 1500) } : null;
            const tags = await makeTags(complete, this.settings.templates[kind], item, segment, memory, undefined, priorSprite, this.settings.tagGuide, session.viewer || '', {
                fanworkRoster: this.settings.fanworkRoster, cardHints: session.cardHints || [], model, worldInfo,
            });
            let linkedAssetId = null;
            await this.mutateRoom(room => {
                const job = room.direction?.[jobKey];
                if (!job) return;
                job.tags ||= {};
                const oldSeed = job.tags[item.id]?.seed;
                const lockedSeed = kind === 'sprite'
                    ? (actorSpriteSeed(item.visual?.actor, room, this.host.library()) ?? oldSeed ?? crypto.getRandomValues(new Uint32Array(1))[0])
                    : (oldSeed ?? crypto.getRandomValues(new Uint32Array(1))[0]);
                job.tags[item.id] = { ...tags, seed: lockedSeed };
                linkedAssetId = job.done?.[item.id] || null;
            });
            if (linkedAssetId) {
                const existing = this.host.library().find(a => a.id === linkedAssetId);
                if (existing?.recipe) {
                    this.host.updateAsset(linkedAssetId, {
                        recipe: { ...existing.recipe, prompt: tags.positive, negative: tags.negative, model },
                    });
                }
            }
            this.announce('已按最新设置重新生成 Tag，点击「重绘」即可按新 Tag 出图。');
        } catch (error) {
            this.announce(error.message || '重新生成 Tag 失败。');
        } finally {
            this.suggesting = false;
            if (this.drawer === 'direction') this.renderDirection();
            if (this.drawer === 'redraw') this.renderRedraw();
            if (this.drawer === 'library') this.renderLibrary();
        }
    }

    async deleteLibraryAsset(asset) {
        if (!asset || this.demo || !this.host.ready) return;
        const ok = this.host.deleteAsset(asset.id);
        if (!ok) { this.announce('找不到要删除的素材。'); return; }
        if (this.reuseAssetId === asset.id) this.reuseAssetId = null;
        await this.mutateRoom(room => {
            if (room.sprite === asset.id) delete room.sprite;
            if (room.background === asset.id) delete room.background;
            if (Array.isArray(room.cast)) room.cast = room.cast.filter(member => member.id !== asset.id);
            if (room.scenes) {
                for (const scene of Object.values(room.scenes)) {
                    for (const key of ['sprite', 'background', 'cg']) {
                        if (scene?.[key] === asset.id) delete scene[key];
                    }
                }
            }
        });
        this.announce(`已从素材库删除「${asset.label}」。`);
        if (this.drawer === 'library') this.renderLibrary();
        if (this.drawer === 'direction') this.renderDirection();
    }

    renderRedraw() {
        const pane = this.ui.redrawPane;
        const drafts = new Map(Array.from(pane.querySelectorAll('textarea[data-asset]'), field => [field.dataset.asset, field.value]));
        const assets = this.pageAssets || [];
        if (!assets.length) {
            pane.replaceChildren(element('p', 'lv-empty', '当前页还没有立绘、背景或 CG。'));
            return;
        }
        const busy = Boolean(this.imageRequest || this.directionRequest || this.saving || this.suggesting);
        pane.replaceChildren(element('p', 'lv-help', this.demo
            ? '演示模式仅供预览。打开酒馆聊天后可选择对应素材重绘。'
            : '每次只生成所选的一张图，可能消耗 Anlas。将使用最新参数原地替换，复用同一素材的页面也会更新。'));
        for (const asset of assets) {
            const row = element('article', 'lv-redraw-item');
            const image = element('img', 'lv-thumb lv-thumb-' + asset.kind);
            image.src = asset.url;
            image.alt = '';
            const label = [KINDS[asset.kind], asset.actor, asset.label].filter(Boolean).join(' · ');
            const detail = element('div', 'lv-card-info');
            const model = modelForKind(this.settings.novel, asset.kind);
            detail.append(element('strong', '', label), element('span', '', MODELS[model]));
            row.append(image, detail);
            let prompt;
            if (!asset.recipe?.prompt && !this.demo) {
                prompt = element('textarea');
                prompt.dataset.asset = asset.id;
                prompt.value = drafts.get(asset.id) || '';
                prompt.rows = 2;
                prompt.maxLength = 3500;
                prompt.placeholder = '此素材没有生成记录，重绘前请填写画面提示词';
                prompt.setAttribute('aria-label', label + '提示词');
                row.append(prompt);
            }
            const redraw = button('重绘', () => {
                if (prompt && !prompt.value.trim()) { prompt.focus(); return; }
                void this.redrawAsset(prompt ? { ...asset, recipe: { prompt: prompt.value.trim() } } : asset);
            });
            redraw.className = 'lv-primary';
            redraw.disabled = this.demo || busy || !this.host.ready;
            row.append(redraw);
            pane.append(row);
        }
    }

    async redrawAsset(asset) {
        if (!asset?.recipe || this.demo || !this.host.ready || this.imageRequest || this.directionRequest || this.saving || this.suggesting) {
            if (!this.demo) this.announce('请等待当前生图或编排任务完成后再重绘。');
            return;
        }
        const kind = asset.kind;
        const model = modelForKind(this.settings.novel, kind);
        const seed = kind === 'sprite'
            ? (actorSpriteSeed(asset.actor, this.session()?.room ?? {}, this.host.library()) ?? asset.recipe.seed)
            : '';
        const values = {
            kind,
            label: asset.label,
            actor: asset.actor || asset.recipe.actor || '',
            appearance: asset.recipe.appearance || '',
            prompt: asset.recipe.prompt || '',
            negative: asset.recipe.negative || '',
            model,
            seed,
            ...(asset.recipe.nsfwActive ? { nsfwActive: true } : {}),
        };
        let payload;
        try { payload = buildImageRequest(values, this.settings.novel); }
        catch (error) { this.announce(error.message); return; }
        const controller = new AbortController();
        this.imageRequest = controller;
        if (this.drawer === 'redraw') this.renderRedraw();
        if (this.drawer === 'library') this.renderLibrary();
        if (this.drawer === 'direction') this.renderDirection();
        this.announce(`正在按最新设置重绘${KINDS[kind]}「${asset.label}」…`);
        try {
            const dataUrl = await this.host.generate(payload, controller.signal);
            controller.signal.throwIfAborted();
            const url = await this.host.saveImage(dataUrl, controller.signal);
            controller.signal.throwIfAborted();
            const recipe = { ...asset.recipe, ...values, model, seed: payload.seed };
            if (!this.host.updateAsset(asset.id, { url, recipe })) throw new Error('原素材已移除，未替换其他图片。');
            this.announce(`已重绘并更新「${asset.label}」（${MODELS[model] || model}）。`);
        } catch (error) {
            this.announce(controller.signal.aborted ? '已取消重绘。' : error.message || '重绘失败。');
        } finally {
            this.imageRequest = null;
            this.paint();
            if (this.drawer === 'redraw') this.renderRedraw();
            if (this.drawer === 'library') this.renderLibrary();
            if (this.drawer === 'direction') this.renderDirection();
        }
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
