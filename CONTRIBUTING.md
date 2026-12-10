# 贡献指南

MaiBuddy 是舞萌 DX 玩家的信息检索与查分工具。技术栈：React + TypeScript + Vite + TailwindCSS v4 + Zustand + Dexie + ECharts。

## 本地开发

```bash
npm install
npm run dev          # 开发服务器
npm run build        # 生产构建（含 tsc 类型检查）
npm test             # 全量测试
```

## 提交前必须通过

| 检查 | 命令 |
|---|---|
| 类型检查 | `npx tsc -p tsconfig.app.json --noEmit` |
| 测试 | `npm test` |
| 构建 | `npm run build` |

> ⚠️ 类型检查**必须**指定 `tsconfig.app.json`。根目录的 `tsconfig.json` 是 `"files": []` 的空壳，`npx tsc --noEmit` 不会检查任何代码。

## 代码规范

- **测试**：算法、工具函数、数据处理改动必须有对应测试（vitest）。UI/样式/配置改动可豁免。
- **最小变更**：只改与当前任务相关的代码，不顺手重构无关部分。
- **不新增依赖**：优先用现有工具实现；确需引入时先讨论。

## 分支命名

| 前缀 | 用途 |
|---|---|
| `feat/` | 新功能 |
| `fix/` | Bug 修复 |
| `refactor/` | 重构（不改行为） |
| `docs/` | 文档 |

## 提交信息

格式：`<type>: <description>`，type 限 `feat` / `fix` / `docs` / `refactor`。

示例：

```
fix: 曲库逐首容错，单首数据畸形不再导致整库加载失败
feat: 锚点筛选改为五指标硬约束
```

## Pull Request

- 标题简短（70 字符内），细节写在描述里
- 描述中说明：改了什么、为什么改、怎么验证
- 必须通过上述三项检查

## Issue

使用 [Issue 模板](.github/ISSUE_TEMPLATE/) 提交，提供复现步骤、设备信息和截图会让问题定位快很多。

## 数据与隐私

所有成绩数据只存在用户浏览器的 IndexedDB 中，不会上传到任何服务器。提交代码时不要引入任何上传用户成绩的逻辑，也不要提交包含他人成绩的文件（`.gitignore` 已覆盖 `*maimai-scores*` 和 `cike.csv`）。
