# Particle Viewer

ParticleDrawing 的浏览器命令预览工作台。Vite、TypeScript 和 Three.js 提供实时解析与 3D 预览，CodeMirror 显示游戏内命令语法颜色。

## 开发

```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

需要 Node.js 22.18 或更新版本。`npm run build` 生成可托管的静态 `dist/`，可用 `npm run preview` 在本机核对构建。命令解析和渲染在浏览器执行。

## 使用

- 粘贴一条命令或同一段 `.mcfunction` 脚本，预览随有效输入更新。脚本支持 `#` 注释和命令续行，定义在同一文档内按顺序解析。复制按钮为每条命令生成一行聊天框写法。
- 在编辑器中用上下方向键切换候选，释义会跟随当前选中项。Tab 确认并显示下一组可用候选。侧栏的示例按钮支持悬停展开和点击展开。点选效果缩略图会将对应命令载入编辑器。
- 拖住编辑器标题栏选择吸附方向，再拖动编辑器与场景之间的分隔线调整宽度或高度。浮动场景可通过顶部空白区移动，拖动边缘或边角调整大小。布局保存在当前浏览器中。
- 按住 Ctrl 点击公式，或在公式内按 Ctrl+Enter，可查看位置、颜色、标量和中间变量的曲线。可以切换横轴、调节输入参数，或直接修改上方的公式试算。点击「应用」后写回命令，关闭窗口会丢弃未应用的修改。
- 按住 Ctrl 点击命令中的命名颜色、十六进制颜色或使用固定数值的 `color(...)`，可在 HSV、RGBA、HEX 之间切换取色。将光标放在命名颜色或十六进制颜色中也可用 Ctrl+Enter 打开取色器。点击「应用」后，选中的颜色才写回命令。
- 视口可旋转、平移和缩放。播放器显示当前时间和总时长，支持拖动、播放、暂停、按帧和按秒跳转，以及全屏。场景工具栏可适配视图、重置镜头和切换网格。
- 开启时间轴时，单击场景或按空格播放或暂停。左右方向键跳转一秒，按住 Shift 再按左右键逐帧查看。拖动场景仍然调整视角。
- 右上角可切换简体中文和英语。语言偏好保存在当前浏览器，切换时保留命令、镜头与时间轴位置。

## 嵌入预览

点击场景工具栏的「复制预览链接」，可用当前编辑器中的完整命令生成链接。勾选或取消「显示时间轴」，再复制链接或 iframe 代码。

`?preview=1` 让场景填满页面或 iframe。`timeline=0` 隐藏播放条，`timeline=1` 显示播放条。纯场景预览默认自动循环，加入 `autoplay=0` 可从暂停状态开始。用 `command` 传入经 URL 编码的命令或脚本，省略时播放默认示例。

```html
<iframe
  src="https://particle-viewer-studio.radiantmap16.chatgpt.site/?preview=1&amp;timeline=0&amp;command=%2Fpdraw%20draw%20circle%20radius%203%20count%2096"
  title="ParticleDrawing 粒子预览"
  width="640"
  height="360"
  allowfullscreen
></iframe>
```

## Agent 渲染工具

安装项目开发依赖后，可用脚本在本地 Chromium 渲染命令。首次使用可运行 `npx playwright install chromium`，或用 `--channel chrome` / `--channel msedge` 调用已安装的浏览器。只有 MP4 导出需要 PATH 上带 libx264 的 FFmpeg。

```sh
npm run --silent render -- --command "/pdraw draw circle radius 3 count 96" --output scene.png
npm run --silent render -- --command-file demo.mcfunction --output scene.mp4 --filmstrip strip.png --seconds 4 --samples 8
```

也可用 `--stdin` 输入命令。用 `--start` 设置起始秒数，`--fps` 设置帧率，`--width` 和 `--height` 设置分辨率。胶片条按时间均匀采样，`--columns` 可控制每行缩略图数量。可重复使用 `--asset` 载入本地资源包、PNG 或 OBJ。成功时 stdout 返回一行 JSON，包含输出路径和采样时间或帧数。使用 `--help` 查看全部参数。

## 命令预览

- `draw` 支持独立图元、`also`、错峰入场、寿命曲线和组程序。`then morph` 支持静态与动态目标、粒子匹配、路径、错峰和属性插值。`then expression` 支持按刻更新位置、大小和颜色，以及 `then variable`、`if`、`repeat` 和程序模板调用。
- 同一脚本内可定义点集、组、程序模板、发射器和发射模板，供后续命令引用。发射器支持本地采样、公式、固定力场、光带、子粒子，以及按分组筛选、修改或删除已出生的粒子。绘制和发射器均支持带状或管状历史拖尾及死后淡出。脚本使用共同的第 0 刻，发射器原地操作处理这一刻已经出生的粒子。持续发射的回放窗口从首个发射刻起最多 400 刻。
- `/pdraw camera`、`/pdraw texture reload` 和 `/pdraw runtime sample coverage` 可在浏览器执行。原子运行时支持从本地发射器保存定义、数值参数、点集实例化、列出成员、重命名、停止和移除。`/pdraw animation` 已排除。实体绑定、世界碰撞/探测、服务器持久化、子配方事件及其余原子运行时分支尚未模拟。

预览采用脚部 `(0, 0, 0)`、面向 `+Z` 且水平视线的虚拟命令源。解析、采样和材质依据 ParticleDrawing 提交 `aabbeb66b0bf93d78732a71661c3b49cad8c424c` 的命令与 NeoForge 26.3 客户端。更新上游版本时，核对 `CommandInput`、`ClientCommandSuggestions`、粒子运行时及渲染器。 [ParticleDrawing 命令参考](https://github.com/NekoWs/ParticleDrawing/blob/master/doc/command-v2-design.md)

## 26.3 贴图与渲染

顶部的粒子贴图面板可搜索 **115 个原版粒子贴图定义**，并显示缩略图、原始帧和尺寸。选择一项后可播放多帧贴图或逐帧查看，复制按钮可复制命令引用。编辑器支持 `particle:minecraft:end_rod#0` 固定帧、`@20` 指定帧率，以及导入资源包后的 `sheet:` 图集。首次预览原版贴图会从 Mojang 下载并缓存校验过的客户端包。站点只内置贴图 ID 和帧数。

通过同一面板可导入 `.zip`、`.jar`、`.png` 和 `.obj`。浏览器在当前会话使用导入资源，支持原版粒子定义、ParticleDrawing 图集、PNG 像素和 OBJ 表面采样。可从本地 26.3 客户端包重新生成索引。

```sh
node tools/update-texture-index.mjs /path/to/26.3-client.jar
```

场景采用原始贴图帧、游戏粒子四边形尺寸和朝向规则、26.3 透明度分段合成以及泛光采样。缺少浮点渲染目标的设备使用常规透明混合。环境光照、方块遮挡、场景折射和字体取决于运行环境，网页空场景和游戏场景需要分别验证。

## 维护

| 目录 | 职责 |
| --- | --- |
| `src/command/` | 命令语法、诊断、上色范围、安全公式求值 |
| `src/assets/` | 原版贴图索引、资源包和点采样素材 |
| `src/preview/` | 图元取样、发射器计算、Three.js 视口 |
| `src/ui/` | 编辑器、示例、布局和时间轴 |
| `src/i18n/` | 以功能域命名的稳定文案键 |

新增语言时复制 `src/i18n/en.json`，保留键和 `{placeholder}`，翻译值后在 `src/i18n/locale.ts` 注册语言。`npm test` 检查已发布语言文件的键和占位符一致性。

底部仅显示确认的本地诊断。通用语法、数值和已映射的验证错误使用 ParticleDrawing 原文。悬停在命令关键字或补全项上可查看游戏内的语义说明。更新上游语言包后，用 `node tools/sync-game-errors.mjs /path/to/ParticleDrawing` 同步错误文案，用 `node tools/sync-game-tooltips.mjs /path/to/ParticleDrawing` 同步提示。服务器执行结果和浏览器资源错误有各自的提示。
