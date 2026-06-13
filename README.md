# ai-shiyi · 虚拟试衣 AI 工具

面向海外普通消费者的 Web 虚拟试衣工具：上传一张人物照 + 一张服装图，生成一张「购买前参考」用的静态试穿预览图，并可在同一会话内连续换装。

当前实现为 **里程碑 1：核心试穿闭环**（游客可用，无登录、无持久化）。账号/历史、订阅额度为后续里程碑。

## 技术栈

Next.js 16（App Router）· TypeScript · Tailwind CSS 4 · shadcn/ui · Lucide · sharp · Vitest · pnpm

## 架构要点

- 单体 Next.js：页面与 `POST /api/tryon` 同仓同进程，服务端不持久化任何图片
- 生成端为可插拔 `TryOnProvider`，按环境变量 `TRYON_PROVIDER` 选实现
  - 当前默认 `mock`：合成占位预览图（人物图为底 + 服装角标 + 水印），用于跑通闭环
  - 已接入真实生成 `ark`：火山方舟 / 豆包 Seedream 图生图（`image[0]`=人物图、`image[1]`=服装图），服务端把上传图转 base64 调用、再把结果下载成图，全程不落库
- 前端用 React Context 状态机驱动 `idle → ready → generating → result / error`，人物图在会话内复用

## 环境变量

复制 `.env.example` 为 `.env.local`（已 git 忽略，**密钥只放这里**）并填写：

| 变量 | 说明 |
|------|------|
| `TRYON_PROVIDER` | `mock`（占位图，默认）或 `ark`（真实生成） |
| `ARK_API_KEY` | 火山方舟密钥；仅服务端可见（无 `NEXT_PUBLIC_` 前缀，不进前端包） |
| `ARK_MODEL` | 默认 `doubao-seedream-5-0-260128` |
| `ARK_BASE_URL` | 默认 `https://ark.cn-beijing.volces.com/api/v3` |
| `TRYON_DEBUG` | `1` 打开 `[tryon]` 服务端日志（非 production 默认开） |

切回占位图：把 `TRYON_PROVIDER` 改为 `mock`（或删掉该行），无需改代码。

## 开发

```bash
pnpm install
cp .env.example .env.local   # 填入 ARK_API_KEY，并设 TRYON_PROVIDER=ark
pnpm dev --port 3100         # 备用端口，避免与其他本地服务冲突
pnpm test                    # 单测 + API 集成测试（默认走 mock，不读 .env.local）
pnpm build                   # 生产构建 + 类型检查
```

## 文档

- 设计：[docs/specs/2026-06-12-tryon-core-loop-design.md](docs/specs/2026-06-12-tryon-core-loop-design.md)
- 实施计划：[docs/plans/2026-06-12-tryon-core-loop-plan.md](docs/plans/2026-06-12-tryon-core-loop-plan.md)
- V1 SPEC 原文：[docs/specs/2026-06-12-v1-spec.md](docs/specs/2026-06-12-v1-spec.md)

## 已知取舍

- UI 文案开发期为中文，上线前切英文（面向海外）
- ESLint 采用 Next 默认配置而非 SPEC 提及的 Airbnb（避免 Next 16 flat-config 适配阻塞），留待后续
- 服装类别识别：豆包 API 不返回类别，`ark` 暂占位为 `top`，真正分类留待后续
