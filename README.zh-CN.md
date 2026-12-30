# Particle Viewer

[English](README.md) · 简体中文

Particle Viewer 是面向 Minecraft ParticleDrawing 命令的浏览器 3D 预览器，支持实时编辑、交互播放、嵌入场景，以及导出 MP4 和带时间标记的胶片条。

[在线预览](https://nekows.github.io/ParticleViewer/) · [ParticleDrawing 模组](https://github.com/NekoWs/ParticleDrawing) · [命令参考](https://github.com/NekoWs/ParticleDrawing/blob/master/doc/command-v2-design.md)

## 功能

- 编辑 `/pdraw` 命令和多命令 `.mcfunction` 片段，支持语法高亮、上下文补全和命令诊断。将 `.mcfunction` 文件拖进编辑器或预览区即可载入为当前脚本。
- 点击编辑器下方的实例绘制提示可定位到字段。提示中的数量按初始选区估算，实际提交、裁剪和模拟路数可在游戏里用 `/pdperf on` 和 `/pdperf` 查看。
- 在编辑器工具栏切换「自动换行」。工具栏空间不足时，在「更多编辑工具」里切换。浏览器会记住所选设置。
- 查看公式曲线，使用 HSV、RGBA 或 HEX 控件编辑颜色。
- 从编辑器的 ✨ 按钮浏览「快速上手」「组合几何」「发射与物理」「创意剧场」四大分类共 16 个循序渐进的内置示例，点击即可直接预览并修改命令。
- 在 3D 场景中旋转、平移和缩放视角。使用时间轴播放、拖动进度，或按帧和按秒跳转。
- 吸附和调整编辑器的大小，或将 3D 场景浮动显示。可浏览动画粒子贴图并导入本地资源包。
- 手机和平板上可单指拖动旋转视角，双指捏合缩放。点按命令里的公式或颜色，再点编辑器工具栏的检查按钮即可打开对应工具。
- 把当前命令分享为链接或 iframe。在预览工具栏下载当前帧 PNG、MP4 或带时间标记的 PNG 胶片条，也可以用命令行导出静态图、视频和胶片条。

### 网页端下载

点击预览工具栏的「下载播放效果」。可以保存当前帧 PNG，也可以导出视频和胶片条。起止时间默认覆盖整段时间轴，导出沿用当前视角和网格设置。胶片条默认等距取 8 帧，排成一行。展开「胶片条高级设置」即可指定帧数、固定间隔或用逗号分隔的时间点，也可以设置列数。更改时间范围或取帧设置时，预览会自动更新。每张胶片条最多包含 30 帧。

MP4 以 30 fps 导出，单段最长 60 秒。网页端导出 MP4 需要 HTTPS 或 localhost 等安全上下文，以及支持 WebCodecs H.264 编码的浏览器。

分辨率支持横竖屏预设至 4K，也可选择「自定义」分别输入宽高（每边 64–4096 像素）。可选常用宽高比，或先填入任意宽高再选「锁定当前比例」，改动一边时另一边按比例取整。MP4 的宽高都需要是偶数，实际可用尺寸取决于设备和编码器。胶片条默认使用缩略图，在高级设置中勾选「每帧使用所选分辨率」可改用指定尺寸。

MP4 可输入 0.5–50 Mbps 的目标码率，也可留空使用界面显示的自动码率。编码器会根据画面复杂度调整实际码率。

MP4 由 [Mediabunny](https://github.com/Vanilagy/mediabunny) 生成，其源代码采用 MPL-2.0 许可证。

## 快速开始

需要 Node.js 22.18 或更高版本、npm，以及支持 WebGL 2 或 Canvas 2D 的浏览器。

WebGL 2 无法初始化时，编辑器、共享预览和导出会自动使用 Canvas 2D。此模式支持相机控制、播放、粒子贴图动画与泛光。Canvas 2D 按投影后的相机深度排序，用平面精灵表示立方体和八面体。逐像素深度测试和深度淡出使用 WebGL 2。密集场景在 Canvas 2D 下可能渲染得更慢。

```sh
git clone https://github.com/NekoWs/ParticleViewer.git
cd ParticleViewer
npm ci
npm run dev
```

打开 Vite 打印的地址，通常是 [http://localhost:5173](http://localhost:5173)，然后将命令粘贴到编辑器。

```mcfunction
pdraw draw helix at ~ ~1 ~ radius 1.9 height 4.3 turns 3 count 100 \
  look gradient #47dfd0 #c6f985 style soft_dot size 0.13 glow additive emission 2 \
  life 240 stagger 1 enter fade_grow 12 \
  then spin 0 1 0 2
```

每条命令可以用 `pdraw` 或 `/pdraw` 开头。行尾的 `\` 会把下一行接到当前命令，也可以直接换行书写同一条命令。点击「复制命令」会打开窗口，点击命令预览可展开全文。可以逐条复制，也可以点击「全部复制」。复制时，每条命令压缩成带前导斜杠的一行，并保留 Minecraft 聊天框所需的分隔符。

预览也识别数据包中的 `execute as @p run pdraw camera …`，镜头与粒子可使用同一命令原点的相对坐标。

在 `pdraw draw` 和 `pdraw particle draw` 中，省略 `at` 的图元使用命令原点（`at ~ ~ ~`）。例如，`pdraw draw circle radius 3` 以该位置为圆心。每个 `also` 图元可单独指定 `at`。直线和光束的端点用 `from … to …` 指定。

### 粒子颜色和透明度

用 `look color aqua emission 1.6 bloom custom` 控制泛光强度。预览环境没有光影包，`auto` 和 `custom` 都使用自带泛光。`native` 只显示粒子本体，游戏中的光晕取决于光影包。

两种预览渲染器默认按相机深度从后往前绘制半透明粒子。`glow normal` 和 `glow none` 使用标准 Over 混合，`glow additive` 在对应深度做加法混合。不透明表面和半透明图层也会遮挡或衰减后方写入泛光缓冲的光。WebGL 仅剔除有效 Alpha 小于或等于 0.001 的半透明片元。在支持的设备上，可在预览地址加 `?transparency=oit` 启用加权 OIT。

公式里的 `rgb()` 和 `look color` 的十六进制颜色都采用显示 RGB。没有贴图、世界雾和泛光时，全亮灰色 `rgb(0.1, 0.1, 0.1)` 的出屏值约为 26/255。

数学函数保留原有结果。位置含非有限值的粒子仅在该帧隐藏，外观字段在提交渲染前钳制到合法区间，NaN 归零。预览状态显示当前帧的 NaN、无穷值数量及对应的图层和字段。

帧缓冲回归使用同一份[渲染用例](test/fixtures/render-parity.mcfunction)检查 WebGL 和强制 Canvas 2D。这份命令也可在 ParticleDrawing 的 Minecraft 客户端运行。用 `node --test test/particle-render-parity.test.ts` 运行浏览器检查。

### 编辑器与播放操作

| 操作 | 快捷方式 |
| --- | --- |
| 浏览并确认补全 | 上下方向键切换候选，Tab 确认 |
| 插入制表符或缩进选中的行 | 补全列表关闭时按 Tab |
| 减少当前行或选中行的缩进 | Shift+Tab |
| 切换注释 | Ctrl+/ |
| 格式化命令 | 点击编辑器工具栏的「格式化代码」，或按 Alt+Shift+F |
| 查看和编辑公式 | 在公式中按住 Ctrl 点击，或按 Ctrl+Enter |
| 打开取色器 | Ctrl 点击命名颜色、HEX 值或使用固定数值的 `color(...)` |
| 播放或暂停 | 单击场景且不拖动，或按空格 |
| 从头重播 | 点击「重播」或按 R |
| 结束并回到开头 | 点击「结束」 |
| 跳转一秒 | 左右方向键 |
| 逐帧查看 | Shift 加左右方向键 |

### 嵌入命令编辑器

在前端工程中安装 Particle Viewer 的本地检出目录或打包后的 tarball，使用 Vite 等支持 TypeScript 和 CSS 的打包工具导入编辑器，并给挂载元素设置高度。

```ts
import { mountParticleEditor } from 'particle-viewer/src/editor.ts'

const editor = mountParticleEditor(document.querySelector<HTMLElement>('#editor')!, {
  source: 'pdraw draw circle radius 3',
  onChange: source => saveDraft(source),
})
```

编辑器在浏览器中处理语法高亮、补全、参数提示和解析。通过 `editor.source` 读取当前代码，通过 `editor.diagnostics` 读取解析问题和警告。`editor.setSource(source)` 将草稿载入为单独的撤销步骤，跳过变更回调。通过 `editor.selectField(from, to)` 聚焦并选中提示对应的字段，选区不含结束位置。用户编辑、格式化、撤销和重做都会调用 `onChange`。工具栏可以调用 `editor.format()` 或 `editor.toggleLineWrapping()`。移除编辑器时调用 `editor.destroy()`。

## 组合绘制

浑天仪的光环和刻度示例使用 `pdraw particle compose`。重复组提供 `index`、`u`、`count`，共用变换写在外层。用 `path circle` 声明一条不绘制的引导圆，再用 `along path count ... as ...` 均匀摆放装饰、用 `draw path at (圈数) render points samples 1` 画单点，或用 `draw path from (起点) to (终点) render ribbon samples N` 画一段有方向的丝带。圈数在插值前不取模，可以倒着走，也可以跨过圆的接缝。偏移和外观里的 `path.u` 是当前圈数，`sample.u` 则是这一条丝带自己的 0 到 1。单条绘制可以覆盖自己的 `look` 字段或偏移，不影响同组其他元素。

条带默认使用 `glow additive`。`glow normal` 以全亮颜色和其他粒子从后往前做普通混合，`glow none` 使用普通材质并在 Minecraft 内接受环境光照。每条 `draw` 都能继承或覆盖外层 `look`。`additive false` 关闭加法混合并保留光照设置。即使 `compose` 末尾指定 `burst instanced`，也会逐条选择模式。符合条件的加法条带仍用实例化，普通条带用共用折角截面的标准 `burst`。采样位置非有限或有效不透明度不超过 `0.001` 时，普通条带在该点断开，采样恢复后重新连接。

在编辑器打开[完整浑天仪示例](examples/armillary-full.mcfunction)。改 `repeat 6 as ring` 会让光轨、刻度、星点和星尾一起增减；只改 `tailTurns` 就能调尾迹长度。也可以从[光轨和刻度的短示例](examples/armillary-compose.mcfunction)入门。长指令建议用示例函数文件。游戏内运行需要支持这些命令的版本。

[网格筛选示例](examples/compose-grid-where.mcfunction)使用 `where`，只保留满足公式的点。网格点数由范围与步长决定，写 `render points` 时不用再加 `samples`。有轴的起讫坐标相同就能画成平面或线；步长能到达上界时，会包含上界。采样顺序是 X 最快、Y 次之、Z 最慢。

```text
draw grid from -4 0 -4 to 4 0 4 step 0.2
  where (length(sample.pos) >= 2 && length(sample.pos) <= 4)
  render points
```

其他点绘制也可加 `where`，并保留自己的 `samples`。条件只在生成时算一次：`sample.pos` 是初始图形中尚未应用偏移、旋转或导轨摆放的局部位置。条件也能读取采样索引、重复组参数和静态 `let`，但不能读取时钟或非确定性随机值。通过的点保留原来的 `sample.index`、`sample.ordinal`、`sample.u` 和 `sample.count`，之后仍能播放位置和外观动画。丝带不支持筛选，以免连接被筛掉的点两侧。

`draw curve ... render points max_gap` 和 `render ribbon max_gap` 在第 0 刻按局部三维弧长细分，之后沿用确定的参数。曲线公式及其 `let` 可以读取 `sample.u`、时钟，以及外层 `repeat` 和 `along path` 的 `index`、`count`、`u`。曲线公式中仍禁止 `random`、`rand`、`rand01` 和依赖最终点数的 `sample.index`、`sample.ordinal`、`sample.count`。

依赖副本变量时，点绘制每个副本独立细分，索引和点数属于当前副本，`i` 按整条绘制在筛选前的顺序递增。丝带在任一副本需要细分的区间同步细分，所有丝带共享同一张参数表并保持顶点数一致。不读取副本变量的曲线也只计算一张表。`compose` 在筛选前最多可展开 1,048,576 个采样点。丝带和不依赖副本变量的自适应绘制仍沿用每条绘制 65,536 点的上限。


大型 `compose` 可在 `.mcfunction` 中声明大量 `let`，按原顺序计算中间值。若游戏提示每类公式或变量最多 64 项，请更新 ParticleDrawing。多人联机时服务端和客户端都需要更新。

## 分阶段编写发射器

```text
pdraw particle emitter sparks at ~ ~ ~ {
  emit burst count 16
  life 30 ticks
  init { let drift = rand01(0) - 0.5; }
  state { distance = 0; }
  tick { distance = distance + 0.08; }
  frame {
    pos = vec3(drift, distance + 0.02 * sin(time.s * 8), sample.u)
    color.a = 1 - progress
  }
  look { style soft_dot; color = rgb(1, 0.75, 0.55); size 0.14; glow additive; }
}
```

`init` 在每个粒子出生时保存常量，`tick` 用旧值计算并同时提交状态，`frame` 按当前时间计算外观、不写状态。`time.s`、`time.ms` 从发射器启动算起，单粒子已存活的刻数用 `particle.ageTicks`。`rand01(通道)` 接受非负整数字面量，同一粒子、同一通道的值不变。想持续发射就改用 `emit stream rate N max N`，其中 `max` 是同时存活的粒子上限。旧版平铺发射器命令仍然可用。

内置裸读值（如 `i`、`t`、`age`）**已废弃，将在 Release 移除**；新命令使用带前缀的字段。平铺发射器的顺序编号用 `sample.ordinal`，其 `sample.index` 仍表示种子局部编号。同名局部变量不受兼容别名影响；`PI`、`E` 等固定常量名不可重新定义，新公式可写 `math.pi` 等。

平铺 `draw`、`emitter` 的 `look` 和 compose 一样，支持 `glow additive`、`glow normal` 和 `glow none`。旧写法 `glow true`、`glow false` 和裸 `glow` 已废弃，仍作为兼容别名接受。显式写出的 `additive` 开关优先于模式设定的混合方式。

## 分享和嵌入场景

点击场景工具栏的 **分享预览** 可复制链接或 iframe 代码。两种方式都把压缩后的脚本放在 `#p=` 锚点中，锚点只在浏览器端读取。你可以附带当前机位和播放时刻，也可以选择是否显示时间轴。

直接打开预览链接后，点击右上角的 **进入编辑模式**，即可编辑链接中的命令。

| URL 参数 | 行为 |
| --- | --- |
| `preview=1` | 让 3D 场景填满页面或 iframe |
| `background=black` | 使用纯黑背景。父页可对 iframe 设置 `mix-blend-mode: screen`，让发光粒子叠在图片上 |
| `loop=0` | 预览到达时间轴末尾时停止，默认循环 |
| `controller` | 允许指定来源的父窗口控制嵌入预览，例如 `https://example.org`，不带路径或末尾斜杠 |
| `timeline=0` | 在预览模式下隐藏播放条，使用 `timeline=1` 显示 |
| `autoplay` | `1` 表示自动播放，`0` 表示初始暂停。带有分享时刻且显示时间轴时，默认暂停在该时刻 |
| `#p=` | 压缩后的分享数据，包含脚本及可选的机位和时刻 |
| `command` | 旧版 URL 编码命令或脚本。两种参数均未指定脚本时加载默认示例 |

已有的嵌入代码仍然可以使用 `command`。

```html
<iframe
  src="http://localhost:5173/?preview=1&amp;timeline=0&amp;command=%2Fpdraw%20draw%20circle%20radius%203%20count%2096"
  title="ParticleDrawing 粒子预览"
  width="640"
  height="360"
  allowfullscreen
></iframe>
```

嵌入远程页面时，将本地域名换成站点的部署地址。

只需播放一条独立的 `pdraw draw` 或 `pdraw particle draw` 时，可用 `draw.html?preview=1`。它复用相同的绘制和渲染代码，支持下方父窗口控制，省去编辑器、时间轴界面和组合文字字库。多命令脚本、发射器和组合绘制仍用主页面。

在 `preview=1` 的 iframe 上设置 `controller` 后，父窗口会收到 `{ type: 'particleviewer:ready' }`。检查事件的 `origin` 和 `source`，再用 `iframe.contentWindow.postMessage(message, viewerOrigin)` 发送控制消息。两端均使用完整来源（协议、域名和非默认端口）。

- `{ type: 'particleviewer:load', command: '/pdraw draw circle', playing: true }` 原地替换脚本并回到起点。传 `false` 时停在首帧。脚本非空，最多 1,048,576 个 UTF-16 码元。加载结果由 `particleviewer:loaded` 或 `particleviewer:error` 消息返回。
- `{ type: 'particleviewer:pause' }` 暂停，`particleviewer:play` 继续，`particleviewer:replay` 从头播放。播放条隐藏时也能使用。

**分享预览**下方会显示当前画面的截图，可以直接**复制图片**或**保存分享图 PNG**。PNG 会把脚本、机位和时刻写入无损元数据。序列图 PNG 也带有这些元数据。分享图也支持自定义分辨率和宽高比。打开分享窗口时画面暂停，调整尺寸时保留同一时刻。可选的抗压缩视觉码沿长边排列，横图在上下，竖图在左右。输出尺寸已含边框，画面按剩余区域重新渲染。缩小尺寸可能导致视觉码放不下，建议长脚本使用 1920 × 1080 或更高分辨率。裁切、过度缩小或重压缩可能导致无法识别。视觉码支持 UTF-8 大小不超过 1 MiB 且压缩后能放入边框的脚本。超过任一上限时，请发送 PNG 原图以保留元数据。

可在编辑器中打开、拖入或粘贴分享图。编辑器也支持打开和拖入 `.mcfunction` 脚本。

## 命令行渲染

命令行工具和网页工作区使用同一个场景渲染器。默认依次尝试 Playwright Chromium、本机 Chrome 和 Edge。可用 `npx playwright install chromium` 安装 Playwright Chromium，或用 `--channel chrome`、`--channel msedge` 显式指定一个浏览器。MP4 导出需要 PATH 上带 libx264 的 FFmpeg。

```sh
npm run --silent render -- --command "/pdraw draw circle radius 3 count 96" --output scene.png
npm run --silent render -- --command-file demo.mcfunction --output scene.mp4 --filmstrip strip.png --seconds 4 --samples 8
npm run --silent render -- --command-file demo.mcfunction --filmstrip interval.png --seconds 3 --interval 0.5 --columns 4
npm run --silent render -- --command-file demo.mcfunction --filmstrip selected.png --times 0,1.25,2.5 --columns 2
npm run --silent render -- --help
```

用 `--stdin` 从管道读取命令，`--start` 指定起始时间。`--width` 和 `--height` 设置视频尺寸，`--fps` 设置帧率，`--bitrate` 以 Mbps 指定 MP4 的目标码率。可重复使用 `--asset` 载入本地 ZIP、JAR、PNG 或 OBJ。工具通过一行 JSON 返回输出路径和采样时间信息。

采样时发现公式输出异常，JSON 会附带 `nonFinite`，按图层和字段统计 NaN、正负无穷值与浮点溢出。导出每个不同的采样时刻计一次。

胶片条有三种取帧参数，每次选用一种。`--samples` 将范围均分成指定段数，每段取第一帧。`--interval` 从 `--start` 开始按固定间隔取帧，终点恰好落在间隔上时也会取一帧。`--times` 使用时间轴上的绝对秒数，按输入顺序排放，可填写范围的两个端点。范围长度由 `--seconds` 指定，最长到场景结束。用 `--columns` 设置每行列数。

## 命令行校验

```sh
npm run --silent validate -- --command-file demo.mcfunction
npm run --silent render -- --validate-only --command "/pdraw draw circle radius 3 count 96"
```

静态校验复用预览的命令解析器，无需启动浏览器。结果为一行 JSON。`drawCount` 统计独立 draw 命令和 compose 内的 draw 语句。`expandedPoints` 计入 `also` 图元和 compose 的重复展开；有 `where` 时只统计通过筛选的点。独立 draw 依赖浏览器字体，或依赖需要资源或场景状态的点集时，点数为 `null`。`maxLifeSeconds` 是包含默认值的最长声明寿命。没有 draw 或寿命无限时为 `null`，后者同时设置 `unboundedLife`。

静态校验会取本地可求值公式的首个活跃帧，发现异常时返回 `nonFinite`。其他时刻可用截图或胶片条检查。

校验失败时退出码为 1。命令错误包含从 1 开始的 `line` 和 `column`，以及带指针的 `excerpt`。渲染模式把命令错误输出到 stderr。资源和逐帧行为可通过渲染验证。

## 兼容性

- 浏览器可模拟图元、发射器、点集、粒子组、模板，以及 `then morph` 和 `then expression` 等组动作。同一脚本中的命令共用起始刻。
- `start instanced replace group intact where "i == 0"` 的条件只能使用 `intact` 组内每个发射器都有的名称，校验包含尚未启动的发射器。
- 发射器光带可用 `burst`，也可用 `window 0 until 1` 在单刻内发射全部样本。`instanced` 光带须使用全亮加色的中心线。
- `pdraw particle emitter impulse group debris segment 0 0 0 4 0 0 radius 1 inner 0.1 speed 0.3 0.2 radial 0.08` 在各发射器的局部坐标中，为线段附近的存活粒子一次性增加速度。将 `group debris` 换成发射器名可选中单个发射器。之后各刻仍按原有运动规则推进。
- `pdraw particle pointset query_segment seeds 0 0 0 4 0 0 radius 1 into storage demo:query hits` 在点集局部坐标中查询到闭线段距离不超过 1 的点，保留其顺序、重复点和从零开始的原始索引。游戏内将 `{index: ...}` 复合标签列表写入命令存储路径。预览会显示匹配数量，并跟踪当前脚本中查询命令的写入结果。
- 发射器声明支持 `spawn { pos.x = u * 4; color.a = 0.8 }` 等赋值块。定义点集和指定形变目标时，可以用 `points 2 0 0 0 4 0 0` 按顺序填写各点坐标。
- 普通绘制组最多支持 100 万个成员，带编排的组、点集和配方文字采样最多支持 65,536 个。每条 Compose 命令的绘制和重复合计最多支持 1,048,576 个采样。浏览器预览中，普通发射器的存活粒子数与单刻出生尝试上限均为 65,536，使用拖尾或子发射器时为 8,192。可能超过上限时会显示提示。Compose 和块式爆发按声明的样本数预览。对于没有拖尾或子发射器的非曲线采样，若 `instanced` 爆发的 `rate` 和 `max` 足以容纳全部候选样本，预览会在同一刻处理所有候选点，包括被 `filter` 淘汰的点。
- 贴图库支持 Minecraft 26.3 原版粒子贴图和自定义资源包。应用按需下载原版客户端并在本地缓存，导入的 ZIP、JAR、PNG 和 OBJ 在当前浏览器会话中可用。
- `/pdraw animation`、实体绑定、世界碰撞与探测、服务器持久化和部分运行时分支依赖游戏或服务器。场景光照、遮挡、折射和字体渲染可能与 Minecraft 有差异。

当前命令与渲染对照使用 Minecraft 26.3 下的 ParticleDrawing，核对至提交 `280b6126`。

## 开发

工作区使用 TypeScript、Vite、Three.js 和 CodeMirror。

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

将构建生成的 `dist/` 部署到静态站点即可。命令解析与场景渲染在浏览器中执行。

| 路径 | 职责 |
| --- | --- |
| `src/command/` | 命令解析、诊断和公式求值 |
| `src/preview/` | 粒子模拟与 Three.js 渲染 |
| `src/assets/` | 贴图索引、资源包和点采样素材 |
| `src/ui/` 和 `src/i18n/` | 编辑器、播放、工作区布局和翻译 |
| `tools/` | 渲染 CLI 与上游数据同步脚本 |

新增语言时，复制 `src/i18n/en.json`，保留文案键和占位符，并在 `src/i18n/locale.ts` 注册译文。

更新上游模组或客户端时，可按需重新生成诊断、提示和贴图索引。

```sh
node tools/sync-game-errors.mjs /path/to/ParticleDrawing
node tools/sync-game-tooltips.mjs /path/to/ParticleDrawing
node tools/update-texture-index.mjs /path/to/26.3-client.jar
```

## 许可证

GNU 通用公共许可证 v3.0。详见 [LICENSE](LICENSE)。
