# 象棋X · 云服务管理后台 后端接口对接文档

> 本文档面向后端研发同事，定义管理后台前端（`/v1/admin/*` 与核销联调端点 `/v1/redeem`）与后端网关之间的完整 HTTP 契约、鉴权规范、错误格式、核心业务不变量及联调检查清单。  
> 所有接口结构均严格对齐前端 `src/services/adminApi.ts` 与 `src/types/admin.ts`。

---

## 1. 全局约定

### 1.1 基础路径与反向代理
- **同源部署**：管理后台前端固定请求同源相对路径 `/v1/admin/*` 与 `/v1/redeem`（生产环境由 Nginx / 网关反代至后端服务，免去额外跨域配置）。
- **若前后端分离反代或开发环境代理**：
  - `Access-Control-Allow-Origin`: 仅允许可信管理后台域名（禁止在生产环境配合凭据使用 `*`）。
  - `Access-Control-Allow-Methods`: `GET, POST, PATCH, DELETE, OPTIONS`
  - `Access-Control-Allow-Headers`: `Content-Type, Authorization`

### 1.2 请求与响应格式
- 请求头固定携带 `Content-Type: application/json`。
- **认证请求头**：除 `POST /v1/admin/login` 外，所有 `/v1/admin/*` 接口均携带：
  ```http
  Authorization: Bearer <sessionToken>
  ```
- **空响应**：无返回体的写操作（`PATCH` / `POST` / `DELETE` / `logout`）推荐返回 `204 No Content`，前端同样兼容 `200 OK` JSON。
- **⚠️ 时间戳约定（强制）**：所有时间字段（`createdAt`、`planExpiresAt`、`startsAt`、`endsAt`、`lastSeenAt`、`expiresAt`、`redeemedAt`、`updatedAt`）**统一使用 Unix 毫秒级时间戳（`number`，Epoch milliseconds）**，不可传秒级时间戳或 ISO-8601 字符串（`null` 表示未设置或永不过期）。

### 1.3 错误响应规范（RFC 7807 / Problem Details）
前端按 `data.detail || data.title || '请求失败 (HTTP <status>)'` 提取错误提示。非 `2xx` 响应请返回 JSON：

```json
{
  "title": "Forbidden",
  "detail": "管理员密钥校验失败，请检查 XQS_ADMIN_TOKEN"
}
```

#### 会话失效处理（401 Unauthorized）
- 对 `/v1/admin/*`（除 `/v1/admin/login` 外）返回 `401` 时，前端会自动清空 `sessionStorage` 中的 `sessionToken`，退出控制台并返回登录页展示 `detail` 文案。
- 注意：测试核销接口 `POST /v1/redeem` 若返回 `401`（客户端 Token 无效），**不会**踢出当前管理员后台会话，仅在模拟器区块报错。

---

## 2. 认证与会话接口

### 2.1 管理员登录
- **端点**：`POST /v1/admin/login`
- **认证**：无需 Bearer Token
- **请求体**：
  ```json
  {
    "token": "your-high-entropy-XQS_ADMIN_TOKEN"
  }
  ```
- **安全要求**：
  1. 使用恒定时间比对（如 `crypto.timingSafeEqual`）校验环境变量 `XQS_ADMIN_TOKEN`，防止计时攻击。
  2. **Redis 防爆破锁定**：建议按来源 IP 计数，连续 5 次校验失败后冻结该 IP 30 分钟（返回 `429 Too Many Requests` 或 `403 Forbidden`，`detail` 写明锁定剩余时间），并写入安全审计日志 `admin.login_failed` / `admin.ip_locked`。
  3. 登录成功重置失败计数，签发短期高熵管理员会话 `sessionToken`（建议存入 Redis 并设置滑动/绝对过期 TTL），写入审计日志 `admin.login_success`。
- **成功响应 (`200 OK`)**：
  ```json
  {
    "sessionToken": "adm_sess_89f1c2e3a4b5...",
    "accessMode": "public"
  }
  ```
  - `accessMode`: `"public"`（公网纵深防护模式）或 `"loopback"`（仅本机/内网隧道访问模式）。

### 2.2 管理员登出
- **端点**：`POST /v1/admin/logout`
- **认证**：`Authorization: Bearer <sessionToken>`
- **行为**：销毁服务端/Redis 中的 `sessionToken`，写入审计日志 `admin.logout`。
- **成功响应**：`204 No Content`

---

## 3. 运行总览接口

### 3.1 获取全局运行总览
- **端点**：`GET /v1/admin/overview`
- **认证**：`Authorization: Bearer <sessionToken>`
- **成功响应 (`200 OK`)**：
  ```json
  {
    "accessMode": "public",
    "totalUsers": 1280,
    "activeUsers": 1274,
    "bannedUsers": 6,
    "activeMembers": 342,
    "activeSessions": 489,
    "sessionBreakdown": {
      "desktop": 210,
      "weapp": 195,
      "h5": 84
    },
    "totalSyncedGames": 4480,
    "totalSyncedRecords": 5187,
    "totalSyncStorageBytes": 24788992,
    "usedRedeemCodes": 9,
    "totalRedeemCodes": 15,
    "wxConfigured": true,
    "smtpConfigured": true,
    "features": {
      "syncEnabled": true,
      "weappLoginEnabled": true,
      "qrWeappLoginEnabled": true,
      "emailLoginEnabled": true,
      "redeemUiEnabled": true
    }
  }
  ```
- **字段说明**：
  - `sessionBreakdown` 为可选字段；传入时总览卡片会展示 `桌面 X · 小程序 Y · H5 Z`。
  - `usedRedeemCodes` 与 `totalRedeemCodes` 建议分别统计 **累计已核销次数总和 `SUM(used_count)`** 与 **总核销容量上限 `SUM(max_uses)`**，前端据此计算兑换码核销率（支持多用码）。
  - `totalSyncStorageBytes` 为所有未物理删除实体的 JSONB 存储占用字节总和。
  - `wxConfigured` / `smtpConfigured` 仅返回布尔值，**切勿下发任何密钥明文**。

---

## 4. 用户、会员权益与设备会话接口

### 4.1 检索用户列表
- **端点**：`GET /v1/admin/users`
- **Query 参数**（均可选）：
  - `q`: 关键词模糊搜索（匹配用户 `nickname`、`userId` 或关联身份 `identities.providerUid`，如微信 OpenID、邮箱）
  - `plan`: `"member"` | `"free"`
  - `status`: `"active"` | `"banned"`
- **成功响应 (`200 OK`)**：
  ```json
  {
    "users": [
      {
        "userId": "u-9f3a81e2c4b04a01",
        "nickname": "清风弈客",
        "identities": [
          { "provider": "weapp", "providerUid": "oWx9k5_qF81aBcDeFg01" },
          { "provider": "email", "providerUid": "qingfeng@xiangqix.cn" }
        ],
        "planCode": "member",
        "planExpiresAt": 1795276800000,
        "syncedGamesCount": 1420,
        "totalSyncBytes": 8142848,
        "activeDevicesCount": 2,
        "status": "active",
        "createdAt": 1759248000000,
        "syncSeq": 4821
      }
    ]
  }
  ```
- **说明**：`identities[].provider` 支持 `"weapp"` | `"email"` | `"apple"` 等。

### 4.2 获取用户完整档案（右侧抽屉详情）
- **端点**：`GET /v1/admin/users/:userId`
- **成功响应 (`200 OK`)**：
  ```json
  {
    "user": {
      "userId": "u-9f3a81e2c4b04a01",
      "nickname": "清风弈客",
      "identities": [
        { "provider": "weapp", "providerUid": "oWx9k5_qF81aBcDeFg01" }
      ],
      "planCode": "member",
      "planExpiresAt": 1795276800000,
      "syncedGamesCount": 1420,
      "totalSyncBytes": 8142848,
      "activeDevicesCount": 2,
      "status": "active",
      "createdAt": 1759248000000,
      "syncSeq": 4821
    },
    "entitlements": [
      {
        "id": "ent_01",
        "planCode": "member",
        "source": "redeem_code",
        "sourceRef": "earlybird-202611 (rc_2611_a01)",
        "startsAt": 1763712000000,
        "endsAt": 1795248000000,
        "active": true
      }
    ],
    "sessions": [
      {
        "sessionId": "sess_d1",
        "deviceName": "MacBook Pro · 象棋X 桌面端",
        "platform": "desktop",
        "appVersion": "2.4.1",
        "lastSeenAt": 1763736000000,
        "ip": "116.231.48.92"
      }
    ]
  }
  ```
- **说明**：
  - `entitlements[].source`: `"admin_grant"` | `"redeem_code"` | `"purchase"` 等。
  - `sessions[].platform`: `"desktop"` | `"weapp"` | `"h5"`。

### 4.3 封禁 / 解封账号
- **端点**：`PATCH /v1/admin/users/:userId`
- **请求体**：
  ```json
  {
    "status": "banned"
  }
  ```
  `status` 仅允许 `"active"` 或 `"banned"`。
- **业务联动要求**：
  - 改为 `"banned"` 时，**必须同步吊销该用户全部在线设备会话**（清空会话表 / 清理 Redis Token 白名单），并阻止其后续登录、云同步与兑换码核销。
  - 写入审计日志：`user.banned` 或 `user.unbanned`。
- **成功响应**：`204 No Content`

### 4.4 人工赠送 / 顺延会员权益
- **端点**：`POST /v1/admin/users/:userId/entitlements`
- **请求体**：
  ```json
  {
    "planCode": "member",
    "durationDays": 365,
    "note": "公众号征文活动获奖赠送"
  }
  ```
  - `durationDays` 范围：`1 ~ 36500` 整数。
  - `note` 为可选备注。
- **⚠️ 顺延叠加规则（与前端计算预览保持一致）**：
  - 若目标用户当前存在有效未过期会员（`currentPlanExpiresAt > now`）：
    - `startsAt = currentPlanExpiresAt`
    - `endsAt = currentPlanExpiresAt + durationDays * 86_400_000`
  - 若当前为免费用户或会员已过期：
    - `startsAt = now`
    - `endsAt = now + durationDays * 86_400_000`
  - 新增权益记录后，重新计算用户表冗余字段 `planCode = 'member'`、`planExpiresAt = MAX(active endsAt)`，并写入审计日志 `entitlement.granted`。
- **成功响应**：`204 No Content`（或 `201 Created`）

### 4.5 立即终止单条会员权益
- **端点**：`DELETE /v1/admin/users/:userId/entitlements/:entitlementId`
- **行为**：
  1. 将目标权益标记 `active = false`（并将 `endsAt` 截断至 `min(endsAt, now)`）。
  2. 重算用户当前有效权益：若无其他 `active = true && endsAt > now` 的权益记录，用户自动回退为 `planCode = "free"`。
  3. 写入审计日志 `entitlement.revoked`。
- **成功响应**：`204 No Content`

### 4.6 强制踢下线指定设备会话
- **端点**：`DELETE /v1/admin/users/:userId/sessions/:sessionId`
- **行为**：吊销对应设备会话 Refresh/Access Token，减少用户在线设备计数，写入审计日志 `session.kicked`。
- **成功响应**：`204 No Content`

---

## 5. 兑换码发行、台账与核销接口

### 5.1 批量生成会员兑换码
- **端点**：`POST /v1/admin/redeem-codes/generate`
- **请求体**：
  ```json
  {
    "batch": "earlybird-202611",
    "planCode": "member",
    "durationDays": 365,
    "count": 20,
    "maxUses": 1,
    "expiresInDays": 90
  }
  ```
  - `count`: `1 ~ 200`
  - `durationDays`: `1 ~ 36500`
  - `maxUses`: `1 ~ 10000`
  - `expiresInDays`: 可选；缺省或 `null` 表示永不过期。
- **安全性与生成规范**：
  1. 推荐格式 `XQX-XXXX-XXXX-XXXX`，字符集建议剔除易混淆字符 `0/O/1/I`（即 `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`）。
  2. **数据库仅存储规范化明文的 `SHA-256` Hex 哈希值，严禁落盘明文**；明文数组仅在本次创建响应中一次性下发给前端“一次性明文保险箱”。
  3. 写入审计日志 `redeem_codes.generated`。
- **成功响应 (`200 OK` / `201 Created`)**：
  ```json
  {
    "batch": "earlybird-202611",
    "codes": [
      "XQX-7K9P-M4R2-W8NT",
      "XQX-3H6V-Q9D5-Y2LA"
    ],
    "durationDays": 365,
    "maxUses": 1,
    "expiresAt": 1771516800000
  }
  ```

### 5.2 查询兑换码台账与核销明细
- **端点**：`GET /v1/admin/redeem-codes`
- **Query 参数**：
  - `batch`（可选）：按批次标识模糊或精确筛选
- **成功响应 (`200 OK`)**：
  ```json
  {
    "codes": [
      {
        "id": "rc_2611_a01",
        "batch": "earlybird-202611",
        "planCode": "member",
        "durationDays": 365,
        "usedCount": 1,
        "maxUses": 1,
        "expiresAt": 1771516800000,
        "createdAt": 1763564804000,
        "codeHash": "8f3c...可选"
      }
    ],
    "redemptions": [
      {
        "id": "red_01",
        "userId": "u-9f3a81e2c4b04a01",
        "nickname": "清风弈客",
        "batch": "earlybird-202611",
        "codeId": "rc_2611_a01",
        "redeemedAt": 1763622404000,
        "durationDays": 365
      }
    ]
  }
  ```

### 5.3 客户端兑换码核销端点（模拟器实时联调复用）
- **端点**：`POST /v1/redeem`
- **认证**：`Authorization: Bearer <clientUserAccessToken>`（客户端用户身份凭证）
- **请求体**：
  ```json
  {
    "code": "XQX-DEMO-2611-A002"
  }
  ```
- **校验闭环要求**：
  1. 格式归一化（去空格/连字符转大写并校验 `^XQX-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$`），无效返回 `400`。
  2. 校验用户是否被封禁（`status === 'banned'` 返回 `403`，记录审计 `redeem.failed_banned`）。
  3. 计算 `SHA-256(normalizedCode)` 查库（未命中返回 `404`；已过有效期返回 `410`；`usedCount >= maxUses` 返回 `409`）。
  4. **事务原子更新**：行锁扣减/递增 `usedCount`（条件 `used_count < max_uses`），按第 `4.4` 节顺延规则写入权益并更新用户会员过期时间，插入核销明细并记录审计 `redeem.succeeded`。
- **成功响应 (`200 OK`)**：
  ```json
  {
    "userId": "u-38e10a77f2013c03",
    "nickname": "楚河书生",
    "batch": "earlybird-202611",
    "codeId": "rc_2611_a02",
    "durationDays": 365,
    "previousExpiresAt": null,
    "planExpiresAt": 1795273604000
  }
  ```
  > 兼容说明：前端兼容读取 `planExpiresAt` 或 `newExpiresAt`。

---

## 6. 云端同步数据接口

### 6.1 实体类型枚举 (`entityType`)
- `"game"`：棋谱
- `"folder"`：专题夹
- `"bookmark"`：收藏
- `"mistake_card"`：错题卡
- `"pref"`：客户端偏好设置
- `"kv"`：学习进度与统计键值

### 6.2 检索同步实体列表（不含大体积 Payload）
- **端点**：`GET /v1/admin/sync-records`
- **Query 参数**（均可选）：
  - `userId`: 按用户 UUID 或昵称筛选
  - `entityType`: 上述枚举之一
  - `includeDeleted`: `"true"` 时包含已软删除的墓碑记录；缺省或 `"false"` 仅返回未删除记录
- **成功响应 (`200 OK`)**：
  ```json
  {
    "records": [
      {
        "userId": "u-9f3a81e2c4b04a01",
        "nickname": "清风弈客",
        "entityType": "game",
        "entityId": "game_20261120_a8f92c",
        "titlePreview": "中炮过河车对屏风马平炮兑车 · 个人拆解谱",
        "fingerprint": "sha256:9c8e21a4f7d0b312",
        "serverVersion": 4821,
        "payloadBytes": 4301,
        "deviceId": "mac-m3pro-01a8",
        "updatedAt": 1763707304000,
        "deleted": false
      }
    ]
  }
  ```

### 6.3 读取单条同步实体详情（含完整 JSONB Payload）
- **端点**：`GET /v1/admin/sync-records/:userId/:entityType/:entityId`
- **说明**：路径参数会经 `encodeURIComponent` 编码。
- **成功响应 (`200 OK`)**：在列表摘要字段基础上增加完整 `payload` 对象：
  ```json
  {
    "userId": "u-9f3a81e2c4b04a01",
    "nickname": "清风弈客",
    "entityType": "game",
    "entityId": "game_20261120_a8f92c",
    "titlePreview": "中炮过河车对屏风马平炮兑车 · 个人拆解谱",
    "fingerprint": "sha256:9c8e21a4f7d0b312",
    "serverVersion": 4821,
    "payloadBytes": 4301,
    "deviceId": "mac-m3pro-01a8",
    "updatedAt": 1763707304000,
    "deleted": false,
    "payload": {
      "event": "2026 秋季个人专题拆解",
      "red": "清风弈客",
      "black": "特大复盘引擎 v3",
      "result": "1-0",
      "fen": "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1",
      "moves": ["h2e2", "h9g7", "b0c2", "i9h9", "a0b0", "b9c7"],
      "pgn": "[Game \"Chinese Chess\"]\n[FEN \"rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1\"]\n1. 炮二平五 马８进７ ..."
    }
  }
  ```
  > 前端象棋微型打谱盘会优先解析 `payload.pgn` 或 `payload.fen` + `payload.moves`（UCCI 着法数组），若检测到畸形 FEN 会在前端隔离报错而不会崩溃页面。

### 6.4 软删除 / 物理删除同步实体
- **端点**：`DELETE /v1/admin/sync-records/:userId/:entityType/:entityId?hard=false`
- **Query 参数**：
  - `hard=false`（软删除 / Tombstone）：
    - 设置 `deleted = true`，`serverVersion += 1`（并推进用户 `syncSeq`），裁剪 `payload` 为极简墓碑 `{ "deleted": true }`；客户端下次增量同步时将依据墓碑移除本地数据。
    - 写入审计日志 `sync.soft_deleted`。
  - `hard=true`（物理彻底删除）：
    - 从数据库直接物理 `DELETE`，**不生成墓碑**（高危清理场景，前端会要求输入实体 ID 末 6 位二次解锁）。
    - 写入审计日志 `sync.hard_deleted`。
- **指标同步**：两种删除方式均需扣减用户维度有效的 `syncedGamesCount`（若为 `game` 且原未删除）并更新 `totalSyncBytes`，确保概览统计与用户列表数据一致。
- **成功响应**：`204 No Content`

---

## 7. 安全审计日志接口

### 7.1 获取审计日志列表
- **端点**：`GET /v1/admin/audit-logs?limit=120`
- **Query 参数**：
  - `limit`: 默认 `80`，安全审计页传 `120`，运行总览传 `20`。
- **排序**：按 `createdAt`（或 `id`）倒序排列（最新事件在最前）。
- **成功响应 (`200 OK`)**：
  ```json
  {
    "logs": [
      {
        "id": 1048,
        "createdAt": 1763707724000,
        "actor": "anonymous",
        "action": "admin.ip_locked",
        "userId": null,
        "ip": "185.220.101.47",
        "detail": {
          "freezeMinutes": 30,
          "reason": "5 consecutive failed token verifications"
        }
      }
    ]
  }
  ```

### 7.2 审计 `action` 命名规范（前端风险分级与分类筛选依据）
前端基于 `action` 字符串自动进行**风险等级着色**与**分类 Tab 筛选**，后端写入审计表时请遵循以下命名规范：

| 类别 (`classifyAuditCategory`) | 风险分级 (`classifyAuditRisk`) | 推荐 `action` 命名 |
| :--- | :--- | :--- |
| 登录鉴权 (`auth`) | 正常 | `admin.login_success`、`admin.logout` |
| 登录鉴权 (`auth`) | **异常拦截 (红色)** | `admin.login_failed`、`admin.ip_locked` |
| 账号风控 (`risk`) | **高危变更 (琥珀)** | `user.banned`、`session.kicked`、`user.logout_all` |
| 账号风控 (`risk`) | 正常 | `user.unbanned` |
| 会员权益 (`entitlement`) | 正常 | `entitlement.granted` |
| 会员权益 (`entitlement`) | **高危变更 (琥珀)** | `entitlement.revoked` |
| 兑换码 (`redeem`) | 正常 | `redeem_codes.generated`、`redeem.succeeded` |
| 兑换码 (`redeem`) | **异常拦截 (红色)** | `redeem.failed_banned`、`redeem.failed_invalid`、`redeem.denied` |
| 云数据 (`sync`) | 正常 | `sync.soft_deleted` |
| 云数据 (`sync`) | **高危变更 (琥珀)** | `sync.hard_deleted` |
| 内容发布 (`content`) | 正常 | `content.pack_created`、`content.pack_status_updated`、`content.pack_games_imported`、`content.puzzle_pool_imported`、`content.puzzle_pool_toggled`、`content.daily_puzzle_upserted` |
| 内容发布 (`content`) | **高危变更 (琥珀)** | `content.pack_deleted`、`content.pack_game_deleted`、`content.puzzle_pool_deleted`、`content.daily_puzzle_deleted` |

> 分级匹配关键字参考：`failed` / `locked` / `brute` / `denied` / `invalid` $\rightarrow$ **异常拦截**；`ban` / `revoke` / `hard_delete` / `kick` / `logout_all` / `deleted` $\rightarrow$ **高危变更**。

---

## 8. 内容与谱包发布接口（零运维题库池轮播 + 节日插播 + 官方精选谱包）

此外，`GET /v1/admin/overview` 返回体新增 3 个可选统计计数字段供总览第 7 张指标卡展示：
- `publishedPacks`: 已发布精选谱包数 (`status === 'published'`)
- `enabledPoolPuzzles`: 云端自动轮播题库池启用中题目数 (`enabled === true`)
- `publishedDailyPuzzles`: 已发布节假日/活动指定日期覆盖特辑数 (`status === 'published'`)

### 8.1 客户端「每日一局」两级命中接口（核心零运维排期方案）
- **端点**：`GET /v1/content/daily-puzzle?date=YYYY-MM-DD`
- **Query 参数**：`date`（可选，格式 `YYYY-MM-DD`；未传时默认按服务端 `UTC+8` 当日日期计算）。
- **两级命中优先级逻辑**：
  1. **第一优先级（节假日 / 大赛指定日期插播 `hitSource: "override"`）**：
     - 查询 `daily_puzzles` 表是否存在 `puzzle_date = :date AND status = 'published'` 的记录。
     - 若命中，直接返回该指定日期特辑（春节、国庆、大师赛决赛日才填，平时无需维护）。
  2. **第二优先级（默认无日期题库池确定性轮播 `hitSource: "pool_rotation"`）**：
     - 查询 `daily_puzzle_pool` 表中所有 `enabled = true` 的无日期题目。
     - 使用确定性种子（如 `xqx-daily-pool-seed-2026`）配合题目 `fingerprint` 哈希做固定顺序洗牌（确保同一池子在所有节点排序一致）。
     - 计算 `dayIndex = floor((UTC(date) - UTC('2025-01-01')) / 86400000)`，取 `slotIndex = dayIndex % enabledPool.length`。
     - 返回 `shuffledPool[slotIndex]`。全网所有客户端在同一天拿到完全同一道题，日常运营成本为 0。
  3. **客户端断网/空池兜底（`hitSource: "client_fallback"`）**：
     - 当客户端离线或云端题库池为空时，无缝回退到客户端内置的 `dailyPuzzles.ts`。
- **成功响应 (`200 OK`)**：
  ```json
  {
    "date": "2026-11-21",
    "hitSource": "pool_rotation",
    "algorithmSeed": "xqx-daily-pool-seed-2026",
    "dayIndex": 689,
    "poolSlotIndex": 3,
    "enabledPoolSize": 180,
    "puzzle": {
      "id": "pool_2026_004",
      "title": "古谱残局 · 重炮一线连杀",
      "category": "ancient",
      "difficulty": "进阶",
      "stars": 3,
      "fen": "4k4/4a4/9/9/9/9/4C4/9/2C6/4K4 w - - 0 1",
      "sideToMove": "red",
      "solutionIccs": ["c1e1"],
      "hint": "后炮平中借前炮作炮架，双炮重叠成杀。",
      "sourceLabel": "橘中秘 · 残局谱"
    }
  }
  ```

### 8.2 自动轮播题库池管理接口（无日期批量导入）
- **获取题库池列表**：`GET /v1/admin/content/puzzle-pool`
  - 返回：`{ "puzzles": PuzzlePoolItem[], "enabledCount": 7, "totalCount": 8 }`
- **批量导入无日期题目（自动按 `FEN + solutionIccs` 指纹去重）**：`POST /v1/admin/content/puzzle-pool/import`
  - 请求体：`{ "puzzles": [{ "title": "...", "category": "tactics", "difficulty": "进阶", "stars": 3, "fen": "...", "sideToMove": "red", "solutionIccs": ["c6c9"], "hint": "...", "sourceLabel": "..." }] }`
  - 返回：`{ "importedCount": 3, "skippedDuplicateCount": 0, "invalidCount": 0, "enabledPoolCount": 10, "totalPoolCount": 11 }`
- **启用 / 暂停单题参与轮播**：`PATCH /v1/admin/content/puzzle-pool/:id`
  - 请求体：`{ "enabled": false }`
- **从题库池永久移除单题**：`DELETE /v1/admin/content/puzzle-pool/:id` (`204 No Content`)

### 8.3 节假日 / 专题活动指定日期覆盖接口
- **获取指定日期特辑列表**：`GET /v1/admin/content/daily-puzzles`
  - 返回：`{ "puzzles": DailyPuzzleOverride[] }`（按 `puzzleDate` 倒序）
- **新增或按日期覆盖特辑 (Upsert by `puzzleDate`)**：`POST /v1/admin/content/daily-puzzles`
  - 请求体：`{ "puzzleDate": "2026-10-01", "title": "国庆特辑 · 七星聚会", "category": "ancient", "difficulty": "宗师", "stars": 5, "fen": "...", "sideToMove": "red", "solutionIccs": ["c6c9"], "hint": "...", "sourceLabel": "...", "status": "published" }`
- **删除指定日期特辑（删除后当日自动恢复题库池轮播）**：`DELETE /v1/admin/content/daily-puzzles/:id` (`204 No Content`)

### 8.4 官方精选谱包与批量 PGN 棋谱管理接口
- **获取谱包列表**：`GET /v1/admin/content/packs` $\rightarrow$ `{ "packs": ContentPack[] }`
- **创建新谱包（初始 `status: "draft"`, `version: 1`）**：`POST /v1/admin/content/packs`
  - 请求体：`{ "slug": "classic-juzhongmi", "title": "橘中秘精编", "subtitle": "...", "description": "...", "category": "classic", "tier": "free", "tags": ["橘中秘"] }`
- **发布上线 / 下架归档谱包**：`PATCH /v1/admin/content/packs/:packId`
  - 请求体：`{ "status": "published" | "archived" | "draft" }`（切换为 `published` 时 `version += 1` 并更新 `publishedAt`）
- **删除谱包及其关联棋谱**：`DELETE /v1/admin/content/packs/:packId` (`204 No Content`)
- **获取谱包内棋谱列表**：`GET /v1/admin/content/packs/:packId/games` $\rightarrow$ `{ "games": ContentPackGame[] }`
- **批量导入多局 PGN 文本（自动拆分多局并按指纹去重）**：`POST /v1/admin/content/packs/:packId/games`
  - 请求体：`{ "pgnText": "[Event \"...\"]\n...", "defaultTags": [] }`
  - 返回：`{ "importedCount": 2, "skippedDuplicateCount": 0, "totalGamesCount": 4 }`（如有新增对局，自动递增谱包 `version` 并同步 `gamesCount`）
- **移除谱包内单局棋谱**：`DELETE /v1/admin/content/packs/:packId/games/:gameId` (`204 No Content`)

---

## 9. 联调验收清单（Checklist）

1. **时间戳单位**：确认所有时间戳字段均为 13 位毫秒级整数（如 `1763707724000`），而非 10 位秒数。
2. **错误消息结构**：所有 `4xx/5xx` 返回 JSON `{ "title": "...", "detail": "面向运维的清晰中文错误说明" }`。
3. **封禁级联**：调用 `PATCH /v1/admin/users/:userId` (`status: "banned"`) 后，再次 `GET /v1/admin/users/:userId` 时 `sessions` 数组应为空且 `activeDevicesCount === 0`。
4. **兑换码哈希保护**：`GET /v1/admin/redeem-codes` 返回体中绝不能包含明文兑换码；明文仅出现在 `POST /v1/admin/redeem-codes/generate` 当次返回中。
5. **权益顺延叠加**：对已是会员的账号再次赠送会员或核销兑换码，`startsAt` 应无缝衔接原 `planExpiresAt`，不覆盖丢弃剩余天数。
6. **硬删除与软删除**：`hard=false` 需在 `includeDeleted=true` 时仍可见且 `deleted === true`；`hard=true` 后彻底从库中消失。
7. **每日一局两级命中**：当指定日期无 `published` 特辑（或特辑已被删除/设为 `draft`）时，`GET /v1/content/daily-puzzle?date=YYYY-MM-DD` 必须稳定返回云端 `enabled` 题库池中的确定性轮播题，且相同日期多次请求结果完全一致。

