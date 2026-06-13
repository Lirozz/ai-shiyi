# ai-shiyi · 虚拟试衣 AI 工具

面向海外普通消费者的 Web 虚拟试衣工具：上传一张人物照 + 一张服装图，生成一张「购买前参考」用的静态试穿预览图，并可在同一会话内连续换装。

当前实现为 **里程碑 1：核心试穿闭环**（游客可用，无登录、无持久化）。账号/历史、订阅额度为后续里程碑。

## 技术栈

Next.js 16（App Router）· TypeScript · Tailwind CSS 4 · shadcn/ui · Lucide · sharp · Vitest · pnpm

## 架构要点

- 单体 Next.js：页面与 `POST /api/tryon` 同仓同进程，服务端不持久化任何图片
- 生成端为可插拔 `TryOnProvider`，按环境变量 `TRYON_PROVIDER` 选实现
  - 当前默认 `mock`：合成占位预览图（人物图为底 + 服装角标 + 水印），用于跑通闭环
  - 接入真实模型时：新增一个 Provider 文件并在 `src/lib/tryon/index.ts` 注册，页面与 API 零改动
- 前端用 React Context 状态机驱动 `idle → ready → generating → result / error`，人物图在会话内复用

## 开发

```bash
pnpm install
pnpm dev --port 3100   # 备用端口，避免与其他本地服务冲突
pnpm test              # 单测 + API 集成测试
pnpm build             # 生产构建 + 类型检查
```

## 文档

- 设计：[docs/specs/2026-06-12-tryon-core-loop-design.md](docs/specs/2026-06-12-tryon-core-loop-design.md)
- 实施计划：[docs/plans/2026-06-12-tryon-core-loop-plan.md](docs/plans/2026-06-12-tryon-core-loop-plan.md)
- V1 SPEC 原文：[docs/specs/2026-06-12-v1-spec.md](docs/specs/2026-06-12-v1-spec.md)

## 已知取舍

- UI 文案开发期为中文，上线前切英文（面向海外）
- ESLint 采用 Next 默认配置而非 SPEC 提及的 Airbnb（避免 Next 16 flat-config 适配阻塞），留待后续
