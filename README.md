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

- 粘贴 `/pdraw draw`、`/pdraw particle draw` 或 `/pdraw particle emitter` 命令，预览随有效输入更新。编辑器的复制按钮会整理成便于粘贴到游戏聊天框的单行命令。
- 视口可旋转、平移和缩放。时间轴按 Minecraft 的 20 刻/秒计时，支持拖动、播放、暂停、按刻和按秒跳转。工具栏可适配视图、重置镜头、切换网格或全屏。
- 右上角可切换简体中文和英语。语言偏好保存在当前浏览器，切换时保留命令、镜头与时间轴位置。

## 预览范围

当前实现覆盖独立几何绘制、`also`、错峰入场、寿命曲线、常用组动作以及带本地采样和公式的发射器。`/pdraw animation` 不参与预览。游戏世界、实体、已保存对象、资源包素材、高级组程序和渲染管线相关功能需要在游戏内验证。文字使用浏览器字形，内置材质由 Three.js 近似。预览器会在编辑器中提示这些边界。持续发射使用最多 400 个模拟刻的浏览器窗口。

预览采用脚部 `(0, 0, 0)`、面向 `+Z` 且水平视线的虚拟命令源。解析与采样依据 ParticleDrawing 提交 `7d20a935d3722069ec09b2bf18d6d205f3e09307` 的命令及客户端实现。更新上游版本时，先核对命令文档、`CommandInput`、`ClientCommandSuggestions` 和粒子采样规则。 [ParticleDrawing 命令参考](https://github.com/NekoWs/ParticleDrawing/blob/master/doc/command-v2-design.md)

## 维护

| 目录 | 职责 |
| --- | --- |
| `src/command/` | 命令语法、诊断、上色范围、安全公式求值 |
| `src/preview/` | 图元取样、发射器计算、Three.js 视口 |
| `src/ui/` | 编辑器、示例、布局和时间轴 |
| `src/i18n/` | 以功能域命名的稳定文案键 |

新增语言时复制 `src/i18n/en.json`，保留键和 `{placeholder}`，翻译值后在 `src/i18n/locale.ts` 注册语言。`npm test` 检查已发布语言文件的键和占位符一致性。
