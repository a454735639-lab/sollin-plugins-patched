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
