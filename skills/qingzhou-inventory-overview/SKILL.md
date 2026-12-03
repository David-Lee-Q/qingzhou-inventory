---
name: qingzhou-inventory-overview
description: 使用轻舟进销存 MCP 查询库存概览、库存成本、零售货值和低库存商品。用户询问库存总量、库存金额、低库存、补货清单时使用。
---

# 库存概览查询

## 适用问题

- 现在有多少商品？库存总量是多少？
- 库存成本和零售货值是多少？
- 哪些商品需要补货？
- 当前有多少个低库存商品？

## MCP 工具

优先调用 `inventory_summary`，参数为空对象。

需要低库存明细时，再调用：

```json
{
  "name": "list_products",
  "arguments": {
    "lowStock": true,
    "limit": 20
  }
}
```

## 输出要求

汇总以下字段：

- 商品数量：`product_count`
- 库存总量：`stock_qty`
- 库存成本：`stock_value`
- 零售货值：`retail_value`
- 低库存数量：`low_stock_count`

低库存明细使用表格输出：商品名称、编码、当前库存、安全库存、库存成本。

## 判定规则

- `stock_qty` 是数量合计
- `stock_value` 是库存成本，计算方式为库存 × 进价
- `retail_value` 是零售货值，计算方式为库存 × 售价
- `low_stock_count` 大于 0 时提示补货

## 错误处理

- 401：API Key 或账号凭据无效
- 403：当前工作区没有商品或台账数据
- 工具报错：原样返回错误，并提示检查 MCP 配置

## MCP 连接

- 服务地址：`https://8000-5c9a99f637d46738.code.cosmoplat.cn/mcp`
- 配置文件：`mcp/qingzhou-inventory.mcp.json`
- 优先使用客户端已注册的轻舟进销存 MCP 工具
- HTTP 调用使用 `?api_key=qzm_...`、`X-Api-Key` 或 `Authorization: Bearer`
- API Key 从运行环境读取，不在回复、日志或技能文件中写明文
