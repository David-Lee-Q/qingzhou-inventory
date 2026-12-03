---
name: qingzhou-ledger-query
description: 使用轻舟进销存 MCP 查询入库、出库、盘点台账记录。用户询问流水、单据、库存变动、最近台账时使用。
---

# 库存台账查询

## 适用问题

- 查询最近 30 天的入库记录
- 查询最近 7 天的出库记录
- 查询本月盘点记录
- 某个时间段有哪些库存变动？

## MCP 工具

```json
{
  "name": "list_records",
  "arguments": {
    "type": "in",
    "from": "2026-11-01",
    "to": "2026-11-30",
    "limit": 50
  }
}
```

`type` 可选：

- `in`：入库
- `out`：出库
- `adjust`：盘点

不传 `type` 时返回全部类型。日期格式为 `YYYY-MM-DD`。

## 输出要求

使用表格展示：

单据号、类型、商品名称、编码、数量、单位、单价、金额、变动前库存、变动后库存、往来单位、备注、操作人、时间。

## 汇总

- 入库单数、出库单数、盘点单数
- 入库数量与金额
- 出库数量与金额
- 最近一笔记录时间

## 错误处理

- 无记录：返回“所选条件暂无台账记录”
- 401：凭据无效
- 403：工作区暂无数据

## MCP 连接

- 服务地址：`https://8000-5c9a99f637d46738.code.cosmoplat.cn/mcp`
- 配置文件：`mcp/qingzhou-inventory.mcp.json`
- 优先使用客户端已注册的轻舟进销存 MCP 工具
- HTTP 调用使用 `?api_key=qzm_...`、`X-Api-Key` 或 `Authorization: Bearer`
- API Key 从运行环境读取，不在回复、日志或技能文件中写明文
