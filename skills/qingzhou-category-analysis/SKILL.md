---
name: qingzhou-category-analysis
description: 使用轻舟进销存 MCP 查询商品分类的商品数量、库存数量和库存成本。用户询问分类统计、分类库存占比、某分类商品数量时使用。
---

# 商品分类分析

## 适用问题

- 各分类的商品数量和库存成本是多少？
- 哪个分类库存成本最高？
- 查询饮料分类的商品数量
- 库存结构如何？

## MCP 工具

```json
{
  "name": "list_categories",
  "arguments": {}
}
```

需要某个分类的商品明细时，再调用：

```json
{
  "name": "list_products",
  "arguments": {
    "category": "饮料",
    "limit": 50
  }
}
```

## 输出要求

按库存成本降序输出表格：

分类、商品数量、库存数量、库存成本。

补充：

- 分类总数
- 库存成本最高的分类
- 商品数量最多的分类
- 各分类库存成本占全部库存成本的比例

## 判定规则

- 分类库存成本 = 该分类商品的库存 × 进价合计
- 占比计算保留两位小数
- 禁止编造工具未返回的分类

## 错误处理

- 无分类数据：返回“当前工作区暂无商品分类数据”
- 401 或 403：提示检查 MCP 凭据和工作区

## MCP 连接

- 服务地址：`https://8000-5c9a99f637d46738.code.cosmoplat.cn/mcp`
- 配置文件：`mcp/qingzhou-inventory.mcp.json`
- 优先使用客户端已注册的轻舟进销存 MCP 工具
- HTTP 调用使用 `?api_key=qzm_...`、`X-Api-Key` 或 `Authorization: Bearer`
- API Key 从运行环境读取，不在回复、日志或技能文件中写明文
