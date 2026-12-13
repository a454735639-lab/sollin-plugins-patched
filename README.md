# Sollin Plugin Registry（HTTPS 修复镜像）

原仓库：`https://114514.goood.de5.net/repo.json`（18 个插件，sha256 已全部核对一致）
本镜像：在上游基础上打补丁后重新打包，仓库索引与上游字段结构完全兼容。

## 补丁内容（仅改网络协议，不改任何业务逻辑）

| 插件 | 版本变化 | 改动 |
|---|---|---|
| platform_wy（网易云） | 1.6.0 → 1.6.1 | `http://interface.music.163.com/eapi/batch` ×2 → `https://`（该端点携带账号 Cookie，明文风险最高） |
| platform_tx（QQ 音乐） | 1.6.0 → 1.6.1 | `http://c.y.qq.com` 搜索、`http://y.qq.com` Referer → `https://` |
| platform_kw（酷我） | 1.4.0 → 1.4.1 | 19 处 `http://*.kuwo.cn`（wapi/search/qukudata/hotword 等）→ `https://` |
| platform_mg（咪咕） | 1.4.0 → 1.4.1 | `http://jadeite.migu.cn:7090` 热词 → `https://jadeite.migu.cn`（443 端口） |

所有替换的 HTTPS 端点均已实测可用（curl 逐一验证 200/302/403 均为正常服务响应，TLS 证书有效）。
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
