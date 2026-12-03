# MCP 接入验收清单

## 配置

- [ ] `mcp/<slug>.mcp.json` 为合法 JSON
- [ ] `name`、`slug`、`provider`、`icon`、`tagline` 已填写
- [ ] `mcp.transport` 为 `http`
- [ ] `mcp.url` 指向可访问的 `/mcp` 端点
- [ ] `authType` 与实现一致
- [ ] 配置 JSON 使用 `{{PROJECT_API_KEY}}` 占位符

## 服务端

- [ ] `POST /mcp` 支持 JSON-RPC 2.0
- [ ] `initialize` 返回 protocolVersion、capabilities、serverInfo
- [ ] `notifications/initialized` 返回 202
- [ ] `ping` 返回空结果
- [ ] `tools/list` 返回全部工具
- [ ] `tools/call` 返回 content、structuredContent、isError
- [ ] 工具参数使用 JSON Schema
- [ ] 查询按工作区账号隔离
- [ ] 参数化查询，数量设置上限
- [ ] OPTIONS 预检可用

## 鉴权

- [ ] 无密钥返回 401
- [ ] 错误密钥返回 401
- [ ] 未配置密钥返回 503
- [ ] `X-Api-Key` 可用
- [ ] `Authorization: Bearer` 可用
- [ ] 密钥不出现在仓库、日志和配置 JSON

## 工具

- [ ] `list_<resources>` 可用
- [ ] `get_<resource>` 可用
- [ ] `<domain>_summary` 可用
- [ ] `list_categories` 可用
- [ ] `list_records` 可用
- [ ] `sales_summary` 可用
- [ ] 每个工具至少成功调用一次

## 工作区

- [ ] `MCP_OWNER_USERNAME` 指向目标账号
- [ ] 切换账号后返回对应工作区数据
- [ ] 不同工作区数据没有串用

## 文档

- [ ] `mcp/README.md` 包含配置路径
- [ ] 包含环境变量
- [ ] 包含本地与线上 URL
- [ ] 包含 initialize 示例
- [ ] 包含 tools/call 示例
- [ ] 包含 401、503、工作区无数据说明

## 最终卡片

- [ ] 单独卡片输出
- [ ] 包含 MCP URL
- [ ] 包含认证方式与请求头
- [ ] 包含 API Key 明文
- [ ] 包含工作区账号
- [ ] 包含工具数量与工具列表
- [ ] 包含连接状态
