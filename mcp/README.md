# 轻舟进销存 MCP

采用远程 HTTP 传输。服务端支持 URL API Key、URL 账号密码、URL 令牌和账号密码 Header。系统设置左侧提供「生成 MCP API Key」按钮，生成的 Key 绑定当前账号工作区。

## 配置文件

`mcp/qingzhou-inventory.mcp.json`

```json
{
  "name": "轻舟进销存",
  "slug": "qingzhou-inventory",
  "provider": "qingzhou",
  "enabled": true,
  "mcp": {
    "transport": "http",
    "url": "https://8000-5c9a99f637d46738.code.cosmoplat.cn/mcp?api_key={{QINGZHOU_MCP_API_KEY}}",
    "authType": "none"
  }
}
```

## 环境变量

在 `.env` 中配置：

```bash
MCP_API_KEY=替换为随机密钥
MCP_OWNER_USERNAME=demo
```

- `MCP_API_KEY`：可选，API Key 模式的密钥，支持 `X-Api-Key` 或 `Authorization: Bearer`。
- `MCP_OWNER_USERNAME`：API Key 模式下查询所属账号工作区，默认 `demo`。
- URL 账号密码模式：`?username=账号&password=密码`，服务端校验账号密码、解析 `owner_id` 并检查工作区是否存在商品或台账数据；适合当前客户端。
- URL 令牌模式：`?token=qzt_xxx`，服务端验证签名后按令牌所属账号的 `owner_id` 查询；适合不支持自定义 Header 的客户端。
- 账号密码模式：客户端发送 `X-Mcp-Username` 和 `X-Mcp-Password`，服务端校验用户并自动使用该用户的 `owner_id` 工作区。
- 生成令牌：`node server/mcp-token.js mcp_19029667`

## 本地调试地址

```text
http://127.0.0.1:8000/mcp
```

## 工具

| 工具 | 作用 |
|---|---|
| `list_products` | 商品列表，支持关键词、分类、低库存和数量限制 |
| `get_product` | 按 ID 或编码查询商品完整信息 |
| `inventory_summary` | 商品数、库存数量、库存成本、零售货值和低库存数量 |
| `list_categories` | 分类商品数、库存数量与库存成本 |
| `list_records` | 入库、出库、盘点台账查询 |
| `sales_summary` | 指定日期的出入库金额、数量与热销商品排行 |
| `list_gift_plans` | 选品中心收藏的礼品方案，支持关键词与来源筛选 |

## 请求示例

初始化：

```bash
curl -s http://127.0.0.1:8000/mcp \
  -H 'Content-Type: application/json' \
  -H 'X-Api-Key: YOUR_KEY' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

查询商品：

```bash
curl -s http://127.0.0.1:8000/mcp \
  -H 'Content-Type: application/json' \
  -H 'X-Api-Key: YOUR_KEY' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_products","arguments":{"limit":5}}}'
```

所有工具均为只读查询，不修改库存、商品或台账数据。

## 从界面生成 API Key

管理员登录后，在左侧「系统设置」下方点击「生成 MCP API Key」。

- 生成接口：`POST /api/mcp/key`
- 密钥格式：`qzm_...`
- 密钥只显示一次，数据库保存 SHA-256 哈希
- 密钥绑定当前账号的 `owner_id`，自动查询对应工作区
- 返回的 MCP 地址格式：`/mcp?api_key=qzm_...`
- 管理员可点击多次生成多个密钥，历史密钥保留

## 多用户接入

账号密码模式不使用固定的 `MCP_OWNER_USERNAME`。每个用户使用自己的账号密码构造 MCP URL：

```text
https://8000-5c9a99f637d46738.code.cosmoplat.cn/mcp?username=<用户账号>&password=<用户密码>
```

服务端按以下顺序处理：

1. 校验用户名和密码。
2. 从 `users` 表读取该账号的 `owner_id`。
3. 检查该工作区是否存在商品或台账数据。
4. 有数据则允许连接，工具查询该用户所在工作区。
5. 密码错误返回 401，工作区无数据返回 403。

`mcp_19029667` 仅用于联调测试，不代表固定工作区。正式接入时把 URL 中的账号密码替换为目标用户自己的登录凭据。
