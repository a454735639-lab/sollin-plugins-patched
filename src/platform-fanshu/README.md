# 帆书（樊登读书）· Sollin 插件（骨架版 0.3.1）

> 本插件为非官方客户端骨架，仅用于播放**你自己账号有权收听**的内容。所有试听 / 完整 / 需购买权益都由帆书服务端判定，插件不伪造、不绕过、不破解付费墙。接口与加密参数随时可能随官方升级变化，仅供个人学习自用。

## 已实现

- 免费标识：书目列表 / 首页新书 / 热门 TOP10 / 课程列表会并发补查详情接口（只读 `bookRights.free` / 课程 `sellPrice == 0`，内存缓存 10 分钟）并在卡片上打「免费」徽标——注意列表接口本身不返回免费字段，免费书约 8%，且多为较早的书，按「最新」排序第一页可能看不到，可翻页或换分类找
- 首页（官方 App 风格）：顶部频道 tab（推荐 / 樊登讲书 / 非凡精读馆 / 李蕾讲经典 / 课程，点击切换首页频道且返回可保留频道）、「今日推荐」hero 大卡（热榜第 1 名）、未登录登录卡、快捷入口三列卡片（三频道 / 课程 / 新书上架 / 热门收听）、「新书上架」三列网格、「分类找书」chips、「热门收听 TOP 10」带序号榜单、「查看全部」入口
- 书目列表：按分类（全部 / 心安之地 / 自我进阶 …）+ 排序（最新 / 最热）+ 翻页
- 书籍详情：封面、主讲、评分、播放量、时长、权益标签（免费 / 试听 / 完整版）与权益说明、简介、作者
- 课程：课程列表、课程详情、节目列表（逐节标注 免费 / 试听 / 已购 / 需购买）与翻页
- 播放：`resolveStream` 返回音频直连地址（MP3），**不返回自定义 headers**，避免触发宿主本地回环代理
- 登录：支持三种方式——①手机号 + 短信验证码（默认，表单内「发送验证码」）；②手机号 + 密码（本机 MD5 后提交）；③粘贴网页版 `localStorage.__TOKEN`（备用）。登录得到的 Token 用 `host.storage.secretSet` 保存；可刷新权益 / 退出登录
- 返回条：每个子页顶部带「← 返回…」，页头同时保留返回动作

## 暂未实现

- 全局搜索框：官网网页未公开搜索接口，当前版本未接入；可先按分类浏览
- 官方 App 运营 Banner / 签到 / 读书会 / 训练营等：需 App 私有接口与签名，当前未接入（首页用「今日推荐」hero 替代 Banner 位）
- 收藏 / 书架 / 收听历史 / 继续播放

## 接口结构（2026-12-15 实测）

网关 `https://gateway-api.dushu365.com`，所有请求为 `POST`：

- 请求体：`AES-256-ECB / PKCS7` 加密 `JSON.stringify(body)` 后再 Base64（32 字节密钥在 `main.js` 的 `AES_KEY_STR`）
- 请求头：`reqEntryption: AES`、`X-Dushu-App-Plt: 3`、`X-Dushu-App-Ver: 1.0.0`、`Content-Type: application/json;charset=UTF-8`
- 响应体：Base64 文本，解密后为 `{ status, msg, systemMsg, data }`；`status === "0000"` 为成功（Token 无效为 `0017`）
- 登录态：请求体里带 `token` 字段（网页版存于 `localStorage.__TOKEN`）

| 用途 | 路径 | 请求字段（加密 JSON） | 返回要点 |
|---|---|---|---|
| 分类 | `/fs-webtool/web/index/v100/classify` | `{}` | `data: [{businessType, businessName, cates:[{id,name,cateIds}], years}]`；`businessType` 1 樊登讲书 / 2 非凡精读馆 / 3 李蕾讲经典 / 4 课程 |
| 热门榜 | `/fs-webtool/web/index/v100/hotRank` | `{}` | `data: [{businessType, businessName, books:[…]}]` |
| 新书 | `/fs-webtool/web/book/v100/newBooks` | `{businessType, pageNo, pageSize}` | `data: [book]` |
| 书目列表 | `/fs-webtool/web/book/v100/listClassifyBook` | `{businessType, classifyIds:[分类编号], publishYear, sortType:1最新|2最热, pageNo, pageSize}` | `data: [book]`；**`classifyIds` 要传 `cates[].cateIds[0]`，不是 `cates[].id`** |
| 书籍详情 / 取流 | `/fs-webtool/web/book/v101/content` | `{bookId, token}` | `data.bookInfo`、`data.bookRights:{free,rightType,trial}`、`data.audioInfo:{duration,mediaUrl,trialDuration,trialCompletedButtonText}`、`authors/acquire/extract` |
| 用户信息 | `/fs-member/user/profile/v100/detail` | `{token, includeBusinessTypes:[1,2,3]}` | `data:{uid, username, avatarUrl, is_vip, expire_time, mobile, encryptedUid}` |
| 发送验证码 | `/fs-oneid/verifyCode/api/sendSms` | `{mobile, areaCode:'+86', deviceId}` | `status 0000` 成功；`deviceId` 取自网页 `localStorage._uid_`（随机 36 进制串） |
| 登录 | `/fs-member/user/auth/v100/login` | 验证码：`{areaCode:'+86', mobile, verificationCode, authType:4, verificationCodeSource:'login', promotionInfo:{trackingSourceId:43136}}`；密码：`{areaCode:'+86', mobile, authToken:MD5(密码), authType:5, promotionInfo}` | 请求头 `X-DUSHU-APP-PLT: 14`；`data.token` 即后续请求用的 Token |
| 课程列表 | `/fs-webtool/web/course/v100/courseList` | `{sortType, platform:3, businessZone:2, classifyIds, page:{pageNo,pageSize}}` | `data: [course]` |
| 课程详情 | `/fs-webtool/web/course/v100/content` | `{courseId, token}` | `data:{title, author, imageText, introduct…}` |
| 课程节目 | `/fs-webtool/web/course/v100/programList` | `{courseId, page:{pageNo,pageSize}, token}` | `data:[{id, title, duration, seq, fragmentId, free, trial, isLimitedTimeFree, unlock, audioUrl}]` |
| 节目详情 / 取流 | `/fs-webtool/web/course/v100/programDetail` | `{albumId, programId, fragmentId, token}` | `data.audioInfo.mediaUrl`、`data.mediaUrls`、`free / trial / isBuyed / unlock` |

### 权益字段实测结论

- 未登录或非权益账号请求 paid 书籍的 `content`：`bookRights = {free:false, rightType:0, trial:true}`，`audioInfo.mediaUrl` 指向**服务端试听音频**（如 248 秒片段），`trialCompletedButtonText = "开通VIP"`；完整时长仍在 `audioInfo.duration`
- 无效 Token：`content` 会静默按未登录处理（返回试听）；`profile` 返回 `status 0017 / token 无效`
- 课程节目列表里每项带 `free / trial / unlock / isLimitedTimeFree`，节目详情带 `isBuyed`

## 登录方法

**方式一：手机号 + 短信验证码（推荐）**
1. 首页或「我的」点「登录 / 验证码登录」
2. 填 11 位手机号 → 点「发送验证码」
3. 填收到的 6 位验证码 → 点「验证码登录」

**方式二：手机号 + 密码**
1. 「我的」→「密码登录」
2. 填手机号与帆书账号密码（本机 MD5 后提交，不保存密码）

**方式三：粘贴网页 Token（备用）**
1. 浏览器打开 `https://www.dushu365.com` 并登录
2. F12 → Application（应用）→ Local Storage → `https://www.dushu365.com`
3. 复制 `__TOKEN` 的值
4. 「我的」→「Token 登录」→ 粘贴后验证

## 已知限制

- 网页接口无全局搜索，暂未提供 `search`
- 网页接口无收藏/书架/已购列表字段，相关数据后续再补
- 课程节目「试听」按 `programList/programDetail` 的 `trial` 字段标注，实际可播时长以服务端音频为准
- 接口加密与字段结构来自网页版前端，官方升级后可能需要更新 `AES_KEY_STR` 或字段映射

## 变更记录

### 0.3.1（2026-12-15）
- **免费标识**：书目列表（20 条/页）、首页新书 / 热门 TOP10 / 今日推荐、课程列表（20 条/页）并发补查详情，免费项加「免费」徽标；结果按 id 内存缓存 10 分钟；补查失败静默不打标、不影响列表
- **纯 JS AES 提速**：查表法重写 AES-256-ECB 加解密（去逐字节 gfMul 循环），6KB 解密 276ms → 2ms，首页 20 条补查从 ~8.7s 降到 ~0.8s；500 组随机样本与 Node crypto 完全一致
- 实测：首页 1.1s；分类列表 0.3–0.8s；心安之地 / 自我进阶 / 亲子家庭 / 人文历史 / 财富思维 / 健康生活 / 作者光临 等分类均能标出免费书（如《人生只有一件事》《在世界上找到你的位置》《佐贺的超级阿嬷》《纳瓦尔宝典》《波伏瓦传》）；课程标出《傅佩荣·道德经心法》《陶勇·儿童近视防控课》《帆书十二周年演讲》《樊登领导力30讲》等免费课
- 原回归脚本全部通过

### 0.3.0（2026-12-15）
- 首页改版为官方 App 风格结构：频道 tab（切换首页频道，from 带 channel 使列表 / 详情返回仍留在原频道）+ 今日推荐 hero_banner + 快捷入口 dial_grid + 新书三列网格 + 分类 chips + 带序号的 ranked_list TOP10 + 查看全部
- 新增 `switchHomeChannel` 动作与 `getLibraryPage('/channel/N')` 支持；`buildPage` 的 root 分支会透传 channel
- 无搜索 / Banner / 签到接口不做假入口；原「快捷入口」chips 升级为三列卡片金刚区
- 验证：`node --check`；真实接口跑通首页推荐、频道 2（非凡精读馆）、频道 0 切回、列表返回保留频道、课程列表

### 0.2.0（2026-12-15）
- 新增手机号 + 短信验证码登录（发送验证码 / 6 位验证码登录）、手机号 + 密码登录（MD5 authToken），Token 粘贴保留为备用；「我的」页提供三个登录入口
- 新增纯 JS MD5（用于密码登录 authToken）与设备 ID 生成（`fs_device_id`）

### 0.1.0（2026-12-15）
- 首个骨架版：Token 登录、首页、书目列表（分类/排序/翻页）、书籍详情与权益标注、课程列表/详情/节目列表、MP3 直连取流（不返回 headers）、返回条、资源缓存
