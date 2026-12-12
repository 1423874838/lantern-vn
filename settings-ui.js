import { KINDS, MODELS } from './story.js';
import { apiEndpoint, composeDecisionPrompt, composeTagPrompt, DEFAULT_TEMPLATES, DIRECTOR_GUIDE, filterText, readKey, remembersKey, SAMPLERS, saveKey, SCHEDULES, TAG_WRITING_GUIDE, TYPEWRITER_SPEEDS, validateRegex } from './preferences.js';
import { isV5 } from './providers.js';

const sections = { general: '演出', regex: '正则', novel: 'NovelAI', api: '副 API', templates: '生图提示词' };

function node(tag, text) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    return element;
}

export function showSettings(container, theater, selected = 'general') {
    theater.settingsTab = selected;
    const prefs = theater.settings;
    const tabs = node('nav');
    tabs.className = 'lv-filter lv-settings-tabs';
    const form = node('form');
    form.className = 'lv-settings-form';
    for (const [id, title] of Object.entries(sections)) {
        const tab = node('button', title);
        tab.type = 'button';
        tab.setAttribute('aria-pressed', String(selected === id));
        tab.onclick = () => showSettings(container, theater, id);
        tabs.append(tab);
    }
    container.replaceChildren(tabs, form);

    function add(label, type, value, config = {}) {
        const wrap = node('label');
        wrap.className = type === 'checkbox' ? 'lv-check' : 'lv-field';
        const input = node(type === 'textarea' || type === 'select' ? type : 'input');
        if (input.tagName === 'INPUT') input.type = type;
        if (config.options) for (const [id, title] of Object.entries(config.options)) input.add(new Option(title, id));
        if (type === 'checkbox') input.checked = !!value;
        else input.value = value ?? '';
        for (const [key, val] of Object.entries(config)) if (key !== 'options') input[key] = val;
        wrap.append(...(type === 'checkbox' ? [input, node('span', label)] : [node('span', label), input]));
        form.append(wrap);
        return input;
    }

    function help(message) {
        const p = node('p', message);
        p.className = 'lv-help';
        form.append(p);
        return p;
    }
    function action(label, click) {
        const button = node('button', label);
        button.type = 'button';
        button.onclick = click;
        form.append(button);
        return button;
    }
    function save(callback) {
        const button = node('button', '保存设置');
        button.type = 'submit';
        button.className = 'lv-primary';
        form.append(button);
        form.onsubmit = event => {
            event.preventDefault();
            try {
                const next = structuredClone(theater.settings);
                callback(next);
                theater.savePreferences(next);
                showSettings(container, theater, selected);
                theater.announce('设置已保存。');
            } catch (error) { theater.announce(error.message); }
        };
    }

    if (selected === 'general') {
        const typewriter = add('打字机文字速度', 'select', String(prefs.typewriterSpeed), { options: TYPEWRITER_SPEEDS });
        const stageEffects = add('启用 Galgame 演出特效（转场、震动、闪光、立绘动作与情绪气泡）', 'checkbox', prefs.stageEffects);
        const ambientParticles = add('启用环境氛围粒子（雨丝、飘雪、落樱、萤火、光尘）', 'checkbox', prefs.ambientParticles);
        const autoInferEffects = add('自动从台词与场景推断轻量演出与天气', 'checkbox', prefs.autoInferEffects);
        const auto = add('自动编排并生图（酒馆正文输出完成后自动调用副 API 编排并调用 NovelAI 生图）', 'checkbox', prefs.auto);
        const useBook = add('读取柏宝书的人物和场景资料', 'checkbox', prefs.useBook);
        const selectedWorldbooks = new Set(prefs.worldbooks || []);
        const wbBox = node('details');
        wbBox.className = 'lv-advanced';
        wbBox.open = selectedWorldbooks.size > 0;
        const wbSummary = node('summary', `读取酒馆世界书发给副 API（已选 ${selectedWorldbooks.size} 本）`);
        const wbList = node('div');
        wbList.className = 'lv-worldbook-list';
        const renderWbList = names => {
            wbSummary.textContent = `读取酒馆世界书发给副 API（已选 ${selectedWorldbooks.size} 本）`;
            if (!names.length) {
                const empty = node('p', theater.demo ? '演示模式不可读取酒馆世界书。' : '暂未检测到可用世界书，请确认酒馆已导入世界书后点击刷新。');
                empty.className = 'lv-help';
                wbList.replaceChildren(empty);
                return;
            }
            wbList.replaceChildren(...names.map(name => {
                const row = node('label');
                row.className = 'lv-check';
                const cb = node('input');
                cb.type = 'checkbox';
                cb.checked = selectedWorldbooks.has(name);
                cb.onchange = () => {
                    if (cb.checked) selectedWorldbooks.add(name);
                    else selectedWorldbooks.delete(name);
                    wbSummary.textContent = `读取酒馆世界书发给副 API（已选 ${selectedWorldbooks.size} 本）`;
                };
                row.append(cb, node('span', name));
                return row;
            }));
        };
        const refreshWb = async () => {
            if (theater.demo) { renderWbList([]); return; }
            wbList.replaceChildren(node('p', '正在读取世界书列表…'));
            const names = await theater.host.listWorldbooks();
            renderWbList(names);
        };
        const wbRefreshBtn = node('button', '刷新世界书列表');
        wbRefreshBtn.type = 'button';
        wbRefreshBtn.onclick = () => void refreshWb();
        wbBox.append(wbSummary, wbList, wbRefreshBtn);
        form.append(wbBox);
        void refreshWb();
        const speed = add('自动播放基础停留时间（毫秒）', 'number', prefs.autoplayMs, { min: 500, max: 10000, step: 100, required: true });
        const kindFields = Object.fromEntries(Object.entries(KINDS).map(([key, label]) => [key, add(`编排时生成${label}`, 'checkbox', prefs.kinds[key])]));
        help('自动编排只处理剧场打开后收到的完整回复。手动编排处理当前回复。发生变化的项目才请求生图，可能消耗 Anlas。桌面快捷键：Space/→ 推进、← 回退、A 自动、按住 Ctrl 快进、H 隐藏界面。');
        action('查看当前编排', () => theater.openPane('direction'));
        action('编排当前回复', () => void theater.directReply({ manual: true })).disabled = theater.demo;
        action('取消当前编排', () => void theater.cancelDirection()).disabled = theater.demo;
        save(next => {
            next.typewriterSpeed = Number(typewriter.value);
            next.stageEffects = stageEffects.checked;
            next.ambientParticles = ambientParticles.checked;
            next.autoInferEffects = autoInferEffects.checked;
            next.auto = auto.checked;
            next.useBook = useBook.checked;
            next.worldbooks = Array.from(selectedWorldbooks);
            next.autoplayMs = speed.valueAsNumber;
            next.kinds = Object.fromEntries(Object.entries(kindFields).map(([key, input]) => [key, input.checked]));
        });
    } else if (selected === 'regex') {
        const drafts = structuredClone(prefs.regex);
        const list = node('div');
        list.className = 'lv-regex-list';
        form.append(list);
        function render() {
            list.replaceChildren(...drafts.map((rule, index) => {
                const row = node('div');
                row.className = 'lv-regex-row';
                const field = (name, value, property) => {
                    const label = node('label', name);
                    const input = node('input');
                    input.value = value;
                    input.maxLength = property === 'flags' ? 7 : 1000;
                    input.oninput = () => { rule[property] = input.value; };
                    label.append(input);
                    return label;
                };
                const enabled = node('input');
                enabled.type = 'checkbox';
                enabled.checked = rule.enabled;
                enabled.setAttribute('aria-label', `启用规则 ${index + 1}`);
                enabled.onchange = () => { rule.enabled = enabled.checked; };
                const remove = node('button', '移除');
                remove.type = 'button';
                remove.onclick = () => { drafts.splice(index, 1); render(); };
                row.append(enabled, field('表达式', rule.pattern, 'pattern'), field('标志', rule.flags, 'flags'),
                    field('替换文本', rule.replacement, 'replacement'), remove);
                return row;
            }));
        }
        render();
        action('添加规则', () => {
            if (drafts.length >= 30) return;
            drafts.push({ enabled: true, pattern: '', flags: 'g', replacement: '' });
            render();
            list.lastElementChild.querySelector('input:not([type=checkbox])').focus();
        });
        help('按列表顺序清理剧场正文，替换文本留空即删除。输入表达式本身，无需两侧斜杠。酒馆原消息不变。');
        const sample = add('测试正文', 'textarea', '', { rows: 3, maxLength: 10000 });
        const sampleResult = node('pre');
        sampleResult.className = 'lv-sample';
        function validate() { drafts.forEach(rule => validateRegex(rule.pattern, rule.flags)); }
        action('测试正则', async () => {
            try {
                validate();
                const [result] = await filterText([sample.value], drafts);
                sampleResult.textContent = result || '（空）';
            } catch (error) { sampleResult.textContent = error.message; }
        });
        form.append(sampleResult);
        save(next => { validate(); next.regex = drafts; });
    } else if (selected === 'novel') {
        const options = prefs.novel;
        const positive = add('立绘 / CG 固定正面提示词（V5）', 'textarea', options.positive, { rows: 3, maxLength: 2500 });
        const negative = add('立绘 / CG 固定负面提示词（V5）', 'textarea', options.negative, { rows: 3, maxLength: 2500 });
        const backgroundPositive = add('场景背景固定正面提示词（V4 / V4.5）', 'textarea', options.backgroundPositive, { rows: 3, maxLength: 2500 });
        const backgroundNegative = add('场景背景固定负面提示词（V4 / V4.5）', 'textarea', options.backgroundNegative, { rows: 3, maxLength: 2500 });
        const spriteModel = add('立绘模型（V5 原生透明底）', 'select', options.spriteModel, { options: Object.fromEntries(Object.entries(MODELS).filter(([id]) => isV5(id))) });
        const cgModel = add('角色 CG 模型（默认 V5）', 'select', options.cgModel, { options: MODELS });
        const backgroundModel = add('场景背景模型（默认 V4.5）', 'select', options.backgroundModel, { options: MODELS });
        const sampler = add('采样器', 'select', options.sampler, { options: SAMPLERS });
        const scheduler = add('噪声调度（V5 固定 Karras）', 'select', options.scheduler, { options: Object.fromEntries(SCHEDULES.map(id => [id, id])) });
        const steps = add('步数', 'number', options.steps, { min: 1, max: 50, required: true });
        const scale = add('提示词引导强度', 'number', options.scale, { min: 1, max: 10, step: 0.1, required: true });
        const sizes = Object.fromEntries(Object.entries(KINDS).map(([kind, label]) => [kind, ['宽', '高'].map((axis, i) =>
            add(`${label}${axis}度`, 'number', options.sizes[kind][i], { min: 64, max: 2048, step: 64, required: true }))]));
        const key = add('NovelAI Key（V5 / V4 通用）', 'password', readKey('novelai'), { maxLength: 500, autocomplete: 'off' });
        const remember = add('在当前设备记住 NovelAI Key', 'checkbox', remembersKey('novelai'));
        help('立绘（V5 原生透明底）与角色 CG（V5 完整场景，不设透明底）默认使用 V5；场景背景默认使用 V4.5。填写此处的 NovelAI Key 后，V5 与 V4.5 均经酒馆 /proxy 或自动回退直连官方接口生成。修改此页参数后，可在素材库或「当前编排」点击「按最新设置重绘」原地更新已有图片。');
        save(next => {
            const dimensions = Object.fromEntries(Object.entries(sizes).map(([kind, fields]) => [kind, fields.map(field => field.valueAsNumber)]));
            for (const [kind, [width, height]] of Object.entries(dimensions)) if (width * height > 3145728) throw new Error(`${KINDS[kind]}的总像素不能超过 3,145,728。`);
            saveKey('novelai', key.value.trim(), remember.checked);
            next.novel = {
                positive: positive.value.trim(), negative: negative.value.trim(),
                backgroundPositive: backgroundPositive.value.trim(), backgroundNegative: backgroundNegative.value.trim(),
                model: backgroundModel.value,
                spriteModel: spriteModel.value,
                cgModel: cgModel.value,
                backgroundModel: backgroundModel.value,
                sampler: sampler.value, scheduler: scheduler.value, steps: steps.valueAsNumber, scale: scale.valueAsNumber, sizes: dimensions,
            };
        });
    } else if (selected === 'api') {
        const active = prefs.profiles.find(profile => profile.id === prefs.activeProfile);
        const selector = add('副 API 配置', 'select', active?.id ?? '', { options: { '': '新建配置', ...Object.fromEntries(prefs.profiles.map(p => [p.id, p.name])) } });
        const existing = prefs.profiles.find(p => p.id === selector.value);
        selector.onchange = () => {
            theater.savePreferences({ ...prefs, activeProfile: selector.value });
            showSettings(container, theater, selected);
        };
        const name = add('配置名', 'text', existing?.name, { maxLength: 60, required: true });
        const endpoint = add('OpenAI 兼容地址', 'text', existing?.endpoint, { placeholder: 'https://example.com/v1', maxLength: 300, required: true });
        const model = add('模型 ID', 'text', existing?.model, { maxLength: 160, required: true });
        const key = add('API Key', 'password', existing ? readKey(existing.id) : '', { maxLength: 1000, autocomplete: 'off' });
        const remember = add('在当前设备记住副 API Key', 'checkbox', existing && remembersKey(existing.id));
        help('副 API 接收清理后的剧情和选定的视觉资料。只在测试或编排时发出请求，密钥不会存进酒馆设置。');
        action('测试连接', async () => {
            if (!form.reportValidity()) return;
            try {
                await theater.host.complete({ endpoint: endpoint.value.trim(), model: model.value.trim() }, 'Return only OK.', { test: true }, null, { key: key.value.trim(), maxTokens: 16 });
                theater.announce('副 API 已返回响应。');
            } catch (error) { theater.announce(error.message); }
        });
        action('移除此配置', () => {
            if (!existing) return;
            saveKey(existing.id, '', false);
            theater.savePreferences({ ...prefs, activeProfile: '', profiles: prefs.profiles.filter(profile => profile.id !== existing.id) });
            showSettings(container, theater, selected);
        }).disabled = !existing;
        save(next => {
            const id = existing?.id || crypto.randomUUID();
            const value = { id, name: name.value.trim(), endpoint: endpoint.value.trim(), model: model.value.trim() };
            if (!value.name || !value.model) throw new Error('请填写配置名和模型 ID。');
            apiEndpoint(value.endpoint);
            saveKey(id, key.value.trim(), remember.checked);
            next.profiles = [...next.profiles.filter(profile => profile.id !== id), value];
            next.activeProfile = id;
        });
    } else {
        const rosterDrafts = structuredClone(prefs.fanworkRoster || []);
        const rosterBox = node('details');
        rosterBox.className = 'lv-advanced';
        rosterBox.open = rosterDrafts.length > 0;
        rosterBox.append(node('summary', `同人角色标签词典（已配置 ${rosterDrafts.length} 名）`));
        const rosterList = node('div');
        rosterList.className = 'lv-roster-list';
        const renderRoster = () => {
            rosterBox.querySelector('summary').textContent = `同人角色标签词典（已配置 ${rosterDrafts.length} 名）`;
            rosterList.replaceChildren(...rosterDrafts.map((entry, index) => {
                const card = node('div');
                card.className = 'lv-roster-row';
                const field = (labelText, value, prop, placeholder, maxLength = 300) => {
                    const wrap = node('label');
                    wrap.className = 'lv-field';
                    const input = node('input');
                    input.value = value || '';
                    input.placeholder = placeholder;
                    input.maxLength = maxLength;
                    input.oninput = () => { entry[prop] = input.value; };
                    wrap.append(node('span', labelText), input);
                    return wrap;
                };
                const remove = node('button', '移除角色');
                remove.type = 'button';
                remove.onclick = () => { rosterDrafts.splice(index, 1); renderRoster(); };
                card.append(
                    field('角色名（与剧情/酒馆一致）', entry.name, 'name', '例如 千早爱音', 80),
                    field('Danbooru 角色与作品标签（空格分隔）', entry.canonTag, 'canonTag', '例如 chihaya anon, bang dream! it\'s mygo!!!!!', 300),
                    field('外貌与防混淆补强（可选）', entry.traits, 'traits', '例如 pink hair, long hair, grey eyes, hairclip', 400),
                    field('AU 换装时排除的原默认服（可选）', entry.defaultOutfitExclude, 'defaultOutfitExclude', '例如 school uniform, blazer, plaid skirt', 300),
                    remove,
                );
                return card;
            }));
        };
        renderRoster();
        const addRosterBtn = node('button', '添加同人角色映射');
        addRosterBtn.type = 'button';
        addRosterBtn.onclick = () => {
            if (rosterDrafts.length >= 40) return;
            rosterDrafts.push({ name: '', canonTag: '', traits: '', defaultOutfitExclude: '' });
            rosterBox.open = true;
            renderRoster();
            rosterList.lastElementChild?.querySelector('input')?.focus();
        };
        const rosterHelp = node('p', '优先匹配此处登记的同人角色 Danbooru 标签（建议使用空格分隔以适配 V5），编排立绘与 CG 时自动注入，防止冷门或换装角色走形。');
        rosterHelp.className = 'lv-help';
        rosterBox.append(rosterHelp, rosterList, addRosterBtn);
        form.append(rosterBox);

        const decision = add('副 API · 逐段判定指导词', 'textarea', prefs.directorGuide, { rows: 8, required: true, maxLength: 10000 });
        const common = add('副 API · 三类生图共用写法', 'textarea', prefs.tagGuide, { rows: 6, required: true, maxLength: 10000 });
        const prompts = Object.fromEntries(Object.entries(KINDS).map(([kind, label]) => [kind, add(`${label}提示词`, 'textarea', prefs.templates[kind], { rows: 7, required: true, maxLength: 10000 })]));
        help('判定请求使用逐段判定指导词。生图标签请求使用对应素材提示词和共用写法。下方可展开查看实际发送的系统提示词（包含 JSON 输出格式）。');
        const preview = node('details');
        preview.className = 'lv-advanced lv-prompt-preview';
        preview.append(node('summary', '预览发给副 API 的系统提示词'));
        const target = node('select');
        target.setAttribute('aria-label', '预览请求类型');
        for (const [id, name] of Object.entries({ decision: '逐段判定', ...KINDS })) target.add(new Option(name, id));
        const output = node('textarea');
        output.setAttribute('aria-label', '完整系统提示词');
        output.readOnly = true;
        output.rows = 12;
        const refresh = () => {
            output.value = target.value === 'decision' ? composeDecisionPrompt(decision.value.trim())
                : composeTagPrompt(prompts[target.value].value.trim(), common.value.trim(), target.value);
        };
        for (const field of [decision, common, ...Object.values(prompts)]) field.addEventListener('input', refresh);
        target.addEventListener('change', refresh);
        preview.append(target, output);
        form.append(preview);
        refresh();
        action('载入新版默认提示词', () => {
            decision.value = DIRECTOR_GUIDE;
            common.value = TAG_WRITING_GUIDE;
            for (const [kind, field] of Object.entries(prompts)) field.value = DEFAULT_TEMPLATES[kind];
            refresh();
        });
        save(next => {
            next.fanworkRoster = rosterDrafts
                .filter(entry => entry.name.trim())
                .map(entry => ({
                    name: entry.name.trim().slice(0, 80),
                    canonTag: entry.canonTag.trim().slice(0, 300),
                    traits: entry.traits.trim().slice(0, 400),
                    defaultOutfitExclude: entry.defaultOutfitExclude.trim().slice(0, 300),
                }));
            next.directorGuide = decision.value.trim() || DIRECTOR_GUIDE;
            next.tagGuide = common.value.trim() || TAG_WRITING_GUIDE;
            next.templates = Object.fromEntries(Object.entries(prompts).map(([kind, field]) => [kind, field.value.trim() || DEFAULT_TEMPLATES[kind]]));
        });
    }
}
