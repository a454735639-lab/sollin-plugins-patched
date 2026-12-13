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

### 3. 合并两个 B 站插件 → 官方 ID v4.0.0
- `platform_bili` 官方 1.1.0 与社区修订版 `bili33333` 3.0.89 合并为单一插件
- 代码 = 3.0.89 超集（收藏夹/订阅/排行榜/分类/独立评论页），身份回归官方 ID `sollin.plugin.platform_bili`，版本 4.0.0
- `bili33333` 条目与文件已移除；设备操作：装 4.0.0 后卸载旧的两个 B 站插件即可
- 设置与 Cookie 沿用（新旧共用同一套 KV 键，无需重新登录）
其余 14 个插件与上游逐字节一致，sha256 未变。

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
