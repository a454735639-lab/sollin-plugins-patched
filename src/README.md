# 解包后的插件源码

根目录每个 `.slp` 是 zip 包，本目录按**包名（去掉 .slp 后缀）**逐个解包，内容逐字节取自对应 slp，未做任何改写，便于直接阅读 / diff / 审计。

目录名与根目录 `repo.json` 的 `slpUrl` 一一对应。多数插件只有 `main.js` + `manifest.json`，部分插件额外带 `icon.png` / `README.md`（见下表）。

> 本仓库是**改版 / 修复版**插件库（`sollin-plugins-patched`），与上游客隆仓库 `sollin-plugins-mirror` 的原版插件源码不同；此处解包的是本仓库实际发布包。

| 目录 | 插件 id | 版本 | 名称 | 源包 | 解包文件 |
| --- | --- | --- | --- | --- | --- |
| `lx-source-loader/` | `sollin.plugin.lx_loader` | 3.0.3 | LX 音源加载器 | `lx-source-loader.slp` | `main.js`, `manifest.json` |
| `platform-wy/` | `sollin.plugin.platform_wy` | 3.0.7 | 网易云音乐 (WY) | `platform-wy.slp` | `main.js`, `manifest.json` |
| `platform-tx/` | `sollin.plugin.platform_tx` | 3.0.7 | QQ 音乐 (TX) | `platform-tx.slp` | `main.js`, `manifest.json` |
| `platform-kw/` | `sollin.plugin.platform_kw` | 3.0.7 | 酷我音乐 (KW) | `platform-kw.slp` | `main.js`, `manifest.json` |
| `platform-kg/` | `sollin.plugin.platform_kg` | 3.0.6 | 酷狗音乐 (KG) | `platform-kg.slp` | `main.js`, `manifest.json` |
| `platform-mg/` | `sollin.plugin.platform_mg` | 3.0.7 | 咪咕音乐 (MG) | `platform-mg.slp` | `main.js`, `manifest.json` |
| `platform-sd/` | `sollin.plugin.platform_sd` | 3.0.13 | 汽水音乐 (SD) | `platform-sd.slp` | `main.js`, `manifest.json` |
| `platform-jo/` | `sollin.plugin.platform_jo` | 3.0.10 | JOOX 音乐 (JO) | `platform-jo.slp` | `main.js`, `manifest.json` |
| `platform-am/` | `sollin.plugin.platform_am` | 3.0.4 | Apple Music (AM) | `platform-am.slp` | `main.js`, `manifest.json` |
| `platform-bili/` | `sollin.plugin.platform_bili` | 3.0.1 | 哔哩哔哩音乐 (BILI) | `platform-bili.slp` | `icon.png`, `main.js`, `manifest.json` |
| `provider-webdav/` | `sollin.plugin.provider_webdav` | 3.0.0 | WebDAV 云盘音乐 | `provider-webdav.slp` | `main.js`, `manifest.json` |
| `provider-navidrome/` | `sollin.plugin.provider_navidrome` | 3.0.0 | Navidrome / OpenSubsonic | `provider-navidrome.slp` | `main.js`, `manifest.json` |
| `global-radio/` | `sollin.plugin.global_radio` | 3.0.0 | 全球电台（实验性） | `global-radio.slp` | `main.js`, `manifest.json` |
| `creative-autoeq/` | `sollin.plugin.autoeq_studio` | 3.0.0 | AutoEQ 耳机调音工坊（实验性） | `creative-autoeq.slp` | `main.js`, `manifest.json` |
| `creative-music-quiz/` | `sollin.plugin.music_quiz` | 3.0.0 | 听歌识曲 & 音乐盲盒（实验性） | `creative-music-quiz.slp` | `main.js`, `manifest.json` |
| `creative-ai-companion/` | `sollin.plugin.ai_companion` | 3.0.0 | AI 音乐副驾驶 & 歌词工坊（实验性） | `creative-ai-companion.slp` | `main.js`, `manifest.json` |
| `creative-listening-insights/` | `sollin.plugin.listening_insights` | 3.0.0 | 听歌洞察 & 元数据刮削官（实验性） | `creative-listening-insights.slp` | `main.js`, `manifest.json` |
| `creative-ambient-bridge/` | `sollin.plugin.ambient_bridge` | 3.0.0 | 氛围灯 & 智能联动桥（实验性） | `creative-ambient-bridge.slp` | `main.js`, `manifest.json` |
| `platform-ximalaya/` | `sollin.plugin.platform_ximalaya` | 3.0.0 | 喜马拉雅听书 | `platform-ximalaya.slp` | `README.md`, `icon.png`, `main.js`, `manifest.json` |
| `platform-applepodcast/` | `sollin.plugin.applepodcast` | 3.0.0 | Apple Podcasts | `platform-applepodcast.slp` | `README.md`, `icon.png`, `main.js`, `manifest.json` |
| `platform-fanshu/` | `sollin.plugin.platform_fanshu` | 3.0.0 | 帆书（樊登读书） | `platform-fanshu.slp` | `README.md`, `icon.png`, `main.js`, `manifest.json` |
| `bili33333-merged/` | `sollin.plugin.bili33333` | 3.0.0 | 哔哩哔哩音乐 (BILI) 合并版 | `bili33333-merged.slp` | `README.md`, `icon.png`, `main.js`, `manifest.json` |
| `platform-sp/` | `sollin.plugin.platform_sp` | 3.0.3 | Spotify (SP) | `platform-sp.slp` | `main.js`, `manifest.json` |
| `platform-yt/` | `sollin.plugin.platform_yt` | 3.0.3 | YouTube Music (YT) | `platform-yt.slp` | `main.js`, `manifest.json` |
| `creative-nature/` | `sollin.demo.nature` | 3.0.0 | 微观放映室 | `creative-nature.slp` | `main.js`, `manifest.json` |

## 与指纹的关系

`repo.json` 中的 `sha256` 是**根目录 slp 包**的哈希，不是这里解包后文件的哈希；CI（`.github/workflows/verify-sha256.yml`）只校验根 slp 与索引一致，本目录不参与校验。
如需复核某个源码文件来自哪个包，用 `unzip -p <slp> main.js` 与 `src/<包名>/main.js` 比对。
发布新版本时需同时更新 slp、`repo.json` 与 `src/` 三处。
