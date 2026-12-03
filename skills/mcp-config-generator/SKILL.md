---
name: mcp-config-generator
description: 为任意项目生成可接入的远程 MCP，包括 HTTP + API Key 或 OAuth 配置 JSON、服务端实现、工具定义、环境变量、接入文档、验证流程与最终配置卡片。用户要求开发 MCP、生成 MCP 配置、接入外部平台、输出 MCP 配置卡片时使用。
---

# MCP 配置生成技能

## 目标

把一个项目的业务数据封装成可被外部平台接入的远程 MCP，并交付配置 JSON、服务端实现、环境变量、接入文档、验证结果和最终配置卡片。

## 必要输入

- 项目名称与版本
- 后端技术栈与数据存储
- 对外访问地址
- 需要暴露的业务范围
- MCP 查询所属账号或工作区
- 认证方式：HTTP + API Key / 自定义 Header，或 HTTP + OAuth

信息缺失时只追问影响接入的项：URL、认证方式、工作区账号、工具范围。

## 认证方式选择

优先使用 HTTP + API Key / 自定义 Header：

- 项目已有账号体系
- 只需要服务端到服务端调用
- 外部平台支持配置自定义请求头

使用 HTTP + OAuth：

- 需要第三方授权或多租户授权
- 需要统一身份平台签发令牌
- 外部平台要求 OAuth 授权流程

只实现选定的一套认证。

## 执行流程

1. 读取项目路由、页面、API 和数据模型，整理可查询的业务能力。
2. 设计 3 到 8 个只读工具，覆盖列表、详情、汇总和流水查询。
3. 生成 `mcp/<slug>.mcp.json`，严格使用合法 JSON。
4. 实现 `POST /mcp` 的 JSON-RPC 2.0 服务。
5. 将 API Key、工作区账号等配置写入环境变量。
6. 按工作区账号隔离查询，使用参数化 SQL。
7. 生成 `mcp/README.md`，包含接入、调试和错误处理。
8. 执行鉴权、工具、工作区和重启验证。
9. 输出最终配置卡片，包含 API Key 明文。

## MCP 服务端要求

必须支持：

- `initialize`
- `notifications/initialized`
- `ping`
- `tools/list`
- `tools/call`

行为约定：

- 通知消息返回 HTTP 202
- 普通请求返回 JSON-RPC 响应
- `initialize` 返回 protocolVersion、capabilities、serverInfo、instructions
- `tools/call` 返回 content、structuredContent、isError
- 鉴权失败返回 401
- 未配置密钥返回 503
- 支持 `X-Api-Key` 和 `Authorization: Bearer`
- 支持 OPTIONS 预检

## 工具设计

工具参数使用 JSON Schema，限制必填项、枚举、数值范围。分页数量设置上限。

推荐工具：

| 工具 | 用途 |
|---|---|
| `list_<resources>` | 列表查询，支持关键词、分类、状态、limit |
| `get_<resource>` | 按 ID 或业务编码查询详情 |
| `<domain>_summary` | 聚合统计 |
| `list_categories` | 分类与数量汇总 |
| `list_records` | 流水、台账或操作记录 |
| `sales_summary` | 经营汇总与排行 |

默认只读。写操作需要用户明确授权，并增加审计日志。

## 环境变量

输出到 `.env.example`：

```bash
MCP_API_KEY=replace-with-random-key
MCP_OWNER_USERNAME=your-workspace-account
```

OAuth 场景补充：

```bash
MCP_OAUTH_CLIENT_ID=
MCP_OAUTH_CLIENT_SECRET=
MCP_OAUTH_AUTHORIZATION_URL=
MCP_OAUTH_TOKEN_URL=
MCP_OAUTH_SCOPES=
```

## 密钥规则

- 真实密钥写入本地 `.env`
- 配置 JSON 使用 `{{PROJECT_API_KEY}}` 占位符
- 真实密钥只出现在最终配置卡片
- 真实密钥不写入仓库、代码、日志、文档和配置 JSON
- 不在工具响应中返回密钥

## 验证清单

- 无密钥返回 401
- 错误密钥返回 401
- 正确密钥 initialize 返回 200
- tools/list 返回全部工具
- 每个工具至少成功调用一次
- 切换工作区账号后返回对应数据
- 重启服务后配置仍然生效
- 最终卡片中的 API Key 可直接请求并返回 200

## 输出契约

按顺序输出：

1. 方案选择与理由
2. `mcp/<slug>.mcp.json`
3. 服务端文件清单与关键实现
4. 环境变量清单
5. `mcp/README.md`
6. 验证结果
7. 最终配置卡片

## 最终配置卡片

改造完成后，使用单独卡片输出，包含 API Key 明文：

```text
┌──────────────── MCP 配置 ────────────────
名称：[项目名称]
Slug：[slug]
MCP URL：[https://example.com/mcp]
传输方式：HTTP
认证方式：API Key Header
请求头：X-Api-Key
API Key：[qz_xxxxxxxxxxxxxxxx]
工作区账号：[账号]
工具数量：[数量]
工具列表：[tool_a、tool_b、tool_c]
连接状态：已验证 200
└──────────────────────────────────────────
```

卡片必须包含：名称、MCP URL、传输方式、认证方式、请求头名称、API Key 明文、工作区账号、工具数量与工具列表、连接状态。

## 资源

- 配置模板：`assets/mcp-config.template.json`
- 验收清单：`references/checklist.md`
