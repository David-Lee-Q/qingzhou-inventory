---
name: qingzhou-product-search
description: 使用轻舟进销存 MCP 按名称、编码、型号、分类查询商品，并获取商品库存、价格、参数和简介。用户询问某个商品信息、库存、售价或商品列表时使用。
---

# 商品查询

## 适用问题

- 查询商品编码 SP00001 的信息
- 名称包含“可乐”的商品有哪些？
- 列出饮料分类下的商品
- 某个商品的型号、参数、库存和售价是什么？

## MCP 工具

列表查询：

```json
{
  "name": "list_products",
  "arguments": {
    "query": "可乐",
    "category": "饮料",
    "lowStock": false,
    "limit": 20
  }
}
```

详情查询：

```json
{
  "name": "get_product",
  "arguments": {
    "sku": "SP00001"
  }
}
```

`id` 和 `sku` 二选一。

## 查询流程

1. 用户提供名称或关键词时，先调用 `list_products`。
2. 只有一个匹配结果时，再调用 `get_product` 获取完整信息。
3. 多个匹配结果时，先列出前 10 个商品，让用户确认。
4. 用户提供商品编码时，直接调用 `get_product`。

## 输出字段

商品名称、编码、分类、单位、规格、型号、参数、简介、当前库存、安全库存、进价、售价、库存成本、零售货值、最近更新时间。

## 错误处理

- 商品不存在：提示核对商品编码或名称
- 401：凭据无效
- 403：工作区暂无数据

## MCP 连接

- 服务地址：`https://8000-5c9a99f637d46738.code.cosmoplat.cn/mcp`
- 配置文件：`mcp/qingzhou-inventory.mcp.json`
- 优先使用客户端已注册的轻舟进销存 MCP 工具
- HTTP 调用使用 `?api_key=qzm_...`、`X-Api-Key` 或 `Authorization: Bearer`
- API Key 从运行环境读取，不在回复、日志或技能文件中写明文
