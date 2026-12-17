# 哔哩哔哩音乐 · Sollin V3 插件

把 B 站音乐区搬进 Sollin：浏览排行榜、最新投稿和关键词搜索，点开直接听；歌曲 ID 统一为 `bili:BVxxxx`，可以内置解析，也可以交给外部音源。

## 安装

1. 打开 Sollin V3 →「插件中心」→「导入 .slp」。
2. 选择 `bili-music.slp`，确认权限（网络、本地存储、密钥链、音频流代理、首页挂载）。
3. 安装完成后，首页出现「哔哩哔哩音乐」，曲库出现「B站音乐」标签页。

## 功能

- 首页：音乐区排行榜 TOP12、最新投稿横滑卡片。
- 曲库页：排行榜（约 100 首）、最新投稿（可翻页）、10 个分类关键词（华语 / 纯音乐 / 翻唱 / 钢琴 / 说唱 / 古风 / 摇滚 / 电子）。
- 搜索：接入客户端统一搜索，默认只搜音乐区，可切换全站。
- 播放：无需登录、无需外部音源，插件自己取 DASH 纯音频流（64K / 132K / 192K），登录大会员后可取 Hi-Res / 杜比；也可切换兼容模式走 MP4。
- 登录：曲库页右上角「登录」或账号面板可扫码登录 B 站，也支持粘贴 Cookie；登录后自动解锁更高码率。
- 外部音源：开启「只输出 ID」后，插件只产出 `bili:BVxxxx`，由 LX 音源或自定义解析插件负责取流。

## 登录方式

- 扫码：曲库页右上角「登录」→ 弹出二维码 → 用哔哩哔哩 App 扫一扫确认，Cookie 自动写入本机密钥链。
- Cookie：账号面板选「导入 Cookie」，粘贴完整 Cookie 或只填 `SESSDATA`，校验通过后保存。
- 退出：账号面板 → 退出登录，会删除本地凭据。

## 设置项

| 设置 | 说明 |
|---|---|
| B 站 Cookie | 可选，填 `SESSDATA=...` 或完整 Cookie，加密存储。用于高音质、会员内容和更稳的搜索 |
| 搜索排序 | 综合排序 / 最多播放 / 最新发布 |
| 只搜索音乐区 | 默认开启，搜索限定 `tids=3` |
| 只输出 ID，交给外部音源 | 关闭内置解析，仅输出 BV 号 |
| 兼容模式（MP4 音轨） | DASH 纯音频播不了时打开，改用 HTML5 MP4 流 |

## ID 约定

- 曲目 ID：`bili:BV1xxxxxxxxx`
- `pluginExtra`：`{ bvid, aid, cid, page, upMid }`
- 外部音源接 `bili` 源时，把 `songId` 当作 BV 号即可；缺 `cid` 时调 `https://api.bilibili.com/x/web-interface/wbi/view?bvid=...` 获取。

## 解析说明

内置解析走 B 站 Web 端取流接口：

- Wbi 签名：`/x/web-interface/nav` 取 `img_key` / `sub_key`，按 64 位映射表重排取前 32 位得到 `mixin_key`，参数排序编码后拼 `wts`，MD5 得到 `w_rid`。
- 取流：`/x/player/wbi/playurl?bvid=&cid=&fnval=16`，取 `dash.audio` / `dash.flac.audio` / `dash.dolby.audio`，按音质优先级挑选。
- 播放头：`Referer: https://www.bilibili.com`，UA 使用桌面 Chrome。
- 风控：匿名搜索需要 `buvid3/buvid4`，插件会自动从 `/x/frontend/finger/spi` 获取并缓存；触发 `v_voucher` 时会刷新指纹重试一次。

接口细节参考 GitHub 上的 `SocialSisterYi/bilibili-API-collect`。

## 已知限制

- 未登录时最高只有 192K（已验证可匿名直解并支持 Range 拖动），Hi-Res / 杜比需要大会员 Cookie。
- 部分版权或充电专属视频取流会失败，插件会返回空，交由宿主换源或提示。
- B 站接口有频率风控，短时间大量搜索可能被限流，稍等或填入 Cookie 即可恢复。
- DASH 音频是 fMP4 分片，极少数播放内核不识别时请开启「兼容模式」。
