# 灯影剧场 · Lantern VN

TauriTavern 第三方前端扩展。它把当前角色或群聊的消息呈现成视觉小说，沿用酒馆的角色卡、聊天模型和历史记录。通过酒馆内置与 V5 代理 NovelAI 接口生成角色立绘差分、场景背景和剧情 CG。

## 安装

在 TauriTavern 打开「扩展 → 安装扩展」，粘贴 Git 地址 `https://github.com/1423874838/lantern-vn.git`。安装后重启应用，在魔法棒菜单点击「灯影剧场」，或在聊天输入框执行 `/lantern-vn`。

### 从 ZIP 手动安装

1. 在 TauriTavern 设置中查看当前数据目录。Windows 默认位置是 `%APPDATA%\com.tauritavern.client\data`。
2. 把压缩包中的整个 `lantern-vn` 文件夹放入数据目录下的 `default-user\extensions`。最终路径应类似 `…\data\default-user\extensions\lantern-vn\manifest.json`。
3. 完全退出并重新打开 TauriTavern。在魔法棒菜单点击「灯影剧场」，或在聊天输入框执行 `/lantern-vn`。还没打开聊天时会进入内置演示。

这个版本以 TauriTavern 2.5.1 的接口为目标，无需另装酒馆助手、启动服务或执行 npm 构建。可在「扩展 → 管理扩展」里启停。需要移除时，先退出酒馆，再移走 `lantern-vn` 扩展目录。

## 游玩与 Galgame 演出

- 打开角色或群聊，再从魔法棒打开剧场。点击舞台或对话框、按 `Space` / `→` 可逐字补全或推进下一句，`←` 回退，`A` 自动播放，按住 `Ctrl` 或点击「快进」快速翻页，`H` 或点击「隐藏」进入纯享画面模式，`Esc` 先恢复界面或关闭面板，再返回酒馆。
- 在底部输入并发送，即通过酒馆当前的聊天预设继续剧情。回看期间发言仍会接在现有聊天末尾。
- 可用 `<爱音>「发言」</爱音>` 和 `<ta_inner>内心话</ta_inner>` 标记。姓名牌只显示明确标注的发言人，旁白和内心话隐藏姓名牌。
- 舞台支持背景交叉淡入淡出、CG 缓动切入、立绘呼吸微动与进场淡入、立绘动作（轻跳、震动、点头、发抖、前倾、沮丧、欢快连跳）、头顶情绪气泡（震惊、心动、汗颜、生气、疑惑、闪耀、音符、沉默）、屏幕特效（震动、重震、闪白、红闪、黑屏转场、心跳、回忆棕褐/黑白/虚化滤镜）与环境氛围粒子（雨丝、飘雪、落樱、萤火、暖光微尘）。
- 勾选「本聊天启用模型演出标记」后，模型可在句子前使用 `[[sprite:林汐/微笑]]`、`[[bg:雨夜书店]]`、`[[cg:来信]]`，以及 `[[fx:shake/flash/red-flash/fade/sepia/none]]`、`[[weather:rain/snow/petals/fireflies/dust/none]]`、`[[motion:jump/shake/nod/shiver/lean/slump]]`、`[[emote:shock/heart/sweat/anger/question/sparkle/music/ellipsis]]`。
- 在「设置 → 演出」可独立调节打字机速度、演出特效开关、环境氛围粒子开关与自动推断开关。

## NovelAI 生图（V5 / V4 分流与同人优化）

1. 在「设置 → NovelAI」中已将三类素材的模型分流：
   - **角色立绘差分**：默认使用 **Anime V5 Full**（固定 V5 原生透明底、偏正面 Galgame 站姿、同角色锁定 Seed，动作限定为双手垂下/招手/抱胸/摸自己头四种）。
   - **剧情角色 CG**：默认使用 **Anime V5 Full**（完整场景不设透明底）。
   - **场景背景**：默认使用 **Anime V4.5 Full**（纯 Danbooru 场景与光影标签标准）。
   在「设置 → NovelAI」填写 NovelAI Key 后，V5 与 V4 均经酒馆 `/proxy` 或自动回退直连 NovelAI 官方接口生成，彻底规避 TauriTavern 未提供 `/api/novelai/generate-image` 导致的 HTTP 404 错误。V5 的噪声调度固定 Karras。
2. 生图提示词基于 `pri英文24.json` 的 NAI V5 规范全面重构：采用「标准 Danbooru Tag 锁骨架 + 4 条硬标准紧凑自然语言短语 + 7 段堆叠顺序」、发色字典防污染替换、4 档肤色（健康小麦色降权 `0.5::light tan::`）、防一张脸、4 项服装版型硬锚点、4 级 `rating:` 精简防误伤 UC、单视线锁定与多人特征 UC 互斥，并自动清理末尾裸数字防权重解析崩坏。
3. **同人角色生成优化**：内置四步单向查表核验规则，自动读取角色卡线索（支持单聊与群聊），并在「设置 → 生图提示词」新增 **同人角色标签词典**，可为常用同人角色绑定空格分隔的 `character tag, copyright tag`、外貌补强与 AU 换装排除词，立绘与 CG 编排时自动注入。

## 正则与自动编排

- 「设置 → 正则」支持启停、顺序处理、替换与实时样例测试。
- 要保留 `<details>` 及其中的内容，请把旧的组合删除规则替换为 `<bbi_image(?:\s[^>]*)?>[\s\S]*?<\/bbi_image\s*>`，标志用 `gi`，替换文本留空。内置清理也会保留 `<details>`。
- 「设置 → 副 API」可保存多个 OpenAI 兼容地址和模型配置、切换使用并测试连接。
- 顶栏新增 **「当前编排」** 按钮：点击后弹出当前回复经过正则清理后的逐段正文，以及每段是否触发了角色立绘、场景背景、剧情 CG 或演出特效（含状态与生成的提示词标签），支持一键跳到对应段落。
- 点击 **「取消当前编排」** 会中断正在进行的编排并丢弃当前回复已保存的编排记录；再次点击 **「编排当前回复」** 将重新调用副 API 生成全新的编排结果。
- 安装兼容版柏宝书后，剧场按楼层读取人物外观、服装以及场景位置等可用字段。

## 参考

- [AnimaVN](https://github.com/JayziLi/AnimaVN) 的视觉小说交互流程。
- [TauriTavern 的内置图像生成扩展](https://github.com/Darkatse/TauriTavern/blob/main/src/scripts/extensions/stable-diffusion/index.js)。
- [柏宝绘](https://github.com/1423874838/ST-BaiBai-Image) 的配置交互。
- [柏宝书公开读取接口](https://github.com/baibai-git/ST-BaiBai-Book/blob/main/PUBLIC_API.md)。
- [NovelAI V5 透明度标签](https://docs.novelai.net/en/image/tags/)。
