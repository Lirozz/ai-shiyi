# 设计文档：数据库 Schema（账号 / 历史 / 订阅）

- 日期：2026-06-13
- 状态：已确认
- 上游文档：[V1 SPEC](./2026-06-12-v1-spec.md)、[核心闭环设计](./2026-06-12-tryon-core-loop-design.md)
- 覆盖里程碑：2（账号体系 + 历史记录）、3（订阅制 + 免费额度漏斗）

## 1. 背景

里程碑 1 核心试穿闭环已完成：单体 Next.js，服务端**刻意不持久化图片**（内存处理），生成走可插拔 `TryOnProvider`（已接入豆包 Seedream，结果 URL 24h 过期）。

本设计为里程碑 2/3 引入数据库，支撑：登录账号、试穿历史（保存人物图/服装图/结果图、可删除单条）、订阅付费与免费额度漏斗。

## 2. 关键决策（已确认）

| 决策 | 结论 | 原因 |
|------|------|------|
| DB 引擎 | **PostgreSQL** | 面向海外 + 订阅，生产级首选；uuid/jsonb/timestamptz/enum 原生支持；可用 serverless PG（Neon/Supabase）配 Next.js |
| 图片存储 | **对象存储 + DB 存 storage_key** | 豆包结果 URL 24h 过期，必须服务端下载转存；DB 轻、成本低、易上 CDN |
| 鉴权 | **邮箱+密码 加 OAuth** | 海外用户习惯 Google 登录；schema 预留 `password_hash` 与 `oauth_accounts` |
| 订阅/额度 | **Stripe 订阅 + 额度实时统计** | 海外收款首选 Stripe；额度从 `try_on_jobs` 实时统计，不单独记数 |
| 游客额度追踪 | httpOnly cookie 中的匿名设备 id（`anonymous_id`） | 游客无账号，按设备累计免费次数 |
| 历史持久化范围 | **仅登录用户**落库存图 | 游客只在会话内看结果、只消耗额度，不存图，省成本、更合规 |

## 3. 数据模型总览（7 张表 + 5 个枚举）

```
users ──< oauth_accounts
  │
  ├──< sessions                (可选，用 Auth.js JWT 策略可省)
  ├──< images                  (person / garment / result)
  ├──< try_on_jobs >── images  (一次生成 = 一条记录，兼历史 + 埋点)
  ├──1 subscriptions           (Stripe 订阅状态)
  └─ (额度从 try_on_jobs 实时统计，不单独记数)

stripe_webhook_events          (独立，Stripe 幂等去重)
```

## 4. 枚举类型

```
image_kind:        person | garment | result
image_source:      upload | generated
job_status:        pending | succeeded | failed
garment_category:  top | bottom | dress
sub_status:        trialing | active | past_due | canceled | incomplete
```

## 5. 表定义

### 5.1 `users` — 账号身份

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | 默认 `gen_random_uuid()` |
| email | citext UNIQUE | OAuth-only 用户也回填邮箱 |
| email_verified_at | timestamptz null | 邮箱验证时间 |
| password_hash | text null | null = 仅 OAuth 登录 |
| display_name | text null | |
| avatar_url | text null | |
| created_at | timestamptz NOT NULL default now() | |
| updated_at | timestamptz NOT NULL default now() | |
| deleted_at | timestamptz null | 软删（注销账号） |

### 5.2 `oauth_accounts` — 第三方登录绑定

一个用户可绑定多个 provider。

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK→users(id) ON DELETE CASCADE | |
| provider | text NOT NULL | 'google' / 'apple' … |
| provider_account_id | text NOT NULL | 第三方侧用户 id |
| created_at | timestamptz NOT NULL default now() | |
| | | UNIQUE(provider, provider_account_id) |

### 5.3 `sessions` — 登录会话（可选）

用 Auth.js JWT 策略可不建此表；用 DB session 策略则需要。

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK→users(id) ON DELETE CASCADE | |
| session_token | text UNIQUE NOT NULL | |
| expires_at | timestamptz NOT NULL | |
| created_at | timestamptz NOT NULL default now() | |

### 5.4 `images` — 落地的图片资产

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK→users(id) null | 登录用户的图；游客不落库 |
| kind | image_kind NOT NULL | person / garment / result |
| source | image_source NOT NULL | upload / generated |
| storage_key | text NOT NULL | 对象存储 object key（真源） |
| content_type | text NOT NULL | 'image/jpeg' 等 |
| byte_size | int NOT NULL | |
| width | int null | |
| height | int null | |
| created_at | timestamptz NOT NULL default now() | |
| deleted_at | timestamptz null | 软删；真删由清理任务回收对象存储 |

> URL 不存死（避免签名过期/迁移），用 `storage_key` 实时拼公开 URL 或签名 URL。

### 5.5 `try_on_jobs` — 每次生成（核心事件，兼历史 + 埋点）

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK→users(id) null | 登录用户 |
| anonymous_id | uuid null | 游客设备 id（cookie），用于额度统计 |
| status | job_status NOT NULL | pending / succeeded / failed |
| provider | text NOT NULL | 'ark' / 'mock' |
| model | text null | 如 doubao-seedream-5-0-… |
| category | garment_category null | 自动识别类别（豆包不返回则 null） |
| person_image_id | uuid FK→images(id) null | 登录用户才存 |
| garment_image_id | uuid FK→images(id) null | |
| result_image_id | uuid FK→images(id) null | |
| error_code | text null | validation / auth / rate_limit / timeout / provider |
| latency_ms | int null | 生成耗时（埋点） |
| created_at | timestamptz NOT NULL default now() | |
| completed_at | timestamptz null | |
| deleted_at | timestamptz null | **"删除单条历史记录" = 软删此行** |

索引建议：`(user_id, created_at desc) where deleted_at is null`（历史列表）、`(anonymous_id, created_at)`（游客额度）、`(user_id, status, created_at)`（额度/指标统计）。

> 历史列表 = `WHERE user_id=? AND deleted_at IS NULL ORDER BY created_at DESC` join images。
> 这张表同时是成功率、重复使用率、漏斗等指标的数据源。

### 5.6 `subscriptions` — Stripe 订阅状态

每用户一条活跃订阅。

| 列 | 类型 | 说明 |
|----|------|------|
| id | uuid PK | |
| user_id | uuid FK→users(id) UNIQUE | |
| stripe_customer_id | text NOT NULL | |
| stripe_subscription_id | text null | |
| plan | text NOT NULL | 'free' / 'pro' …（对应 Stripe price） |
| status | sub_status NOT NULL | 镜像 Stripe |
| current_period_start | timestamptz null | |
| current_period_end | timestamptz null | 额度按此窗口统计 |
| cancel_at_period_end | bool NOT NULL default false | |
| created_at | timestamptz NOT NULL default now() | |
| updated_at | timestamptz NOT NULL default now() | |

### 5.7 `stripe_webhook_events` — Webhook 幂等去重

| 列 | 类型 | 说明 |
|----|------|------|
| id | text PK | = Stripe event id |
| type | text NOT NULL | |
| received_at | timestamptz NOT NULL default now() | |
| processed_at | timestamptz null | 处理完成时间 |

## 6. 额度（quota）模型

**不单独建计数表**，额度实时从 `try_on_jobs` 统计：

- **游客**：按 `anonymous_id` 统计**累计**成功次数，限免费试用 N 次（如 2 次）。
- **登录免费用户**（无活跃订阅）：按自然月或注册起算周期统计成功次数，限免费额度。
- **订阅用户**：按 `subscriptions.current_period_start/end` 窗口统计，限套餐额度。

各档额度数值放在**代码常量/配置**（按 plan 名取），不进表——V1 不需要运营动态改，YAGNI。

> 备选：建 `usage_counters(subject, period, used)` 计数表，写时累加。仅当生成量大到实时 count 有性能压力才需要；目前规模实时统计足够，推荐先用实时统计。
> 额度只计 `status='succeeded'` 的 job，失败不扣额度。

## 7. 设计取舍

- **游客→注册数据合并**：V1 不做（注册后旧游客 job 不归并）。后续需要可加：注册时把同 `anonymous_id` 的 job 关联到新 `user_id`。
- **隐私 / 合规**（面向海外）：账号注销 → users 软删，级联物理删 images/jobs；图片对象存储由清理任务回收。建议结果图设保留期。
- **细粒度产品埋点**（页面浏览、点击）建议接 PostHog/GA 等分析服务，不进主库；主库这几张表已能算出核心转化与重复使用率指标。
- **ORM/迁移**：建议用 Prisma 或 Drizzle 管理 schema 与迁移（具体选型留待实施计划），本设计为数据契约，不绑定 ORM。

## 8. 与现有架构的衔接

- 里程碑 1 的 `TryOnProvider` 不变；新增一层"持久化服务"在生成成功后：把结果（及登录用户的输入图）下载/上传到对象存储，写 `images` + `try_on_jobs`。
- `/api/tryon` 在生成前做额度检查（按上文规则），生成后写 job 记录。游客与登录用户走同一接口，按 `user_id`/`anonymous_id` 区分。
