import { artworkFor, buildImageRequest, buildStory, KINDS, MODELS, SIZE } from './story.js';
import { createHost, cutoutSprite, demoAssets, demoChat, readImage } from './host.js';

const markup = `
<div class="lv-app">
    <header class="lv-top">
        <div class="lv-brand"><span class="lv-logo" aria-hidden="true">✦</span><div><strong>灯影剧场</strong><span class="lv-english">LANTERN VN</span></div></div>
        <div class="lv-heading"><strong data-ui="title"></strong><span data-ui="source"></span></div>
        <nav class="lv-tools" aria-label="剧场工具">
            <button type="button" data-action="history">回看</button>
            <button type="button" data-action="library">素材<span class="lv-tool-suffix">库</span></button>
            <button type="button" class="lv-studio-button" data-action="studio"><span aria-hidden="true">✦</span> 生图</button>
            <button type="button" class="lv-close" data-action="exit" aria-label="返回酒馆" title="返回酒馆（Esc）">×</button>
        </nav>
    </header>
    <main class="lv-stage" aria-label="演出舞台">
        <img class="lv-background" data-ui="background" alt="" hidden>
        <div class="lv-light"></div>
        <img class="lv-sprite" data-ui="sprite" alt="" hidden>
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
        <div class="lv-drawer-body" data-ui="libraryPane" hidden>
            <div class="lv-filter" aria-label="素材分类">
                <button type="button" data-filter="all" aria-pressed="true">全部</button>
                <button type="button" data-filter="sprite" aria-pressed="false">立绘</button>
                <button type="button" data-filter="background" aria-pressed="false">背景</button>
                <button type="button" data-filter="cg" aria-pressed="false">CG</button>
            </div>
            <label class="lv-check"><input type="checkbox" data-ui="cue"> 本聊天启用模型演出标记</label>
            <button type="button" class="lv-inline" data-action="clearScene" data-ui="clearScene" hidden>清除此幕的手动素材</button>
            <div class="lv-gallery" data-ui="gallery"></div>
        </div>
        <div class="lv-drawer-body" data-ui="studioPane" hidden>
            <form class="lv-studio-form" data-ui="studioForm">
                <label class="lv-field">素材类型<select name="kind"><option value="sprite">角色立绘差分</option><option value="background">场景背景</option><option value="cg" selected>剧情 CG</option></select></label>
                <label class="lv-field">素材名<input name="label" maxlength="64" required placeholder="例如 微笑、车站夜景"></label>
                <label class="lv-field" data-ui="actorField" hidden>角色名<input name="actor" maxlength="64" placeholder="与酒馆角色名一致"></label>
                <label class="lv-field" data-ui="appearanceField">角色外观标签<textarea name="appearance" rows="2" maxlength="1000" placeholder="发色、发型、眼睛、服装。制作差分时保留这些标签。"></textarea></label>
                <label class="lv-field">画面提示词<textarea name="prompt" rows="3" maxlength="1500" placeholder="用英文标签描述构图、场景、表情或动作"></textarea></label>
                <button type="button" data-action="suggest" class="lv-inline">从当前台词起草提示词</button>
                <details class="lv-advanced"><summary>NovelAI 参数</summary>
                    <label class="lv-field">模型<select name="model"></select></label>
                    <label class="lv-field">负向提示词<textarea name="negative" rows="2" maxlength="1000"></textarea></label>
                    <label class="lv-field">种子<input name="seed" type="number" min="0" max="4294967295" step="1" placeholder="留空随机"></label>
                </details>
                <label class="lv-check" data-ui="cutoutField" hidden><input name="cutout" type="checkbox" checked> 生成绿幕并尝试抠为透明 PNG</label>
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

const paneTitles = { history: '剧情回看', library: '素材库', studio: 'NovelAI 生图' };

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
        this.filter = 'all';
        this.pending = null;
        this.awaiting = null;
        this.drafts = new Map();
        const form = this.ui.studioForm.elements;
        for (const [id, name] of Object.entries(MODELS)) form.model.add(new Option(name, id));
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
        form.kind.addEventListener('change', () => this.syncForm());
        this.ui.cue.addEventListener('change', () => void this.mutateRoom(room => { room.cues = this.ui.cue.checked; }));
        this.ui.file.addEventListener('change', () => void this.importFile(this.ui.file.files[0]));
        for (const node of [this.ui.sprite, this.ui.background, this.ui.cg]) {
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
        if (standalone) this.announce('此页面是独立演示。接入酒馆后可返回原聊天。');
        else this.dialog.close();
    }

    session() {
        if (!this.demo) return this.host.session();
        return {
            key: 'demo', title: '雨夜来信', chat: this.previewChat, actor: '林汐',
            room: { sprite: 'demo-sprite', background: 'demo-bg' },
        };
    }

    library() { return this.demo ? demoAssets : this.host.library(); }
    frame() { return this.frames[this.cursor]; }

    refresh(force = false) {
        if (!this.dialog.open) return;
        const session = this.session();
        const chat = session?.chat ?? [];
        const key = session?.key ?? '';
        const changed = this.keyId !== key;
        const messages = chat.map(item => [item?.mes, item?.name, item?.is_user, item?.is_system, item?.send_date]);
        const edited = changed || messages.length !== this.cache.length || messages.some((row, i) => row.some((value, j) => value !== this.cache[i]?.[j]));
        if (edited || force) {
            const previous = this.frame()?.id;
            const latestMessage = this.frames.at(-1)?.message ?? -1;
            const atEnd = this.cursor >= this.frames.length - 1;
            const hadFrames = this.frames.length > 0;
            this.frames = buildStory(chat);
            this.cache = messages;
            if (changed) {
                const saved = this.drafts.get(key) ?? '';
                if (this.keyId) this.drafts.set(this.keyId, this.ui.input.value);
                this.ui.input.value = saved;
                this.awaiting = null;
                this.hiddenCg = null;
                this.keyId = key;
                let position;
                try { position = localStorage.getItem(`lantern-vn:${key}`); } catch {}
                const remembered = this.frames.findIndex(frame => frame.id === position);
                const firstOfLatest = this.frames.findIndex(frame => frame.message === this.frames.at(-1)?.message);
                this.cursor = remembered >= 0 ? remembered : key === 'demo' ? 0 : Math.max(0, firstOfLatest);
            } else {
                const current = this.frames.findIndex(frame => frame.id === previous);
                this.cursor = current >= 0 ? current : Math.min(this.cursor, Math.max(0, this.frames.length - 1));
                if (this.awaiting) {
                    const next = this.frames.findIndex(frame => frame.message >= this.awaiting.from && frame.role !== 'player');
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
    }

    paint() {
        const frame = this.frame();
        const session = this.session();
        const assets = this.library();
        const art = artworkFor(frame, session?.room ?? {}, assets);
        if (this.hiddenCg === frame?.id) art.cg = null;
        const shown = art.cg || art.background;
        showImage(this.ui.background, art.background);
        showImage(this.ui.sprite, art.cg ? null : art.sprite);
        showImage(this.ui.cg, art.cg);
        this.ui.scene.textContent = shown?.label || '舞台';
        this.dialog.querySelector('[data-action="hideCg"]').hidden = !art.cg;
        this.ui.title.textContent = session?.title || '未打开聊天';
        this.ui.title.title = this.ui.title.textContent;
        this.ui.source.textContent = this.demo ? '示例剧本' : session?.actor || '当前酒馆聊天';
        this.ui.speaker.textContent = frame?.speaker || '旁白';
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
        this.autoTimer = setTimeout(() => this.jump(this.cursor + 1), Math.min(9500, 1900 + 68 * this.frame().text.length));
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
            this.previewChat.push({ name: '你', is_user: true, mes: text }, { name: '林汐', mes: '“好。那就从写下这封信的那天说起吧。”' });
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
            row.append(element('strong', '', frame.speaker), element('span', '', frame.text));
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
        const library = this.library().filter(asset => this.filter === 'all' || asset.kind === this.filter);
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
            }
            if (asset.recipe) bar.append(button('复用参数', () => this.reuse(asset)));
            tile.append(art, detail, bar);
            return tile;
        }));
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
        values.cutout = values.kind === 'sprite' && this.ui.studioForm.elements.cutout.checked;
        return values;
    }

    syncForm() {
        const form = this.ui.studioForm.elements;
        const kind = form.kind.value;
        const sprite = kind === 'sprite';
        this.ui.actorField.hidden = !sprite;
        this.ui.appearanceField.hidden = kind === 'background';
        this.ui.cutoutField.hidden = !sprite;
        if (sprite && !form.actor.value) form.actor.value = this.frame()?.actor || this.session()?.actor || '';
        const canWrite = !this.demo && this.host.ready;
        const working = !!this.imageRequest || this.saving || this.suggesting;
        this.ui.generate.disabled = !canWrite || working;
        this.ui.import.disabled = !canWrite || working;
        this.ui.studioPane.querySelector('[data-action="suggest"]').disabled = !canWrite || working || !this.frame();
        this.ui.cancelImage.hidden = !this.imageRequest;
        if (!canWrite) this.ui.studioHelp.textContent = '演示素材已内置。进入酒馆聊天后可导入图片或使用 NovelAI 生图。';
        else this.ui.studioHelp.textContent = `${SIZE[kind].join(' × ')} · 单张生成。读取酒馆已保存的 NovelAI 密钥，生成可能消耗 Anlas。`;
        this.renderPending();
    }

    reuse(asset) {
        const form = this.ui.studioForm.elements;
        const values = asset.recipe;
        for (const name of ['kind', 'actor', 'appearance', 'prompt', 'negative', 'model', 'seed']) {
            if (values[name] != null) form[name].value = values[name];
        }
        form.cutout.checked = values.cutout;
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
            const text = this.frames.slice(Math.max(0, this.cursor - 2), this.cursor + 1).map(item => `${item.speaker}：${item.text}`).join('\n');
            const proposal = await this.host.suggest(kind, text);
            if (this.keyId === key && form.kind.value === kind && form.prompt.value === original) form.prompt.value = proposal;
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
        let payload;
        try { payload = buildImageRequest(values); }
        catch (error) { this.announce(error.message); return; }
        const controller = new AbortController();
        this.imageRequest = controller;
        this.syncForm();
        this.announce('正在请求 NovelAI 生成图片…');
        try {
            const image = await this.host.generate(payload, controller.signal);
            const { dataUrl, keyed } = values.cutout ? await cutoutSprite(image) : { dataUrl: image, keyed: false };
            controller.signal.throwIfAborted();
            const recipe = { ...values, seed: payload.seed };
            this.pending = { dataUrl, recipe, keyed, values };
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
        const extra = pending.recipe?.cutout ? (pending.keyed ? ' · 已尝试抠图' : ' · 绿幕不足，保留原图') : '';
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
