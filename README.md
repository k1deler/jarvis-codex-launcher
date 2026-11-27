# J.A.R.V.I.S. Windows Codex 启动器

一个独立的 J.A.R.V.I.S. 风格 Windows 启动器。反应堆点火、白光穿越、交互式星云和战甲 HUD 之后，焦点交给本机官方 Codex 桌面客户端。

![粒子星云和八块交互仪表](starfield-preview.png)

## 下载与运行

1. 下载 Windows x64 便携包，解压整个目录，再双击 `JARVIS.exe`。[Windows 便携包](https://github.com/k1deler/jarvis-codex-launcher/releases/download/v1.0.0/JARVIS-Windows-x64-v1.0.0.zip)
2. 星云唤醒后，可拖动旋转、滚轮缩放，或点击八块电子屏听简报。点击 `ENTER WORKSPACE` 经战甲 HUD 进入本机官方 Codex，也可以按 `Esc` 跳过演出。窗口交接需要本机安装官方 Codex 桌面客户端。
3. 用支持 WebGL 2 的浏览器打开便携包内的 `preview.html` 可离线体验。点「重播启动」观看完整开场。浏览器版播放至 HUD 后返回预览。

4K 纯享版包含 11 段 3840 × 2160、60 fps 的 MP4。解压后用浏览器打开 `video/index.html` 选择片段。[4K 60 fps 视频包](https://github.com/k1deler/jarvis-codex-launcher/releases/download/v1.0.0/JARVIS-4K60-v1.0.0.zip)

## 从源码运行

在 Windows x64 上安装 Node.js 22.12 或更新版本，然后在仓库目录执行：

```powershell
npm ci
npm start
```

`npm run build` 生成浏览器预览使用的 `app.js`。`npm run package:windows` 使用项目锁定版本的 Electron 打包，输出到 `dist/`，编译入口时需要 Windows 的 .NET Framework C# 编译器。

## 维护

- `scenes/reactor.blend`、`scenes/hud.blend` 是可编辑的 Blender 4.5 场景，`scenes/build.py` 可重建模型与 4K 渲染图。启动器用点火层和 HUD 渲染图合成总体镜头。
- `src/shape.js` 生成空间粒子带与交接阶段的图标目标点，`src/nebula.js` 负责 Three.js/WebGL2 绘制与拖动。替换 `media/codex.png` 后重新构建可换交接图标。
- `cinematic.css` 维护仪表布局和 HUD 信息叠层。`src/panels.js` 维护八个点读模块和实时图表，`src/diagnostics.js` 维护点火时逐块显示的周边仪表。
- `src/timeline.json` 是启动和导出共用的转场节拍。`src/playback.js` 管理字幕、配乐、低鸣及逐帧语音响度。`src/lines.json` 维护字幕，空数组表示该句隐藏字幕。
- `src/build-cinematic-audio.py` 生成开场称呼、星云回应、交接台词及原创立体声管风琴配乐。昵称 `k1deler` 采用 `KID-uh-ler` 的读法。`src/voice.py` 维护八屏英文播报。
- `src/main.cjs`、`src/preload.cjs`、`src/bridge.ps1` 负责窗口发现、等待、淡出和 Windows 焦点验证。`placeholder.html` 是窗口交接测试页。
- `src/export.cjs` 使用 Edge 在 `n / 60` 时间点逐帧绘制浏览器合成画面，并用 FFmpeg 封装为 MP4。

导出前将 `JARVIS_FFMPEG` 设为 `ffmpeg.exe` 的路径，再运行 `npm run export`。局部重导出时可传入段号，例如 `npm run export -- 02 11`，并用 `JARVIS_EXPORT` 指定输出目录。

开场与交接使用 Kokoro `am_michael` 男声，八屏播报使用 Piper 的 Ryan High。[第三方声明](THIRD_PARTY_NOTICES.md)
