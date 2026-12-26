# Sollin Plugin Registry（HTTPS 修复镜像）

原仓库：`https://114514.goood.de5.net/repo.json`（18 个插件，sha256 已全部核对一致）
本镜像：在上游基础上打补丁后重新打包，仓库索引与上游字段结构完全兼容。

## 补丁内容

### 1. HTTPS 全链路（仅改协议，业务逻辑零改动）


| 插件 | 版本变化 | 改动 |
|---|---|---|
| platform_wy（网易云） | 1.6.0 → 1.6.1 | `http://interface.music.163.com/eapi/batch` ×2 → `https://`（该端点携带账号 Cookie，明文风险最高） |
| platform_tx（QQ 音乐） | 1.6.0 → 1.6.1 | `http://c.y.qq.com` 搜索、`http://y.qq.com` Referer → `https://` |
| platform_kw（酷我） | 1.4.0 → 1.4.1 | 19 处 `http://*.kuwo.cn`（wapi/search/qukudata/hotword 等）→ `https://` |
| platform_mg（咪咕） | 1.4.0 → 1.4.1 | `http://jadeite.migu.cn:7090` 热词 → `https://jadeite.migu.cn`（443 端口） |

所有替换的 HTTPS 端点均已实测可用（curl 逐一验证 200/302/403 均为正常服务响应，TLS 证书有效）。

### 2. platform_am 移除默认第三方音源（1.2.0 → 1.2.1）
- `DEFAULT_API_ORIGIN` 默认值 `https://source.shiqianjiang.cn` → 空，不再给新装用户隐式预置社区个人服务器
- 歌词/换源两条路径补 `if (!origin) return null` 空值守卫
- 设置项 `apiOrigin` 默认清空，helperText 说明「留空则只用 Apple 官方 API」
- 已验证：不填服务地址与 key 时行为不变（官方 API 路径），填了才走自定义服务

### 3. B 站合并版 v1.2.0（官方界面 + 修订版功能）
- `platform_bili` 以 1.1.0 为基底，移植 3.0.89 增量功能：**字幕歌词、视频评论页、收藏夹/订阅歌单、热搜/搜索建议、MV 视频流**
- 界面与 1.1.0 完全一致（首页/库页输出逐项比对相同）；`bili33333` 独立条目已移除
- 设置与 Cookie 沿用原 KV 键，升级后无需重新登录；已做 `node --check` + mock 宿主运行时验证
## 已知无法客户端修复

**platform_kg（酷狗）**：登录端点 `login.user.kugou.com` 的 TLS 证书 SAN 不含该子域名，
HTTPS 校验失败，服务端修复前只能走明文 HTTP。建议不要在公共 Wi-Fi 下登录酷狗账号。

## 使用方式

插件 App 中添加仓库地址（替换为你本仓库的 raw 地址）：

```
https://raw.githubusercontent.com/<你的用户名>/<仓库名>/main/repo.json
```

或启用 GitHub Pages 后使用 `https://<你的用户名>.github.io/<仓库名>/repo.json`。

## 上游更新

上游发布新版本后，把新包放到本目录、更新 `repo.json` 中对应条目的 `version` / `sha256`
即可（sha256 用 `shasum -a 256 <文件>` 计算）。

### 4. 按 Sollin V3 开发文档补全权限/能力声明（doc.sollin.top，2026-12-13）
- `platform_bili` 1.2.0→1.2.1：补 `player:read`、`library:read` 权限与 `scrobbler` 能力（评论/歌单/收藏钩子需要）
- `platform_tx`/`platform_wy` 1.6.1→1.6.2：补 `scrobbler` 能力（onToggleFavorite 钩子）
- 仅改 manifest，main.js 未动，原有验证结论继续有效

### 5. 新增喜马拉雅 platform_ximalaya 2.1.1（19 个插件）
- 有声书平台 SDK：扫码/Cookie 登录、分类榜单搜索、选集连播、收藏订阅、歌词
- 内置 HYWmusic 公益聚合音源兜底（卡密已明文披露）；取流策略可设「仅官方」完全不走第三方 IP
- 2.1.1：按开发文档修正 manifest——补 `player:read`/`lyricProvider`/`playerContext`，移除未使用的 `library:read/write` 声明
- main.js 零改动（2550 行原样，node --check 通过）

### 5.1 覆盖喜马拉雅 platform_ximalaya 2.1.1 → 2.1.2（2026-12-14）
应用户要求，用「喜马拉雅听书」1.2.5 改版覆盖原 2.1.1（原包已本地备份）。沿用原文件名与插件 id，版本递增为 2.1.2 以便已安装用户升级。
- 账号信息置顶首页，已登录时收起为小图标按钮、点开再展开；四类发现分类（最热/免费/付费/最近更新）；紧凑账号卡；四类榜单各 60 条。
- 说明：这是另一个代码库的改版，原 2.1.1 的 HYW 聚合取流兜底与收藏订阅不在本版内；VIP 权益仍由账号本身决定，插件不绕过付费。
- CI sha256 已同步更新。

### 5.2 首页官方风格样板：网易云 / QQ 音乐（2026-12-15）
应要求，先对两个平台做「官方风格首页」样板（结构向官方靠拢 + 文案品牌化；DSL 标准块不支持自定义配色，故未刷主题色）：
- `platform_wy` 1.6.3→1.6.4、`platform_tx` 1.6.3→1.6.4
- 首页顶部加官方品牌横幅 + 一行金刚区快捷入口（每日推荐/私人FM/猜你喜欢/歌单广场/排行榜等，全部复用现有 actionId）
- 板块标题与角标改成官方叫法（每日推荐/推荐歌单/歌单广场/官方排行榜/巅峰榜等）
- 数据接口、登录逻辑、actionId 全集均未改动；原 5 个 section 全部保留
- 校验：node --check 通过，最终包解包运行正常，CI sha256 20/20 通过

### 5.3 首页样板瘦身：网易云 / QQ 音乐 1.6.4 → 1.6.5（2026-12-15）
去重瘦身，避免首屏过满：
- 删掉与金刚区重复的「电台卡片组」section（`wy.radios` / `tx.radios`），相关功能入口均在金刚区保留
- 金刚区芯片 6 个 → 4 个（网易云：每日推荐/私人FM/歌单广场/排行榜；QQ：每日推荐/猜你喜欢/歌单广场/巅峰榜）
- 每日推荐、推荐歌单各 12 → 10 条；品牌横幅副标题压成一行
- 已登录首页从 5 个 section 减为 4 个（brand / quick / daily / playlists），未登录仍为 brand / quick / songlist / toplist
- 被精简的入口（心动模式、私人雷达、雷达歌单、精选歌单）在「推荐 / 我的」等页面仍有入口，actionId 全集不变
- 校验：node --check 通过，最终包解包运行正常，CI sha256 20/20 通过

### 5.4 首页封面改小：网易云 / QQ 音乐 1.6.5 → 1.6.6（2026-12-15）
首页内容块封面统一改小：
- 每日推荐、推荐歌单、歌单广场、热歌榜从 `horizontal_shelf`（大封面横滑）改为 `media_list`（左侧小方图 + 标题的行式列表），与官方歌曲/歌单列表形态一致
- 顶部品牌横幅去掉 `coverUrl`，不再渲染头像大图，只保留文字+角标
- section 结构、条数、actionId、数据接口均未变
- 校验：node --check 通过，最终包解包运行正常，CI sha256 20/20 通过

### 5.5 歌单封面统一改小：网易云 / QQ 音乐 1.6.6 → 1.6.7（2026-12-15）
歌单展示处全部换成小封面行式列表：
- 歌单广场、推荐歌单、我的歌单（自建/收藏）、歌单合集页的 `dial_grid`（两列大图）与 `horizontal_shelf` 全部改为 `media_list`（小方图 + 文字行）
- 歌单详情页顶部 `hero_banner` 去掉大封面图，只保留歌单名/简介/角标
- 数据接口、actionId、分页均未变
- 校验：node --check 通过，最终包解包运行正常，CI sha256 20/20 通过

### 5.6 歌单改用三列中号封面：网易云 / QQ 音乐 1.6.7 → 1.6.8（2026-12-15）
歌单与小封面歌曲行不易区分，歌单类内容改回方格并取三列中号尺寸：
- 歌单类块（推荐歌单、歌单广场、我的歌单自建/收藏、歌单合集页、雷达歌单、个性首页歌单）由 `media_list` 改为 `dial_grid` + `columns: 3`：封面约为屏宽 1/3，比歌曲行的小方图大、比原来两列大图小
- 歌曲类块保持 `media_list` 小方图行式列表；推荐页「新歌速递 / 新歌推荐」由 `horizontal_shelf` 改为 `media_list`，统一为「歌曲小行、歌单中方格」
- 数据接口、actionId、分页均未变；manifest 版本 1.6.8
- 校验：node --check 通过，最终包解包运行正常，CI sha256 20/20 通过

### 5.7 其余平台插件首页官方风格化（2026-12-15）
把网易云 / QQ 音乐验证过的首页模板（品牌横幅 + 一行快捷入口 + 官方叫法 + 歌曲小行 / 歌单三列中方格 + 去重瘦身）套用到其余平台插件，接口与 actionId 均沿用现有能力：

| 插件 | 版本变化 | 首页变化 |
|---|---|---|
| platform_kg（酷狗） | 1.6.2 → 1.6.3 | 加品牌横幅 + 快捷入口（每日推荐/新歌速递/歌单广场/TOP500）；歌单类三列方格、歌曲/榜单改小行；推荐页新歌架改小行；歌单详情 hero 去大封面 |
| platform_kw（酷我） | 1.4.2 → 1.4.3 | 加品牌横幅 + 快捷入口（歌单广场/分类/热歌榜/飙升榜）；歌单广场三列方格、热歌改小行；歌单详情 hero 去大封面 |
| platform_mg（咪咕） | 1.4.2 → 1.4.3 | 加品牌横幅 + 快捷入口（歌单广场/分类/尖叫热歌榜/尖叫新歌榜）；同酷我 |
| platform_am（Apple Music） | 1.2.1 → 1.2.2 | 加品牌横幅 + 快捷入口（歌单广场/热门歌曲榜/华语/欧美）；精选歌单改三列方格、榜单改小行；曲库页歌单架改三列方格 |
| platform_jo（JOOX） | 1.0.1 → 1.0.2 | 加品牌横幅 + 快捷入口（歌单广场/粤语热歌/华语精选/K-Pop）；歌单三列方格、榜单改小行；曲库页歌单架改三列方格 |
| platform_sd（汽水音乐） | 1.0.1 → 1.0.2 | 加品牌横幅 + 快捷入口（音乐漫游/我喜欢的音乐/我的歌单/最近播放）；漫游推荐改小行、热门歌单三列方格；曲库页热门歌单架改三列方格；曲目页 hero 去大封面 |
| platform_bili（B站音乐） | 1.2.6 → 1.2.7 | 顶栏改「哔哩哔哩 · 音乐区」+ 新增快捷入口（排行榜/最新投稿/完整榜单/翻唱）；榜单与最新投稿改小行 |
| bili33333（哔哩哔哩音乐） | 3.4.79 → 3.4.80 | 同上，另加收藏夹/订阅快捷入口；收藏夹与订阅架改三列方格 |

- 全部仅改首页 section 与歌单/歌曲展示块类型，数据接口、actionId、分页、登录逻辑未动
- 校验：各 main.js `node --check` 通过，manifest `homeSections` 与代码 section id 对齐，本地 CI sha256 20/20 通过

### 5.8 曲库源/电台插件首页风格化：WebDAV、Navidrome、全球电台（2026-12-15）
对三个带首页的自建源/电台插件套用同一套首页模板（顶部品牌横幅 + 一行快捷入口 + 封面尺寸规则），接口、actionId 与同步逻辑均未动：

| 插件 | 版本变化 | 首页变化 |
|---|---|---|
| provider_webdav | 1.0.1 → 1.0.2 | 新增品牌横幅（显示已同步曲目数，未配置时引导配置）与快捷入口（浏览云盘/同步曲库/服务器配置）；「最近同步」由横滑大封面改 `media_list` 小行；无缓存时首页也不再空白 |
| provider_navidrome | 1.1.0 → 1.1.1 | 新增品牌横幅与快捷入口（最新专辑/常听专辑/红心收藏/歌单）；「最近添加」由横滑大封面改 `dial_grid` 三列方格（9 张）；曲库页服务器歌单由 `grouped_cards` 改三列方格 |
| global_radio | 1.0.0 → 1.0.1 | 新增品牌横幅（点击随机漫游）与快捷入口（热门全球/华语电台/我的收藏/最近收听）；热门电台由横滑大封面改 `dial_grid` 三列方格（9 台）；接口失败时仍保留品牌横幅与快捷入口 |

- 快捷入口全部复用既有 actionId，未新增接口请求；品牌横幅在未配置/离线时仍显示
- 校验：各 main.js `node --check` 通过，最终 `.slp` 解包后经 Node 模拟宿主验证首页 section（含未配置/离线降级分支），本地 CI sha256 20/20 通过

### 5.9 剩余插件首页补齐：喜马拉雅对齐 + 4 个无首页插件 / 2 个功能插件（2026-12-15）
把统一首页模板补到仓库内最后 7 个插件：`platform-ximalaya` 对齐模板，4 个原本没有首页的扩展新增 `getHomeSections` + `ui.homeSections`，2 个已有首页的功能插件补品牌横幅与快捷入口：

| 插件 | 版本变化 | 首页变化 |
|---|---|---|
| platform_ximalaya（喜马拉雅） | 2.1.2 → 2.2.0 | 顶栏改品牌横幅；原手绘快捷区改为 `chips_bar`（搜索/我的书架/收听历史/我的账号）；首页补搜索框 section；「继续收听」改 `media_list` 小行；「我的书架」「编辑精选」改 `dial_grid` 三列方格（9 张）；所有专辑网格（频道/榜单/主播/书架页）改三列方格；保留账号卡折叠与发现分类芯片 |
| lx_loader（LX 音源加载器） | 2.2.1 → 2.3.0 | **新增首页**：品牌横幅（当前主用脚本与启用数）、快捷入口（音源管理/全部启用/换源参数/运行日志）、已导入脚本 `media_list`（10 条，点击启停） |
| autoeq_studio（AutoEQ 调音工坊） | 1.0.0 → 1.0.1 | **新增首页**：品牌横幅（EQ 开关状态与当前预设，点击切换 EQ）、快捷入口（全部预设/TWS/头戴/场景氛围）、场景音效预设 `media_list`（6 条，点击套用） |
| ai_companion（AI 副驾驶） | 1.0.0 → 1.0.1 | **新增首页**：品牌横幅（API 配置状态）、快捷入口（AI 赏析/听歌笔记/AI DJ 点歌/API 设置） |
| ambient_bridge（智能联动桥） | 1.0.0 → 1.0.1 | **新增首页**：品牌横幅（连接状态，点击测试推送）、快捷入口（测试推送/复制播放态/配置地址） |
| music_quiz（猜歌盲盒） | 1.0.0 → 1.0.1 | 新增品牌横幅与快捷入口（开始猜歌/听歌猜曲挑战/每日音乐签），原每日音乐签卡保留 |
| listening_insights（听歌洞察） | 1.0.0 → 1.0.1 | 新增品牌横幅（显示听歌人格）与快捷入口（音乐人格报告/曲库体检），原 MBTI 卡保留 |

- 新首页的快捷入口全部复用插件既有 actionId，未新增网络请求或数据接口
- 校验：7 个 main.js `node --check` 通过，manifest 仅改 `version` 与 `homeSections`，最终 `.slp` 解包后经 Node 模拟宿主验证首页 section 与首个快捷入口调用

### 5.10 喜马拉雅专辑列表改回单列大卡行 + 子页补返回条（2026-12-15）
`platform_ximalaya` 2.2.0 → 2.3.0：
- 专辑/声音书列表改回官方发现页那种单列大卡行（`grouped_cards` + `columns: 1`）：首页「我的书架」「编辑精选」、频道页「音乐·热门」、发现分类/主播页、书架页/我的页书架、专辑页「主播的其他专辑」全部统一，卡片保留「主播 · 集数 · 播放量」副标题；首页书架/精选 9 → 6 条，我的页书架最多 6 条
- 所有子页顶部新增显眼的「← 返回…」`chips_bar`（复用既有 `goBack` 动作与 `backTarget` 链），覆盖搜索/频道/发现分类/主播/专辑/声音/我的/书架/最近收听页：从首页进入显示「← 返回首页」，从频道进专辑显示「← 返回频道名」，从专辑进声音显示「← 返回《专辑名》」；原有 `headerActions` 返回按钮保留
- 校验：`node --check` 通过，`actionId` 集合与 2.2.0 完全一致（无新增/删除），manifest 仅 `version` 变化，模拟宿主验证各子页首块均为返回条、`goBack` 可回到上一级，本地 CI sha256 20/20 通过

### 5.11 喜马拉雅已登录隐藏账号信息（2026-12-15）
`platform_ximalaya` 2.3.0 → 2.4.0：
- 已登录时不再渲染账号卡：首页不再显示头像 / 昵称 / UID，只有未登录才出现「未登录 + 登录 / Cookie」提示卡
- 「我的」页已登录时同样去掉头像 / 昵称 / UID，只保留「换号 / Cookie 登录 / 刷新权益」操作条与 VIP 权益说明；未登录仍显示登录卡
- 校验：`node --check` 通过，`actionId` 集合与 2.3.0 完全一致，模拟宿主分别验证未登录（有登录卡）与已登录（首页无账号卡、我的页无头像/昵称/UID）两种状态，本地 CI sha256 20/20 通过

### 5.12 喜马拉雅：对宿主也隐藏账号信息，去掉 hero「已登录」字样（2026-12-15）
`platform_ximalaya` 2.4.0 → 2.5.0：
- 宿主顶栏账号胶囊读取的 `account.getSummary()` 在已登录时不再返回昵称 / 头像 / 脱敏 UID（`nickname: ''`、`avatarUrl: null`、`accountIdMasked: ''`，`details` 去掉 UID），只保留登录态与会员状态；未登录仍按原逻辑提示登录
- 首页 hero 与旧根页 hero 在已登录时副标题统一为「有声书 · 评书 · 相声」（去掉「已登录 / VIP 已登录」），未登录才追加「登录用本人权益畅听」；根页副标题也不再显示登录/会员状态
- 校验：`node --check` 通过，`actionId` 集合与 2.4.0 完全一致，模拟宿主验证已登录时 summary 不含昵称/头像/UID、首页无账号卡，本地 CI sha256 20/20 通过

### 5.13 喜马拉雅回退 2.5.0，仅移除「喜马拉雅听书」hero 板块（2026-12-15）
`platform_ximalaya` 2.4.0 基础上重新打包为 2.4.1：
- 回退 2.5.0 对 `account.getSummary()` 与 hero 文案的改动，账号摘要恢复 2.4.0 原样
- 仅移除首页 `xm.home.hero` 品牌横幅板块（标题为「喜马拉雅听书」的大卡）与旧根页 `xm_hero`，并从 manifest `ui.homeSections` 去掉 `xm.home.hero`；其余 section 与 2.4.0 一致
- 校验：`node --check` 通过，`actionId` 集合与 2.4.0 一致，manifest 仅 `version` 与 `homeSections` 变化，模拟宿主验证首页不再出现 hero 板块且 section 顺序与 manifest 一致，本地 CI sha256 20/20 通过

### 5.14 其余 19 个插件补页内返回条（2026-12-15）
沿用喜马拉雅做法，给除 `platform_ximalaya` 外的 19 个插件统一在文件中**末尾追加**一段返回条包装（原 `main.js` 代码零改动，仅追加；`actionId` 字面量集合不变）：

| 插件 | 版本变化 |
|---|---|
| platform_wy / platform_tx | 1.6.8 → 1.6.9 |
| platform_kg | 1.6.3 → 1.6.4 |
| platform_kw / platform_mg | 1.4.3 → 1.4.4 |
| platform_am | 1.2.2 → 1.2.3 |
| platform_jo / platform_sd | 1.0.2 → 1.0.3 |
| platform_bili | 1.2.7 → 1.2.8 |
| bili33333-merged | 3.4.80 → 3.4.81 |
| provider-webdav | 1.0.2 → 1.0.3 |
| provider-navidrome | 1.1.1 → 1.1.2 |
| global-radio | 1.0.1 → 1.0.2 |
| lx-source-loader | 2.3.0 → 2.3.1 |
| creative-autoeq / creative-ai-companion / creative-ambient-bridge / creative-music-quiz / creative-listening-insights | 1.0.1 → 1.0.2 |

- 包装 `invokeAction`：每返回一个带 `blocks` 的页面，就在 `blocks` 最前面插入一条 `chips_bar` 返回条（`<prefix>_back_bar`，芯片 `← 返回首页` / `← 返回 <上一页标题>`，动作 `<prefix>_navBack`），不改动页面其余区块与 headerActions
- 插件内维护小型页面栈：点返回条弹出上一页；同一页面 id 刷新不压栈；回到主页（`getLibraryPage({})`）时清栈；`wy/tx/kg` 推荐页（含未登录 guest 页）、`kw/mg` 歌单广场、`am/jo` 资料库主页、`sd` 漫游主页、`navidrome` 全部歌曲、`lx` 音源管理、`autoeq/companion/ambient/quiz/insights` 根页不显示返回条
- 已有返回条（如 `bili33333` 页面自带的 `track_back_chip`）的页面自动跳过，不重复插入
- 校验：19 个 `main.js` `node --check` 通过，原文件内容为追加后新文件的前缀（原代码零改动），manifest 仅 `version` 变化，`actionId` 字面量集合一致；包装器逻辑单测通过（插入/返回/刷新同页/根页清栈/已有返回条跳过/无 blocks 透传）；模拟宿主下 19 个插件全部加载成功、`<prefix>_navBack` 可用；典型子页实测（wy 推荐页、bili 榜单页、radio 分类页、autoeq 歌曲推荐页、insights 曲库体检页、companion 听歌笔记页、quiz 盲盒页）返回条位于首块且能回到上一级；本地 CI sha256 20/20 通过

### 5.15 全球电台播放兼容性修复（2026-12-15）
`global-radio` 1.0.2 → 1.1.0（针对日志 `播放器加载失败 [RADIO] -> Failed to open http://127.0.0.1:51017/stream/...`）：

- **去掉 `resolveStream` 的自定义 `headers`（`User-Agent: MediaClient/3.0`）**，避免宿主为该流强制走本地 loopback 缓存代理（直播流为 chunked 无 `Content-Length`，代理打开即失败）；并补齐 `mimeType`（MP3→`audio/mpeg`、AAC/AAC+→`audio/aac`、OGG/OPUS→`audio/ogg`）
- **默认只列“直连可播”电台**（新设置 `playableOnly`，默认开）：HTTPS + 标准端口 + MP3/AAC/AAC+/OGG，过滤 HTTP 明文、`.m3u8` HLS、`.pls/.m3u` 播放列表、非标端口与未知编码；首页/分类/搜索均在拉取更多候选后本地筛选（首页 60 选 9、分类 120 选 36、搜索 3 倍候选），关闭开关可恢复完整目录
- **电台模型保留 `url_resolved` 与 `url` 双地址**：`pluginExtra.altUrls` 传给解析器，`resolveStream` 优先选 HTTPS/非 HLS 候选；遇到 `.pls/.m3u` 地址时用 `host.net.request` 拉取并解析首条真实流地址
- **非直连电台标黄色兼容性徽章**（HLS 流 / HTTP 明文流 / 非标准端口 / 未知编码 / 播放列表地址），点击播放时 toast 附带“可能无法播放”提示；返回条包装与既有 actionId 全部保留
- 校验：`node --check` 通过；manifest 合法且 `homeSections` 与代码 section id 对齐；Node 模拟宿主（真实 Radio Browser 华语数据）验证首页仅 9 条直连、华语分类 36→16 条直连、关闭开关恢复 36 条、`select_category` 首块仍为返回条、`resolveStream` 不含 headers 且带 mimeType、HLS 电台 toast 带警告、`.pls` 播放列表可解析为真实流地址；本地 CI sha256 20/20 通过

### 5.16 全球电台 1.2.0：内置稳定源 + 过滤已知断流域名（2026-12-15）
日志显示 1.1.0 已不再走 `127.0.0.1` 本地代理，但 `lhttp.qtfm.cn` 连接超时、`lhttp.qingting.fm` 读取中途被重置（`tcp: ffurl_read returned ...`）；Radio Browser“热门华语”前排仍被青听/蜻蜓系失效流占据。本次改动：

- **新增「稳定精选」分类与首页固定精选 9 台**：内置 37 个已逐个实测能拉到音频/首个 HLS 分片的电台（央广中国之声/经济之声/音乐之声、CCTV 及东方卫视伴音、怀旧音乐广播、阿基米德新闻/历史/军事、891 线上音乐台、AsiaFM、RTHK 普通话台、SomaFM、Radio Paradise、Classic FM、Swiss Jazz、KEXP、NPR 等），不依赖 Radio Browser 点击量排序
- **默认过滤已知断流源**：`qtfm.cn`、`qingting.fm`、`stream.zeno.fm`（及已 404 的听云旧路径）不再进入首页/分类/搜索/随机漫游；关闭 `playableOnly` 可查看完整目录并在列表/点击 toast 中标「源站常超时」提醒
- **放宽不必要的协议限制**：宿主播放器实际由 FFmpeg 取流，直接支持 HLS、AAC+ 与 `http://`；恢复 `.m3u8` HLS 与非标端口候选，`resolveStream` 对 HLS 补 `mimeType: application/vnd.apple.mpegurl`，并保留原有 `.pls/.m3u` 解析与“不返回自定义 headers”（避免再触发本地缓存代理）
- **分类排序**：热门目录中优先排布 HTTPS 直连 + 标准编码候选（`stationRank`），仍保持最多 36 条；搜索同样过滤不稳定源
- 校验：`node --check` 通过；Node 模拟宿主验证 12 项（首页 9 台稳定源、默认页 37 台、分类/搜索/随机无失效域名、HLS/MP3 mimeType、无 headers、无内置源遥测请求、返回条首块、收藏、`playableOnly=false` 恢复 36 条、`.pls` 解析）全部通过；37 个内置源逐一 curl 实测（HLS 跟进到首个分片）可连通；本地 CI sha256 20/20 通过

### 5.17 全球电台 1.2.1：稳定源改为纯直连音频，HLS 重新排除（2026-12-15）
1.2.0 日志显示播放 HLS（央广 `index.m3u8`）时，宿主会把分片重写为 `http://127.0.0.1:57257/stream/320522.ts` 走本地代理并打开失败——说明宿主播放链路不直接支持 HLS，1.2.0 恢复 HLS 的判断不成立。本次修正：

- **稳定精选改为 47 个纯直连音频源**（MP3 / AAC / AAC+，全部 `.m3u8` 移除）：`891 线上音乐台`、AsiaFM 亚洲系（粤语/天空/经典/热歌/HD）、听云音乐台、Anison 动漫音乐台、中广新闻/流行/音乐网、飞碟电台、台中/嘉义/屏东广播、星岛/A1/美国中文电台、新加坡 LOVE972/YES933/CAPITAL958/UFM1003、良友电台、Radi.fm、SomaFM、Radio Paradise、Classic FM、Heart London、Swiss Jazz/Classic、WNYC、KEXP、NPR 等
- **首页固定展示前 9 台**改为华语优先的直连源（891、AsiaFM 粤语/天空/经典、听云、Radi.fm、良友、中广流行网、SomaFM）；`isDirectPlayable` 重新排除 `hls` / `.m3u8`
- **HLS 电台标「HLS 流（宿主暂不支持）」**：默认模式下从首页/分类/搜索/随机漫游过滤；关闭 `playableOnly` 可看到并在点击 toast 提示失败原因；`resolveStream` 不返回 headers 的约定保持不变
- 校验：`node --check` 通过；Node 模拟宿主回归验证首页/默认页（47 台纯直连）、分类与搜索无 HLS/无青听蜻蜓、返回条、收藏、随机漫游、`.pls` 解析、HLS 提示全部通过；47 个内置源逐一 curl 实测可连通（2 个在国际出口高并发时偶发超时，单独复测均 200 audio）；本地 CI sha256 20/20 通过

### 5.18 喜马拉雅 2.4.2：集数范围恢复一次 20 段、显示名对齐（2026-12-15）
`platform-ximalaya` 2.4.1 → 2.4.2（借鉴原版 1.2.2 仍保留的优势，避开已明确不要的三项：我的页账号信息、首页品牌头图、专辑列表布局）：

- **专辑页「按集数范围跳转」窗口由 10 段恢复为 20 段**（`rangeChips` 的 `windowSize=10→20`）：一次铺 1–600 集，超过 20 段给「← 前 20 段 / 后 20 段 →」，与随包 README 既有说明一致；长书（如 2813 集）翻段次数减半
- **插件显示名由「喜马拉雅」改回「喜马拉雅听书」**（`manifest.name` 与 `repo.json` 同步）；**插件 id 保持 `sollin.plugin.platform_ximalaya` 不变**——换 id 会导致已保存的登录 Cookie、书架、收听历史（按插件 id 隔离存储）丢失，也会与原版 `sollin.plugin.ximalaya` 冲突；包体差异不借鉴（是功能子集带来的小体积）
- 内部 `PLUGIN_VERSION` 1.5.1 → 1.5.2、`PAGE_REV` 20261215E → 20261215F；随包 README 追加 2.4.2 变更说明
- 校验：`node --check` 通过；manifest 合法且 id/版本/名称与 repo.json 一致；VM 模拟宿主加载成功，`rangeChips` 第 1 页 20 个范围芯片（1–30 … 571–600）+「后 20 段」、第 21 页带「← 前 20 段」且窗口为 601–1200 集；`resolveStream(null)` 返回 null、未知 action 提示正常；本地 CI sha256 20/20 通过

### 5.19 喜马拉雅 2.4.3：章节列表逐集标注「免费 / 付费」（2026-12-15）
用户反馈：从首页「发现分类 → 付费」进入专辑后，章节列表里免费集和付费集没有标注出来。实测喜马拉雅章节接口字段：
- 付费专辑的免费集：`isPaid=true, isFree=true`（`playUrl64` 已下发）
- 付费专辑的付费集：`isPaid=true, isFree=false`（无 `playUrl`，`sampleDuration` 为试听时长）
- 免费专辑的章节：`isPaid=false`，`isFree` 缺失或为 `null`

本次改动（`platform-ximalaya` 2.4.2 → 2.4.3）：
- 新增 `trackAccessLabel()`：`isFree=true` → 「免费」；`isPaid=true` 且非免费 → 「付费」；其余（免费专辑）→ 「免费」。章节行副标题由「仅付费集标付费、免费集无标注」改为**每集都带权益标签**，格式如 `7:17 · 免费 · 17.8万 播放` / `18:35 · 付费 · 239.2万 播放`
- `trackModel` 不再需要额外字段；未改 `actionId`、接口与播放链路；内部 `PLUGIN_VERSION` 1.5.3、`PAGE_REV` 20261215G
- 校验：`node --check` 通过；VM + 真实喜马拉雅接口实测 4 张专辑——混合付费专辑（王东岳，前 6 集免费后 4 集付费）、老千付费版（isPaid=true,isFree=true 全免费集显示免费）、辽沈先声（免费专辑全部显示免费）、天心姐姐（全付费集显示付费），标签均正确；本地 CI sha256 20/20 通过

### 5.20 喜马拉雅 2.4.4：免费/付费标签改为章节行实际显示的 metadataLine + badges（2026-12-15）
用户反馈 2.4.3 后仍看不出来哪些是免费哪些是付费。排查发现宿主列表行以 `presentation.metadataLine` 为准（会盖掉 `subtitle`），2.4.3 只把「免费/付费」放进了 `subtitle`，界面上看不到。本次（2.4.3 → 2.4.4）：
- 章节行 `presentation.metadataLine` 改为 `时长 · 免费/付费`（如 `13:47 · 免费`、`18:35 · 付费`），`presentation.badges` 增加 `{ text: '免费' | '付费' }` 徽标，`subtitle` 保持同步
- 权益判断不变：`isFree=true` → 免费；`isPaid=true` 且非免费 → 付费；免费专辑 → 免费
- 真实接口实测：王东岳混合专辑前 6 集「免费」、后续「付费」；老千付费版全部「免费」；辽沈先声全部「免费」；天心姐姐全部「付费」，metadataLine/badges/subtitle 三处一致
- 内部 `PLUGIN_VERSION` 1.5.4、`PAGE_REV` 20261215H

### 5.21 非保留平台插件回退至初始版本（2026-12-15）
按用户要求，除以下保留最新改版的插件外，其余全部退回初始版本（仓库起点 `e84f59e`）：
- **保留**：platform_wy 1.6.9、platform_tx 1.6.9、platform_kw 1.4.4、platform_kg 1.6.4、platform_mg 1.4.4、platform_sd 1.0.3、platform_bili 1.2.8、bili33333 3.4.81（哔哩哔哩音乐合并版一并保留）、platform_ximalaya 2.4.4
- **回退至初始版本**：lx-source-loader 2.2.1、platform-jo 1.0.1、platform-am 1.2.1、provider-webdav 1.0.1、provider-navidrome 1.1.0、global-radio 1.0.0、creative-autoeq / creative-music-quiz / creative-ai-companion / creative-listening-insights / creative-ambient-bridge 1.0.0
- 回退插件的首页官方风格化、页内返回条及全球电台 1.1.0–1.2.1 的播放修复均已撤销；`repo.json` 的版本、描述、sha256 与回退后的包逐项同步，历史变更记录仅作存档
- 校验：本地 CI 20/20 sha256 全部匹配

### 5.22 新增帆书（樊登读书）插件骨架 0.1.0（2026-12-15）
新插件 `sollin.plugin.platform_fanshu`（包名 `platform-fanshu.slp`），先抓接口结构搭出可运行骨架：

- **接口结构（2026-12-15 抓包 + 官网前端 JS 实测）**：网关 `https://gateway-api.dushu365.com`；请求体 AES-256-ECB（密钥取自官网前端）+ Base64，响应同算法解密；`reqEntryption: AES`、`X-Dushu-App-Plt: 3`。已接：`classify`（4 条业务线分类）、`hotRank`、`newBooks`、`listClassifyBook`（`classifyIds` 需传 `cates[].cateIds[0]`，传 `cate.id` 会返回空）、`book/v101/content`（`bookRights` + `audioInfo.mediaUrl`）、`profile/v100/detail`、`course/v100/courseList|content|programList|programDetail`
- **已实现**：Token 导入登录（网页 `localStorage.__TOKEN`，`secretSet` 保存，`profile` 校验，`0017` 提示无效）；首页账号卡 + 快捷入口 + 新书 + 热门；书目列表（分类 / 排序 / 翻页）；书籍详情（权益标注 免费 / 试听 / 完整版 + 说明、简介、作者）；课程列表 / 详情 / 节目列表（逐节 免费 / 试听 / 已购 / 需购买）；页内返回条
- **取流**：书籍与课程节目均返回 MP3 直连地址，**不返回自定义 headers**（避免重蹈电台插件触发宿主 `127.0.0.1` 本地代理）；服务端对未登录 / 无权益账号下发试听音频并返回 `bookRights.trial=true`，插件明确提示“试听版”且不绕过付费
- **暂未实现**：全局搜索（官网网页未公开搜索接口）、收藏 / 书架 / 历史、手机验证码或密码登录
- **验证**：`node --check` 通过；纯 JS AES-256 与 Node crypto 对照 300 组随机用例一致；VM 模拟宿主 + 真实接口跑通首页 / 列表（含分类筛选、第 2 页）/ 书籍详情 / 取流（试听 4 分钟 MP3，HEAD 200 audio/mpeg）/ 课程列表与节目 / 无效 Token 提示 / 我的页 / 路由分发；本地 CI sha256 21/21 匹配
- 新 sha256：`f86280c498ed708f9ad193633b0fbd644d0604781eac6da0285b60a0ff394340`


### 5.23 帆书 0.2.0：新增手机号验证码 / 密码登录（2026-12-15）
- **登录接口（取自官网前端 872 chunk）**：发送验证码 `/fs-oneid/verifyCode/api/sendSms` 传 `{mobile, areaCode:'+86', deviceId}`（deviceId 等价网页 `localStorage._uid_`，插件用 `fs_device_id` 持久化）；登录 `/fs-member/user/auth/v100/login`（请求头 `X-DUSHU-APP-PLT:14`）：验证码方式 `authType:4 + verificationCode + verificationCodeSource:'login'`，密码方式 `authType:5 + authToken:MD5(密码)`（官网前端同样用 MD5）；均带 `promotionInfo:{trackingSourceId:43136}`
- **插件内登录入口**：默认「手机号 + 短信验证码」表单（字段 mobile / code，附「发送验证码」extraAction）；「我的」页新增「密码登录」「Token 登录」两个备用入口，原 Token 粘贴保留；登录成功统一 `profile` 校验后 `secretSet('token')`
- **实现**：新增纯 JS MD5（300 组随机样本与 Node crypto 一致）、`normalizeMobile` / `maskMobile` / 错误提示；真实接口校验：无效手机号返回「手机号码格式不正确」、假验证码返回「验证码错误」、错密码返回「手机号或密码错误」，说明参数结构已被服务端接受
- **未变**：试听 / 完整 / 需购买仍完全由帆书服务端判定，不绕过付费；未验证有效账号的完整版播放（需用户实测）
- 测试：`node --check` 通过；VM 模拟宿主跑通发送验证码 / 验证码登录 / 密码登录全链路（含表单结构、加密请求体字段、Token 保存、Toast 文案）
- 新 sha256：`ad1ee03d3b621a33ce9acc467a1f65743ffafb8b2c15231dd3f085dff8cbb02f`


### 5.24 帆书 0.3.0：首页改版为官方 App 风格（2026-12-15）
- **首页结构**：频道 tab（推荐 / 樊登讲书 / 非凡精读馆 / 李蕾讲经典 / 课程，`switchHomeChannel` 切频道、`from` 带 channel 使列表/详情返回仍留在原频道）→ 今日推荐 `hero_banner`（该频道热榜第 1 名，带播放量 badge）→ 未登录登录卡 → 快捷入口 `dial_grid` 三列卡片（三频道 / 课程 / 新书上架 / 热门收听）→ 新书上架三列网格 → 分类找书 chips → `ranked_list` 热门 TOP10（带序号）→ 查看全部
- **能力边界**：搜索框、官方运营 Banner、签到 / 读书会 / 训练营需 App 私有接口与签名，本次不接也不做假入口；Banner 位用热榜第 1 名的「今日推荐」hero 替代
- **同步更新**：manifest `ui.homeSections` 改为新 block id；`getLibraryPage('/channel/N')` 支持频道页直达；`buildPage` root 分支透传 channel
- **验证**：`node --check`；真实接口 VM 测试首页推荐 / 频道 2 / 切回推荐 / 列表返回保留频道 / 课程列表；原自测脚本 `test_fs.cjs` 全部通过（取流仍直连 MP3、不返回 headers）
- 新 sha256：`195e162f4369d129bbc288357847711163250808d9e76a10e8233a84a3ffaa54`


### 5.25 帆书 0.3.1：书目 / 课程免费标识 + 纯 JS AES 提速（2026-12-15）
- **背景**：帆书有免费内容（抽样 234 本书 19 本 `bookRights.free=true`，约 8%；课程 `sellPrice=0` 为免费课），但列表接口 (`listClassifyBook` / `newBooks` / `hotRank` / `courseList`) 都不返回免费标记，也没有「免费专区」分类，默认按最新排序时第 1 页几乎看不到免费项，之前只有点进详情才显示「免费」
- **做法**：列表页 / 首页对当前页条目并发调 `book/v101/content`（只读 `bookRights.free`）与 `course/v100/content`（`Number(sellPrice)===0`），免费项在卡片 `presentation.badges` 加「免费」；结果按 id 内存缓存 10 分钟；失败静默跳过
- **性能**：纯 JS AES 原来逐字节 `gfMul`，6KB 解密要 276ms，20 条补查串成 ~8.7s；改为 MUL2/3/9/11/13/14 查表 + Uint8Array 重写加密 / 解密块，6KB 解密 2ms，首页 ~1.1s、列表 ~0.3–0.8s；500 组随机 UTF-8 样本与 Node crypto 完全一致
- **验证**：分类 5/10059/10054/10057/10055/10056/10058/11 翻页均能标出免费书（如《人生只有一件事》《佐贺的超级阿嬷》《纳瓦尔宝典》《波伏瓦传》《这书能让你戒烟》），课程标出《傅佩荣·道德经心法》《陶勇·儿童近视防控课》《帆书十二周年演讲》《樊登领导力30讲》；原自测脚本全部通过
- 新 sha256：`66001a3d4af8b701970d11a9ce0132207a26412f76d4f762c6455ecce4f9a3b1`

### 6. 网络层稳定性：统一请求超时 + 酷狗限流退避（2026-12-14）
为 5 个此前无超时控制的平台插件补上网络层兜底，业务逻辑/URL/签名/Cookie 零改动：

| 插件 | 版本变化 | 改动 |
|---|---|---|
| platform_wy（网易云） | 1.6.2 → 1.6.3 | 所有请求统一 15s 超时兜底（8 处调用） |
| platform_tx（QQ 音乐） | 1.6.2 → 1.6.3 | 同上（9 处调用） |
| platform_kg（酷狗） | 1.6.0 → 1.6.2 | 同上（28 处调用）+ 412/429 限流退避 |
| platform_kw（酷我） | 1.4.1 → 1.4.2 | 同上（18 处调用） |
| platform_mg（咪咕） | 1.4.1 → 1.4.2 | 同上（9 处调用） |

- 改法：IIFE 顶部加 `netReq` 包装（`timeoutMs == null` 时补 15000，显式值含 0 不覆盖），所有 `host.net.request(` 调用点机械替换为 `netReq(`。
- 效果：慢网/接口挂起时 15s 快速失败并走各插件既有 catch 分支，不再无限转圈。
- 酷狗额外：全局并发闸（2 并发 / 120ms 间隔）+ 命中 412/429 时整体冷却 4s；非登录端点冷却后自动重试一次，**登录/发短信端点不重试**（避免重复发送验证码）。已用模拟宿主验证：首次 429 → 冷却约 4s → 重试 200；发码端点 429 只请求一次。
- 5 个 main.js 均通过 `node --check`。

### 7. 新增 B 站合并版 bili33333 3.4.79（第 20 个插件）
- 独立 ID `sollin.plugin.bili33333`（apiVersion 2），`bili33333-merged.slp`，可与现有 `platform_bili` 1.2.6 **并存**，不覆盖、无需卸载原版。
- 以 3.4.79 为底：多P选P、软件收藏夹、收藏到指定收藏夹、内嵌评论点赞、视频详情页 layout、WBI 限流退避。
- 回填 1.2.6 独有能力：多P「查看分P/选集」连续播放队列 + 显式分P cid 豁免（选中 P 不回落第一集，`delegateOnly` 下分P仍内置解析）。
- manifest 补 `scrobbler` 能力；静态校验通过（`node --check` + JSON 解析 + 包结构）。
- 注意：apiVersion 2，需宿主支持 api2；升级/首次使用详情页与视频面板会按提示重新授权新增权限。


### 8. 整体替换为 official-home-v19（2026-12-16）

按用户要求用上传包 `sollin-plugins-official-home-v19.zip` **整体替换**仓库全部内容（旧版已备份 `sollin-plugins-patched-backup-20261216-083320.tar.gz`）。

**通用包装层（22 个包全部追加，不改原 action / 数据流）**
- V3/V6「官方风格首页层」：包装 `getLibraryPage`，补页面副标题并在首位插入一张说明卡（`grouped_cards`）。
- V10「动作错误兜底」：包装 `invokeAction`，未捕获异常转成一句安全 toast（「操作暂时失败，请检查网络连接或稍后重试。」），不再让整页崩掉。

**业务改动（按包）**

| 插件 | 业务改动 |
|---|---|
| platform_wy / tx / kw / kg / mg | 同一时刻完全相同的只读 GET 请求合并（`_inflight`，不缓存响应）；wy/kg 封面尺寸 400→500 |
| platform_ximalaya | V12：同一专辑窗口/页码并发加载共享同一 Promise（只合并进行中的请求，不缓存失败） |
| platform_jo | 歌曲字段映射扩展（id / artist_list / play_duration 等多来源兜底） |
| platform_applepodcast | 搜索失败页加「重新搜索」原地重试（不重复压导航栈） |
| lx-source-loader | 显式 audio mime 归一化（含 HLS / octet-stream） |
| provider-webdav / navidrome / bili / am / fanshu / global-radio | 小幅业务补丁（+15~56 行） |

**repo.json 重建**：8 个条目的版本标签按包内 manifest 同步——wy/tx 1.6.2→1.6.9、kw 1.4.1→1.4.4、kg 1.6.0→1.6.4、mg 1.4.1→1.4.4、sd 1.0.1→1.0.3、bili 1.2.6→1.2.8、ximalaya 2.1.1→2.4.4；`sha256` 全部按实际文件重算。线上逐文件核对 20/20 一致。

**新增登记 2 个**（压缩包里带了包但 repo.json 没有条目）：`platform-fanshu.slp`（帆书 0.3.1，有声书平台 SDK）、`bili33333-merged.slp`（bili33333 合并版 3.4.81，音乐平台 SDK）。仓库现共 **22 个插件**，`verify-sha256` CI 通过。

### 5.26 喜马拉雅 2.4.5：新增新闻专区（2026-12-16）
- 基于远端 official-home-v19 最新包重做（本地旧版 2.4.4 已作废）：首页金刚区 + 首页中部新增「新闻专区」入口，聚合三组官方媒体公开专辑——央视权威（新闻联播 / 早啊！新闻来了 / 新闻1+1 / 主播说联播）、财经科技（36氪·8点1氪 / 科技早知道 / 财新周刊 / Morning Call）、早间速览（新华社｜早新闻 / 10分钟新闻早餐），均 2026-12-16 实测可列章节、可取流、日更
- 新增 `buildNewsPage` / `openNews` / `/news` 路径，复用 `fetchAlbum` + `openAlbum` + `resolveStream`，不引入新接口或鉴权；权益由喜马拉雅服务端判定，不绕过付费
- manifest 版本 2.4.5、`ui.homeSections` 增补 `xm.home.news` / `xm.home.news.more`；插件 id 不变（不丢 Cookie / 书架 / 历史）
- 验证：`node --check`；VM 全链路（首页区块 / 三组切换 / `/news` 直达 / 进专辑 30 集 / 取流 m4a 直链）通过；新 sha256：`42eddf3104187034ccf5e9efc474973778f070d98b059d956aa21b15e1c1795b`

### 5.27 新增蜻蜓FM 0.1.0 骨架版（2026-12-16）
- **接口实测**：分类 `capi/neo-recommend/attrs`（27 类）、分类专辑 `capi/neo-channel-filter`、专辑信息 `capi/channel/<cid>` 含版本 `v`、节目列表 `capi/channel/<cid>/programs/<v>`、搜索 `search.qingting.fm/v3/search`、音频 `audio.qtfm.cn/audiostream/redirect/<cid>/<pid>`（网页内置密钥 HMAC-MD5 签名 → 302 到 qtfm.cn m4a）
- **能力**：首页分类 + 三组热门、分类翻页、专辑节目列表（排序 / 分页）、搜索、本机收藏 / 历史、取流直连 m4a；不返回自定义请求头；权益由服务端判定，不绕过付费；未做直播 / 账号登录
- **验证**：`node --check`；VM 全链路（首页 / 分类 900 张 45 页 / 专辑 6379 集 / 节目 20 集 / 搜索 28 条 / 取流 m4a 206 分段）通过
- 新 sha256：`031d06c942e21db2cd011ef70930170fa9cc24523eb877756758885ab7601f1e`

### 5.28 喜马拉雅 2.4.6 + 蜻蜓FM 0.1.1：首页零网络依赖，修复首页空白（2026-12-16）
- **问题**：两个插件首页的动态区块（喜马拉雅新闻/精选、蜻蜓分类/推荐）都在 `getHomeSections()` 里 `await` 网络请求；真实宿主里一旦请求失败/超时，整页返回空——喜马拉雅看不到新闻入口，蜻蜓只剩一个搜索框。发布包与 sha256 本身无误（已核对远端 raw 哈希一致）。
- **喜马拉雅 2.4.6**：首页精选（3 张）+ 新闻专区（6 张）改用内置真实专辑元数据，`getHomeSections()` 零网络请求、秒开；子页才走网络；剔除精选里失效专辑。sha256：`0ea47566471421774ba2e7e65417e0e812b856079740042ff42bc9acb5d2a156`
- **蜻蜓FM 0.1.1**：内置 27 分类 + 三组推荐（各 4 张）静态数据，网络可用用实时、失败回退静态；子页才走网络。sha256：`b06a2c23a11d14e54556079a05bbc1cfb1dd9bff6dd504720b8c45ef26c76277`
- **验证**：`node --check` 通过；VM 模拟宿主断网（`host.net.request` 全抛错）首页仍完整（喜马拉雅 8 板块含新闻 6 张，蜻蜓 6 板块含 27 分类+12 推荐）；联网状态回归正常。插件 id 均不变，升级不丢登录态/收藏/历史。

### 5.29 喜马拉雅 2.4.7 + 蜻蜓FM 0.1.2：修复宿主网络挂起导致首页卡死/空白（2026-12-16）
- **问题**：5.28 的静态兜底只防「请求报错」，防不住「请求永久 pending」——宿主若忽略 `host.net.request` 的 `timeoutMs`，请求既不返回也不报错，`await` 无限挂起，`try/catch` / `.catch()` 均无法触发（pending 非 reject），整页 `getHomeSections()` 卡死 → 喜马拉雅看不到新闻入口、蜻蜓只剩搜索框/入口但内容空。VM 用真实 fetch 模拟时请求会返回故未复现，改用「永不 settle」的请求才复现蜻蜓整页卡死。
- **修复**：给 `httpJson` 增加 `withDeadline()`（setTimeout + Promise.race 的 JS 层超时竞速，不依赖宿主遵守 timeoutMs，`clearTimeout` 用 typeof 保护）；喜马拉雅首页账号查询 2.5s 短超时兜底，蜻蜓分类/推荐 1.2s 短超时兜底。三种宿主网络（报错/挂起/异常响应）首页均秒开且内容完整。
- **喜马拉雅 2.4.7** sha256：`c39d383be4b83f2ffd301ac0f314dee018557c0cebc50325cdff74079f0ba938`
- **蜻蜓FM 0.1.2** sha256：`25b6e020f2030ca1b024f17e680c4c7e69498ea953e222bbdd0596120074a652`

### 5.30 喜马拉雅回退 2.4.8（移除新闻专区）+ 移除蜻蜓FM（2026-12-16）
- **喜马拉雅**：按用户要求去掉「新闻专区」，代码回退到 2.4.4 / official-home-v19 基线原版（`8aa31fc` 的包内容，`main.js` 逐字节一致，无 `NEWS_GROUPS` / `buildNewsPage` / `openNews` / `/news` / 首页金刚区「新闻专区」）。账号信息置顶、发现分类四类榜单、内嵌搜索、专辑 ID 直开、按集数跳转、章节逐集免费/付费标注全部保留。
- **版本号用 2.4.8 而非退回 2.4.4**：已安装 2.4.7 的 App 按版本号比较更新，降版本不会触发升级，故用递增版本号承载原版内容以确保覆盖。sha256：`7eafc814e647ba6f4719dd13413cf484feed11a8383e6407b6828ab010614de2`
- **蜻蜓FM 清理**：删除 `platform-qingting.slp` 与 `repo.json` 中 `sollin.plugin.platform_qingting` 条目，订阅里不再出现该插件（否则 CI 会报 UNLISTED）。仓库插件数回到 22。
- 本地模拟 CI 指纹校验 PASS（22 条目 / 22 个 slp，无 MISMATCH / MISSING / UNLISTED）。历史变更记录 5.27–5.29 保留作为审计。

### 5.31 增加 `src/` 解包源码目录（2026-12-16）
- 与镜像仓库 `sollin-plugins-mirror` 对齐：把根目录 22 个 `.slp` 逐个解包到 **`src/<包名>/`**，内容逐字节取自对应 slp、未做改写，便于直接阅读 / diff / 审计。
- 结构：17 个插件仅 `main.js` + `manifest.json`；`platform-bili` 另有 `icon.png`；`platform-ximalaya` / `platform-applepodcast` / `platform-fanshu` / `bili33333-merged` 另有 `README.md` + `icon.png`。
- `src/README.md` 为索引表（目录 ↔ 插件 id / 版本 / 名称 / 源包 / 解包文件），并注明本仓库是改版/修复版插件库，与上游客隆仓库的原版源码不同。
- `src/` 不参与 CI 指纹校验（`repo.json` 的 sha256 针对根目录 slp 包）；`verify-sha256.yml` 的 `on.push.paths` 只监听 `repo.json` / `*.slp`，故本次提交不触发 CI，本地模拟校验 PASS。发布新版本需同时更新 slp、`repo.json` 与 `src/` 三处。
- 修订：新增 `.gitattributes`（`src/** -text`，仅 `src/README.md` 保留 text），禁止 git 对解包源码做 CRLF→LF 规范化。喜马拉雅包内文件本身是 CRLF，首次提交被规范化导致与包内字节不符；已重新逐字节解包并校验全部 53 个文件的 git blob 与 slp 内内容一致。

### 5.32 统一 JS 层超时竞速 + 帆书改用宿主 crypto + 版本号对齐作者（2026-12-16）

**① 20 个插件统一加 `withDeadline`（借鉴 2.4.7 的经验回流到全仓库）**
- 背景：源订阅插件的 `getHomeSections()` 同样在首页 `await` 网络，只靠宿主 `timeoutMs` + 逐块 `try/catch`；宿主若忽略 `timeoutMs`，请求永不 settle，`try/catch` 不触发，整页永久挂起。官方插件没有 JS 层超时竞速，patched 2.4.7 的做法更正确。
- 实现：给 20 个含 `host.net.request` 的插件**追加**同一段自执行补丁（`creative-autoeq` / `creative-music-quiz` 无网络请求，跳过），不改动原有任何一行代码：
  - 包装 `host.net.request`，用 `setTimeout` + `Promise.race` 做 JS 层竞速，deadline = `opts.timeoutMs + 2000`；宿主对象被冻结时自动放弃包装，行为不变。
  - 首页链路可能串行 await 多个请求（17s×N 仍会白屏），故再给 `getHomeSections()` 加 **10s 总 deadline**；仅超时错误回退 `[]` 让宿主显示空态/可重试，其它错误照常抛出。
  - 验证：`node --check` 20/20 通过；单元测试覆盖「永不 settle / 正常响应 / 同步抛错 / 冻结 net」；VM 冒烟用永不 settle 的 `host.net.request`，6 个代表插件首页均在 10s 内 settle（此前 wy/ximalaya/fanshu/kg 超过 22s 仍 HUNG）。

**② 帆书 0.3.2 改用 `host.utils.crypto`**
- 宿主已内置 `aes-256-ecb`（wy/kw 用 `aes-128-ecb` 印证）与 `md5`，可替代帆书手写的 AES-256-ECB 查表实现 + 手写 MD5。
- 新增加密适配层 `fsCrypto()`：首次调用自检一次（加密结果与纯 JS 实现比对 + 解密往返 + md5 比对），通过则走宿主原生实现；宿主无 `utils.crypto`、不支持 `aes-256-ecb`、或结果不一致时自动回退手写实现（老宿主行为完全不变）。
- 验证：4 种宿主能力场景 × 207 个样本（含中文 / emoji / 5000 长文本）全部与 Node crypto 逐字节一致；真实网关冒烟 `testConnection ok`、首页 1.05s 返回 9 个 block。

**版本号对齐作者源订阅**
- 按用户要求，把能对上的 18 个条目的版本标签改成作者 `114514.goood.de5.net/repo.json`（2026-12-16 14:14 更新，21 个插件）的最新值，其中 15 个有变化：wy/tx 1.9.0、kg 1.9.0、kw 1.6.0、mg 1.5.0、sd 1.3.0、am 1.4.0、bili 1.2.0、navidrome 1.3.0、jo 1.0.1、webdav 1.0.1、global_radio 1.0.0、ai_companion / listening_insights / ambient_bridge 1.0.0；lx_loader 2.2.2、autoeq / music_quiz 1.0.0 本来已一致。
- **仅改版本标签，代码基线仍是 official-home-v19 改版线**（不是作者最新代码）。作者索引无对应条目的 4 个保持补丁版本：喜马拉雅 2.4.9、applepodcast 1.4.2、帆书 0.3.2、bili33333 3.4.82。
- ⚠️ 已知副作用：jo / bili / webdav / global_radio / ai_companion / listening_insights / ambient_bridge 共 7 个是**降级**（如 bili 1.2.9→1.2.0），已安装这些版本的 App 按版本号比较不会触发升级，需卸载重装或等后续更高版本；同 id 同版本但内容不同，同时订阅两个仓库时请勿混用。

**校验**：本地 CI 等价检查 PASS（22 条目 / 22 个 slp，无 MISMATCH / MISSING / UNLISTED；slp 内文件与 `src/` 逐字节一致；`repo.json` / 包内 manifest 版本三者一致）。

### 5.33 再次对齐作者最新版本号（2026-12-16）
- 作者源订阅 `114514.goood.de5.net/repo.json` 于 `2026-12-16T06:56:35Z` 再次更新（仍为 21 个插件，无新增条目），4 个插件升版本：wy / tx / kg `1.9.0 → 1.10.0`，sd `1.3.0 → 1.4.0`；kw 1.6.0、mg 1.5.0、am 1.4.0、bili 1.2.0、navidrome 1.3.0 等保持不变。
- patched 仓库按「版本号对齐作者」的约定同步这 4 个条目的 `repo.json` 与包内 `manifest.json` 版本标签，重打包并刷新 sha256；**代码基线未变**，仍是 official-home-v19 改版线 + 5.32 的 `withDeadline` / 帆书 `utils.crypto` 补丁。本次 4 个均为升级，无降级副作用。
- 顺带核对作者 4 个新包（`platform-wy/tx/kg/sd.slp`，sha256 与索引一致）：均**仍无 JS 层 `withDeadline`**，`getHomeSections()` 依旧 await 网络；但 `secretGetWithRev` / `secretCas` 账号乐观锁已普遍使用（kg 6 处、tx 8 处、wy 4 处），`empty_state` / `hero_banner` 用法丰富——与 5.32 的借鉴结论一致，P1 超时竞速仍是 patched 独有优势。

### 5.34 合并作者 4 个插件的最新代码（2026-12-16）
- 按用户要求，把作者 `114514.goood.de5.net` 最新版 4 个包的**完整代码**（`main.js` + `manifest.json`，sha256 与作者索引逐一核对一致）合入 patched：`platform-wy/tx/kg` 1.10.0、`platform-sd` 1.4.0。版本号继续与作者对齐，不变。
- **作者新版带来的功能**：扫码 / 短信 / 网页 / Cookie 多方式登录与令牌自动续期、`secretGetWithRev`/`secretCas` 账号乐观锁、官方播放上报（`scrobbler`）、VIP 与等级统计、登录失效检测、私人 FM / 心动模式 / 电台、云盘、收藏专辑 / 关注歌手、听歌排行等。
- **保留 patched 优势**：作者新代码仍无 JS 层超时竞速（`withDeadline` / `Promise.race` / `AbortController` 均为 0，`timeoutMs` 只有统一网络层 3 处），故合并后重新注入 5.32 的 P1 补丁（网络层 `timeoutMs+2000` + 首页 10s 总 deadline）。验证：`node --check` 4/4；VM 用永不 settle 的 `host.net.request` 冒烟，4 个插件首页均 10s 内 settle 且 `wrapped=true`。
- ⚠️ **改版 UI 随作者新版变化**：作者移除了品牌头图 / 金刚区（`wy.brand`/`wy.quick`、`tx.brand`/`tx.quick`、`kg.brand`/`kg.quick`、`sd.brand`/`sd.quick`），`ui.homeSections` 白名单改为 `wy.radios` / `tx.radios` 等；patched 的 V5「官方风格首页层」/ V10「动作错误兜底」/ V16「页面缓存」通用包装层也未随作者新代码带入（避免与新的播放上报、账号续期逻辑冲突）。如需恢复这些改版特性，须基于新基线单独重做。
- 重打包 4 个 slp 并刷新 sha256：wy `0bf160c11926…`、tx `2cbc07a20cd1…`、kg `7046d554eda6…`、sd `ae37aa36723b…`；`repo.json` / 包内 manifest / `src/` 三者一致，本地 CI 等价校验 PASS。

### 5.35 3.x 改版 UI 线：全仓库统一 3.0.0（2026-12-16）

**结论**：以 5.34 合并后的作者新代码（wy/tx/kg 1.10.0、sd 1.4.0）+ 5.32 的 P1 超时竞速为基线，把旧改版 UI 以「追加自执行片段」方式重做回来；按用户拍板，**全仓库 22 个插件版本统一 `3.0.0`**，与作者 1.x 序列彻底分叉，便于区分。

**重做的 UI 层（仅 wy/tx/kg/sd 4 个包，追加片段，不改作者业务代码）**
- **L1 官方风格首页层**：包装 `getHomeSections`，unshift `*.brand`(`hero_banner`) + `*.quick`(`chips_bar`)，沿用旧版文案与徽标；`manifest.ui.homeSections` 白名单前部加回 `*.brand`/`*.quick`，并保留作者新增的 `wy.radios`/`tx.radios` 等条目。
- **L2 V3 修正版**：包装 `getLibraryPage`，库页根插入 `*_v4_home_quick` `grouped_cards`（columns=2）快捷入口，中文标签重写为正常文案。
- **L3 V7**：专辑类 `horizontal_shelf`→`dial_grid`、`columns=3`，包装 `getLibraryPage` 与 `invokeAction` 返回的 page。
- **V10 动作错误兜底 / V16 页面缓存按用户决定不回带**（会吞掉新版扫码/短信登录错误提示、缓存 `invokeAction` 干扰播放上报与登录流程，且并非 UI）。
- **动作重映射**（旧片段动作在作者新基线失效）：wy V3 `openPersonalFm` → `startPersonalFm`；sd brand 与 V3 `openRecommend` → `openCharts`（标签同步改为「官方榜单」）。其余动作全部在作者新代码动作集内。
- **片段顺序**：作者代码 → UI 片段 → **P1 放最外层**（首页 10s 总 deadline 覆盖含 UI 的完整首页）；实施时先剥离再重新注入 P1。
- 幂等标记 `__v3HomeUi` / `__v3LibraryUi` / `__v3AlbumGrid`，防止重复注入。旧版「页内返回条」片段同样未回带（与方案范围一致）。

**版本号与打包**
- 22 个条目的 `repo.json` 与包内 `manifest.json` 版本标签全部改为 `3.0.0`，重打全部 22 个 slp 并刷新 sha256；`src/README.md` 22 行版本列同步为 3.0.0。
- 顺带把 3 个显示用的内部常量 `PLUGIN_VERSION` 统一到 `3.0.0`（喜马拉雅原 1.5.4、帆书原 0.3.2、bili33333 原 3.4.79，均与各自 manifest 脱节）；`SODA_APPLOG_VERSION` / `API_VERSION` 属接口版本，不动。
- 后续本线迭代 `3.0.1` / `3.1.0`；作者再发新版时先合并代码再升一次 3.x。

**验证**：`node --check` 4/4；VM 冒烟（脚本 `verify_v3_ui.cjs`）4 个包全部 PASS —— 正常 mock 下首页前两块恰为 `*.brand,*.quick`、返回 block id 无越出白名单、新增块所有 actionId ⊆ 作者新代码动作集、库页快捷入口 `columns=2` 且动作合法、`wrapped=true`；永不 settle 的 `net.request` 下首页均约 10s settle（空态兜底）。本地 CI 等价校验 PASS（22 slp / 22 条目，无 MISMATCH / UNLISTED，slp 内文件与 `src/` 逐字节一致，三者版本一致）。

⚠️ **已知副作用**：`bili33333-merged` 由 `3.4.82` 降到 `3.0.0`，已安装该版本的 App 按版本比较不会触发升级，需卸载重装或等后续更高 3.x；本线与作者版本号已脱钩，同时订阅两个仓库时同 id 不同版本内容不同，请勿混用。

### 5.36 跟进作者 platform-kg 1.11.0（2026-12-16）

- 作者源订阅于 `2026-12-16T07:48:51Z` 再次更新，`platform-kg` 由 1.10.0 升到 **1.11.0**（索引仍 21 个插件）。patched 的 kg 代码基线是 5.34 合并的 1.10.0，已落后一版，按「先单独跟进 kg」的顺序优先处理。
- 作者 1.11.0 是**私人 FM 大升级**：+670 行，新增 `normalizeKgFmPrefs` / `loadKgFmPrefs` / `saveKgFmPrefs` / `fetchKgSceneRadioConfig` / `fetchKgSceneRadioSongs` / `fetchKgPersonalFm` / `buildPersonalFmPage` 等，支持发现/小众/30s 高潮/电台模式、AI 偏好引擎与实时场景电台；manifest description 同步更新。相似度 0.927（vs 旧基线）。
- 以作者 1.11.0 包（`main.js` + `manifest.json`，sha256 与作者索引一致）为基线重新合并，再按 5.35 的方式追加 **3.x UI 片段**并重新注入 **P1 到最外层**；`ui.homeSections` 加回 `kg.brand`/`kg.quick`。核对 3.x UI 用到的 `openRecommend` / `openDailyRecommend` / `openNewSongs` / `openRecommendPlaylists` / `openSquare` / `selectBoard` 在 1.11.0 动作集中**全部仍存在**，无需重映射。
- **版本 3.0.1**：合并后代码内容变化，若维持 3.0.0 已安装用户不会触发升级，故 kg 单独升 `3.0.1`，其余 21 个仍为 3.0.0。内部无 `PLUGIN_VERSION` 常量需同步。
- 验证：`node --check` 通过；`verify_v3_ui.cjs` 中 kg 全项 PASS（首页 `kg.brand,kg.quick`、白名单无越界、动作合法、库页快捷入口 columns=2、永不 settle 时 10s 收敛、`wrapped=true`）；本地 CI 等价校验 PASS（22 slp / 22 条目逐字节一致）。

### 5.37 合并 kw / mg / am 三包作者代码并重做 3.x UI（2026-12-16）

按「仅挑差异化最大的三包走 wy/tx/kg/sd 路线」的结论执行，其余 15 个包不动。

- **选型依据**：作者包与 patched 旧基线相似度最低的三包 —— `platform-kw` 1.6.0（0.627）、`platform-mg` 1.5.0（0.601）、`platform-am` 1.4.0（0.781）；作者新增 `accountProvider`（kw 另有 `scrobbler`），kw/mg 登录方式升级为 `qr / phone_sms / web / cookie` 全套，代码各多 500~600 行。高相似组（lx-source-loader 0.984、creative 系列 0.84~0.96、webdav/navidrome/global-radio/jo）合并等于删掉自身 V10/V16/P1 包装层而零收益；`platform-bili` patched 3307 行 vs 作者 1355 行、且独有 `lyricProvider`/`playerContext` 与 `bili.home.quick`，合并是倒退；4 个 patched 独有包作者无对应条目。
- **合并方式**：以作者最新包（`main.js` + `manifest.json`，sha256 与作者索引逐一核对一致，包内文件集与 `src/` 一致）为基线，重做 5.35 的 **3.x UI**（L1 品牌头图/金刚区、L2 库页快捷入口、L3 专辑三列网格）并重新注入 **P1 到最外层**；`ui.homeSections` 前部加回 `kw.brand`/`kw.quick`、`mg.brand`/`mg.quick`、`am.brand`/`am.quick`。
- **动作与参数核对（无需重映射）**：kw 的 `openSquare`/`openTags`/`selectBoard`、mg 同组动作、am 的 `openBoard`/`switchStorefront`/`switchTheme`/`openLibrarySongs`/`openRecentlyAdded` 全部在作者新动作集内；payload 也兼容（kw `bangId`+`sortId`、mg `columnId`+`tagId`、am `chartId`/`storefront`/`themeId`）。
- **am 特例**：旧线没有 brand/quick，只有 V5 快捷导航（`am_v5_quick` + `coverShape:'square'` polish）；按作者 am 1.4.0 动作集重做一套 brand/quick（中国区/美国区/主题歌单/官方榜单）与库页快捷入口（官方榜单/资料库歌曲/最近添加）。V5 的 `polish` 统一封面比例与 V10/V16 包装层随作者基线替换而消失，与 wy/tx/kg/sd 的处理一致。
- **版本 3.0.1**：四包（含 5.36 的 kg）代码内容变化，统一升 `3.0.1` 以触发宿主升级，其余 18 个仍为 3.0.0。刷新 4 个 slp 的 sha256：kg `fb3249398ccb58cc`、kw `030b7c8b6b0bffeb`、mg `ec3d953c109c2c97`、am `46dd137301ac9330`。
- **验证**：`node --check` 3/3；`verify_v3_ui.cjs` 扩展到 7 包全部 PASS（首页 `*.brand,*.quick`、白名单无越界、新增动作 ⊆ 作者动作集、库页快捷入口 columns=2、永不 settle 时 10s 收敛、`wrapped=true`）；真实接口冒烟 7 包首页均以 brand/quick 开头且 1.4s 内返回；本地 CI 等价校验 PASS（22 slp / 22 条目逐字节一致，`repo.json`/manifest/`src/` 三者版本一致）。

### 5.38 纳入作者 3 个新包：platform_sp / platform_yt / sollin.demo.nature（2026-12-16）
- 按用户要求把作者索引里 patched 尚缺的 3 个条目全部纳入，仓库插件数 22 → **25**。作者 3 个包（sha256 与作者索引逐一核对一致）解包入 `src/` 并同步 `repo.json` / `src/README.md`，版本统一 **3.0.0**（新条目，无历史降级问题）。
  - `platform-sp.slp` `sollin.plugin.platform_sp` — **Spotify (SP) 1.1.0**，音乐平台 SDK，minApiVersion 1；OAuth PKCE / Refresh Token 登录与自动续期、个人歌单与收藏专辑、每日推荐 / Daily Mix、关注歌手新碟、私人漫游 FM、搜索与同步歌词。包内仅 `main.js` + `manifest.json`。
  - `platform-yt.slp` `sollin.plugin.platform_yt` — **YouTube Music (YT) 1.2.0**，音乐平台 SDK，minApiVersion 1；网页 / Cookie 登录、个人资料库、首页与榜单、聚合搜索与联想、时间轴歌词、自适应音频流、红心同步、播放 / 观看时长上报（含失效检测）。
  - `creative-nature.slp` `sollin.demo.nature` — **微观放映室 1.0.0**，分类「视频与互动」，minApiVersion 2；可交互 layout 图文网格 / 视频面板示例（`nature.feature`）。
- **3.x UI 线扩展**：依据作者 `ui.homeSections` 与动作集，在 `v3_ui_patch.py` 为 `platform-sp` / `platform-yt` 增加 CFG 配置并套 3.x UI —— L1 首页 `sp.brand`/`sp.quick`（已点赞的歌曲 / 每日推荐 / 私人漫游 FM / 收藏专辑；头图动作 `openAccountPanel`）与 `yt.brand`/`yt.quick`（首页推荐 / 排行榜 / 新碟上架 / 我的资料库；头图动作 `openMine`），L2 库页快捷入口、L3 专辑三列网格；manifest 白名单前置 `sp.brand`/`sp.quick`、`yt.brand`/`yt.quick` 并保留作者 `sp.made_for_you`/`sp.daily`、`yt.home`/`yt.charts`。所有动作与 payload 均为作者新代码已存在动作，无需重映射。
- **P1 超时竞速覆盖**：`platform-sp`（3 处 `net.request`）与 `platform-yt`（4 处）注入 JS 层 `withDeadline` + 首页 10s 总 deadline（现在共 **22 个包**注入，仅 `creative-nature` 无网络请求不注入）。
- **`creative-nature` 不套 3.x UI**：它是交互式 layout 演示插件，`nature.feature` 为自定义 `layout` 根节点（非音乐平台页结构）；保持作者原样，仅版本号对齐 3.0.0；无 `net.request` 不注入 P1，无须加白名单。
- **打包与指纹**：重打 3 个 slp 并刷新 sha256 —— sp `708076e8e170d488…`、yt `a1b604c966150bf6c…`、nature `e66019ee02dca16b…`；`repo.json` 新增条目（sp / yt 插在 `platform-am.slp` 之后，nature 追加末尾），`src/README.md` 新增 3 行。
- **验证**：`node --check` 3/3；`verify_v3_ui.cjs` 扩到 **9 包全 PASS**（sp / yt：首页前两块恰为 `*.brand,*.quick`、block id ⊆ 白名单、新增动作 ⊆ 作者动作集、库页快捷入口 columns=2、`wrapped=true`；yt 永不 settle 时 10s 收敛，sp 无账号态直接返回 brand/quick）；真实接口冒烟 sp 首两块 `sp.brand,sp.quick`、creative-nature 返回 `nature.feature`；yt 在本机因代理 502 不可达 → P1 首页 10s 兜底为空态（预期行为，非插件逻辑问题）；本地 CI 等价校验 PASS（25 slp / 25 条目逐字节一致、无 UNLISTED）。版本分布：**21 个 3.0.0 + 4 个 3.0.1**。

### 5.39 界面修复：快捷入口刷新不丢、汽水账号大卡、JOOX 精选歌单、B站登录按钮（2026-12-16）
- **库页「快捷入口」刷新消失**：根因是 V3 L2 仅包装 `getLibraryPage()`，而作者页面内的「刷新 / 换一批 / 切换地区主题」等动作由 `invokeAction()` 直接返回新 page，绕过了包装层。现抽出根页面装饰器，同时作用于 `getLibraryPage()` 与 `invokeAction()` 返回的 page，并按各包根页 id 精确匹配（推荐页/歌单广场/资料库首页/首页），避免污染详情页。
- **汽水音乐账号大卡**：移除已登录时库页顶部的 `sd_account_banner` 大头图账号卡（保留我的汽水快捷卡片）。
- **JOOX 精选歌单**：移除始终为空的精选歌单板块（首页 `jo.playlists`、库页主题选择/歌单货架/空态），清理 `manifest.ui.homeSections` 中 `jo.playlists`。
- **B站音乐登录按钮**：库页头部「登录」动作改为仅在未保存 Cookie 时显示，已登录后隐藏。
- **版本与打包**：上述 11 个内容变更包（wy/tx/kg/sd/kw/mg/am/sp/yt/jo/bili）统一升 `3.0.1`，重打 11 个 slp 并刷新 sha256；`repo.json` / 包内 manifest / `src/` 三相一致，`node --check` 全部通过，`verify_v3_ui.cjs` 9 包 PASS，本地 CI 等价校验 PASS（25 slp / 25 条目，BAD 0）。

### 5.40 移除快捷入口 UI（2026-12-16）
- 按反馈不再展示「快捷入口」：V3 UI 线移除首页 `*.quick` 快捷 chips 条，移除库页根 `*_v4_home_quick` 快捷入口卡片网格，并同步从各包 `manifest.ui.homeSections` 白名单中清掉 `*.quick`（仅保留官方风格首页头图 `*.brand` 与专辑三列网格）。
- 改动包共 9 个：wy、tx、kg、sd、kw、mg、am、sp、yt；版本统一由 3.0.1 升至 `3.0.2` 并重打 `.slp`、刷新 sha256。
- 校验通过：`node --check` 全部通过，`verify_v3_ui.cjs` 9 包 PASS（首页仅 brand、库页无快捷入口、首页 10s 兜底正常），本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.41 专辑/歌单封面三列网格 + 超 50 首长列表换页（2026-12-16）
- **统一三列中卡片**：新增 `V3-UI-POLISH` 层，所有封面网格 `dial_grid` 统一 `columns: 3`；专辑/歌单/歌单合集类的 `horizontal_shelf`、`grouped_cards` 统一转换为三列 `dial_grid`；首页区块与库页、动作返回页均生效。
- **超过 50 条自动换页**：所有页面中 `items` 超过 50 条的列表块统一按 50 条/页切分展示，并在列表下方附加「上一页 / 第 x-y 页（共 N 首）/ 下一页」分页条（内置动作 `v3uiPage`，仅切片展示，不改变条目原始 payload 索引，单页可继续正常播放）。
- **作者原有分页同步为 50/页**：wy `TRACK_PAGE_SIZE` 300→50；tx `TRACK_PAGE_SIZE` 500→50；kg `KG_API_LIMIT` 100→50、`KG_VIEW_PAGES` 5→1；kw `PLAYLIST_PAGE_SIZE` 500→50；mg `MG_PL_VIEW_PAGES` 6→1。
- **覆盖包**：wy、tx、kg、sd、kw、mg、am、sp、yt、jo（jo 仅加 UI-POLISH，不注入首页头图）；统一升至 `3.0.3` 并重打 `.slp`、刷新 sha256。
- 校验通过：`node --check` 全部通过；`verify_v3_ui.cjs` 10 包 PASS（无快捷入口、首页仅 brand、`dial_grid` 三列、长列表分页）；分页切片单元测试通过（120 首 → 50/50/20，索引保持 0..119）；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.42 汽水音乐补充页面/首页短缓存（2026-12-17）
- **原因**：汽水虽已有 token（内存）、漫游模式 15 分钟、热门歌单 10 分钟、歌单详情 5 分钟、榜单 10–15 分钟等数据缓存，但「漫游推荐」接口无缓存，首页 `getHomeSections()` 串行请求 feed + 热门歌单（含 PC 接口 18s 超时与搜索回退），库页 `getLibraryPage()` 也要等 feed、模式、热门歌单与会话一起返回；加上 V16 页面缓存此前按用户决定未回带，重复进入页面会重新请求，表现为加载慢，极端情况被首页 10s 兜底截成空态。
- **改动**：仅给 `platform-sd` 追加 `SD-CACHE` 展示层缓存：首页 sections 90 秒、库页 3 分钟、详情页（榜单/歌单/专辑/歌手等）5 分钟；纯内存、有界（24 条 / 2MB）、JSON 深拷贝，不改动作者业务代码。`force` / `refresh` 强制绕过；登录、续期、刷新、切换漫游模式等动作自动清空；返回 `refreshView` / `accountChanged` 等标记时也会清空。
- **顺序**：作者代码 → V3-UI → V3-UI-POLISH → SD-CACHE → P1（P1 仍为最外层）。
- **版本**：仅汽水由 `3.0.3` 升至 `3.0.4`，其余 24 包保持不变；重打 `.slp` 并刷新 sha256。
- **校验**：`node --check` 全部通过；`verify_v3_ui.cjs` 10 包 PASS；`test_sd_cache.cjs` 通过（首页/库页/榜单详情第二次调用网络请求数均为 0，force 与模式切换/续期均能正确失效）；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.43 LX 音源加载器解析缓存（2026-12-17）
- **背景**：日志分析发现慢解析全部集中在 SD 平台第三方脚本「三音源融合」——其内部对 flac/320k/128k 逐个重试且多次 `HandshakeException`（TLS 握手中断），再加 5 秒流探测，单次解析最慢 15.8 秒；MG 平台脚本正常（平均 0.66 秒）。脚本内部逻辑属外部资源无法修改，故在加载器侧加缓存。
- **改动**：追加 `LX-RESOLVE-CACHE`，包装 `resolveStream()`：同一首歌 + 目标音质在 5 分钟内直接命中，跳过握手重试与流探测。纯内存、有界（64 条）、JSON 深拷贝；只缓存成功且带链接的结果（失败/限流/取消不缓存）；换源 `excludeAttempts`、`force/refresh` 强制绕过；登录态切换、脚本导入/启停/删除、音质与路由设置变更自动清空。
- **版本**：仅 `lx-source-loader` 由 3.0.0 升至 `3.0.1` 并重打 `.slp`、刷新 sha256。
- **校验**：`node --check` 通过；`test_lx_cache.cjs` 12 项 PASS（命中/绕过/分质量平台/失败不缓存/失效/有界）；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.44 修复 429 误判连锁失败 + 缓存日志格式（2026-12-17）
- **问题**：更完整日志（417 条）显示 4 首歌（WY「黄昏」、TX「桥边姑娘」「亲爱的你啊」「第57次取消发送」）不是慢而是直接解析失败。根因：脚本「栖弦Dev1.1.2蛊」把「音源返回了无效的播放地址」包装成 `[HTTP 429]`，加载器 `isRateLimitError()` 只看数字 429 就判为真限流，触发 30 秒全局熔断，连带跳过该脚本所有音质并熔断后续无关歌曲。
- **修复**：`isRateLimitError()` 增加非限流语义排除（无效的播放地址 / 地址无效 / 链接无效 / invalid url 等），这类错误只按普通失败处理、跳过当前候选，不再触发全局熔断；真正的频控（HTTP 429 / Too Many Requests / 请求频繁 / rate limit 等）判定不变。
- **缓存复查**：确认上一版 3.0.1 的 `LX-RESOLVE-CACHE` 已正确挂载到导出的 `resolveStream()`；日志中看不到 `[LX-CACHE]` 记录是因为客户端仍是旧版、且缓存日志用了宿主不支持的单参签名。本版改为宿主三参 `h.log(level,msg,tag)`，更新后可在 LX 日志中看到命中/缓存记录。
- **版本**：仅 `lx-source-loader` 由 3.0.1 升 `3.0.2`并重打 `.slp`、刷新 sha256。
- **校验**：`node --check` 通过；429 判定单测 10 项 PASS（误判/真频控/握手/空串全覆盖）；缓存测试 12 项 PASS；VM 加载真实文件确认包装挂载成功；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0），包内确认含缓存标记、429 修复、三参日志。

### 5.45 修复汽水专辑加载与播放：缓存空页固化 + 播放数据源丢失（2026-12-17）
- **问题**：5.42 加入的 `SD-CACHE` 存在两个缺陷。其一，`openAlbum`/`openCollectedAlbums` 等详情动作只要返回 `page` 就缓存，即使某次接口抖动/超时产生的是 `empty_state` 空页，也会被缓存 5 分钟，期间反复进入专辑一直显示「暂无歌曲」，无法自愈。其二，`openAlbum`/`openArtist` 在真实执行时会把曲目写入 `cachedSdExtras['alb_'+id]`（这是专辑/歌手页点播放的数据源），而缓存命中时直接 `return hit` 跳过真实执行，导致该播放数据源不被填充，点歌拿到空队列。二者叠加正对应「专辑加载不出来内容 + 播放也有问题」。
- **修复**：缓存层新增 `hasContent()`，仅当结果含非 `empty_state`/`error_state` 的 block 时才写缓存，空结果一律不缓存、下次进入会重新请求（自愈）；带播放副作用的详情动作（`openAlbum`/`openArtist`/`openPlaylist`/`openLiked`/`openRecent`）即使命中缓存也重放一次底层调用以填充播放数据，重放拿到空结果则用缓存页兜底，纯展示详情（榜单等）保持原样命中缓存。
- **版本**：仅 `platform-sd` 由 `3.0.4` 升至 `3.0.5`，重打 `.slp` 并刷新 sha256；固化脚本 `v3_ui_patch.py` 的 `CACHE_TMPL` 同步更新，避免后续重建回退。
- **校验**：`node --check` 通过；`test_sd_cache.cjs` 扩到 10 项 PASS（首页/库页/详情正常缓存与失效、强制绕过、空专辑页不缓存、详情命中重放副作用、纯展示动作仍缓存）；`test_lx_cache.cjs` 12 项 PASS、`verify_v3_ui.cjs` 10 包 PASS；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.46 LX 缓存键对齐平台音质偏好（2026-12-17）
- **问题**：`LX-RESOLVE-CACHE` 的缓存键 `makeKey()` 读取 `lx_platform_quality_<平台>`，但加载器实际把各平台优先音质存于 `lx_platform_quality_prefs_v1`（JSON 对象，如 `{"sd":"flac"}`）。该单平台键从不被写入，`platPref` 恒为空，用户给某平台单独设的音质没进缓存键——虽然改设置时会清空缓存兜住，但匹配不精确。
- **修复**：缓存层新增 `platformQuality(src)`，正确解析 `lx_platform_quality_prefs_v1` 取对应平台音质（保留旧键读取作为兼容兜底），`makeKey()` 改用其返回值参与 key。缓存层为独立 IIFE、取不到顶层常量，故在层内直接读存储键。固化脚本 `lx_cache_patch.py` 的 PATCH 片段同步更新（与源码逐字一致）。
- **版本**：仅 `lx-source-loader` 由 `3.0.2` 升至 `3.0.3`，重打 `.slp` 并刷新 sha256。
- **校验**：`test_lx_cache.cjs` 扩到 16 项 PASS（新增平台音质进 key、同音质命中、改音质重解析、跨平台隔离 4 项）；`test_sd_cache.cjs` 10 项、`verify_v3_ui.cjs` 10 包 PASS；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.47 汽水回退展示层缓存，改用 feed 响应缓存 + 首页并行提速（2026-12-17）
- **背景**：3.0.4/3.0.5 的 `SD-CACHE` 展示层缓存反复导致专辑空/播放无队列（缓存命中跳过 `openAlbum`/`getHomeSections` 的副作用，播放数据源 `cachedSdExtras`/`lastFeedTracks` 不填充）。按用户决定彻底撤销 SD-CACHE，回退到 3.0.3 干净基线，改用不影响副作用的单独方案提速。
- **回退**：`platform-sd/main.js` 恢复 3.0.3（39e239f）版本，删除整个 SD-CACHE IIFE；固化脚本 `v3_ui_patch.py` 同步移除 CACHE_TMPL 与注入调用，后续重建不再带回展示层缓存。
- **新的提速方案 SD-FEED-PERF**（只缓存网络响应、绝不缓存展示层/详情页）：① `getHomeSections` 中 feed 与热门歌单由串行两段 `await` 改为 `Promise.all` 并行；② `fetchFeedSongs` 首屏网络响应加会话内 60s 缓存 + 并发单飞（in-flight），同 scene+preference 首屏请求在 TTL 内复用，翻页/续播仍走网络；只缓存非空结果，空结果不固化可自愈。关键是 `getHomeSections`/`invokeAction` 每次完整执行，`lastFeedTracks` 与 feed 状态推进照常，播放队列不受影响。修复了单飞清理用 `task.finally()` 在请求失败时产生未捕获 rejected promise 的问题（改 `then(cleanup, cleanup)`）。
- **固化**：新增幂等脚本 `sd_feed_perf_patch.py`，从 3.0.3 基线重建与当前源码逐字一致；`v3_ui_patch.py` 已无缓存注入。
- **版本**：仅 `platform-sd` 由 `3.0.5` 升至 `3.0.6`（高于远端，确保订阅端更新），重打 `.slp` 并刷新 sha256。
- **校验**：`test_sd_cache.cjs` 重写为「无展示层缓存」安全边界验证（6 项 PASS）；`test_sd_feed_perf.cjs` 7 项 PASS（缓存命中/副作用保留/空结果自愈/首页并行）；`test_lx_cache.cjs` 16 项、`verify_v3_ui.cjs` 10 包 PASS；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.48 汽水专辑/歌手/榜单详情加载失败可自愈（2026-12-17）
- **问题**：用户反馈「好多专辑内容加载不出来、个别能」。根因是详情链路 `pcApiRequest`（PC 接口）从不检查 `status_code`：`qishuiHttp`（client_token 链路）有完整错误码校验，唯独专辑/歌手/榜单详情这条没有。接口只要返回业务错误（`status_code:1000005 / ERR_RESOURCE_NOT_FOUND`、风控/限流、结构变体），就被当成正常数据 → `tracks=[]` → 渲染成「暂无歌曲」，无提示、无重试、无法自愈，表现为「部分能、部分不能」。实测真实专辑 ID 均可正常返回，确认参数本身无误。
- **修复 SD-DETAIL-GUARD**（不影响成功路径、不缓存任何详情结果）：① 新增 `pcErrorOf()`/`pcDetailRequest()`，检测 `status_code`/`status_info` 非零码并短重试一次；② 三个详情函数（album/artist/chart）改用 `pcDetailRequest`，响应既无 `album_info`/`artist_info` 也无 tracks 数组时抛错（不再静默成空，真空专辑仍正常显示「暂无歌曲」）；③ 新增 `buildDetailErrorPage()`，`openAlbum`/`openArtist`/`openChartDetail` 捕获错误后返回明确失败页 + 原动作「重试」按钮，重试重新请求、可自愈；④ `mapPcTrack` 对带 `base_info` 但解析失败的曲目回退到 PC 字段解析，不再被 `filter(Boolean)` 丢弃。
- **固化**：新增幂等脚本 `sd_detail_guard_patch.py`（8 处替换，从 3.0.6 基线重建与当前源码逐字一致），运行顺序 v3_ui_patch → sd_feed_perf_patch → sd_detail_guard_patch。
- **版本**：仅 `platform-sd` 由 `3.0.6` 升至 `3.0.7`，重打 `.slp` 并刷新 sha256。
- **校验**：新增 `test_sd_detail_guard.cjs` 9 项 PASS（成功路径不受影响、错误码触发重试、失败页带重试、首次失败重试自愈、真空专辑不误判、变体曲目不丢弃）；`test_sd_cache.cjs`、`test_sd_feed_perf.cjs` 7 项、`test_lx_cache.cjs` 16 项、`verify_v3_ui.cjs` 10 包 PASS；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.49 汽水歌单/封面「打不开」：修复 fetchPlaylistDetail 空结果缓存（2026-12-17）
- **问题**：用户反馈「汽水好多专辑内容加载不出来、个别能」。此前 3.0.7 修的是 `fetchPcAlbumDetail`（真专辑详情，只在收藏专辑入口用），而封面卡片绝大多数走 `openPlaylist → fetchPlaylistDetail`，前几轮修错了函数。根因：`fetchPlaylistDetail` 第 1171 行 `cache.playlists[id] = ...` **无条件缓存**，是全文件唯一没有 `if (items.length)` 守卫的缓存点。首次加载遇网络抖动/超时/握手异常返回空，空歌单即被固化 5 分钟，期间反复点都是「暂无歌曲」、无法自愈——取决于首次加载时的网络状态，故表现为「部分能、部分不能」。实测真实接口正常（周杰伦歌单 204/271 首均能解析），确认非接口/参数问题。
- **修复 SD-LIST-GUARD**（不碰成功路径、不碰播放队列、不碰真专辑/榜单详情）：① `fetchPlaylistDetail` 仅当 `tracks.length>0` 才写缓存，空结果不落缓存、下次打开重新请求自愈；② 新增 `force` 参数，重试可绕过缓存；③ `openPlaylist` 捕获异常返回失败页（复用 `buildDetailErrorPage`）+ force 重试，空结果页增加「重试加载」入口；④ `playPlaylistTrack` 透传 force。
- **固化**：新增幂等脚本 `sd_list_guard_patch.py`（4 处替换，从 3.0.7 基线重建与当前源码逐字一致），运行顺序 v3_ui_patch → sd_feed_perf_patch → sd_detail_guard_patch → sd_list_guard_patch。
- **版本**：仅 `platform-sd` 由 `3.0.7` 升至 `3.0.8`，重打 `.slp` 并刷新 sha256。
- **校验**：新增 `test_sd_list_guard.cjs` 7 项 PASS（空结果不缓存/自愈、有结果正常缓存、force 绕过、异常失败页+重试）；`test_sd_cache`、`test_sd_feed_perf` 7 项、`test_sd_detail_guard` 9 项、`test_lx_cache` 16 项、`verify_v3_ui` 均 PASS；端到端真实接口验证歌单正常加载；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.50 汽水热门歌单/封面「打不开」真凶：跨体系歌单 ID 查不到，加 App 接口回退（2026-12-17）
- **关键线索**：用户反馈「我的歌单一直能全部加载出来，其他封面不行」。据此对比两条链路：我的歌单 ID 来自 open 体系 `/me/playlist/`，与详情接口 `/playlist/detail/` 同体系，所以一直正常；首页热门歌单封面来自 `beta-luna.douyin.com /luna/discover/mix`（App 体系），点开后却用 open 体系 `/playlist/detail/` 查询——跨体系查不到。
- **实测坐实**：用真实接口完整复现插件链路，8 个热门歌单 ID 中 7 个在 open 接口报 `err_no 28001035`（ID 不存在）、仅 1 个恰好可用——与「好多打不开、个别能」完全吻合。此前 3.0.7/3.0.8 修的空缓存守卫与失败页只是兜底，未触及这一根因。
- **修复 SD-PLAYLIST-FALLBACK**：`fetchPlaylistDetail` 将 open 请求包入 try/catch，报错或返回空时回退到同体系的 `beta-luna /luna/playlist/detail`（免签名、UA 即可，实测可查回 7/8 失败歌单，分页完整）；新增 `mapAppTrack` 解析 App 响应（曲目在 `entity.track_wrapper.track`，字段 name/duration/album.url_cover/artists），按 open 曲目同构输出；双源皆空且 open 有报错时原样抛出走失败页。open 体系歌单（我的歌单/搜索/收藏）完全不受影响、不触发回退。
- **固化**：新增幂等脚本 `sd_playlist_fallback_patch.py`（2 处替换，从 3.0.8 基线 c1594d5 重建与当前源码逐字一致），运行顺序 v3_ui_patch → sd_feed_perf_patch → sd_detail_guard_patch → sd_list_guard_patch → 本脚本。
- **版本**：仅 `platform-sd` 由 `3.0.8` 升至 `3.0.9`，重打 `.slp` 并刷新 sha256。
- **校验**：新增 `test_sd_playlist_fallback.cjs` 8 项 PASS（28001035 触发回退并拿到曲目、App 分页合并、open 体系不触发回退、双源皆空给重试页、播放队列经回退可用）；全量套件（list_guard 7 / cache / feed_perf 7 / detail_guard 9 / lx_cache 16 / verify_v3_ui）全 PASS；包内源码一致；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.51 全平台缓存健壮性排查：其他平台无跨体系 ID 问题，am/jo/kg 补空结果缓存守卫（2026-12-17）
- **排查背景**：汽水 3.0.9 修复「热门歌单跨体系 ID 查不到」后，用户询问其他平台是否有同类问题。逐平台核对列表与详情数据源：wy（interface.music.163.com 一族）、tx（c.y.qq.com/u.y.qq.com 同族）、kg/kw/mg（各自官方 API 一族）、am（列表与详情均为 amp-api.music.apple.com）、bili（api.bilibili.com 一族）、jo（api.joox.com 与 cache.api.joox.com 同曲库）——**均无汽水那种跨体系 ID 问题**；wy/tx/kw/mg/bili 无页面级列表缓存，也不存在空结果缓存隐患。
- **防御性加固**：am 7 处、jo 2 处、kg 1 处无条件缓存写入补上「有内容才缓存」守卫（`items.length`/`tracks.length`），空结果不落缓存、下次进入自动重新请求，与其他平台的守卫写法对齐。这些平台请求失败本就抛错、坏数据不会进缓存，本次加固仅覆盖「成功但空」的罕见情形，不影响任何现有行为。
- **版本**：`platform-am`/`platform-jo`/`platform-kg` 各由 `3.0.3` 升至 `3.0.4`，重打 `.slp` 并刷新 sha256。
- **校验**：三包 `node --check` 通过、包内 main.js 与源码一致；全量测试套件（sd_playlist_fallback 8 / sd_list_guard 7 / sd_feed_perf 7 / sd_detail_guard 9 / lx_cache 16 / verify_v3_ui）全 PASS；本地 CI 等价校验 PASS（25 包 / 25 条目，BAD 0）。

### 5.52 JOOX 专辑/歌单「永远加载不出来」真凶：接口 num 上限 50，num=100 必报错（2026-12-17）
- **背景**：用户确认 JOOX 专辑页面因「一直加载不出来」被手动隐藏。端到端实测（真实接口 + 搜索所得真实专辑/歌单 ID）坐实根因：JOOX open 接口（cache.api.joox.com）的 `/openjoox/v1/album/<id>/tracks` 与 `/openjoox/v1/playlist/<id>/tracks` 的 **num 参数上限为 50**，插件传 `num=100` 时服务器返回 **HTTP 200 + `{"error":"Invalid num.","error_code":-400,"status":400}`**（实测专辑 8/8、歌单 4/4 全部复现）——不是偶发，是必挂。
- **放大机制**：`requestJson` 只检查 HTTP 状态码，业务错误 JSON 被当正常数据 → `extractTrackRows` 解析不到曲目 → `tracks=[]` → 按空结果缓存固化 → 专辑/歌单页面永远空白、无提示无自愈。与汽水 5.48/5.49 的「200 包裹业务错误 → 空结果固化」是同一类病。
- **修复 JO-NUM-FIX**：① `requestJson` 识别 `{error, error_code<0}` 业务错误并显式抛错（检查放在 `resp.body` 对象分支之前——宿主可能直接给对象，此前检查点在该分支之后会漏掉），错误不再被静默吞掉、上层走 V10 安全提示且失败结果无 `page` 不进任何缓存；② `fetchPlaylistDetail`/`fetchAlbumDetail` 改 `num=50`，并按响应 `tracks.next_index` + `index` 参数翻页（上限 6 页、按曲目 ID 去重），长歌单不再截断在 50 首（实测 88 首歌单两页合并成功、`index` 为真实翻页参数）。
- **分层澄清**：V16 UI 动作页缓存（5 分钟 TTL、内存级、`payload.force`/retry 动作可绕过）会复用真空专辑页属正确行为——数据真空才可能产生 0 曲目页，且错误结果无 `page` 永不进缓存；数据层不固化空结果由 `playAlbumTrack`（无 page、必走网络）保证。
- **固化**：新增幂等脚本 `jo_num_fix_patch.py`（3 处替换，运行顺序在 sd_playlist_fallback_patch 之后，只改 platform-jo 与 SD 脚本无交集）。
- **版本**：仅 `platform-jo` 由 `3.0.4` 升至 `3.0.5`，重打 `.slp` 并刷新 sha256。
- **校验**：新增 `test_jo_num_fix.cjs` 18 项 PASS（num=50 全覆盖、next_index 翻页合并、业务错误抛错转安全提示、失败/空结果不固化、force 绕过 UI 页缓存、播放队列与成功路径回归）；全量套件（sd_cache / sd_feed_perf 7 / sd_detail_guard 9 / sd_list_guard 7 / sd_playlist_fallback 8 / lx_cache 16 / verify_v3_ui）全 PASS；slp 与源码逐字一致、repo.json sha256 已刷新。

### 5.53 JOOX 播放解析失败真凶：脚本需要媒体 mid，插件传的却是加密 ID（2026-12-17）
- **背景**：用户反馈 JOOX「播放解析有些不成功」（部分入口可以、部分不行）。用户音源为墨澜聚合音源 v2.4.0。沙箱截获其 joox 链路：把 `musicInfo.songmid` 原样传给自家服务端 `joox_express.php?quality=&mid=`，服务端调 JOOX 官方流分发接口按 mid 换带 vkey 的直链。
- **实测坐实**：JOOX 播放唯一有效标识是**媒体 mid**（如 `ZC74986CAAD3D4`，CDN 文件名 `M800<mid>.mp3`）：传 mid 返回带 `filename/vkey/urls` 的 items，可拼出可播直链；传 **aes 加密 ID（open 接口/榜单的 aes_songid）则 items 为空**，且 aes 文件名直链 403（vkey 绑定文件名）、官方 xml 虽在 `hdVkey` 中对 aes 也签发 key 但提取后仍 403。open 接口（搜索/歌单/专辑）曲目行内**没有** mid 字段，公开端点无 aes→mid 转换（`web_get_songinfo` 等已 404、`web_search` 返回 code -2 需登录态）。
- **插件侧缺陷**：`mapToplistTrack` 把 aes_songid 同时填进 `id` 与 `songmid`，真正的媒体 mid 只存 `rawSongMid`（`lx-source-loader` 的 `buildMusicInfo` 不转发该字段）→ 音源脚本拿到的 JOOX 曲目标识全是加密 ID → 解析必失败。
- **修复 JO-MID-FIX**：榜单曲目 `pluginExtra.songmid` 改为真媒体 mid（rawMid），`strMediaMid` 同步；aes 加密 ID 只留在 `id`/`songId`（目录身份、去重、`getLyrics` 链路不变——歌词请求优先读 id/songId，实测仍带 aes 形态 musicid）。open 接口曲目行内无 mid，维持现状。
- **边界如实说明**：本修复恢复**榜单曲目**的可播性；搜索/歌单/专辑曲目受上游限制（JOOX open 接口不提供 mid、墨澜服务端不支持 aes），仍会解析失败——需要墨澜服务端支持 aes ID 或提取 hdVkey 后按 aes 直链下发（需作者侧改动），或改用其他支持 joox open ID 的音源。
- **固化**：新增幂等脚本 `jo_mid_fix_patch.py`（1 处替换），运行顺序在 jo_num_fix_patch 之后。
- **版本**：仅 `platform-jo` 由 `3.0.5` 升至 `3.0.6`，重打 `.slp` 并刷新 sha256。
- **校验**：新增 `test_jo_mid_fix.cjs` 10 项 PASS（榜单 songmid=媒体 mid、strMediaMid 同步、id/songId 保持 aes、track.id 主体不变、歌词 musicid 仍为 aes、open 曲目行为不回归）；全量套件（jo_num_fix 18 / sd 四套 / lx_cache 16 / verify_v3_ui）全 PASS；slp 与源码逐字一致、repo.json sha256 已刷新。

### 5.54 各平台 VIP 曲目标注 + JOOX 专辑/歌单发现页（2026-12-17）
- **背景**：①用户确认宿主 App 无页面开关，JOOX 专辑/歌单入口需由插件自行提供；②用户建议给各平台需要 VIP 的曲目同步标注。
- **VIP 字段规则（全部真实接口实测）**：wy `item.fee` 1/8=VIP；tx `pay.payplay===1`；kw `payInfo.feeType.vip==='1'`（payInfo 可能为 python-repr 风格字符串，正则兼容）；mg `restrictType===1`（0/''=免费，多样本对照实测）；sd `commerce_info.icon_info.type==='svip'` 或 `playable_condition` 含 svip（实测 `1 == 1` vs `membership_type == 'svip'` 两类分布）；jo open 接口 `vip_flag===1`（榜单行无 vip 字段，不标）。**kg 不标**：song_search_v2 的 PayType/Price/Privilege 为通用值（VIP 歌与免费歌完全相同），无可靠字段；**bili 不标**（内置解析、无 VIP 体系）；**am 不标**（全库依赖订阅）。
- **展示方式**：并入既有单徽标文本前缀 `VIP · `（如 `VIP · Hi-Res`/`VIP · JOOX`/`VIP · 汽水`），避免宿主对列表条目多徽标的兼容风险；徽标点 wy 5 处 / tx 4 处 / kw 3 处 / mg 4 处 / sd 1 处（mapTracksToSduiItems）/ jo 1 处（buildTrackPage）。
- **JOOX 发现页（JO-DISCOVER）**：宿主侧无页面开关，资料库根页新增「专辑 / 歌单速览」chips（6 个：专辑·粤语热碟/华语新碟/K-Pop + 歌单·粤语精选/华语歌单/流行热榜）+ `openDiscover` 动作页（openjoox/v2/search_type type=1/3，实测 6 个关键词中 5 个返回 30/15 条、'Pop Hits' 返回 0 已改为 'Pop'）；发现页卡片列 `grouped_cards`（V3-POLISH 转 dial_grid 三列）直接挂 `openAlbum`/`openPlaylist`。
- **固化**：新增幂等脚本 `vip_badge_patch.py`（按文件标记跳过，含 JOOX 发现页 5 处替换 + 统一徽标替换 wy/tx/kw/mg 16 处）。运行顺序在既有脚本之后。
- **版本**：wy/tx/kw/mg `3.0.3→3.0.4`，sd `3.0.9→3.0.10`，jo `3.0.6→3.0.7`，重打 `.slp` 并刷新 sha256。
- **校验**：新增 `test_vip_badge.cjs` 17 项 PASS（五平台 vip 字段抽取含 kw 字符串/对象双形态、mg 空 restrictType、jo 发现页专辑/歌单卡片与徽标前缀、资料库根页 chips）；全量套件（jo_num_fix 18 / jo_mid_fix 10 / sd 五套 31 / lx_cache 16 / verify_v3_ui）全 PASS；真网络 harness（live_probe_vip.cjs）验证 jo 搜索 pluginExtra 已带 vip 字段；六个 slp 与源码逐字一致、repo.json sha256 已刷新。

### 5.55 VIP 徽标升级双 chip + JOOX 发现页封面提速 + 排查记录（2026-12-17）
- **用户反馈**：①VIP 徽标只有 wy/kw 显示（tx/mg/sd/jo 未体现），且希望徽标渲染更接近官方；②JOOX 专辑入口显示出来了但没封面；③专辑内大量歌曲播放解析失败；④询问酷狗是否没做 VIP 标注。
- **排查结论（真网络逐平台 harness 实测）**：tx/mg/sd/jo 的 `pluginExtra.vip` 其实全部计算正确（mg 全 true/JOOX 专辑页双徽标已生效）——wy/kw 已更新而其余入口未刷新是主因；另发现两处真实缺陷：sd `sdVipOf` 重复定义两次（后者覆盖前者，结果相同但冗余）、sd 首页「漫游推荐」货架徽标未读 vip（首页所有曲目恒显示无 VIP 前缀）。kg 经三轮实测（song_search_v2 全字段 diff 106 个、songinfo privilege、concept 签名接口）：公开接口无可靠 VIP 判据——VIP 歌与免费听歌的 PayType 均可为 3，维持不标。
- **修复 VIP-BADGE-FIX2**：①徽标从 `VIP · Hi-Res` 单 chip 拆分为 `[VIP][Hi-Res]` 双 chip（wy 5/tx 4/kw 3/mg 4/sd 2/jo 1 处），更接近官方渲染；②sd `sdVipOf` 去重；③sd 首页漫游推荐货架补 VIP 判定。
- **JOOX 发现页封面（同一提交）**：实测发现页卡片 coverUrl 数据完整且 CDN URL 可访问（200 image/jpeg），「没封面」疑为 3 列网格批量加载 1000px 大图（每张 145KB×18）过慢；新增 `pickImageCompact`（取宽最接近 300 的变体），发现页专辑/歌单卡片改用 300px 紧凑图（实测已切到 /300 变体），`mapOpenAlbum`/`mapOpenPlaylist` 输出 `coverUrlCompact`。
- **JOOX 专辑曲目播放（再次排查，结论不变）**：补测 molan 下发的 hdVkey——发现其含 `vkey` + `&hdnts=`（Akamai 令牌）两段且 hdnts 需 URL 编码、URL 需追加 `&uin=0&guid=0`；按 mid 形态的成功模板精确重组后，aes 文件名在 ak-hk 服务器仍 404（文件不存在）、hk 服务器 401——CDN 根本不存储 aes 形态文件，官方 App 需先经登录态接口换 mid。插件侧确认无解（README 5.53 结论维持）。
- **固化**：新增幂等脚本 `vip_badge_fix2.py`（8 文件 11 处替换 + pickImageCompact 注入），运行顺序在 vip_badge_patch.py 之后。
- **版本**：wy/tx/kw/mg `3.0.4→3.0.5`，sd `3.0.10→3.0.11`，jo `3.0.7→3.0.8`，重打 `.slp` 并刷新 sha256。
- **校验**：`test_vip_badge.cjs` 扩至 32 项 PASS（双 chip 落位逐平台断言、旧 `VIP · ` 前缀清除、sdVipOf 唯一、发现页 300px 紧凑图、payload 元数据保留）；全量套件（jo_num_fix 18 / jo_mid_fix 10 / sd 五套 31 / lx_cache 16 / verify_v3_ui）全 PASS；真网络复核 jo 发现页 /300 封面与专辑页双徽标；六个 slp 与源码逐字一致、repo.json sha256 已刷新。

### 5.56 JOOX 专辑/歌单入口下线 + VIP 徽标皇冠配色 + 音质 chip 官方档位名（2026-12-17）
- **用户反馈**：①JOOX 专辑/歌单基本都播不了，要求隐藏或去掉；②询问徽标处显示的音质是否为支持的最高音质；③希望 VIP 徽标带色彩、渲染接近官方 App，且 VIP 与音质能共存显示。
- **JOOX 专辑/歌单入口下线（JO-DISCOVER-REMOVED）**：专辑/歌单内曲目多为 aes 加密 ID，CDN 不存储 aes 形态文件（5.53/5.55 已两轮实测无解），按用户要求撤下全部入口——删除发现页（`DISCOVER_CHIPS`/`fetchDiscover`/`discoverChips`/`buildDiscoverPage`/`openDiscover`）、资料库根页「专辑 / 歌单速览」chips 栏；`search` 对 `album`/`playlist`/`songlist` 类型直接返回空（不再请求接口），杜绝宿主搜索 tab 出现死入口。`openAlbum`/`openPlaylist`/`playAlbumTrack`/`playPlaylistTrack` 处理器保留（兼容历史收藏/缓存链接），歌曲/歌手搜索不受影响，榜单照常。
- **VIP 徽标皇冠配色（BADGE-CROWN）**：宿主徽标 schema 仅支持文本 chip（README 前文已确认，`presentation.badges` 无 color/background 字段，配色只能走 `layout` 手绘节点、对列表项不适用），改用金色皇冠 emoji 前缀 `{ text: '👑 VIP' }` 为徽标引入色彩，视觉接近官方金色 VIP 标（wy 5/tx 4/kw 3/mg 4/sd 2/jo 1，共 19 处）。
- **音质 chip 官方档位名**：从 `FLAC`/`320K` 大写形态改为官方命名——`flac24bit→Hi-Res`、`flac→SQ(无损)`、`320k→HQ(高品质)`、`128k→标准`（wy 10/tx 8/kw 6/mg 8/kg 8 处映射替换；jo 2 处三元改 `SQ/HQ`）。**音质语义（问题②答复）**：该 chip 显示的是平台接口元数据标注的「该曲目最高音质档位」——wy 按 `privilege.maxBrLevel/maxbr`（hires→flac24bit→flac→320k→128k）、tx 按 `file.size_hires/size_flac/size_320mp3`、mg 按 `audioFormats`、kw 按 `format/bitrate`、jo 按 `has_hifi` 逐曲判定，均为最高档；sd（汽水）与 JOOX 榜单行的列表接口不提供逐曲音质字段，按平台常态标 `SQ`/最高档，仅供速览参考。注意：VIP 曲目的最高档通常需要会员才能实际播放，chip 表示「这首歌支持的最高音质」，不代表当前账号可直接播放该档。
- **VIP 与音质共存（问题③答复）**：上一版（5.55）起 VIP 曲目已是双 chip 共存 `[VIP][音质]`，本版保持并升级为 `[👑 VIP][Hi-Res/SQ/HQ]`；若宿主端仍只见其一，多为插件未刷新或宿主把多余徽标折叠，插件侧无法进一步控制。
- **固化**：新增幂等脚本 `badge_crown_jo_cleanup.py`（crown 19 处 + 档位名映射 34 处 + jo 三元 2 处；JOOX 发现页移除为手工编辑，脚本做兜底断言），运行顺序在 vip_badge_fix2.py 之后。
- **版本**：wy/tx/kw/mg `3.0.5→3.0.6`，sd `3.0.11→3.0.12`，kg `3.0.4→3.0.5`，jo `3.0.8→3.0.9`，重打 `.slp` 并刷新 sha256。
- **校验**：`test_vip_badge.cjs` 扩至 50 项 PASS（皇冠 chip 落位逐平台断言、官方档位名计数、旧 `FLAC`/`toUpperCase`/纯文本 VIP 清除、jo 搜索 album/playlist 返回空、openDiscover 下线、资料库根页无速览 chips、专辑页 `[👑 VIP][HQ]` 双 chip）；全量套件（jo_num_fix 18 / jo_mid_fix 10 / sd 五套 31 / lx_cache 16 / verify_v3_ui）全 PASS；七个平台 `node --check` 通过。

### 5.57 VIP 徽标退回原样（用户决定不加 VIP 标注）（2026-12-17）
- **用户反馈**：皇冠配色版上线后表示「还是退回原来的吧，不加 vip 了」——撤销 VIP 曲目标注渲染。
- **回退（BADGE-REVERT）**：wy 5/tx 4/kw 3/mg 4/sd 2/jo 1 共 19 处徽标从 `[👑 VIP][音质]` 双 chip 条件判定退回 VIP 功能前（1e5fc19 之前）的原单 chip 形态——wy/tx/kw/mg 恢复 `[音质]`（`FLAC`/`320K` 大写形态）、sd 恢复 `[汽水]`、jo 恢复 `[JOOX/FLAC]`；kg 8 处档位名同步退回大写形态。逐文件与原形态逐字核对、徽标总数与 1e5fc19~1 完全一致（wy26/tx21/kw8/mg9/sd15/jo3/kg24）。
- **保留**：①各平台 `pluginExtra.vip` 字段计算（不再渲染，仅供数据层使用）；②JOOX 专辑/歌单入口下线（5.56，用户明确要求）；③JOOX 榜单 mid 修复、sd sdVipOf 去重等既有修复。
- **固化**：新增幂等脚本 `badge_revert_no_vip.py`；`badge_crown_jo_cleanup.py` 保留作历史记录（其徽标替换已被本脚本抵消）。
- **版本**：wy/tx/kw/mg `3.0.6→3.0.7`，sd `3.0.12→3.0.13`，kg `3.0.5→3.0.6`，jo `3.0.9→3.0.10`，重打 `.slp` 并刷新 sha256。
- **校验**：`test_vip_badge.cjs` 改为 39 项 PASS（原单 chip 逐字恢复断言、皇冠/VIP chip/SQ 映射零残留、vip 字段保留、发现页移除状态保持、sdVipOf 唯一）；全量套件（jo_num_fix 18 / jo_mid_fix 10 / sd 五套 31 / lx_cache 16 / verify_v3_ui）全 PASS；七个平台 `node --check` 通过。

### 5.58 对齐作者上游：全部插件版本号与作者同步 + bili/navidrome 合并作者 1.2.0/1.3.0（2026-12-17）
- **用户要求**：把作者（`https://114514.goood.de5.net/repo.json`，updatedAt 2026-12-16T07:48）的新版合并进来且不影响现有稳定性，版本号与作者完全一致。
- **基底排查（重要结论）**：逐文件与作者新版 diff 证实——wy/tx/kg/kw/sd（提交 2878caa 已合并作者最新代码）、mg/jo（上游未变）、sp/yt/lx/webdav/creative-*/global-radio（此前的会话已基于作者当前版本打补丁）的作者代码区均已与上游逐字一致，**无需重复合并**；真正落后于上游的只有 am/bili/navidrome 三个平台。
- **三方合并（base=作者旧版 / ours=补丁版 / theirs=作者新版，git merge-file）**：
  - **am**：基底实为作者 1.4.0（收藏同步失效检测已在文件内），无需合并；
  - **bili 1.1.0→1.2.0**：并入 `extractCookieValue`（Cookie 解析）+ `onScrobble` 播放进度心跳上报（progress 跳过、start/end 上报）+69 行，与 bili-merged 的合集/收藏功能零冲突（0 冲突）；
  - **navidrome 1.1.0→1.3.0**：`onScrobble` 重写为 event/reason/playedMs 事件模型（progress 跳过、pause 不提交、认证失效提醒）+59 行，0 冲突；
  - bili 包按作者条目列表补齐 `README.md`（src 同步更新）。
- **版本号全量对齐作者**：wy/tx `1.10.0`、kg `1.11.0`、kw `1.6.0`、mg `1.5.0`、sd/am `1.4.0`、bili/yt `1.2.0`、sp `1.1.0`、navidrome `1.3.0`、jo/webdav `1.0.1`、lx-source-loader `2.2.2`、creative-*/global-radio `1.0.0`；非作者包（bili33333-merged/applepodcast/fanshu/ximalaya）保持 3.0.x。重打全部 `.slp` 并刷新 sha256。
- **注意**：对宿主而言这是一次「降版本号」更新（3.0.x → 1.x），若宿主按 semver 比较不提示更新，删除插件重装即可；后续作者升级只改第三段或小版本，同步逻辑不变。
- **校验**：新增 `smoke_merge.cjs`（bili/navidrome VM 冒烟 6 项：插件导出、onScrobble 心跳跳过、search 行为与合并前一致、未配置安全返回）全 PASS；全量套件（vip_badge 39 / jo_num_fix 18 / jo_mid_fix 10 / sd 五套 31 / lx_cache 16 / verify_v3_ui）全 PASS；七平台 `node --check` 通过；20 个 slp 与 src 逐字节一致、repo.json sha256 已刷新、与作者版本号 100% 对齐。

### 5.59 新增上游自动同步脚本 sync_upstream.py（作者升级自动检测/合并/同步版本号）（2026-12-17）
- **用户要求**：写个脚本自动同步版本号，以后作者升级自动跑。
- **实现（bili-merge/sync_upstream.py，脚本与 baseline 快照在本仓库外本地保存）**：
  1. curl 走代理拉上游 `https://114514.goood.de5.net/repo.json`（urllib 会被 403，必须 curl --ssl-no-revoke）；
  2. 与 `baseline/upstream_baseline.json`（上游 sha256 快照 + 21 个 baseline slp）比对，找 sha256 变化的插件 = 作者升级；
  3. 升级插件做**三方合并**：main.js（base=baseline slp / ours=补丁版 / theirs=作者新版）与 manifest.json **同样三方合并**（我们的 manifest 有本地定制——如 JOOX homeSections 移除 jo.playlists——不能直接取作者版，实测直接覆盖会复活已下线功能），0 冲突自动落位、冲突/语法错误转人工；README/icon 等附属文件取作者新版；
  4. 上游没变但版本号漂移 → 自动对齐作者版本（manifest/PLUGIN_VERSION/slp/repo.json/src README 版本列）；
  5. 上游新增插件只报告不自动收录；合并发生自动跑全量测试套件（10 套），任一 FAIL 不提交不推送；
  6. 成功后刷新 baseline 快照；`--push` 自动 commit+push（凭据/代理内置）；`--check` 只检测不落盘。
- **验证（全部实测）**：版本漂移模拟（jo 9.9.9→自动回正 1.0.1，sha/slp/README 三处一致）；作者升级模拟（篡改 baseline sha 走完整流水线：合并落位→10 套测试全 PASS→baseline 恢复与上游一致，且 jo homeSections 定制保留、worktree 最终零 diff）；三方合并函数 clean/conflict 用例行为正确（相邻行编辑按 git diff3 判冲突属预期）；幂等复跑零操作。
- **后续**：配合定时任务每日自动执行；作者真实升级时若出现「冲突待人工/失败待人工」报告项，需人工按 sync_tmp/*.merged.js 手工合并。

### 5.60 汽水/AM 音质 chip 统一（像网易/QQ 显示档位）+ 汽水进界面慢修复（2026-12-17）
- **用户要求**：①汽水每首歌显示「汽水」而不是音质，要像网易/QQ 统一；②AM 也一起；③汽水每次进界面加载很慢；④界面刷新能否改下拉刷新。
- **音质 chip（SD-QUALITY-CHIP / AM-QUALITY-CHIP）**：
  - 修正此前「汽水无逐曲音质字段」的错误结论——真网络探针实测：搜索响应每曲带 `commerce_info.quality_map`（medium/higher/highest/lossless/hi_res/spatial），首页 feed 同样带（15 处），PC discover 接口 300 处，码率证实 highest≈324kbps、lossless≈945kbps；
  - `sdQualityOf(track)`：hi_res→`Hi-Res`、lossless→`FLAC`、highest/higher→`320K`、medium→`128K`；mapTrack 与 mapPcTrack 两条映射链均写入 `pluginExtra.qualityLabel`，两处徽标改 `(t.pluginExtra.qualityLabel) || '汽水'`（无 quality_map 时回落平台名）；
  - AM 实测 `attributes.audioTraits`（hi-res-lossless/lossless/atmos/spatial/lossy-stereo）：`amQualityOf(song)` → Hi-Res/FLAC/Atmos/AAC，mapSong 写入 qualityLabel，两处徽标回落「AM」；真网络验证 sd 全 FLAC、am FLAC/Hi-Res 混合；
  - `quality: 'flac'`（播放解析的请求档位）保持不动，不影响取流。
- **汽水进界面慢（SD-KV-CACHE + SD-DEVICE-ID）**：
  - 根因一：内存缓存随插件实例销毁失效，宿主每次进界面重建实例 → 每次冷启动都走完整网络链（计时实测 token+feed/mode+song-tab 326KB ≈ 1.2s+）；
  - 根因二（作者原版 bug）：`getDeviceId()` 用 `String(host.storage.kvGet(...))` 读设备号，宿主 kvGet 返回 Promise → `String(Promise)` 永远匹配不上 19 位数字 → **每次调用都随机生成新设备号**，client token 并发去重失效（每次双请求）、设备号跨请求漂移；
  - 修复：`getDeviceId` 加实例内 memo + kv 持久化 + 异步种子（getClientToken 先等种子落定）；`getClientToken` 占位先于 await；token/场景模式/首屏推荐/歌单货架四类数据按 TTL（30min/30min/5min/15min）写入宿主 storage，重进界面先读缓存；
  - 实测：持久 storage 下重建实例进界面 **3ms 零网络**（修复前 ~1.2s）；全新安装冷启动 token 单次请求；同实例热加载 1ms。翻页/续播不受缓存影响。
- **下拉刷新**：属宿主交互手势，插件页面 schema 无 pullToRefresh 字段（文档与全插件源码检索确认），插件无法改变刷新方式；宿主已有 `refreshView` 机制。Kv 缓存后进界面即时呈现，刷新体验问题随之消解。
- **版本**：sd/am 重打 `.slp`（版本号维持与作者对齐 1.4.0），repo.json sha256 已刷新。
- **校验**：`test_vip_badge.cjs` 扩至 **49 项 PASS**（新增 sd/am 档位映射与落位、kv 缓存四类数据、设备号修复、token 去重占位断言）；新增 `verify_quality_chip.cjs` 真网络动态验证 4 项 PASS；sd 五套 31 项 + jo 28 项 + smoke_merge 6 项全 PASS；计时探针 `probe_sd_timing.cjs` 三场景复测。

### 5.61 汽水「我的汽水」版面压缩 + SWR 秒开（过期缓存先行、后台静默刷新）（2026-12-17）
- **用户反馈**：①「我的汽水」板块占屏太长；②进汽水界面还是加载很慢（其他平台很快）。
- **版面（SD-UI-COMPACT）**：`buildRootPage` 的「我的汽水」由 `grouped_cards`（2 列×6 项，竖向占三行屏高）改为 `horizontal_shelf` 单行横滑货架；六入口（音乐漫游/我喜欢的音乐/我的歌单/最近播放/官方排行榜/收藏专辑）全保留，仅精简副标题。游客分支版面不变。
- **进界面慢的定位**：计时探针复测——热进（有缓存）已 1~3ms 零网络，用户仍感觉慢的真实原因是 5.60 的 KV 首屏缓存只有 5 分钟新鲜期，过期后首次进入又是 ~1.7s 冷启（feed/song-tab 335KB 大包占 1.4s，接口本身无法加速）。
- **修复（SD-SWR，stale-while-revalidate）**：
  - feed 首屏 KV 新鲜期 5min→**15min**，内存 TTL 60s→5min；
  - 新增 `kvGetJsonRaw`（返回 `{data, stale, ts}`，`kvSetJson` 附写 `ts`）；feed 与热门歌单过期后**先秒回旧数据**（实测 1~2ms 进页），同时**后台静默刷新**单飞重拉并回写 KV（单飞防抖、失败自愈不阻塞）；
  - 兜底窗口 60min：超过 60min 的旧缓存不再秒回，前台正常拉新（实测 931ms~1.3s，与原冷启一致）；老版本写入的无 `ts` 缓存视为可秒回（格式兼容）；
  - 翻页/续播（first=false）不写任何缓存（`feedSongsNetwork` 加 `cacheable` 参数），推荐流推进语义不变。
- **sync_upstream.py 防回退**：版本号漂移对齐增加 semver 比较——作者版本**不高于本地**时保持本地版本（本地定制升版如 1.4.1 不再被作者旧版本号拉回，否则宿主拒绝更新本地改动）。
- **版本**：`platform-sd` 1.4.0→**1.4.1**（manifest/slp/repo.json sha256/src README 四处一致，bump_pkgs.py 落位）。
- **校验**：新增 `test_sd_swr.cjs` 真网络 15 项全 PASS（冷启灌缓存→人为过期→新实例秒回+后台刷新落 KV→60min 外正常拉新→我的汽水货架断言）；全量门禁 10 套（49+10+18+v3ui+16+sd_cache+9+7+7+8）全 PASS。SWR 测试走真网络，刻意不进每日自动门禁 TESTS 列表（避免网络抖动误伤自动同步），发布前手动跑。

### 5.62 全平台版面审计：消除剩余「占屏过高」板块（2026-12-17）
- **用户要求**：其他板块也查下有没有类似「我的汽水」那种占屏过长的问题。
- **审计方式**：新增 `audit_sd_layout.cjs` 真网络渲染审计（逐块打印 type/columns/items/估算行数，≥3 行标高）；并逐平台代码审查 grouped_cards/dial_grid/columns。
- **结论矩阵**：
  - 网易/QQ/酷狗：歌单墙均为 `dial_grid`，v3 美化层已强制 3 列（12 项=4 行），「我的歌单」等大墙有分页兜底 → 无需改动；登录横幅均为单条卡片。
  - B站：grouped_cards 仅用于评论区卡片流（每条评论一块 + markdown 正文），非网格墙 → 无需改动。
  - 汽水：根页「热门歌单广场」被 v3 层转成 3 列网格后 9~18 项 = 3~6 行 ← 命中；游客「汽水漫游电台」3 项 2 列 = 2 行；「官方排行榜」3 项 2 列 = 2 行。
  - AM：库页「官方流派排行榜」24 项 2 列 = **12 行**（重灾区）、「全球地区热门榜」8 项 2 列 = 4 行、「精选歌单」货架被转 3 列网格 24 项 = 8 行。
- **改动（SD-UI-COMPACT / AM-UI-COMPACT）**：
  - sd：热门歌单广场 `slice(0,18)→slice(0,9)`（3 列网格 6 行→3 行）；游客漫游电台与官方排行榜 `columns 2→3`（各 2 行→1 行）。
  - am：精选歌单 `slice(0,24)→slice(0,12)`（8 行→4 行，主题 chips 仍可看全部）；地区榜 `columns 2→3`（4 行→3 行）；流派榜 `columns 2→3 且 slice(0,24)→slice(0,12)`（12 行→4 行）。
  - 复测：库页根除推荐列表外全部 ≤3 行（推荐 media_list 为内容本体不属占屏问题）；官方排行榜单行。
- **版本**：`platform-sd` 1.4.1→**1.4.2**、`platform-am` 1.4.0→**1.4.1**（bump_pkgs.py 四处落位一致）。
- **校验**：全量门禁 10 套全 PASS；`verify_quality_chip.cjs` 真网络 4/4 PASS（sd/am 改动未影响音质 chip 与映射链）。

### 5.63 广场恢复全量条目（单行货架）+ 汽水「首次进入白屏」根治（2026-12-17）
- **用户反馈**：①热门歌单广场比之前少了一些；②汽水首次进入加载不出来，点一下刷新按钮就出来了。
- **广场（SD-UI-COMPACT/keepShelf）**：v3 美化层的 `normalizeBlock` 增加逃生口——块带 `keepShelf: true` 时保持横滑货架，不转 3 列大网格。热门歌单广场恢复 `slice(0,18)` 全量条目，但保持**单行横滑**（1 行装下 18 项，条目与高度兼得）；首页「汽水音乐 · 热门歌单」货架同样处理。
- **首次进入白屏根因**：P1 deadline 注释早已记录——宿主可能忽略 `timeoutMs` 让 `host.net.request` 的 Promise **永远挂起**。首页 `getHomeSections` 有 10s 整体 deadline 兜底，但 `getLibraryPage` 没有：冷启动首个请求一旦挂起（最长可达 25s+2s），库页就无限白屏；此时点击刷新重新发请求（此时 token/部分数据可能已落 KV）往往秒出——与用户现象完全吻合。
- **修复（SD-LIB-DEADLINE + SWR 收口）**：
  - `qishuiHttp` 超时 25s→15s（net deadline 包装实际生效上限 17s）；
  - 新增库页整体 deadline（20s）：超时渲染「加载超时 + 右上角重试」页，不再永久卡死；已完成的请求此时多半已落 KV，重试通常秒开；
  - SWR 去掉 60min 兜底上限：**任何 age 的过期缓存都先秒回 + 后台单飞刷新**——只有「史上第一次成功加载前」才走前台网络，之后每次进入都即时呈现（热门歌单货架原本就无上限）。
- **版本**：`platform-sd` 1.4.2→**1.4.3**。
- **校验**：`test_sd_swr.cjs` 扩至 **21 项全 PASS**（新增：长过期缓存秒回+后台刷新落 KV、keepShelf 货架断言、网络+存储全挂起最坏情形下 20s 渲染重试页）；全量门禁 10 套全 PASS。

### 5.64 广场版面按用户反馈回退：恢复全量网格（2026-12-17）
- **用户反馈**：热门歌单广场不用改成单行横滑——它在页面最底部，下面没有内容，高一点无所谓。
- **回退**：移除 keepShelf 机制（normalizeBlock 逃生口、广场与首页货架的标记全部撤掉），根页热门歌单广场恢复 `slice(0, 18)` 全量条目，由 v3 层转回 3 列大网格（即 5.62 之前的原始形态）。
- **保留**：5.63 的白屏修复不受影响（SWR 无上限秒回、qishuiHttp 15s、库页 20s deadline 重试页）。
- **版本**：`platform-sd` 1.4.3→**1.4.4**。
- **校验**：`test_sd_swr.cjs` 21 项全 PASS（广场断言改为「存在且条目全量」）；vip_badge/v3_ui/sd_cache/sd_feed_perf 门禁全 PASS。

### 5.65 广场歌单条目按用户反馈回退为接口实际数量（2026-12-17）
- **用户反馈**：热门歌单广场不用补齐到 18，接口实际返回多少就显示多少。
- **说明**：汽水 `discover/mix` 接口单次只返回 ~8-10 个歌单（请求 count=30 亦然），此前数量少是接口数据量、非本地截断；曾短暂改为不足 18 用「热门」搜索补齐，按用户要求撤销，恢复「仅当为空才搜索兜底」的原逻辑。
- **版本**：`platform-sd` 1.4.4→**1.4.5**。
- **校验**：test_sd_swr 21 项 / test_sd_playlist_fallback 8 项 / test_vip_badge 49 项全 PASS。

### 5.66 白屏根治二期：局部渲染（板块级限时）+ 漫游模式全模式实测（2026-12-17）
- **用户反馈**：①漫游模式只有部分（默认/图书馆/专注/摸鱼/驾车）能加载出歌单；②停在汽水界面没做任何操作，界面突然整个变空白骨架屏（附截图），要手动刷新才恢复。
- **漫游模式排查（probe_sd_modes.cjs）**：逐模式实测 17 个模式 ×（冷启/同实例三轮连续切换/熟悉口味/发现新鲜）——**全部正常返回 15 首推荐**，模式 ID 均为小整数（1~48）无精度问题。结合截图骨架屏判定：①②同根因——设备侧偶发单个请求挂起，整页渲染被拖死；「某模式没歌单」= 挂起发生在该模式的 feed 请求上。
- **修复（SD-PARTIAL-RENDER）**：getLibraryPage 四路（会话/模式/推荐/歌单）各自 6~7s 独立限时（raceTimeout，注意 timer 必须真正接入 Promise.race），任一路挂起即先渲染其余板块；推荐位失败时显示「漫游推荐暂未加载（后台仍在加载，稍后刷新秒出）」提示块，不再静默消失；挂起任务后台继续跑完并落 KV，点刷新即得。20s deadline 保留为最后兜底。
- **版本**：`platform-sd` 1.4.5→**1.4.6**。
- **校验**：test_sd_swr 扩至 **24 项全 PASS**（新增：网络挂起 7s 局部渲染+提示块、全挂起 7s 渲染空态页）；vip_badge/sd_cache/sd_feed_perf/sd_list_guard/sd_playlist_fallback/sd_detail_guard 门禁全 PASS。

### 5.67 白色骨架屏/个别模式与口味切换加载不出的根治：设备号稳定 + 挂起单飞自愈 + 硬超时 + 偏好持久化（2026-12-17）
- **用户反馈**：①1.4.6 后部分模式仍加载不出，切换口味偏好也加载不出，只提示网络加载慢，等一会刷新也不出来；②停留在汽水界面时界面整个变骨架屏的问题仍反复出现。
- **根因定位（真机环境差异，非模式/口味参数问题）**：
  1. **设备号每次重建实例漂移**：异步宿主 `host.storage.kvGet` 返回 Promise，`getDeviceId()` 同步 `String(Promise)` 永远读不到已存设备号 → 每次进界面/重建实例都生成新随机设备号先发请求（`deviceIdSeed` 还没落定就被 `platformPost` 取走）→ `client_token` KV 的 deviceId 永远对不上 → 每次进界面多一次 token 请求，且服务端把每次进入当新设备（更慢，更易触发风控/挂起）；`sd_kv_device_id` 在首次时序下也可能没落盘。
  2. **挂起单飞占位永久卡死后续请求**：宿主忽略 `timeoutMs` 时请求 Promise 长挂；`feedInFlight[cacheKey]` / `clientTokenInFlight` 永远不释放 → 首次挂起后，用户点刷新反复 await 同一个死 Promise（只有 6.5s 超时→空态提示），"等多久刷新都不出来"；`clientTokenInFlight` 卡住时所有走平台 API 的请求（feed/模式/搜索）全部失败，而走 PC 接口的热门歌单广场照常——与现象完全吻合。
  3. **非核心请求拖长骨架屏**：`getLibraryPage` 四路并行但 modes/热门歌单与 feed 同超时（6s）；`beta-luna.douyin.com` 的 discover/mix 在真机网络偶发连不上时拖满 6s。`selectFeedMode` 的 `Promise.all` 更是**完全没有分路超时**。
  4. **口味偏好仅存实例内存**：`activePrefMode` 重建实例即丢，缓存键含 prefMode → 每次进界面缓存键对不上强制冷网络。
- **修复（SD-DEVICE-STABLE / SD-HARD-TIMEOUT / SD-HANG-RECOVERY / SD-PREF-PERSIST）**：
  - 新增 `ensureDeviceId()`：网络路径先等 `deviceIdSeed`（≤0.9s 兜底）再取设备号，种子完成后才落盘（不覆盖旧号）；`platformPost`/`platformCommand`/`getClientToken` 统一走它；首次无旧号时由 `ensureDeviceId` 兜底持久化 → 设备号跨实例稳定、token KV 复用。
  - 新增 `raceReject()` 硬超时：`qishuiHttp` 10s、`pcApiRequest` 10s、storage `kvGet`/`secretGetWithRev`/`secretSet` 1.5s——宿主忽略 timeoutMs 时 Promise 也会 reject，释放等待链。
  - `feedInFlight`：记录占位时间（`feedInFlightAt`），命中已有单飞时若占位 >2.5s 直接判死重发，否则最多等 3.5s；另加 8s 兜底自动清理。`clientTokenInFlight` 同理（>3s 判死重发，等待上限 3s，8s 兜底清理）。
  - `loadLibraryData()` 统一库页/切模式加载：session 2.5s、模式 2.5s、热门歌单 2.5s、feed 6.5s（非核心超时先空着返回，底层任务继续并落 KV，下次刷新即得）；`getLibraryPage`/`selectFeedMode` 共用。
  - `activePrefMode` 持久化到 KV（`pref_mode`，30 天）：实例首次 `getLibraryPage` 从 KV 恢复（≤300ms 兜底），`selectPrefMode` 写入并显式传 `prefMode`。
  - 空态提示改为「网络较慢或请求超时…点右上角刷新可立即重试」。
- **版本**：`platform-sd` 1.4.6→**1.4.7**。
- **校验**：新增 `test_sd_recovery.cjs` **16 项全 PASS**（stub 网络离线可重复：异步 storage 跨实例设备号一致/token KV 复用/feed KV 命中；口味偏好持久化与缓存命中；feed 挂起 6.5s 出页 + 刷新立即重发 2ms 拿到推荐；token 挂起 6.5s 出页 + 刷新重建 token 恢复）。全量门禁（含新加入的 recovery）11 套全 PASS；`probe_sd_modes.cjs` 真网络 17 模式扫描通过；`verify_quality_chip.cjs` 4/4 PASS。

### 5.68 汽水「自动刷新」：缓存常驻秒回 + 关键写入落盘等待 + 发现/曲库共享缓存（2026-12-17）
- **用户反馈**：停留在汽水发现页时，每隔几分钟就整页变成骨架屏，要手动点右上角刷新才恢复；希望插件自动刷新。
- **定位**：
  - 宿主发现页会定期自动重拉插件内容（并在重拉/重建实例时先展示骨架屏）；插件无法主动命令宿主重绘（宿主无此 API），唯一可行路径是让宿主每一次自动重拉都**毫秒级拿到内容**、并在后台刷新数据，这样宿主自带刷新就等效于自动刷新。
  - 现存三个会让重拉退化成冷加载（甚至超时）的坑：① `kvSetJson` 全部 fire-and-forget，宿主可能在回调返回后销毁插件 VM → 大缓存实际没落盘，下次重建实例只能重新走网络；② 内存缓存 `FEED_RESP_TTL` 5 分钟/歌单 10 分钟一到期就阻塞走网络（设备侧网络偶发挂起即骨架屏）；③ 发现页 feed 请求 count=12、曲库页 count=15，缓存键含 count → 两页缓存互不共享（实测发现→曲库必冷加载 ~1.1s）；④ 口味偏好只在曲库页路径恢复，发现页实例未恢复偏好 → 偏好非默认时缓存键对不上。
- **修复（SD-PERSIST-AWAIT / SD-MEM-SWR / SD-AUTO-REFRESH）**：
  - 新增 `kvSetJsonWait`：feed 首屏、热门歌单、场景模式、client_token、pref_mode、设备号等关键写入改为 **await 落盘**（≤400ms 兜底），确保宿主销毁 VM 也不丢缓存；
  - 内存缓存改为 SWR 语义：feed / 热门歌单 / 场景模式命中即秒回，过期后**后台单飞刷新**（不再阻塞前台），KV 过期同样先回旧数据再后台刷新；
  - 发现页 feed 统一请求 15 首与曲库页共用同一缓存键（`feed_first|first|default||<pref>|15`），发现↔曲库互切零冷加载；`ensurePrefModeLoaded()` 让发现页也恢复上次口味偏好；
  - `getHomeSections` 内部两路各限时（feed 4s / 歌单 2s，外层 P1 10s 兜底），`loadLibraryData` 四路限时收紧为会话/模式/歌单 2s、推荐 4s（原 6.5s）：即便网络挂起也最迟 4s 出页，不会让宿主把骨架屏晾到放弃；全部异常兜底返回空但绝不抛错；
  - 修复 token 挂起重发时「时间戳刷新」导致每秒仍再等 3s 的问题（重发沿用原占位时间戳，下一次立即判死重试）。
- **版本**：`platform-sd` 1.4.7→**1.4.8**。
- **校验**：新增 `test_sd_autorefresh.cjs` **14 项全 PASS**（发现页冷启后连续 3 轮新建实例自动重拉均 1~3ms 零网络；发现页→曲库页共享 feed 缓存 3ms；异步 kvSet 80ms 延迟下返回时已落盘；口味跨页共享缓存）；`test_sd_swr.cjs` 24/24、`test_sd_recovery.cjs` 16/16（挂起 4s 出页 + 刷新 4ms 恢复）、全量门禁 12 套全 PASS；`test_sd_autorefresh.cjs` 已加入 sync_upstream.py 每日自动门禁。

### 5.69 汽水：播完自动续播预取 + 发现/曲库内容快照兜底（2026-12-17）
- **用户反馈**：①15 首漫游推荐播完后如何衔接 → 改为「快播到最后 2 首就预取下一批」；②1.4.8 后界面仍会过几分钟卡骨架屏。
- **预取（SD-FEED-PREFETCH）**：
  - `playFeedTrack` / `nextFeedBatch` 建立续播会话 `sid`（随 `queueContinuation.payload` 透传），会话队列尾 2 首 id 存内存 + KV `feed_queue_active`；
  - `onScrobble`（`start` / `progress`）检测当前曲目命中队尾最后 2 首时触发 `ensureFeedPrefetch`：后台调 `fetchFeedSongs(sceneId, false, 15)` 预拉下一批并落 KV `feed_prefetch|<sid>`（单飞、重复回调不重复请求、最多等 5s 确保落盘）；预取失败静默不写 KV；
  - `nextFeedBatch` 优先消费内存/KV 预取（跨 VM 重建也可用，零网络、0ms 追加）；没有预取或预取失败时现场拉取（失败再重试一次）兜底；消费后推进会话尾 id 继续触发下一轮预取。
- **骨架屏兜底（SD-SNAP）**：
  - 首页 `getHomeSections` 与曲库页 `getLibraryPage`（含 `selectFeedMode` 切模式）先毫秒级返回上次成功的内容快照（内存 + KV `home_snapshot` / `lib_snapshot`，同场景+口味键），后台按 60s 新鲜期静默刷新并回写快照；首次无快照才走原有 4s 限时网络；
  - 缓存键与快照键不匹配的场景不会误用（曲库快照带 `场景|口味` key 校验）；登录/扫码/登出/网页 Cookie 保存时清空快照，避免登录态切换后展示旧身份界面；
  - 即使 feed/歌单/模式 KV 缓存被清空且网络完全挂起，宿主自动重拉也稳定毫秒拿到完整板块（实测 2~4ms），不再停留在骨架屏。
- **版本**：`platform-sd` 1.4.8→**1.4.9**。
- **校验**：新增 `test_sd_prefetch.cjs` **23 项全 PASS**（最后 2 首触发/前段不触发/重复回调不重复拉、预取参数 `count=15&is_first_request=false&with_client_cache=true`、预取落 KV、同实例与跨 VM `nextFeedBatch` 零网络消费、预取失败现场兜底、首页/曲库页在清空缓存+网络挂起下 2~4ms 返回快照、不同场景不误用快照）；既有全量门禁 12 套全 PASS；`test_sd_prefetch.cjs` 已加入 sync_upstream.py 每日自动门禁。

### 5.70 汽水：KV 大值分片落盘 + 快照/网络赛跑（真机 5 分钟卡骨架屏根治）（2026-12-17）
- **用户反馈**：升级 1.4.9 后停留在界面约 5 分钟仍会卡骨架屏，必须点右上角刷新才显示内容。
- **根因定位（真机与测试 harness 的差异）**：
  1. **宿主 storage 单值限制**：本地测试 harness 的 kvSet 无大小限制，但真机 1.4.9 写入的快照/模式/feed 载荷达 7.7~21KB（实测 lib_snapshot 21232B、home_snapshot 13553B、feed_first 7759B、feed_modes 7686B），宿主 storage 对单值大小/写入时长限制会让 `kvSet` 失败或超时；`kvSetJsonWait` 统一 catch 吞掉错误 → 快照只在内存生效，宿主约 5 分钟重建实例后 KV 里根本没有快照 → 退回网络冷加载；网络偶发挂起就整页骨架屏，直到手动刷新重建一次成功加载。
  2. **串行等待叠加**：新实例先等 `pref_mode` KV（≤300ms）再读 `lib_snapshot` KV（≤600ms），任何一段 storage 稍慢就会越过 600ms 截止线被判无快照 → 直接走网络；网络一挂就回到骨架屏。
  3. **快照载荷冗余**：模式列表带每个几百字节的签名封面 URL（7.7KB），歌单/曲目重复字段多，进一步放大上述写入问题。
- **修复（SD-KV-CHUNK / SD-KV-SLIM / SD-SNAP-RACE）**：
  - **KV 自动分片**：`kvWritePayloadWait` 对 >1600 字符的值自动拆成 `sd_kv_<key>#0..N-1` 分片并行写入（全部分片成功后再写主键清单 `{"__kvChunks":n,"ts":...}`）；`kvGetJsonRaw` 读回清单后并行拼装复原；小值（device_id/token/pref_mode 等）仍单键直写，旧版单值缓存无需迁移直接兼容；写入兜底 1000ms、读取 1500ms；
  - **快照瘦身**：首页/曲库快照只保留渲染/播放所需字段（`slimTrack/slimPlaylist/slimMode`）；`feed_modes` 只存 `{id,name,group}`（7.7KB→~1.9KB），`hot_playlists` 存精简歌单；首页快照 13.5KB→~12KB 且拆 8 片、曲库快照 21KB→~12.6KB 拆 8 片，每个存储值 ≤1.6KB；
  - **快照/网络赛跑**：`getLibraryPage` 的 `pref_mode` 与 `lib_snapshot` 两个 KV 读并行启动；`snapshotOrNetwork` 让「KV 分片快照读取」与「网络拉取」赛跑——快照先回（正常 <50ms）立即返回且不发起网络；快照超过 350ms 仍未回则同时启动网络，谁先有有效数据用谁；网络请求对首页/曲库页分别单飞合并（`loadHomeDataFromNetwork`/`loadLibraryDataShared`），后台刷新与前台共用不重复；
  - 即使宿主 storage 拒绝 >1.9KB 的单值写入，分片快照/feed 缓存也能跨 VM 重建在 0~2ms 命中，网络全挂起也不再卡骨架屏。
- **版本**：`platform-sd` 1.4.9→**1.4.10**。
- **校验**：新增 `test_sd_kvchunk.cjs` **15 项全 PASS**（模拟宿主单值 ≤1900 字符上限：冷启首页/曲库均分片落盘且无超限值、新 VM 网络全挂起 0~2ms 回分片快照、删除快照后仍由分片 feed KV 零网络出内容、旧版单值格式兼容读取、分片缺失安全降级）；`test_sd_prefetch.cjs` 23/23、`test_sd_autorefresh.cjs` 14/14、`test_sd_recovery.cjs` 16/16、`test_sd_swr.cjs` 24/24（测试存储辅助函数适配分片格式，快照 `at` 回拨验证过期后台刷新）；全量门禁 14 套全 PASS；`test_sd_kvchunk.cjs` 已加入 sync_upstream.py 每日自动门禁。

### 5.71 汽水：1.4.10 仍卡骨架屏 → 界面版本标识 + 拉取诊断面包屑（2026-12-17）
- **用户反馈**：真机已确认装上 1.4.10，停留约 5 分钟仍卡骨架屏、必须手动刷新。分片 KV 修复未在真机生效，但无法远程取证宿主行为。
- **改动（SD-VER-STAMP / SD-DIAG）**：
  - **版本标识**：曲库页副标题固定带 `v1.4.11`，一眼确认升级是否真正安装；
  - **拉取面包屑**：每次宿主调用 `getHomeSections` / `getLibraryPage` 记录 `{时间, 首页/曲库, 耗时, 来源(快照/网络/空/异常)}`（内存环形 6 条 + KV `diag_log` 持久化，跨 VM 重建保留）；外层 10s/20s deadline 超时路径（闭包外）直接读写 KV 追加「超时」记录；
  - **显示**：曲库页副标题尾部显示最近 3 条（`拉取: 18:33:27库快照1ms …`），首页漫游推荐标题尾部显示最近 2 条。
- **预期取证逻辑**：下次卡骨架屏后手动刷新，看副标题「拉取」记录——若 5 分钟时段内有「库快照 xms」等条目，说明宿主有调用而快照未命中/展示失败；若记录只有手动刷新这一次，说明宿主在骨架屏期间根本没调插件（宿主侧行为，插件无法修复，只能靠手动刷新或反馈宿主作者）。
- **其他**：分片键后缀 `#`→`.c`（避免宿主对键名特殊字符的潜在限制）；SWR 测试 harness 分片辅助函数同步适配。
- **版本**：`platform-sd` 1.4.10→**1.4.11**。
- **校验**：真网验证副标题/标题/`diag_log` KV 均正确（首页 1.1s 网络、曲库 131ms 网络、热进 1ms 快照）；门禁 SWR 24/24（harness 修复后）、kvchunk 15/15、prefetch 23/23、recovery 16/16、autorefresh 14/14、cache/detail/feed_perf/list_guard/playlist_fallback 全 PASS。

### 5.72 汽水：骨架屏真机取证升级——入站标记 + VM 启动标记 + 完整记录块（2026-12-17）
- **用户截图证据（1.4.11）**：①18:39 正常页副标题 `v1.4.11 · 拉取: 18:37:46首网络2011ms…`；②18:42 骨架屏标题为「汽水音乐 (SD)」（= manifest 注册名，宿主自己的加载占位页），无任何拉取记录；③18:43 手动刷新后记录从 18:37 直接跳到 18:4x——骨架屏期间疑似宿主未成功调用插件。
- **取证升级（SD-DIAG v2）**：
  - **入站标记**：`getHomeSections` / `getLibraryPage` 一进入就记一条「入」并 `kvWritePayloadWait` 立即落盘（≤400ms）——即使调用中途 VM 被杀也会留痕，区分「宿主没调用」与「调用了但没跑完」；
  - **VM 启动标记**：实例每次启动从 KV 载入历史记录后追加「启」条目并落盘，可统计宿主重建插件实例的次数与时机；
  - **完整记录块**：曲库页底部新增 `sd_diag` 块（empty_state），展示全部最近 8 条紧凑记录（`18:49库入 ｜ 18:49启 ｜ 18:49库网167ms`），不再依赖副标题截断；副标题仍显示最近 3 条；
  - 记录格式紧凑化：HH:MM + 首/库 + 快/网/空/异/超/入/启 + 耗时（≥1s 显示 x.xs）；`DIAG_MAX` 6→8；超时路径（外层 deadline）写入与内存格式统一。
- **版本**：`platform-sd` 1.4.11→**1.4.12**（界面标识同步）。
- **校验**：真网验证跨 VM 记录链（18:49库入 ｜ 18:49启 ｜ 18:49库网167ms）与 KV 持久化；门禁 SWR 24/24、kvchunk 15/15、prefetch 23/23、recovery 16/16、autorefresh 14/14、cache/detail/feed_perf/list_guard/playlist_fallback、v3 全 PASS。

### 5.73 B站跟进作者 2.0.0（摘取精华合并）+ 收录波点音乐 BD 1.0.0（2026-12-18）
- **上游变化**：作者 platform-bili 1.2.0→2.0.0（全文重写，新增 UP主/合集/推荐流/风控重试，无评论区/分P）；新增 platform-bd（波点音乐）1.0.0；sd/am 无内容更新。
- **合并策略（用户确认）**：保持本地定制版为主体（保留评论区/分P/3.x UI/超时竞速），摘取作者 2.0.0 精华；风控重试/双指纹/v_voucher 本地已有，实际摘取两块：
  - **音乐区推荐流无限续播**：曲库页新增「音乐推荐」chip（`/x/web-interface/region/feed/rcmd` from_region=1003），播放全部带 `queueContinuation` → `nextRcmdBatch` 批次递增无限刷；
  - **UP 主与合集浏览**：曲目动作新增「查看 UP 主」（`/x/web-interface/card` + `/x/space/wbi/arc/search` + `seasons_series_list`），UP主页含合集/系列货架与最新投稿；合集详情（season/series 归档 ≤8 页聚合）+ `playCached` 播放；配套 `hydrateVideoCards`（/x/article/cards 批量≤40 补 cid）；`mapVideo` 兼容 rcmd 的 `author:{mid,name}` 对象结构。
- **真机级 bug 修复（FIX-KV-AWAIT，作者 1.2.0 原生缺陷）**：宿主 `kvGet` 为异步 Promise，代码里 4 处同步读取导致真机功能失效——
  1. `getBuvidCookie`：saved 恒 truthy（Promise）污染 buvidCache → 永远跳过 finger/spi → Cookie 缺 buvid3/buvid4 → 搜索/推荐流极易 412 风控（真网实测 rcmd 无 buvid 必 412，带 buvid 200）；
  2. `setting`/`settingBool`：返回 Promise 对象 → 搜索音乐区限定/排序/兼容模式/外部音源代理等全部设置失效；
  3. `getWbiKeys`：WBI 缓存永不命中，每次签名多一次 fetchNav；
  4. `getDefaultFavId`：收藏夹 ID 退化为 "[object Promise]" → 红心收藏必失败。
  另有 `readJson` 同步读的评论状态/简介展开记忆类小功能退化，渲染链为同步暂未改造（已知问题，下轮处理）。
- **收录 platform-bd 1.0.0**（波点音乐：个性化首页/私人FM无限续播/排行榜歌单/搜索热搜/无损/逐字歌词/历史红心同步）：解包进 `src/platform-bd/`、加入 repo.json 与插件表、baseline 记录作者包指纹。
- **版本**：`platform-bili` 1.2.0→**2.0.1**；新增 `platform-bd` **1.0.0**。
- **校验**：新增 `test_bili_2_0_merge.cjs` **17/17 PASS**（buvid await 修复使 spi 被调且 Cookie 带 buvid3/4、rcmd 加载/author 映射/无限续播批次、UP主页/合集/playCached、musicOnly 设置生效、WBI 缓存生效）；真网全链路冒烟：推荐流 20 条+续播+下一批去重、UP主页合集、合集播放、搜索 10 条、首页/榜单回归正常；既有门禁全量 PASS。

### 5.74 全仓 FIX-KV-AWAIT 大扫除：22 个插件修复异步宿主同步裸读 KV（2026-12-18）
- **背景**：B站 2.0.1 确认宿主 `storage.kvGet` 为异步 Promise 后，对全部 26 个插件做同模式审计，发现 **22 个插件共 60+ 处**同步裸读（裸调返回 Promise 被当字符串用）。按影响分级修复：
- **完全不可用级**：
  - `provider-webdav`：`loadConfig` 配置全读成 "[object Promise]" → **永远连不上**；曲目库 `loadSyncedCache` 恒空 → 修复（loadConfig 全 await + 曲库 memo/ensureSyncedCache + 入口预热）1.0.1→**1.0.2**；
  - `provider-navidrome`：`loadConfig` 同病 → 修复（全 await）1.3.0→**1.3.1**；
  - `lx-source-loader`：`loadStoredState` 仅在 onActivate 调用且读失败 → **脚本列表恒空、音源整体不可用**；修复（全仓 33 处裸读 + 21 处写 + 3 删统一换 memo helper `lxKvGetMemo/lxKvSetMemo/lxKvDeleteMemo`，种子预读 13 个 key，onActivate 先 `await lxKvSeed`）2.2.2→**2.2.3**。
- **设备号漂移级**：
  - `platform-wy`：`getOrCreateDeviceId` 每次生成新设备号且回写覆盖 → async 化 + memo，1.10.0→**1.10.1**；
  - `platform-bd`：`getDeviceId` 同病且每次覆盖 KV → async 化 + cache，onActivate 预热，**1.0.1**；
  - `platform-tx`：QIMEI 每次 re-derive（await）+ 上报 GUID 漂移（async 化+memo）+ renewBeforeHours 种子化 1.10.0→**1.10.1**；
  - `platform-fanshu`：设备号 async 化 + memo，3.0.0→**3.0.1**；`platform-yt` visitorData async 化 1.2.0→**1.2.1**。
- **登录/播放级**：
  - `platform-sp`：OAuth 回调读 PKCE verifier 得 Promise → JSON.parse 抛异常，**登录必坏** → invokeAction 内 2 处 await 1.1.0→**1.1.1**；
  - `platform-kg`：FM 偏好 memo+种子（9 处调用点保持 sync）、renew 种子化 1.11.0→**1.11.1**。
- **设置/记忆失效级（memo + 模块级种子预读，sync 签名不变零传播）**：
  - `platform-am`：getStorefront（18 处）/getSelectedTheme 失效 → 种子+memo，set 写入同步 memo；loadPersistedToken async 化；apiOrigin 2 处 await 1.4.1→**1.4.2**；
  - `platform-jo`：getRegionInfo（18 处）/getSelectedTheme 失效（地区/主题设置永不生效）→ 种子+memo 1.0.1→**1.0.2**；
  - `platform-ximalaya`：setting/readJson 全失效 → 种子+memo（6 key）3.0.0→**3.0.1**；
  - `platform-applepodcast`：历史/收藏/发现缓存全失效 → 种子+memo（4 key）+ 写路径同步 memo 3.0.0→**3.0.1**；
  - `global-radio`：customServerUrl/hideBroken/defaultRegion await + 收藏/最近 memo+ensureJsonList 1.0.0→**1.0.1**；
  - `platform-sd`：`getRenewBeforeHours` 种子化（此前用户设置的续播提前量永远回落 2h）；getDeviceId 移除兜底裸读（seed 已负责）1.4.12→**1.4.13**（SD_VERSION 同步）。
  - `platform-bili`：上轮遗留 `readJson` 链（评论点赞/续播/简介记忆）→ 种子+memo（6 key）+writeJson 同步 memo 2.0.1→**2.0.2**；
  - `bili33333-merged`：作者 3.0.0 原版带全部 5 个真机 bug（buvid/WBI/defaultFavId/setting/readJson）→ 全部修复（同 2.0.1 方案 + 种子 16 key）3.0.0→**3.0.1**。
- **实验性插件**：`creative-ai-companion`（readJson memo + callLlm/transformLyrics await）、`creative-music-quiz`（readJson/computeSeekMs memo）、`creative-ambient-bridge`（readHistory async 化 + 6 处 await）、`creative-autoeq`（4 处 await），各 1.0.0→**1.0.1**。
- **门禁**：新增 `test_kvawait.cjs` 静态扫描（全 26 插件：裸读必须 await / .then / async return / 种子回调，违例即 FAIL），加入 sync_upstream.py TESTS；15+2 套测试全量 PASS（vip_badge 49、jo 28、lx_cache 16、sd 系 93、bili 17、kvawait 全绿）。

### 5.75 重复返回入口去重 + 汽水空数据骨架屏修复（2026-12-18）
- **喜马拉雅 / 帆书 双返回首页（FIX-DOUBLE-BACK）**：两个插件的子页同时用 `pageHead()`（headerActions 返回按钮）+ `backBar()`（页内返回芯片）两套返回入口，宿主渲染 headerActions 时出现「两个返回首页」。修复：`pageHead()` 不再放返回按钮，只透传 extra 动作；返回统一由 `backBar()`（内容 block，宿主必定渲染）提供。喜马拉雅 3.0.1→**3.0.2**、帆书 3.0.1→**3.0.2**。新增 `test_double_back.cjs`。
  - 全仓排查：bili 系列用后置 IIFE patch（含 `alreadyHasBack` 检测）+ 原生 header 无通用返回按钮，不存在重复；其余平台无双返回结构。
- **汽水音乐卡骨架屏续修（SD-EMPTY-SECTION）**：定位到确定性缺陷——`getHomeSections` 无数据/异常/超时路径全部返回裸 `[]`，宿主把空 sections 判定为「内容还没到」而持续显示骨架屏，表现为「卡几分钟、点右上角刷新才出」。修复：
  1. `buildHomeSectionsList([],[])` 返回明确的 `empty_state` section（带重试提示），不再返回裸 `[]`；
  2. 外层 home 超时兜底同样返回 `empty_state` section（与 lib 页超时页一致）；
  3. `recordDiagStart` 诊断落盘改 fire-and-forget，不再给每次拉取入口追加最多 400ms 阻塞（诊断纯旁路）。
  - 1.4.13→**1.4.14**（SD_VERSION 同步）。新增 `test_sd_empty_section.cjs`。
- 20 套门禁全量 PASS（新增 double_back 18 项、sd_empty_section 11 项）。

### 5.76 汽水补齐 onActivate 激活钩子（2026-12-18）
- **线索**：用户反馈卡骨架屏时「连底部诊断记录都看不到，要点刷新才看到」——说明宿主在卡住期间根本没渲染插件任何输出，而非插件返回空内容。符合「宿主等待插件激活就绪信号超时后放弃渲染首次结果」。
- **根因**：21 个插件中唯独 `platform-sd` 没有实现宿主生命周期钩子 `onActivate`（其余全有）。宿主加载插件后调用它判定就绪；SD 缺失 → 宿主一直显示占位骨架，只有点刷新走强制重载路径才渲染。
- **修复**（SD-ONACTIVATE，1.4.14→**1.4.15**）：补 `onActivate()`，立即返回 `{ok:true}`（不 await 任何预热，避免宿主短超时）；后台轻量预热 deviceId 种子与偏好模式（带硬超时），为首次拉取提速。新增 `test_sd_onactivate.cjs`。

### 5.77 汽水周期性重拉卡骨架屏根治：前台 hook 硬墙钟（2026-12-18）
- **线索**：1.4.15 补 `onActivate` 后冷启动恢复正常，但用户反馈「几分钟之后还是卡骨架屏，要手动刷新才出来」，且卡住时底部诊断记录同样看不到。
- **根因**：冷启动/手动刷新时宿主愿意等首屏、KV/内存数据也热，hook 秒回；但宿主**周期性重拉**（播放几分钟后重建插件 VM）时，内存快照全丢，前台 `getHomeSections`/`getLibraryPage` 走 KV 分片读(1300ms)+网络赛跑(4000ms)、外层还有 10s/20s deadline，全部叠加后远超宿主对 hook 的硬超时（约 600ms~1s）→ 宿主直接放弃渲染 → 骨架屏。手动刷新走强制重载、数据已热才出来。
- **修复**（SD-HOOK-DEADLINE，1.4.15→**1.4.16**）：
  1. 新增 `withHookDeadline(work, 850ms, fallback)`：两个前台 hook 整体套硬墙钟，保证在宿主超时前返回；到点优先回「上次成功内容」(`lastGoodHomeSections`/`lastGoodLibPage`)，宿主立即渲染并结束骨架屏，慢任务后台继续跑完落 KV。
  2. 真·冷启动（史上首次、无 lastGood）不被墙钟误降级：墙钟到点返回 null 后由下方 `await work`（含内部 4s 网络限时，6s 硬兜底）拿完整首屏，避免冷启动变空态（冷启动本就是好的）。
  3. `onActivate` 追加 `SD-ACTIVATE-PREHEAT`：后台把持久化的 `home_snapshot`/`lib_snapshot` 读进内存（带 1.2s 超时、不阻塞激活），使 VM 重建后紧跟的重拉命中内存快照、0 等待。
  4. 诊断新增「墙钟」面包屑（首字母 `墙`），用于真机确认是否走了超时回退路径。
  5. 库页 `saveLibSnapshot` 保留 await 落盘（避免墙钟打断导致缓存不落盘）。
- 新增 `test_sd_hook_deadline.cjs`（19 项：硬墙钟存在/阈值<1200ms/两 hook 均包裹/回退语义/onActivate 预热不阻塞/行为模拟），加入 sync_upstream.py TESTS；22 套门禁全量 PASS（sd_swr 24、sd_recovery 16 等）。

### 5.78 冷启动回归修复：撤销前台硬墙钟（2026-12-18）
- **反馈**：用户装 1.4.16 后「冷启动也卡骨架屏了」（1.4.15 冷启动本来是好的）——确认 1.4.16 引入回归。
- **根因**：1.4.16 的前台硬墙钟两段式 `withHookDeadline(work, 850ms, fallback)` 在 wallclock 到点返回 null 后，前台仍 `await raceTimeout(work, 6000)`，等于「先空转 850ms 再等 work」；fallback 还额外发起网络与 work 竞争单飞槽位。冷启动本就依赖快照/网络赛跑拿首屏，这段逻辑把冷启动拖慢，宿主短超时下变骨架屏。
- **修复**（SD-COLD-FIX，1.4.16→**1.4.17**）：
  1. 移除 withHookDeadline 及 HOOK_DEADLINE_MS，getHomeSections/getLibraryPage 回到 1.4.15 已验证冷启动稳定的「内存快照→KV 快照→网络」直接赛跑路径，无快照/失败给明确 empty_state，绝不裸 []。
  2. lastGood（上次成功内容）回退保留：work 返回空时用上次成功内容秒回，宿主立即渲染。
  3. 保留 1.4.16 的 onActivate 快照预热（SD-ACTIVATE-PREHEAT）：VM 重建后后台把 home/lib 快照读进内存，覆盖「几分钟后周期性重拉」场景——这是 1.4.16 里真正有益的部分，与被证伪的墙钟解耦。
- 测试：重写 test_sd_hook_deadline.cjs 为新语义（20 项：无墙钟/直接 await work/lastGood 回退/onActivate 预热/快照赛跑），全套 22 套门禁 PASS。

### 5.79 冷启动 2 秒卡修复：移除 onActivate 快照预热（2026-12-18）
- **反馈**：1.4.17「冷启动刷出来 2 秒钟就卡骨架屏了」。
- **因果链梳理**（关键）：1.4.15 冷启动好 → 1.4.16 加「墙钟+预热」冷启动卡 → 1.4.17 撤墙钟、**仅留预热**，冷启动刷出 2 秒后卡。1.4.17 与 1.4.15 唯一实质差异就是 onActivate 快照预热 → 两次带预热的版本都出现冷启动卡，预热确定有害。
- **根因**：
  1. `home_snapshot` 预热**无条件覆盖**内存 `homeSnapshot`（lib 却有 `if(!libSnapshot)` 保护，不对称）——后台读到的上次会话陈旧/空快照污染首屏刚拿到的正确数据；
  2. 预热 fire-and-forget 在后台与首屏 hook 竞争 host KV 分片读 / 网络单飞槽位，拖慢首屏、把数据打回旧态。
  2 秒这个时间点与预热的 1200ms 超时窗口高度吻合。
- **修复**（SD-NO-PREHEAT，1.4.17→**1.4.18**）：onActivate 回到 1.4.15 形态——只做 deviceId/prefMode 轻量后台预热，**完全移除 home/lib 内容快照预热**，内容快照一律由前台 hook 按需读取，杜绝任何后台路径覆盖内存。无前台墙钟（1.4.17 已撤）。
- **诚实说明**：此版本是「止血」——恢复 1.4.15 已验证的冷启动稳定性。但「几分钟后周期性重拉卡骨架」是 1.4.15 就存在的原始问题，尚未根治。此前 3 版靠推理盲改均失手；下一步必须依赖真机诊断面包屑（曲库页底部「拉取记录」）定位宿主重拉时 hook 到底有无被调用/数据来源，才能针对性修复，不再盲改。
- 测试：test_sd_hook_deadline.cjs 改为新语义（21 项：无墙钟/无快照预热/直接 await work/lastGood 回退/空态），全套 22 套门禁 PASS。

### 5.80 干净版：移除全部诊断代码（2026-12-18）
- **背景**：1.4.15→1.4.18 期间为定位"几分钟后卡骨架屏"加了 SD-DIAG 诊断（diagLog/recordDiag/diagSummary/sd_diag 块/副标题嵌入/外层 diagAppendTimeout），真机取证已完成——确认是宿主侧渲染层问题，插件数据层健康。诊断使命达成，移除以让插件回到干净形态。
- **修复**（SD-NO-DIAG，1.4.18→**1.4.19**）：
  1. 删除 344-398 行诊断函数块（DIAG_MAX/diagLog/diagSrcShort/diagFmtMs/diagEntryText/diagPersistNow/diagPush/diagFmtTime/recordDiag/recordDiagStart/diagSummary + 启动时读 diag_log）。
  2. 删除曲库页 sd_diag 块（"拉取记录（诊断）"section）与副标题「拉取:」嵌入。
  3. 删除首页推荐标题「（13:54首快）」诊断嵌入。
  4. 删除 getHomeSections/getLibraryPage 里所有 recordDiag/recordDiagStart/diagT0 调用。
  5. 删除外层 deadline 补丁里的 diagAppendTimeout 函数与两处调用。
- **保留**：1.4.18 全部稳定逻辑（lastGood 回退、onActivate 轻量预热、空态 section、快照/SWR、KV 分片、预取、外层 10s/20s deadline 超时兜底）。
- 测试：重写 test_sd_empty_section.cjs（24 项，含 15 项"无诊断残留"静态断言）；全套 22 套门禁全绿。slp sha256=bf6990b2...，repo.json updatedAt=06:30:07Z，manifest/src README 版本 1.4.19。

### 5.82 听新闻 1.1.0：内置直连音频源，修复「无可用音源」（2026-12-20）
- **背景**：用户反馈播放提示「无可用音源」，要求新闻插件「内置可直接播放的音频源」；同时纠正方向——移除上一版误做的「聚合音乐内置音源」插件（platform-aggregate，本地+远端全删，见 commit e81baa1a）。
- **根因**：1.0.0 用央广 `ngcdn001.cnr.cn/live/{code}/index.m3u8`（HLS）。据 5.17 已验证的教训——宿主播放器不支持 HLS，会把分片重写为 `127.0.0.1:xxxxx/stream/*.ts` 走本地代理打开失败，故必然提示无音源。另外 `resolveStream` 返回自定义 `headers: User-Agent` 会触发宿主 loopback 缓存代理（5.15 教训）。
- **修复**（1.0.0→**1.1.0**）：
  1. **源体系重建**：从 radio-browser.info 官方开放目录（`tag=news&language=chinese`）筛选并逐个实测，内置 10 个 MP3/AAC 直连新闻台——大陆 3（第一财经/北京新闻广播/上海新闻广播）+ 境外 7（中广新闻网/九八新闻台/美国中文电台×2/WKDM纽约/星岛/REPLAY中文新闻）。每源带 `mimeType` 与 `region`，分类新增「大陆新闻」「境外华语」。
  2. **resolveStream 重写**：去掉自定义 headers（关键），补 `mimeType`/`downloadUrl`/`fileExtension`；多候选源用 `host.net.request` 探测首个可用（大陆台域名偶发超时，探测仅选源不下载）；`pluginExtra` 丢失时从 `track.id`(`news:<id>`) 反解 stationId 兜底；probe 全失败仍返回首源不返回 null。
  3. 移除全部央广 m3u8/ngcdn 引用与 MediaClient headers。
- **验证**：
  - `test_news_plugin.cjs`：34 项全过（10 台/7 分类/无 headers/mimeType/AAC/兜底/源码无 m3u8 等）。
  - `test_news_real.cjs`：真实 HTTP 探测端到端通过，返回可播放直连 descriptor（audio/mpeg，无 headers）。
  - 内置源逐个 curl 实测：境外 6 源 3/3 稳定且读到 MPEG frame sync（fffb/fff1）；大陆 qtfm/qingting 域名偶发超时（已在 resolveStream 做探测+兜底）。
- **合规**：音源来自 radio-browser.info 公有领域目录，仅供学习交流，请支持正版。
- **打包**：根目录平铺，slp 5961 B，sha256 `bc6020ef50ad5e3e…`；repo.json 条目版本 1.1.0、src/README 版本表同步。

### 5.83 听新闻 1.2.0：改为播客点播，彻底消除「正在缓存」（2026-12-20）
- **背景**：用户反馈播放一会就间歇性出现「正在缓存」。诊断结论：这是宿主播放器的缓冲提示，根因是 1.1.0 内置的 MP3/AAC **直播流**（chunked、无 Content-Length）——源站/网络抖动时缓冲区见底，宿主暂停等待回填。这是直播流的固有行为，插件的多源探测只在开始播放时选源，无法干预播放中途缓冲。用户选择方案 3：放弃直播、改点播。
- **修复**（1.1.0→**1.2.0**）：全部改为**点播音频文件**（MP3/M4A，有固定 Content-Length，宿主可完整缓冲，不再间歇性「正在缓存」）。
  - **数据源**：iTunes 公开播客目录（`itunes.apple.com/search?term=新闻&entity=podcast&country=cn`）登记的新闻播客 RSS，逐个实测筛出 3 个裸请求可达的源：联合国新闻（`audio/mpeg` 官方最稳）、新闻酸菜馆（`audio/mp4`）、新闻早餐（`audio/mp4`）。剔除 6 个返回 403 防盗链的喜马拉雅官方源。
  - **双保险取流**：每个节目内置最近一期直链作兜底（离线可播）；`resolveStream` 时用正则（不依赖 XML 解析器）拉 RSS 取最新一期 enclosure，失败一律回退内置。无自定义 headers（避免宿主 loopback 代理），带 `mimeType`/`downloadUrl`/`fileExtension`。
  - **模型重构**：station（电台）→ show（节目）+ episode（单期）；分类改为「华语新闻/新闻资讯/国际视角」；收藏/最近 KV key 升级 v1→v2；保留收藏/最近/搜索/首页 shelf。
- **验证**：
  - `test_news_vod.cjs`：38 项全过（3 节目/6 分类/搜索/点播解析/RSS刷新/失败回退/M4A mime/无 headers/pluginExtra 丢失兜底/源码无 m3u8 等）。
  - `test_news_vod_real.cjs`：真实 RSS + 真实直链端到端 3/3 通过，均返回 `206 Partial Content` + `audio/mpeg`/`audio/mp4` + `Content-Range` 固定总长度（12MB/70MB/2.7MB）——点播文件可完整缓冲的硬证明。
  - 注意坑：验证点播文件要用 GET Range（`curl -r 0-1023 -D -`），HEAD（`-I`）会被部分 CDN 返回 HTML 重定向页，误判为非音频。
- **合规**：音源来自 iTunes 公开播客目录，仅供学习交流，请支持正版。
- **打包**：根目录平铺，slp 6500 B，sha256 `328deae00509f5ea…`；repo.json 条目版本 1.2.0、src/README 版本表同步。

### 5.84 听新闻 1.2.1：替换停更源「新闻早餐」（2026-12-20）
- **问题**：用户发现节目列表里有「两年前」的内容。根因是 1.2.0 内置的「新闻早餐」（喜马拉雅 album 4519297）**2023 年即停更**——RSS 共 2000 期但最新一期是 2023-12-29。插件 RSS 刷新逻辑正常（如实拉到该源最新一期），是源本身停更两年，选源时未核实更新活跃度。另两源（新闻酸菜馆 2026-12-14、联合国新闻 2026-12-18）正常。
- **修复**（1.2.0→**1.2.1**）：用「鹤洞每日新闻」替换停更的「新闻早餐」。该源每日更新（最新 2026-12-20 简报）、MP3 格式（`audio/mpeg` + ID3 头）、有固定长度，裸请求可达。同时实测淘汰一批停更的喜马拉雅候选（新闻早报停更于 2025-07、听中国周刊 2019、24小时新闻直播间 2023、魔都英语新闻 2024）。
- **验证**：test_news_vod.cjs 38 项全过；test_news_vod_real.cjs 真实 RSS+直链 3/3 通过，均 206 + audio/* + 固定总长度（新源 41962382B）。
- **打包**：根目录平铺，slp 6412 B，sha256 `aa4a078df3b729e9…`；repo.json 条目版本 1.2.1、src/README 版本表同步。

### 5.85 全球电台 1.2.1：恢复稳定性修复，减少「正在缓存」（2026-12-20）
- **背景**：用户反馈全球电台也经常「正在缓存」。诊断：全球电台是实时直播流（chunked 无 Content-Length），缓冲是直播固有行为、无法根治（不像新闻可改点播）。但当前仓库版本是 1.0.1——README 5.15-5.17 记录的 1.2.1 修复（去 headers/过滤失效源/内置稳定源）在 `d88545e`「对齐作者上游」回退时丢失，`resolveStream` 仍带自定义 headers（会触发宿主 127.0.0.1 本地 loopback 代理，加剧缓冲/失败）。用户选择恢复修复、由我重新实现并实测。
- **修复**（1.0.1→**1.2.1**，按 5.15-5.17 设计重写）：
  1. **resolveStream 去自定义 headers**（关键）+ 按 codec 补 `mimeType`（MP3→audio/mpeg、AAC/AAC+→audio/aac、OGG→audio/ogg）+ `downloadUrl`/`fileExtension`；点击遥测保留在后台但不带 headers；pluginExtra 丢失时从 track.id 反解、内置源找回。
  2. **内置 13 个实测稳定直连源**（radio-browser 目录逐个 curl 实测 3/3 稳定，纯 MP3/AAC 直连、无 HLS/播放列表）：中广新闻网、Fox News、MSNBC、talkSPORT、Capital UK、Heart 80s、Bayern 3、1LIVE、Deutschlandfunk×2、SomaFM、KEXP、Radio Armisa。新增「稳定精选」分类 + 首页固定展示，离线也能列出。
  3. **playableOnly 默认开**（新设置）：目录接口按地区/分类/搜索拉取后本地过滤 HLS/播放列表/HTTP 明文/非标端口/已知断流域名（qtfm/qingting/zeno）；关闭开关恢复完整目录。
- **验证**：`test_radio_stable.cjs` 27 项全过（内置源/稳定精选/失效源过滤/搜索过滤/无 headers/mimeType/兜底/开关恢复）；13 个内置源端到端 curl 全部 200/206 + audio/*。
- **打包**：根目录平铺（main.js/manifest.json），slp 9897 B，sha256 `d5ceb0264018b8c9…`；repo.json 版本 1.2.1、src/README 版本表同步。
- **限制**：直播流固有缓冲无法 100% 消除，本次是显著降低频率；关闭 playableOnly 可看全量目录（含可能不稳定的源）。

### 5.86 Navidrome 1.4.2：新增 Emby 账户登录与播放（2026-12-21）
- **需求**：用户在原 Navidrome 插件上叠加 Emby 原生模式，用**账户密码登录**（非 API Key），并要求不破坏既有 Navidrome 路径。
- **实现**（1.3.2→**1.4.2**）：
  1. **双模式**：新增 `serverType` 设置（`navidrome`/`emby`，默认 navidrome）；manifest `supportedSources` 增加 `emby`，名称改「Navidrome / Emby / OpenSubsonic」。
  2. **Emby 登录**：`POST /Users/AuthenticateByName`，body `{ Username, Pw }` + `X-Emby-Authorization` 头，拿 `AccessToken`/`UserId` 缓存 secret；401 自动重登重试一次。API Key 可作备选。
  3. **原生接口**：曲库/搜索/专辑/歌单/封面走 `/Users/{uid}/Items`、`/Playlists`、`/Items/{id}/Images/Primary`；认证用 `?api_key=` + `X-Emby-Token` 双通道（**请求头，不进播放 URL**，避开宿主 loopback 缓存代理）。
  4. **播放**：`resolveStream` 返回 `/Audio/{id}/stream?api_key=...&Static=true`，按容器补 `mimeType`；**不带自定义 headers**。
  5. **诊断增强**：`testConnection` 主动探测 `/Users/{uid}/Items`（Audio 曲目数）与 `/Library/MediaFolders`（列出媒体库及 CollectionType）；曲库失败时渲染 `emby_error` 空状态显示具体 HTTP 错误，不再静默空白。`parseResponseBody()` 兼容对象/字符串 body/`bodyText` 三种响应形态。
  6. **保留**：Navidrome OpenSubsonic 路径、md5 token、歌词/scrobble 完全未动；Emby 模式歌词/收藏写回/播放上报安全跳过。
- **验证**：`test_emby_adapter.cjs` 31 项全过（Navidrome 回归 + Emby 登录/令牌缓存/曲库/搜索/详情/封面/播放 URL/mimeType/401 重登/bodyText/错误页）。
- **实测说明**：用户在 CC Play（ccemby.eu.org，Emby 4.8.10.0）登录成功，但诊断显示该站 `Audio=0 / MusicVideo=0 / Video=8626`，音乐实为普通视频文件、Emby 协议层无音频曲目可播——属服务器内容形态问题，非插件缺陷。用户决定停止深诊断、以 1.4.2 发布。对有标准音乐库的 Emby/Navidrome 服务器，本版适配可用。
- **打包**：根目录平铺（main.js/manifest.json），slp 16576 B，sha256 `f09dbc318d62c8dfeb358abbf5bd858019a6bdc12b258f9b2d977efa7dd8e89e`；repo.json 条目版本 1.4.2、src/README 版本表同步。

### 5.87 清理明文 HTTP、多余权限与重复插件（2026-12-25）

- **背景**：对 27 个插件做全量静态审查 + 真网端点实测，发现三类系统性欠账：①kw/kg 明文 HTTP 未清干净，且与本文档 5.3 的 HTTPS 补丁宣称矛盾；②`platform-bili` 与 `bili33333-merged` 重复上架、抢同一个 `bili` 源；③注册表收录 `platform-podcast-rss` 但 `src/` 下无源码。
- **platform_kw 1.6.6→1.6.7**：21 处 `http://` 全部升 `https://`（19 个请求 URL + 2 个 Referer），文件内已零明文。该补丁在后续合并作者上游代码时被覆盖回退，本次重新落实。
  - **实测依据**：`kbangserver` / `wapi` / `mobileinterfaces` / `qukudata` / `search` / `nplserver` / `hotword` / `m.kuwo.cn` / `kuwo.cn` 共 14 个端点走 HTTPS 全部 200 且返回真实数据（榜单、标签、分类、热词、歌单详情、歌词）。
- **platform_kg 1.11.7→1.11.8**：11 处 `http://` 升 `https://`（`gateway`×2、`mobiles`×4、`msearchretry`、`songsearch`、`lyrics`×2、`krcs`）。
  - **保留明文 12 处**（服务端证书主机名不匹配，HTTPS 校验必然失败，插件层无解，已在源码顶部加「明文 HTTP 保留清单」注释固化）：`mobilecdnbj.kugou.com`、`www2.kugou.kugou.com`（返回 CDN 默认证书 `CN=default.chinanetcenter.com`）、`everydayrec.service.kugou.com`、`login.user.kugou.com`（证书仅 `*.kugou.com`，不覆盖三级域名）。
- **creative-nature 1.0.0→1.0.1**：删除未使用的 `network:any`。该插件 73 行、零 `host.net.request`，仅渲染静态图片/视频 URL，权限收窄为 `ui:mount, ui:layout, ui:sheet, media:video`。
- **platform-podcast-rss 源码补齐**：从 `platform-podcast-rss.slp` 还原 `main.js`/`manifest.json`/`icon.png`/`README.md` 到 `src/`，消除「有包无源码」，恢复其可补丁性。
- **下架 platform-bili 2.0.6**：与 `bili33333-merged` 3.0.1 重复——两者 `supportedSources` 均为 `bili`，且 `homeSections` 有 4 个同名 ID（`bili.home.hero`/`quick`/`rank`/`latest`）会互相覆盖。逐项 diff 确认 `platform-bili` 在 `capabilities`、`permissions`、`settingsSchema` 上**无任何独有项**（3738 行 ⊆ 6629 行），属纯重复。删除 `platform-bili.slp` + `src/platform-bili/` + `repo.json` 条目，git 历史可恢复。
  - **影响**：`bili33333-merged` 的 `minApiVersion` 为 2，API v1 宿主将不再有 B 站插件可选；如需恢复，从 git 取回该提交前的版本即可。
- ~~**platform-ximalaya**：`repo.json` 的 `minApiVersion` 1→2，与 manifest 内 `apiVersion: 2` 对齐（原两处声明矛盾）。~~
  **⚠ 该改动是错的，已在 5.90 回滚**：`manifest.apiVersion` 表示插件按哪版 API 契约编写，不是"宿主最低要求"；
  把注册表的 `minApiVersion` 抬到 2 会让 API v1 宿主拒装。且当时的改写脚本把数字写成了字符串 `"2"`，直接导致宿主下架该插件。
- **验证**：
  - `node --check` 全部改动文件 PASS。
  - 本地 CI 等价校验（`repo.json` ↔ `.slp` sha256 ↔ `src/manifest` 三相一致 + 无缺失包 + 无未登记 `.slp`）：**PASS（27 条目，0 问题）**。
  - 重复性审计：剩余 27 个插件无重复 `id`、无重叠 `homeSections`、无同名 `libraryTab`；`supportedSources` 仅 `lx_loader` 与 kw/kg/tx/wy/mg 五个平台插件共享，而 `lx_loader` 未声明 `catalog`/`search`、无 `homeSections`，属音源解析角色，非重复。
- **打包**：`platform-kw.slp`、`platform-kg.slp`、`creative-nature.slp` 按 `src/` 重打（保持原条目顺序与时间戳），sha256 已刷新；`repo.json` 的 `updatedAt` 同步。

### 5.88 按用户要求下架「听新闻」与「Apple Podcasts」（2026-12-25）

- **需求**：用户不再需要这两个插件，要求从注册表与源码中彻底清理。
- **下架清单**：
  - `platform-news`（`sollin.plugin.platform_news` v1.2.1，源 `news`，名称「听新闻」）
  - `platform-applepodcast`（`sollin.plugin.applepodcast` v3.0.1，源 `applepodcast`）
  - 三者同步删除：`repo.json` 条目、根目录 `.slp`、`src/<plugin>/`。
- **交叉引用核查**：全量扫描 25 个剩余 manifest 的 `supportedSources`，无任何插件引用 `news` 或 `applepodcast`，删除不会造成源解析断链。
- **保留**：同属播客/电台方向的 `platform-podcast-rss`（`sollin.plugin.podcast_rss` v1.1.0，源 `podcast`，名称「声浪播客」）与 `global-radio`（源 `radio`）未在本次范围内，保持原样。
- **验证**：本地 CI 等价校验 **PASS（25 条目，0 问题）**；根目录 `.slp` 25 个、`src/` 25 个目录、`repo.json` 25 个条目三相一致；重复性审计无重复 `id`、无重叠 `homeSections`、无同名 `libraryTab`。
- **恢复方式**：如需取回，从本次提交之前的 git 版本检出即可。

### 5.89 ximalaya 3.0.2→3.1.0：换页统一成网易云模型，返回入口收敛为 1 个（2026-12-25）

- **需求**：把换页方式统一成 `platform_wy`（网易云）那一套，这样就不必为每一页新增返回按钮。
- **网易云模型是什么**：`platform_wy` 文件末尾的 `V3-UI-POLISH` wrapper（约 5.9 KB）——
  任何 block 的 `items` 超过 `PAGE_SIZE` 就切片，其后插入 `chips_bar` 翻页条
  （`← 上一页` / `第 n / m 页（共 X 首）` / `下一页 →`）；翻页走内置动作 `v3uiPage`
  （`payload: { token, key, page }`），直接从 `pageCache` 重渲染同一页（`page.id` 带 `_v3p<n>` 后缀），
  **不发网络请求、不压新页面栈**——所以不需要为每一页新增返回按钮。该 wrapper 在
  am/jo/kg/kw/mg/sd/sp/tx/wy/yt 共 10 个插件里逐字节相同（5944 B，sha1 `06ce50f2be`）。
- **本次试点（ximalaya）**：
  1. **追加 `V3-UI-PAGER` wrapper**：与 wy 同源，两处按本插件调整——`PAGE_SIZE` 取 30
     （对齐本插件既有 `PAGE_SIZE`），并**关闭「封面 3 列网格」改写**（播客卡片版式保持作者原样）。
     随之失效的 `isCoverItem` / `isCoverBlock` 已删除，避免死代码。
  2. **返回入口收敛**：新增设置项 `backInHeader`（`toggle`，默认开，可在宿主设置页直接切换，无需重打包）。
     - 开：子页只在页头 `headerActions` 放**一个**原生返回按钮；`backBar()` 直接返回 `null`，
       12 处页内「← 返回…」芯片调用点靠既有的 `.filter(Boolean)` / `if (x) blocks.push(x)` **自动跳过，零改动**。
     - 关：回到旧行为（页内芯片 + 页头不放返回），用于适配不渲染 `headerActions` 的宿主。
     - 两种模式互斥，任一种都只有 1 个返回入口，不会再出现 5.14 时代的 `FIX-DOUBLE-BACK`（页头+页内两个返回）。
- **验证**：
  - `node --check` PASS。
  - `test-xm-pager.js` **19/19 PASS**：65 条列表切成 3 页（30/30/5）、第 1 页无「上一页」、第 3 页无「下一页」、
    页码与总数文案、`v3uiPage` 翻页不触发作者业务代码、`page.id` 带 `_v3p2`、token 失效回落 toast、短页面不重复插条。
  - `test-xm-back.js` **12/12 PASS**：两种模式下返回入口总数都恰为 1，`goBack` 动作与文案不变。
  - 本地 CI 等价校验 **PASS（25 条目，0 问题）**；`.slp` 已重打、`repo.json` sha256 与版本已刷新。
  - `actionId` 字面量集合未变（21 个，`goBack` 保留）；新增的 `v3uiPage` 只以变量 `PAGE_ACTION` 形式出现在 wrapper 内，与 wy 一致。
- **未做（等真机确认后再铺开）**：其余 14 个缺 pager 的插件（`bili33333-merged`、`platform-bd`、`platform-fanshu`、
  `platform-podcast-rss`、`provider-navidrome`、`provider-webdav`、`global-radio`、`lx-source-loader`、`creative-*` 6 个）
  暂未追加 wrapper。先看 ximalaya 在宿主上的实际表现：若页头原生返回能稳定渲染，再按同一模式铺开；
  若某些宿主不渲染 `headerActions`，把设置项 `backInHeader` 关掉即可一键回到页内芯片方案。
- **打包**：`platform-ximalaya.slp` 按 `src/` 重打（保持原条目顺序与时间戳），sha256
  `aa363c919eb0c057383d6aa26b3b6618630831e8448ece378508eb2ab52e638e`。

### 5.90 修复：喜马拉雅插件在宿主列表里消失（2026-12-25）

- **现象**：用户更新到 ximalaya 3.1.0 后，插件在宿主里彻底不见。
- **排查**：`.slp` 完整（4 个文件，`main.js` / `manifest.json` 与 `src/` 逐字节一致）；`manifest` 合法；
  `main.js` 在 stub host 下加载无异常、17 个钩子齐全；sha256 与 CI 均通过 —— **包本身没问题，问题在注册表元数据**。
- **根因**：5.87 那次「对齐 `apiVersion`」把 `repo.json` 里 ximalaya 的 `minApiVersion` 从**数字 `1`** 改写成了**字符串 `"2"`**：
  - **类型错**：全库 25 个条目里只有它是字符串，宿主对 `minApiVersion` 做严格校验时整条被拒；
  - **取值也错**：`manifest.apiVersion` 表示「插件按哪版 API 契约编写」，不等于「宿主最低要求」；抬到 `2` 会连带挡掉 API v1 宿主。
  - 5.87 时 ximalaya 版本号没动（仍是 3.0.2），宿主不会重新拉包，问题潜伏；5.89 升到 3.1.0 触发重新下载，立刻暴露。
- **修复**：`"minApiVersion": "2"` → `"minApiVersion": 1`，恢复 5.87 之前的原始值与原始类型。
  `.slp` 无需重打、版本号无需变更 —— 客户端重读 `repo.json` 即可恢复。
- **顺带修**：5.88 删除条目时留下的两处 `},    {` 粘行（`provider_webdav`、`platform_fanshu` 之前）已还原为独立行，本次 diff 仅 5 增 3 删。
- **防复发**：`sollin-review/verify-repo.js` 增加 schema 闸门 —— `minApiVersion` 必须是整数，
  `id` / `version` / `slpUrl` / `sha256` 必须是非空字符串，`sha256` 必须 64 位小写十六进制，
  `manifest.apiVersion` 必须是数字、`manifest.permissions` 必须是数组。校验 **PASS（25 条目，0 问题）**。

### 5.91 ximalaya 3.1.0→3.1.1：频道接口主机兜底 + 去掉发现页重复搜索入口（2026-12-25）

- **反馈 1：儿童板块提示「网络连接失败」**
  - **实测**：分类接口本身正常 —— `m.ximalaya.com/m-revision/page/category/queryCategoryPage?categoryCode=ertong&pageSize=100`
    匿名访问 HTTP 200 / `ret=0` / 100 条 / 约 0.6 s，与插件发出的请求头（UA + Referer）完全一致也通过。
    说明不是接口失效，而是**该主机在部分网络下不可达**（`httpJson` 抛 `网络连接失败：`）。
  - **发现可用兜底**：同一个 `/m-revision/page/category/queryCategoryPage` 路径在 `www.ximalaya.com` 上也返回
    完全相同的 JSON（HTTP 200 / `ret=0` / 同样 100 条），而 `mobile.ximalaya.com` 是 403，不能用。
  - **修复**：`fetchCategory()` 改为按主机顺序尝试 `[m.ximalaya.com, www.ximalaya.com]`，每个主机单次尝试
    （`retry: false`，超时 12 s，最坏 24 s），任一返回 `ret=0` 即采用，两个都失败才抛错。
  - **顺带**：频道失败页新增「重试」芯片（`xm_channel_retry` → `openChannel`，带回原 `categoryCode`），
    偶发不可达时不必退出去重进。
- **反馈 2：「发现」页下面已有搜索框，页头那个「搜索」重复了，去掉**
  - `buildRootPage()`（返回 `title: '发现'`）原本 `headerActions` 里放了一个「搜索」按钮，
    而本页首块就是内嵌搜索框 `xm_home_search`（`prompt_input`），确认重复。
  - **修复**：`headerActions` 置空，只保留下方搜索框。首页 `getHomeSections()` 的 `xm.home.quick`
    金刚区里也有一个「搜索」chip + 下方搜索框，属同一类重复，本次**未动**（如需要一并去掉，说一声即可）。
- **验证**：
  - `node --check` PASS。
  - `test-xm-channel.js` **10/10 PASS**：A 主机兜底（先 `m` 后 `www`，兜底后渲染 3 张专辑、不显示失败页）；
    B 两个主机都失败时出现 `xm_channel_retry` 重试芯片且带回原 `categoryCode`；C 发现页 `headerActions` 为 0 项、内嵌搜索框仍在。
  - 回归：`test-xm-pager.js` 19/19、`test-xm-back.js` 12/12 全 PASS。
  - 本地 CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。

### 5.95 全库导航核验：补齐 global-radio 漏网点（2026-12-25）

- **核验方式**：新增 `verify-nav-all.js` / `probe-nav-real.js`，在 stub host 下加载全部 25 个插件，
  遍历 `invokeAction` 的**每一个 `actionId` 分支**（共 464 个），对其中 163 个返回 `{page}` 的分支断言
  `replacePage === true` 且 `page.id` 无 `Date.now` 时间戳。
- **结果**：发现 1 处漏网 —— `global-radio` 的 `select_category` 用了简写 `return { page };`
  （`main.js:455`），5.94 的静态正则没匹配到，导致点分类仍会压新页。
- **修复**：追加通用 `NAV-FLAT` wrapper（1329 B），版本 `1.2.1 → 1.2.2`，重打 `.slp`、刷新 `repo.json`。
- **代表性插件实测**（`probe-nav-real.js`）：QQ 音乐 tx 8 个、酷狗 kg 6 个、汽水 sd 7 个、Navidrome 6 个，
  返回 page 的 15 个分支全部 `replacePage=true` 且 id 稳定（如 `tx_square_-1_all_1`、`kg_kids_hot_1`、`sd_kids_hot_1`）。
- **最终验证**：`verify-nav-all.js` **464 分支 / 163 个 page / 0 异常**；`test-load-all.js` 25 插件 0 问题；
  `test-pod-nav.js` 23/23、`test-xm-channel.js` 10/10、`test-xm-back.js` 12/12、
  `test-pager-generic.js` 8 插件各 11/11；CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。

### 5.97 bili33333-merged 3.0.3→3.1.0：补回「手机号 / 网页登录」（2026-12-25）

- **背景**：用户指出上游 `114514.goood.de5.net/repo.json` 的 `platform_bili` v2.1.0 支持
  `["qr", "web", "cookie"]`，其中 `web` 是「手机号 / 网页登录」，而本镜像的 `bili33333-merged`
  只有 `["qr", "cookie"]`（5.87 下架 `platform-bili` 时上游还是 2.0.6，尚无 web 登录，后来上游补上）。
  - 同时确认：用户客户端读的是**上游地址**，因此本镜像的改动不会在客户端提示升级；要启用需切换仓库地址为 `ADDRESS.txt`。
- **移植内容**（对照上游 v2.1.0 源码，6 处精准改动，不动合并版原有功能）：
  1. `LOGIN_METHODS` 增加 `web`，新增 `MOBILE_UA`（iPhone H5 UA）；manifest `account.loginMethods` 同步为 `["qr","web","cookie"]`。
  2. `startLoginFlow('web')` 返回 `webAuth`：官方 H5 登录页 `https://passport.bilibili.com/h5-app/passport/login`、
     `desktopMode: false`、`captureDomains`（www/passport/api 三个域）、`requiredCookies: ['SESSDATA','bili_jct','DedeUserID']`、
     `completeActionId: 'completeWebLogin'`，提示支持短信验证码、区号选择与密码登录。
  3. 登录面板 `bili_login_actions` 增加「手机号 / 网页登录」chip（`biliWebLogin` → `startLoginFlow('web')`）。
  4. `biliLogin` 支持透传 `payload.method`；新增 `completeWebLogin` 分支与 `completeCookieLogin` 共用 `verifyLoginCookie`。
  5. `verifyLoginCookie(raw, cookieObj)` 增强：新增 `parseCookieMap`，合并字符串 Cookie 与 webview 捕获的
     `payload.cookies` 对象，按 `LOGIN_COOKIE_KEYS` 序列化后经 `secretSet` 加密保存；验证成功时若缺 `DedeUserID` 自动用 `nav.data.mid` 补全。
- **验证**：
  - `node --check` PASS。
  - 新增 `test-bili-web-login.js` **21/21 PASS**：`biliWebLogin` 与 `biliLogin{method:'web'}` 均返回合法 `webAuth`、
    扫码/Cookie 回归、`completeWebLogin` 用 `payload.cookies` 对象完成登录并加密保存、登录面板 3 个 chip、manifest 一致。
  - 回归：`verify-nav-all.js` **465 分支 / 163 个 page / 0 异常**、`test-load-all.js` 25 插件 0 问题、
    `test-pod-nav.js` 23/23、`test-xm-channel.js` 10/10、`test-xm-back.js` 12/12；
    CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。
- **打包**：`bili33333-merged.slp` 按 `src/` 重打，sha256
  `4e83118d28bac3cdb952c4e15170817ed3f1725ff8f54e518831bc40e8b938dd`。

### 5.98 lx_loader 2.2.7→2.3.1：避免切源后版本倒挂（2026-12-25）

- **背景**：核对上游 `114514.goood.de5.net/repo.json`（22 条目，updatedAt 2026-12-19）与本镜像（25 条目）时发现，
  其余 20 个共有插件本镜像版本均高于上游，**唯独 `sollin.plugin.lx_loader` 上游 2.3.0 > 镜像 2.2.7**。
  若客户端把仓库地址切到本镜像，该插件会被判定为降级而不更新。
- **处理**：仅把版本号抬至 `2.3.1`（高于上游 2.3.0）并重打 `.slp`、刷新 `repo.json` sha256。
  注：代码内容仍为 2.2.5 基线 + 本镜像补丁，**未合并上游 2.3.0 的新功能**；若后续需要，可单独对上游 2.3.0 做一次代码合并。
- **切换地址完整影响**（上游 → 镜像）：
  - 共有 21 个插件：20 个升级，lx_loader 按 2.3.1 升级（不再倒挂）
  - 只在上游：`sollin.plugin.platform_bili` v2.1.0 → 镜像不再提供，改由 `sollin.plugin.bili33333` v3.1.0 承接（**不同 id，需要重新登录一次 B 站**；若旧插件未卸载会两者抢 `bili` 源）
  - 只在镜像（新装 4 个）：`platform_ximalaya` 3.1.3、`platform_fanshu` 3.0.4、`bili33333` 3.1.0、`podcast_rss` 1.1.2
- **验证**：本地 CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。

### 5.99 bili33333-merged 3.1.1：单页模式，彻底消除返回层级累积（2026-12-25）

- **反馈**：切到本镜像并升级到 3.1.0 后，用户反馈 B 站「按返回要退很多次」，层级仍在累积。
- **原因定位**：5.94 的通用 `NAV-FLAT` 只做了两件事 —— 补 `replacePage: true`、去掉 `page.id` 尾部时间戳。
  但真机验证说明宿主并没有完全执行 `replacePage`，而是按**页面 id** 判重：
  README 5.14 记录的宿主规则是「同一页面 id 刷新不压栈」，反过来说**不同 id 就会压栈**。
  B 站每次进视频/评论/收藏夹/合集都会返回不同的 `page.id`（`bili_track_BVxxx`、`bili_comments_...` 等），
  所以栈继续累积，`replacePage` 没起作用。
- **修复**：把 `bili33333-merged` 末尾的 `NAV-FLAT` 从「通用版」换成「单页模式」——
  `invokeAction` 与 `getLibraryPage` 返回的所有页面统一改写为同一个 `page.id = 'bili_single_page'`。
  宿主看到 id 不变即就地替换，不再新增层级；插件自带的页内返回条
  （`backToLibrary` / `backToTrack` / `libSelect` 等）保持不变，返回体验由插件自己维护。
  显式 `replacePage: false` 仍不被覆盖，`toast` 等非 page 返回不受影响。
- **验证**：
  - `node --check` PASS。
  - 新增 `test-bili-single-page.js` **8/8 PASS**：两次不同原始 id 均改写为 `bili_single_page`、
    `getLibraryPage` 同样固定、`replacePage=true` 补写、显式 `false` 不覆盖、toast 不受影响。
  - 回归：`test-bili-web-login.js` 21/21、`verify-nav-all.js` 465 分支 0 异常、`test-load-all.js` 25 插件 0 问题、
    `test-pod-nav.js` 23/23、`test-xm-channel.js` 10/10、`test-xm-back.js` 12/12、
    `test-pager-generic.js` 8 插件各 11/11；CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。
- **范围**：本次只改 B 站一个插件做验证。若真机确认有效，再把同样的单页模式推到其余 20 个插件。
- **打包**：`bili33333-merged.slp` 按 `src/` 重打，sha256
  `102f379a8c2d89dae8d9ded82305bc034e982014047e2a3f99f2541876220811`。

### 5.100 bili33333-merged 3.1.2：修掉 2 颗依赖宿主的死返回按钮（2026-12-25）

- **背景**：单页模式（5.99）下宿主页面栈只剩 1 层，系统返回直接退出插件，
  页内返回按钮成为唯一「退一级」入口，因此**不能删除**。但审计发现其中 2 颗是死按钮。
- **问题**：`bili33333-merged` 全库共 2 处 `actionId: 'back'`，而插件内**没有任何**
  `actionId === 'back'` 的处理分支 —— 完全依赖宿主的 `back` 动作。单页模式下宿主无栈可弹：
  - `main.js` 收藏夹内条目页 `headerActions`：`{ id:'openFavFolders', actionId:'back', payload:{origin} }`
    （id 与 payload 都指向 `openFavFolders`，只有 actionId 写错）
  - `main.js` 视频详情页 `headerActions`：`{ id:'track_back', actionId:'back' }`
    （该页 blocks 里已有作者标注「一定能显示」的 `track_back_chip`，属重复项）
- **修复**：
  1. 收藏夹内条目页：`actionId: 'back'` → `'openFavFolders'`（与该页 `id`/`payload.origin` 一致）；
     并按作者「页头 actions 在部分页面形态下不渲染」的注释，额外在 blocks 顶部加一条
     `fav_back_bar`（`← 返回收藏夹` → `openFavFolders`），保证一定点得到。
  2. 视频详情页：删除重复且未实现的 `track_back` 页头项，`headerActions` 置空，
     返回统一由 `track_back_chip`（`ctx.backAction || 'backToLibrary'`）承担。
- **验证**：
  - `node --check` PASS；代码内 `actionId:'back'` 残留 **0** 处（排除注释）。
  - 新增 `test-bili-back.js` **10/10 PASS**：死按钮已清除、`fav_back_bar`/`fav_back_chip` 走 `openFavFolders`、
    视频详情页 `headerActions` 已空且 `track_back_chip` 仍在、`openFavFolders` 运行时可执行、
    返回页带 `replacePage:true` 且 `page.id = bili_single_page`。
  - 回归：`test-bili-single-page.js` 8/8、`test-bili-web-login.js` 21/21、`verify-nav-all.js` 465 分支 0 异常、
    `test-load-all.js` 25 插件 0 问题、`test-pod-nav.js` 23/23（async/sync 各一遍）、
    `test-xm-channel.js` 10/10、`test-xm-back.js` 12/12、`test-pager-generic.js` 8 插件各 11/11；
    CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。
- **打包**：`bili33333-merged.slp` 按 `src/` 重打，sha256
  `01be7bf25458f006abd564c7419f392b88aa93729cdef40c65425a3538000103`。

### 5.101 全库收尾审计：补掉 3 个插件残留明文 HTTP + 审计基线固化（2026-12-25）

- **收尾审计**：新增 `audit-final.js`，一次跑完静态风险面 + 三相一致性，并对「已确认可接受」项单独列出：
  - 未实现的 `actionId:'back'` 死按钮
  - `page.id` 含 `Date.now()`（有 NAV-FLAT 时由 wrapper 剥离，标为可接受）
  - 明文 `http://`（回环地址 / 占位符 / 服务端证书不匹配标为可接受）
  - `apiVersion` 合法性、有 `{page}` 返回但缺 NAV-FLAT
  - `repo.json` ↔ `.slp` sha256 ↔ `src/manifest` 版本/id 三相一致、未登记 `.slp`
- **查出并修掉 3 个插件共 5 处残留明文 HTTP**（同一文件里其他调用点早已是 https，属作者合并时漏改）：
  | 插件 | 位置 | 改动 | 实测 |
  |---|---|---|---|
  | `platform-wy` | `eapiPost('http://interface.music.163.com/eapi/batch')` ×2（搜索/云搜索） | → `https://` | 该端点携带账号 Cookie，明文风险最高；同文件已有 3 处 https 调用 |
  | `platform-tx` | `http://c.y.qq.com/soso/fcgi-bin/client_music_search_songlist` + `Referer: http://y.qq.com/...` | → `https://` | HTTPS 实测 200，返回 44479 条歌单 |
  | `platform-mg` | `http://jadeite.migu.cn:7090/music_search/v3/search/hotword` | → `https://jadeite.migu.cn/...`（去掉 :7090） | HTTPS 实测 200，返回真实热词 |
  - 版本：`wy` 1.10.8→**1.10.9**、`tx` 1.10.8→**1.10.9**、`mg` 1.5.7→**1.5.8**，三个 `.slp` 已重打。
- **确认可接受、不改的 10 项**：
  - `platform-kg` 4 个域名明文（`mobilecdnbj` / `www2.kugou.kugou.com` / `everydayrec.service` / `login.user.kugou.com`）——
    服务端证书主机名不匹配，HTTPS 校验必然失败，5.87 已在源码注释固化。
  - `platform-sp` 的 `http://127.0.0.1:5588/login` 是 Spotify OAuth 回环回调，必须明文；
    `provider-navidrome` 的 `http://IP:8096` 与 `bili33333` 的 `http://127.0.0.1` 都是注释/占位文案。
  - `podcast-rss` / `sd` / `tx` 源码里仍有 `page.id + Date.now()`，但均已被 NAV-FLAT 统一剥离。
- **测试基建修正**：`test-pager-generic.js` 原先只认 `V3-UI-PAGER` 标记，导致 10 个用原版
  `V3-UI-POLISH`（`PAGE_SIZE=50`）的平台插件被误判 FAIL。已改为自动识别两种标记并读取各自 `PAGE_SIZE`，
  现在 **18 个含分页 wrapper 的插件各 11/11 PASS**。
- **最终验收（全绿）**：
  - `audit-final.js`：**PASS，无必须修问题，三相一致**（25 插件 / 25 条目 / 25 个 `.slp`）
  - `verify-repo.js`：PASS（25 条目，0 问题）
  - `verify-nav-all.js`：465 个 action 分支 / 163 个返回 page / **0 异常**
  - `test-load-all.js`：25 插件 stub host 加载 **0 问题**
  - `test-pager-generic.js`：18 插件各 11/11
  - `test-bili-back.js` 10/10、`test-bili-single-page.js` 8/8、`test-bili-web-login.js` 21/21
  - `test-pod-nav.js` 23/23（async-kv / sync-kv 各一遍）、`test-xm-channel.js` 10/10、`test-xm-back.js` 12/12
  - `collision-audit.js`：无重复 id、无重叠 homeSections、无同名 libraryTab

### 5.102 新增 source-musicfree-bridge 1.0.0：把 MusicFree 音源接进 Sollin（2026-12-26）

- **背景**：用户想用 `https://hebijunge.github.io/musicfree-plugins/sub/padao/radio.json` 里的
  FM / 有声书 / 电台音源，但导入失败。查明是**格式不符**：该文件是 **MusicFree 插件订阅**
  （`{desc, plugins:[{name,url,version}]}`，脚本为 `*.plugin.js`，API 是 `getMediaSource` / `getTopLists`），
  而 `lx-source-loader` 只认洛雪 LX 脚本（`lx.on('request')` + `inited.sources`）。
- **可行性验证**（`sollin-review/mf-*.js`）：把 11 个脚本全抓下来在 Node 里跑，发现它们是**标准 CommonJS 模块**，
  依赖面极窄 —— 9 个只要 `axios`，1 个要 `axios+cheerio`，1 个要 `axios+crypto-js+qs+big-integer`。
  只要提供 `axios` 垫片，搜索 10/11 可用、取流 4 个可直接出链。
- **新增插件** `sollin.plugin.musicfree_bridge`（`source-musicfree-bridge` 1.0.0）：
  1. **`axios` / `fetch` 垫片**：全部映射到 `host.net.request`，支持 `params` / `baseURL` /
     `Content-Type: application/x-www-form-urlencoded` / `validateStatus` / `interceptors` 空实现。
  2. **二进制视图**：`responseType: 'arraybuffer'` 返回 `Uint8Array`，满足 MusicFree 取流脚本的音频头校验
     （此前返回字符串导致「响应体过短(0B)」）。
  3. **`AbortController` / `AbortSignal.timeout` 垫片**：宿主缺这两个全局时给最小实现，
     避免「AbortSignal is not defined」。
  4. **脚本加载**：`new Function('module','exports','require','console','axios','fetch','process',...)`
     直接执行，`require('axios')` 返回垫片；`cheerio` / `crypto-js` / `qs` / `big-integer` 返回宽容 Proxy
     并在导入时**标记 `unsupportedDeps`**（这类脚本导入会成功但取流会失败，UI 上会写明）。
  5. **导入**：贴订阅 JSON（`plugins` / `sources` / `list` 三种键都认）可一次导入全部；贴单个 `*.plugin.js` 只导一个。
     已导入脚本存 KV，可逐条启停 / 全部更新 / 全部清空。
  6. **钩子映射**：`search`（跨所有启用音源聚合，`type` 按各脚本 `supportedSearchType` 自动降级）→
     `tracks` / `albums`；`getHomeSections` → 各音源 `getTopLists` 转 chips；`invokeAction`
     的 `mfOpenAlbum` → `getAlbumInfo` 展开成 media_list；`resolveStream` → `getMediaSource`
     按音质档位逐个回退；`getLyrics` → `getLyric`。
  7. **原始条目透传**：MusicFree 的 `getMediaSource` 常依赖条目完整字段，因此把原始 item 存进
     `pluginExtra.mfItem` 并在取流时原样回传（这是荔枝FM / 蜻蜓FM 能取到链的关键）。
  8. 末尾同样带 `NAV-FLAT`（补 `replacePage` + 稳定 page.id）。
- **实测结果**（真实网络，`mf-stream-check.js` / `mf-album-check.js`）：
  | 音源 | 平台 id | 搜索 | 取流 |
  |---|---|---|---|
  | CCTV听音 | `cctv` | 20 | **4/4** m3u8 |
  | 荔枝FM | `lizhi` | 12 | **4/4** mp3 |
  | 蜻蜓FM | `qingting` | 29 | **4/4** mp3 |
  | 番茄畅听 | `fanqie` | 20 | **4/4** |
  | 懒人听书 | `lrts` | 20（专辑） | **专辑 50 集 → OK** |
  | 博看听书 | `bookan` | 20（专辑） | **专辑 26 集 → OK** |
  | 猫耳FM | `猫耳FM` | 30 | 1/4（其余会员限定） |
  | 番茄畅听·有声书 | `fanqie-audio` | 20（专辑） | 1 集 / 取流失败（付费） |
  | 喜马拉雅 | `ximalaya` | 10 | 1/4（已有原生 `platform-ximalaya`） |
  | 相声评书 | — | 0 | 需 cheerio，**不支持** |
  | 网易云电台 | — | — | 需 crypto-js/qs/big-integer；已有 `platform-wy` 覆盖 |
- **验证**：
  - `node --check` PASS。
  - 新增 `test-mf-bridge.js` **15/15 PASS**：订阅导入 11/11、正确标记 unsupportedDeps、管理页渲染、
    首页榜单 chips、跨音源搜索（110 首 / 100 专辑）、取流、专辑页、未知 action 不崩。
  - 回归：`audit-final` PASS（26 插件三相一致）、`verify-repo` PASS（26 条目 0 问题）、
    `verify-nav-all` 473 分支 / 169 page / **0 异常**、`test-load-all` 26 插件 0 问题、
    其余 6 套 + `test-pager-generic` 18 插件全 PASS。
- **打包**：`source-musicfree-bridge.slp` 12329 B，sha256
  `1e25f4863df334a190d507875e4545d661dd5d23294265138ac1a13d33158e8f`，`repo.json` 已登记（第 26 条）。

### 5.103 source-musicfree-bridge 1.0.0→1.1.0：每个音源拆成独立 source（2026-12-26）

- **反馈**：桥接插件把所有音源合并成一个 `mf` 源，用户希望能像原生插件那样「每个音源各自独立」。
- **说明**：`source-musicfree-bridge` **本身就是 Sollin 插件**（`.slp` 包 + manifest + hooks），
  但 1.0.0 只声明了 `supportedSources: ["mf"]`，所以 8 个音源在宿主里挤成一项、搜索也混在一起。
- **改动**：新增 `PLATFORM_SOURCES` 映射（MusicFree 的 `platform` → Sollin 音源 id），
  `manifest.supportedSources` 扩到 12 个 id：
  `cctv` / `lizhi` / `qingting` / `fanqie` / `fanqie_audio` / `lrts` / `bookan` / `missevan` /
  `ximalaya` / `netease_radio` / `xiangsheng` / `mf`（未识别平台的兜底）。
  1. `trackFromItem` / `albumFromItem` 按所属脚本映射出 `sourceId`，曲目 id 也带上前缀
     （如 `lizhi:mf_xxx:...`），宿主按音源归位。
  2. `search` 支持宿主传入的 `source` / `sourceId` 限定范围；不带时跨全部启用音源聚合。
  3. `resolveStream` 在曲目缺 `pluginExtra.mfScript` 时按 `sourceId` 反查脚本，兼容旧曲目。
  - 这样 6 个实测可用音源在宿主里是**独立可搜索、可单独启停**的项，而不是混在 `mf` 下。
- **验证**：
  - `node --check` PASS。
  - `test-mf-bridge.js` 扩到 **18/18 PASS**：新增「曲目 sourceId 已按平台拆分」
    （实测出现 `fanqie/missevan/qingting/ximalaya/lizhi/cctv` 共 6 个不同 sourceId）、
    「按 `source=cctv` 限定搜索得 20 首」两项断言。
  - 回归：`audit-final` PASS、`verify-repo` PASS（26 条目 0 问题）、`verify-nav-all` 473 分支 0 异常、
    `test-load-all` 26 插件 0 问题、其余 6 套 + pager 18 插件全 PASS。
- **打包**：`source-musicfree-bridge.slp` 12958 B，sha256
  `7581e2e710176adcdcf6bb7173f03529d5837dd3df1bc251d1e4e0922ad006ac`。

### 5.104 bili33333-merged 3.1.2→3.2.0：默认进排行榜 + 栏目栏拆两行 + 去掉账号管理（2026-12-27）

- **反馈**：①页头「账号管理」多余；②「B站收藏夹 / 收藏 / 订阅」三个栏目想单独一行；③打开插件默认想进排行榜。
- **改动**：
  1. **默认进排行榜**：`libState` 初值 `mode: 'fav'` → `'rank'`。
     原来默认落在收藏夹，未登录时首屏就是「登录后查看」提示；排行榜不需要登录即可看。
     收藏夹 / 订阅仍在栏目栏第一行，点进去再登录。
  2. **栏目栏拆两行**：新增 `libRowBlocks()` —— 把 `chipsBar()` 的结果按 id 分成两组，
     `bili_lib_chips_account`（B站收藏夹 / 收藏 / 订阅）与 `bili_lib_chips`（排行榜 / 最新投稿 / 8 个关键词）。
     5 处调用点（曲库默认页、评论空页、收藏页、收藏夹页、订阅页）统一改用它；
     收藏页的 `lib_part_favs` 选中态通过新增的 `selectChipId` 参数保持。
  3. **去掉页头「账号管理」**：`accountHeaderActions()` 返回空数组（7 处 headerActions 共用）。
     登录入口不受影响：收藏夹 / 订阅页未登录时会直接给出扫码 · 手机号网页 · Cookie 三种登录方式，
     首页也仍有账号区块；`openAccountPanel` 动作本身保留。
- **验证**：
  - `node --check` PASS。
  - 新增 `test-bili-layout.js` **8/8 PASS**：默认页标题含「排行榜」、第一行正好 3 个栏目且顺序为
    收藏夹 / 收藏 / 订阅、第二行含排行榜等其余栏目、曲库与收藏夹页页头均无 `openAccountPanel`、
    排行榜 chip 选中态正确。
  - 回归：`audit-final` PASS、`verify-repo` PASS（26 条目 0 问题）、`verify-nav-all` 473 分支 0 异常、
    `test-load-all` 26 插件 0 问题、`test-bili-back` 10/10、`test-bili-single-page` 8/8、
    `test-bili-web-login` 21/21、`test-mf-bridge` 18/18、`test-pod-nav` 23/23、
    `test-xm-channel` 10/10、`test-xm-back` 12/12、`test-pager-generic` 18 插件全 PASS。
- **打包**：`bili33333-merged.slp` 85255 B，sha256
  `097f70b82f3667b3b631a6fd019f92e7811cace803c067026721b4518c2c0161`。
- **打包**：`platform-ximalaya.slp` 按 `src/` 重打，sha256
  `ce3a8e05eb9e2cdc75dbecc6691e33a4a97e1fa956f165cefb16ca297ff90020`；`repo.json` 版本 3.1.1、`minApiVersion` 保持数字 `1`。

### 5.92 换页铺开到其余 7 个插件 + ximalaya 首页金刚区去重（2026-12-25）

试点（5.89）在宿主上确认可用后，按同一模式铺开。

- **追加 `V3-UI-PAGER` wrapper（7 个插件）**：`bili33333-merged`、`platform-bd`、`platform-fanshu`、
  `platform-podcast-rss`、`provider-navidrome`、`provider-webdav`、`lx-source-loader`。
  - 与 `platform-wy` 的 `V3-UI-POLISH` **逐字节同源**，只改两处：`PAGE_SIZE = 30`、关闭「封面 3 列网格」改写
    （各平台既有卡片版式保持作者原样），随之失效的 `isCoverItem` / `isCoverBlock` 已删。
  - 8 个插件（含 ximalaya）末尾的追加块完全一致：**4791 B，sha1 `cf73c74864`**。
  - **未铺的插件**：`creative-*` 6 个（列表很短，无收益）、`global-radio`（无 `{page}` 返回，走 media_list）。
- **ximalaya 首页金刚区去重**：`getHomeSections()` 的 `xm.home.quick` 里原有的「搜索」chip 删除
  （与发现页同一个问题：下方就有 `xm.home.search` 内嵌搜索框）。金刚区现为「我的书架 / 收听历史 / 我的账号」。
- **版本**：bili33333 3.0.2、bd 1.0.8、fanshu 3.0.3、podcast-rss 1.1.1、navidrome 1.4.3、
  webdav 1.0.4、lx-source-loader 2.2.6、ximalaya 3.1.2。
- **验证**：
  - `node --check` 8 个插件全 PASS。
  - 新增通用用例 `test-pager-generic.js`（喂 65 条列表的假页面，断言切片 30/30/5、页码与总数文案、
    第 1 页无「上一页」、第 3 页无「下一页」、翻页走 `v3uiPage` 且不触发作者业务代码、`page.id` 带 `_v3p2`、
    token 失效回落 toast）：8 个插件**各 11/11 PASS**。
  - 回归：`test-xm-channel.js` 10/10、`test-xm-back.js` 12/12。
  - 本地 CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**；8 个 `.slp` 已重打、`repo.json` 的 version 与 sha256 已刷新。

### 5.93 声浪播客 1.1.1→1.1.2：页面栈收敛 + 稳定 page.id + 修复 KV 缓存失效（2026-12-25）

- **反馈**：①有几个地方一直在增加新页面；②加载很慢，像没缓存；③没有像酷我那样点小标题就在原页面切换。
- **根因（逐条查证）**：
  1. **页面栈**：`invokeAction` 里 24 处 `return { page: ... }` 没有 `replacePage: true`（前面几处手工加了，其余没加），
     宿主每点一次就压一页；且 `buildShowPage` 的 `page.id` 拼了 `Date.now()`
     （`main.js:1003`：`'pod_show_' + hashId(feedUrl) + '_' + PAGE_REV + '_' + Date.now()`），
     同一节目页每次换页/刷新都是全新 id，宿主必然当新页面压栈。对比酷我：页面 id 是
     `kw_pl_<id>_p<page>` / `kw_square_<sort>_<tag>_<page>` 这类**稳定 id**，宿主按 id 复用当前页。
  2. **缓存**：全库 12 个用 `kvGet` 的插件中，**只有声浪播客是同步调用**（`main.js:90-95` 的 `kvRead`），
     其余 11 个全部 `await host.storage.kvGet`。若宿主返回 Promise，`JSON.parse(Promise)` 抛错被静默吞掉，
     **首页 10 分钟快照、feed 1 小时缓存、订阅/历史/搜索记录全部永远 miss**，每次都重拉 8 个 Apple 接口。
     且 `getHomeSections()` 直接调 `buildHomeBlocks()`（不走 `buildHomePage()` 的快照），本来就要打 8 个并发网络请求。
- **修复**：在文件末尾追加 `NAV-FLAT` wrapper（业务代码零改动，与 `V3-UI-PAGER` 同风格）：
  1. **导航收敛**：`invokeAction` 返回 `{page}` 时统一补 `replacePage: true`（不覆盖显式值）；
     稳定 `page.id` / `currentPath`（去掉尾部 10~13 位时间戳）。插件内部 `navigationStack` + `podGoBack`
     保持不变，仍可逐级返回，但宿主页面栈不再累积；点小标题/换 tab 就地替换，与酷我一致。
  2. **KV 同步镜像**：包一层 `host.storage.kvGet/kvSet/kvDelete`，异步宿主下由 `onActivate`
     后台预热 15 个已知 key 写入同步镜像，`kvRead` 即可正常读到；同步宿主行为完全不变。
  3. **首页持久快照**：`getHomeSections` 成功后把 blocks 以 10 分钟 TTL 写入 `podcast.home-sections-snapshot`，
     冷启动 / VM 重建直接读快照 0 网络请求；订阅/历史/地区/分组变动时自动失效该快照。
- **验证**：
  - `node --check` PASS。
  - 新增 `test-pod-nav.js`：**23/23 PASS**（`async-kv` / `sync-kv` 两种宿主各跑一遍），覆盖
    首页内存快照二次命中、KV 首页快照命中、5 个 action 的 `replacePage:true` 与 `page.id`/`currentPath` 无时间戳、
    **冷启动新 VM 命中持久快照 0 网络请求**。
  - 回归：`test-pager-generic.js` 8 个插件各 11/11、`test-xm-channel.js` 10/10、`test-xm-back.js` 12/12。
  - 本地 CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。
- **打包**：`platform-podcast-rss.slp` 按 `src/` 重打，sha256
  `b8c651a870134ecad63d930cdd6c4f0d125f23fd35b1ccefcd4d67571a825e0e`。

### 5.94 NAV-FLAT 全库统一：页面栈收敛 + 稳定 page.id（2026-12-25）

- **背景**：5.93 在声浪播客验证了 `NAV-FLAT` 的效果，用户要求把这套导航模型铺到全库。
- **全库审计**：25 个插件里，原先 `replacePage` 覆盖情况很不一致 —— 12 个插件的 `invokeAction`
  有 8~24 处 `return { page: ... }` 却一次 `replacePage` 都没写，点小标题/切 tab 会层层压栈；
  `platform-sd` / `platform-tx` / `platform-podcast-rss` 的 `page.id` 还拼了 `Date.now()`。
- **改动**：给 21 个有 `{page}` 返回的插件末尾追加**逐字节相同的通用 `NAV-FLAT` wrapper（1329 B）**，
  业务代码零改动：
  1. `invokeAction` 返回 `{page}` 时统一补 `replacePage: true`（不覆盖显式值），宿主不再累积页面栈；
  2. 稳定 `page.id` / `currentPath`（去掉尾部 10~13 位 `Date.now` 时间戳），使同一页面刷新/换页/重进时
     宿主按 id 复用当前页 —— 与酷我 `kw_pl_<id>_p<page>` 的稳定 id 模型一致；
  3. `getLibraryPage` 返回页同样做 id 稳定化。
  - 各插件自带的页内返回条（5.10 / 5.14 / 5.89）与内部 `navigationStack` / `podGoBack` 不受影响，仍可逐级返回。
  - **跳过 3 个无 `{page}` 返回的插件**：`creative-ambient-bridge`、`creative-nature`、`global-radio`；
    `platform-podcast-rss` 沿用 5.93 的专用版（另含 KV 同步镜像 + 首页持久快照）。
- **版本**：21 个插件的 patch 版本号 +1，全部 `.slp` 按 `src/` 重打，`repo.json` 的 version / sha256 / updatedAt 同步。
- **验证**：
  - `node --check` 全库 25 个插件 PASS。
  - 新增 `test-nav-generic.js`：21 个插件**各 7/7 PASS**（`replacePage` 补写、时间戳去除、显式 `replacePage:false`
    不被覆盖、toast 不受影响、`getLibraryPage` id 稳定）。
  - 新增 `test-load-all.js`：全库 25 个插件在 stub host 下加载无异常、`sollinPlugin` 导出齐全、
    `__navFlat` 挂载符合预期，**PASS（0 问题）**。
  - 回归：`test-pager-generic.js` 8 个插件各 11/11、`test-pod-nav.js` 23/23（async-kv / sync-kv）、
    `test-xm-channel.js` 10/10、`test-xm-back.js` 12/12 全 PASS。
  - 本地 CI 等价校验 + schema 闸门 **PASS（25 条目，0 问题）**。
