import { KINDS, MODELS } from './story.js';
import { apiEndpoint, BACKGROUND_PARAMS, composeBatchTagPrompt, composeDecisionPrompt, composeTagPrompt, DEFAULT_TEMPLATES, DIALOGUE_FONT_SIZES, DIRECTOR_GUIDE, filterText, readKey, remembersKey, SAMPLERS, saveKey, SCHEDULES, STORY_RULES, TAG_WRITING_GUIDE, TYPEWRITER_SPEEDS, validateRegex } from './preferences.js';
import { isV5 } from './providers.js';

const sections = { general: '演出', regex: '正则', novel: 'NovelAI', api: '副 API', templates: '生图提示词' };

function node(tag, text) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    return element;
}

export function showSettings(container, theater, selected = 'general') {
    theater.balanceRequest?.abort();
    theater.modelLookup?.abort();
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

    function add(label, type, value, config = {}, parent = form) {
        const wrap = node('label');
        wrap.className = type === 'checkbox' ? 'lv-check' : 'lv-field';
        const input = node(type === 'textarea' || type === 'select' ? type : 'input');
        if (input.tagName === 'INPUT') input.type = type;
        if (config.options) for (const [id, title] of Object.entries(config.options)) input.add(new Option(title, id));
        if (type === 'checkbox') input.checked = !!value;
        else input.value = value ?? '';
        for (const [key, val] of Object.entries(config)) if (key !== 'options') input[key] = val;
        wrap.append(...(type === 'checkbox' ? [input, node('span', label)] : [node('span', label), input]));
        parent.append(wrap);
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
        const fontSize = add('对话框字号', 'select', prefs.dialogueFontSize, { options: DIALOGUE_FONT_SIZES });
        help('每页最多显示两行。长段落会自动翻页显示，编排和演出仍按原段落处理。');
        const typewriter = add('打字机文字速度', 'select', String(prefs.typewriterSpeed), { options: TYPEWRITER_SPEEDS });
        const stageEffects = add('启用 Galgame 演出特效（转场、震动、闪光、立绘动作与情绪气泡）', 'checkbox', prefs.stageEffects);
        const mangaEffects = add('成人场景漫画拟声词与爱心（每个 2 秒，最多同时 10 个）', 'checkbox', prefs.mangaEffects);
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
            next.dialogueFontSize = Number(fontSize.value);
            next.typewriterSpeed = Number(typewriter.value);
            next.stageEffects = stageEffects.checked;
            next.mangaEffects = mangaEffects.checked;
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
        action('添加正文提取规则', () => {
            if (drafts.length + STORY_RULES.length > 30) return theater.announce('正则规则最多 30 条。');
            for (const rule of STORY_RULES) {
                if (!drafts.some(item => item.pattern === rule.pattern && item.enabled)) drafts.push({ ...rule });
            }
            render();
        });
        help('正则只用于编排分句。状态和选项从原文读取，酒馆消息不变。预设保留 ta_zh、details、ta_choices 并移除 bbi_image。若替换旧规则，请先停用旧的提取或删除规则。');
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
        const key = add('NovelAI Key', 'password', readKey('novelai'), { maxLength: 500, autocomplete: 'off' });
        const remember = add('在当前设备记住 NovelAI Key', 'checkbox', remembersKey('novelai'));
        const account = node('div');
        account.className = 'lv-account';
        const info = node('div');
        info.setAttribute('aria-live', 'polite');
        const refresh = node('button', '刷新余额');
        refresh.type = 'button';
        account.append(info, refresh);
        form.append(account);
        function resetBalance() {
            theater.balanceRequest?.abort();
            info.textContent = key.value.trim() ? '点击刷新查询当前密钥的额度与点数。' : '填写密钥后可查询免费额度与 Anlas。';
            refresh.disabled = !key.value.trim();
        }
        async function queryBalance() {
            theater.balanceRequest?.abort();
            const controller = new AbortController();
            theater.balanceRequest = controller;
            refresh.disabled = true;
            info.textContent = '正在读取余额…';
            try {
                const result = await theater.host.novelBalance(key.value, controller.signal);
                if (controller.signal.aborted) return;
                const points = n => n === null ? '未返回' : n.toLocaleString();
                const quota = result.unavailable ? '暂不可用' : result.percent === null ? '未返回' : result.percent + '%';
                info.replaceChildren(
                    node('strong', 'V5 免费额度 ' + quota + (result.extra ? ' · 额外 ' + result.extra + '%' : '')),
                    node('strong', 'Anlas ' + points(result.total)),
                    node('span', '订阅 ' + points(result.fixed) + ' · 购买 ' + points(result.purchased)),
                );
            } catch (error) {
                if (!controller.signal.aborted) info.textContent = error.message;
            } finally {
                if (!controller.signal.aborted) refresh.disabled = false;
            }
        }
        key.oninput = resetBalance;
        refresh.onclick = queryBalance;
        resetBalance();
        if (key.value.trim()) void queryBalance();

        const nav = node('nav');
        nav.className = 'lv-novel-tabs';
        nav.setAttribute('aria-label', '生图参数分组');
        form.append(nav);
        const groups = {};
        function select(id) {
            theater.novelTab = id;
            for (const [name, group] of Object.entries(groups)) {
                group.panel.hidden = name !== id;
                group.button.setAttribute('aria-pressed', String(name === id));
            }
        }
        for (const [id, label] of [['characters', '立绘 / CG'], ['background', '场景背景']]) {
            const bg = id === 'background';
            const params = bg ? options.backgroundParams : options;
            const button = node('button', label);
            button.type = 'button';
            button.onclick = () => select(id);
            nav.append(button);
            const panel = node('section');
            panel.className = 'lv-novel-panel';
            panel.setAttribute('aria-label', label);
            panel.addEventListener('invalid', () => select(id), true);
            form.append(panel);
            const field = (label, type, value, config) => add(label, type, value, config, panel);
            const fields = {};
            groups[id] = { button, panel, fields };
            const tagBox = { rows: 3, maxLength: 2500 };
            fields.positive = field('固定正面提示词', 'textarea', bg ? options.backgroundPositive : options.positive, tagBox);
            fields.negative = field('固定负面提示词', 'textarea', bg ? options.backgroundNegative : options.negative, tagBox);
            const kinds = bg ? ['background'] : ['sprite', 'cg'];
            for (const kind of kinds) {
                const models = kind === 'sprite' ? Object.fromEntries(Object.entries(MODELS).filter(([id]) => isV5(id))) : MODELS;
                fields[kind] = field(kind === 'sprite' ? '立绘模型（原生透明底）' : KINDS[kind] + '模型',
                    'select', options[kind + 'Model'], { options: models });
            }
            fields.sampler = field('采样器', 'select', params.sampler, { options: SAMPLERS });
            fields.scheduler = field('噪声调度（V5 固定 Karras）', 'select', params.scheduler,
                { options: Object.fromEntries(SCHEDULES.map(value => [value, value])) });
            fields.steps = field('步数', 'number', params.steps, { min: 1, max: 50, required: true });
            fields.scale = field('提示词引导强度', 'number', params.scale, { min: 1, max: 10, step: 0.1, required: true });
            for (const kind of kinds) {
                fields[kind + 'Size'] = ['宽度', '高度'].map((axis, i) =>
                    field(KINDS[kind] + axis, 'number', options.sizes[kind][i], { min: 64, max: 2048, step: 64, required: true }));
            }
            fields.cfgRescale = field('引导强度重缩放（CFG Rescale）', 'number', params.cfgRescale, { min: 0, max: 1, step: 0.01, required: true });
            fields.cfgRescale.parentElement.classList.add('lv-wide-field');
            if (!bg) {
                const section = node('div');
                section.append(node('strong', 'CG 差分 · img2img'));
                const hint = node('p', '同组首张图用文生图，后续差分都参考首图。强度越高，画面变化越大。噪声越高，新增细节越多。');
                hint.className = 'lv-help';
                section.append(hint);
                panel.append(section);
                const bounds = { min: 0, max: 1, step: 0.01, required: true };
                fields.strength = add('重绘强度 Strength', 'number', options.cgImg2Img.strength, bounds, section);
                fields.noise = add('噪声 Noise', 'number', options.cgImg2Img.noise, bounds, section);
            }
            if (bg) {
                fields.varietyBoost = field('多样性增强（V5 不适用）', 'checkbox', params.varietyBoost);
                const preset = node('button', '载入 V4.5 背景参考参数');
                preset.type = 'button';
                preset.onclick = () => {
                    fields.background.value = 'nai-diffusion-4-5-full';
                    for (const [name, value] of Object.entries(BACKGROUND_PARAMS)) {
                        if (name === 'varietyBoost') fields[name].checked = value;
                        else fields[name].value = value;
                    }
                    theater.announce('已载入背景参考参数，保留提示词和尺寸。保存后生效。');
                };
                panel.append(preset);
            }
        }
        select(theater.novelTab || 'characters');
        help('质量词、画风和画师请放在固定正面提示词中，排除项放在固定负面提示词中。插件不会自动补质量词或画风。');
        help('切换子菜单会保留草稿。保存时同时更新两组参数，已有图片可在主界面选择重绘。');
        save(next => {
            const novel = next.novel;
            for (const [id, { fields }] of Object.entries(groups)) {
                const bg = id === 'background';
                const params = bg ? novel.backgroundParams : novel;
                for (const name of ['steps', 'scale', 'cfgRescale']) params[name] = fields[name].valueAsNumber;
                for (const name of ['sampler', 'scheduler']) params[name] = fields[name].value;
                if (bg) params.varietyBoost = fields.varietyBoost.checked;
                else novel.cgImg2Img = { strength: fields.strength.valueAsNumber, noise: fields.noise.valueAsNumber };
                novel[bg ? 'backgroundPositive' : 'positive'] = fields.positive.value.trim();
                novel[bg ? 'backgroundNegative' : 'negative'] = fields.negative.value.trim();
                for (const kind of bg ? ['background'] : ['sprite', 'cg']) {
                    const [width, height] = fields[kind + 'Size'].map(field => field.valueAsNumber);
                    if (width * height > 3145728) {
                        select(id);
                        throw new Error(KINDS[kind] + '的总像素不能超过 3,145,728。');
                    }
                    novel.sizes[kind] = [width, height];
                    novel[kind + 'Model'] = fields[kind].value;
                }
            }
            novel.model = novel.backgroundModel;
            saveKey('novelai', key.value.trim(), remember.checked);
        });
    } else if (selected === 'api') {
        const profiles = prefs.profiles;
        const options = Object.fromEntries(profiles.map(p => [p.id, p.name]));
        const fallback = profiles.find(p => p.id === prefs.activeProfile)?.id || profiles[0]?.id || '';
        function route(label, current, role) {
            const field = add(label, 'select', current || fallback, { options });
            field.dataset.role = role;
            field.disabled = !profiles.length;
            if (!field.value) field.value = fallback;
            return field;
        }
        const plan = route('剧情编排使用的方案', prefs.directionProfile, 'direction');
        const tags = route('生图 Tag 使用的方案', prefs.tagProfile, 'tags');
        const routes = node('div');
        routes.className = 'lv-api-routes';
        routes.append(plan.parentElement, tags.parentElement);
        form.append(routes);
        help('两个任务可以共用方案。选择后点击「保存设置」生效。新增或编辑方案不会改变已选择的用途。');
        const selector = add('编辑方案', 'select', fallback, { options: { ...options, '': '＋ 新建方案' } });
        const name = add('方案名称', 'text', '', { maxLength: 60, required: true, placeholder: '如：剧情编排' });
        const endpoint = add('Base URL（OpenAI 兼容）', 'text', '', { placeholder: 'https://example.com/v1', maxLength: 300, required: true });
        const key = add('API Key', 'password', '', { maxLength: 1000, autocomplete: 'off' });
        const remember = add('在当前设备记住副 API Key', 'checkbox', false);
        const model = add('模型 ID', 'text', '', { maxLength: 256, required: true, placeholder: '手动填写或从列表选择' });
        const lookup = action('获取模型', async () => {
            if (!endpoint.reportValidity()) return;
            if (!key.value.trim()) { theater.announce('请先填写 API Key。'); key.focus(); return; }
            clearModels();
            const controller = theater.modelLookup = new AbortController();
            lookup.disabled = true;
            lookup.textContent = '获取中…';
            try {
                const ids = await theater.host.models(endpoint.value.trim(), key.value.trim(), controller.signal);
                if (controller.signal.aborted || !form.isConnected) return;
                choices.replaceChildren(new Option('选择模型（' + ids.length + '）', ''), ...ids.map(id => new Option(id, id)));
                if (ids.includes(model.value)) choices.value = model.value;
                choices.parentElement.hidden = false;
                choices.focus();
            } catch (error) {
                if (!controller.signal.aborted && form.isConnected) theater.announce(error.message);
            } finally {
                if (theater.modelLookup === controller) clearLookup();
            }
        });
        const modelRow = node('div');
        modelRow.className = 'lv-api-model';
        modelRow.append(model.parentElement, lookup);
        form.append(modelRow);
        const choices = add('可用模型', 'select', '');
        choices.onchange = () => { if (choices.value) model.value = choices.value; };
        function clearLookup() {
            theater.modelLookup = null;
            lookup.disabled = false;
            lookup.textContent = '获取模型';
        }
        function clearModels() {
            theater.modelLookup?.abort();
            clearLookup();
            choices.replaceChildren();
            choices.parentElement.hidden = true;
        }
        endpoint.oninput = key.oninput = clearModels;
        help('获取模型、连接测试、编排和 Tag 都通过酒馆后端转发，密钥不写入酒馆设置。');
        action('测试连接', async () => {
            if (!endpoint.reportValidity() || !model.reportValidity()) return;
            try {
                await theater.host.complete({ endpoint: endpoint.value.trim(), model: model.value.trim() }, 'Return only OK.', { test: true }, null, { key: key.value.trim(), maxTokens: 16 });
                theater.announce('副 API 已返回响应。');
            } catch (error) { theater.announce(error.message); }
        });
        const remove = action('移除此方案', () => {
            const id = selector.value;
            if (!id) return;
            const remaining = profiles.filter(p => p.id !== id);
            const next = remaining[0]?.id || '';
            saveKey(id, '', false);
            theater.savePreferences({ ...prefs, activeProfile: next, profiles: remaining,
                directionProfile: plan.value === id ? next : plan.value,
                tagProfile: tags.value === id ? next : tags.value });
            showSettings(container, theater, selected);
        });
        selector.onchange = () => {
            clearModels();
            const item = profiles.find(p => p.id === selector.value);
            name.value = item?.name || '';
            endpoint.value = item?.endpoint || '';
            model.value = item?.model || '';
            key.value = item ? readKey(item.id) : '';
            remember.checked = item ? remembersKey(item.id) : false;
            remove.disabled = !item;
        };
        selector.onchange();
        save(next => {
            const id = selector.value || crypto.randomUUID();
            const value = { id, name: name.value.trim(), endpoint: endpoint.value.trim(), model: model.value.trim() };
            if (!value.name || !value.model) throw new Error('请填写方案名称和模型 ID。');
            apiEndpoint(value.endpoint);
            saveKey(id, key.value.trim(), remember.checked);
            next.profiles = selector.value ? profiles.map(p => p.id === id ? value : p) : [...profiles, value];
            next.activeProfile = id;
            next.directionProfile = plan.value || id;
            next.tagProfile = tags.value || id;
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

        const decision = add('副 API · 整条编排指导词', 'textarea', prefs.directorGuide, { rows: 8, required: true, maxLength: 10000 });
        const common = add('副 API · 三类生图共用写法', 'textarea', prefs.tagGuide, { rows: 6, required: true, maxLength: 10000 });
        const prompts = Object.fromEntries(Object.entries(KINDS).map(([kind, label]) => [kind, add(`${label}提示词`, 'textarea', prefs.templates[kind], { rows: 7, required: true, maxLength: 10000 })]));
        help('插件逐人比较相邻段落的「角色空间状态」和「状态与衣着」。首次出现状态或任一项改变时触发立绘差分，跳过玩家。编排指导词只负责背景、CG 和舞台演出。需要新图时，一次生成全部 Tag。批量预览展示三类模板，实际只发送本次用到的模板。');
        help('沿用 1.13 版生图模板。单图和批量请求统一禁止生成负面提示词、正面质量词和画风 Tag。完整限制可在下方预览，自定义模板同样适用。');
        const preview = node('details');
        preview.className = 'lv-advanced lv-prompt-preview';
        preview.append(node('summary', '预览发给副 API 的系统提示词'));
        const target = node('select');
        target.setAttribute('aria-label', '预览请求类型');
        target.add(new Option('整条编排', 'decision'));
        target.add(new Option('批量 Tag（三类模板）', 'batch'));
        for (const [id, name] of Object.entries(KINDS)) target.add(new Option('单图 · ' + name, id));
        const output = node('textarea');
        output.setAttribute('aria-label', '完整系统提示词');
        output.readOnly = true;
        output.rows = 12;
        const refresh = () => {
            const guide = common.value.trim() || TAG_WRITING_GUIDE;
            if (target.value === 'decision') {
                output.value = composeDecisionPrompt(decision.value.trim() || DIRECTOR_GUIDE, !prefs.kinds.cg);
            } else if (target.value === 'batch') {
                output.value = composeBatchTagPrompt(readTemplates(), guide);
            } else {
                output.value = composeTagPrompt(readTemplates()[target.value], guide, target.value);
            }
        };
        const readTemplates = () => Object.fromEntries(Object.entries(prompts).map(([kind, field]) => [kind, field.value.trim() || DEFAULT_TEMPLATES[kind]]));
        for (const field of [decision, common, ...Object.values(prompts)]) field.addEventListener('input', refresh);
        target.addEventListener('change', refresh);
        preview.append(target, output);
        form.append(preview);
        refresh();
        const loadTagDefaults = () => {
            common.value = TAG_WRITING_GUIDE;
            for (const [kind, field] of Object.entries(prompts)) field.value = DEFAULT_TEMPLATES[kind];
            refresh();
        };
        action('仅载入默认生图提示词', loadTagDefaults);
        action('载入全部默认提示词（含编排）', () => {
            decision.value = DIRECTOR_GUIDE;
            loadTagDefaults();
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
            next.templates = readTemplates();
        });
    }
}
