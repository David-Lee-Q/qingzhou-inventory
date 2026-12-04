---
name: github-readme-generator
description: 为现有项目生成 GitHub 风格 README，包含居中标题、徽章、特性、在线体验、技术栈、快速开始、功能模块、截图、MCP/API、配置、项目结构、部署与交付文档。用户要求重写、生成或优化 README 时使用。
---

# GitHub README 生成技能

## 目标

根据项目真实代码和交付内容，生成可直接用于 GitHub、GitLab 的项目 README。README 需要结构清晰、信息准确、截图完整、命令可执行。

## 必要输入

- 项目名称与版本
- 一句话定位
- 仓库地址
- 在线预览地址
- 演示账号
- 技术栈
- 核心功能
- 启动命令与端口
- 数据库与持久化方式
- 环境变量
- 截图目录
- 交付文档
- 许可证信息

缺失信息从代码中读取，无法确认的内容使用占位符，禁止编造。

## 信息采集

优先读取：

- `package.json`：名称、版本、依赖、脚本
- `src/router.js` 或路由配置：页面和功能模块
- `server/`：API、数据库、认证、存储、第三方集成
- `.env.example`：环境变量
- `start.sh` / `stop.sh` / `README`：启动与部署方式
- `docs/`：交付文档、截图、说明书
- `git remote -v`：仓库地址
- `LICENSE`：许可证
- 数据库配置：MySQL、SQLite、Redis 等

## README 结构

按以下顺序生成，可按项目类型裁剪：

1. 居中标题、定位、徽章、导航
2. 特性
3. 在线体验与演示账号
4. 技术栈
5. 快速开始
6. 功能模块
7. MCP / API / 集成能力
8. 项目截图
9. 数据库与迁移
10. 配置说明
11. 项目结构
12. 部署
13. 交付文档
14. 安全说明
15. 仓库地址
16. 页脚

## 头部样式

使用 GitHub 兼容 HTML：

```html
<div align="center">
  <img src="https://img.shields.io/badge/PROJECT-定位-004BAA?style=for-the-badge" alt="PROJECT">
  <h1>项目名称</h1>
  <p>一句话定位</p>
  <p>
    <img src="https://img.shields.io/badge/Vue-3.5-42b883?logo=vue.js" alt="Vue">
    <img src="https://img.shields.io/badge/Node.js-22-339933?logo=node.js" alt="Node.js">
  </p>
  <p>
    <a href="#特性">特性</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#项目截图">项目截图</a>
  </p>
</div>
```

徽章使用真实版本和真实技术栈。项目没有开源许可证时，不添加 MIT 徽章。

## 写法要求

- 中文为主，技术名词保留英文
- 使用具体功能名、接口名、按钮名和字段名
- 不写空泛宣传语
- 默认不使用 emoji；用户明确要求时再使用
- 不编造 Star、用户量、性能数据、融资信息
- 命令放在代码块中，注释单独占一行
- 图片使用相对路径，例如 `docs/screenshots/dashboard.jpg`
- 表格用于技术栈、环境变量、接口、工具和限制
- 功能较多时使用双栏 HTML 表格
- 仓库同时支持 GitHub 和 GitLab 时，徽章、锚点和相对图片保持兼容

## 快速开始模板

```bash
npm install
npm run build
./start.sh
```

停止服务：

```bash
./stop.sh
```

写明：

- 访问地址
- 端口
- 演示账号
- 数据库配置
- 首次启动是否需要迁移
- 生产模式与开发模式区别

## 功能模块

按用户视角写功能，不按代码目录写。

每个模块包含：

- 模块名称
- 3 到 5 个可验证功能点
- 必要时补充限制条件

## MCP / API 章节

如果项目提供 MCP：

- 配置 JSON 路径
- MCP URL
- 鉴权方式
- 工具列表
- API Key 生成入口
- 工作区规则

不写真实密钥。

## 截图章节

- 使用真实运行截图
- 优先桌面端总览、核心业务页、统计页
- 移动端项目补充移动端截图
- 图片存放在 `docs/screenshots/`
- 每张图配一句说明
- 截图前确认数据为演示数据

## 数据库与迁移

写明：

- 主数据库
- 连接信息来源
- 本地回退方案
- 迁移脚本
- 备份与快照方式
- 不提交数据库凭据文件

## 安全说明

必须检查：

- `.env`、数据库连接文件、Token 文件已加入 `.gitignore`
- README 不出现真实密码、Token、API Key、数据库密码
- 示例密钥使用占位符
- 注册、登录、权限和管理员功能描述准确

## 输出流程

1. 读取项目文件
2. 生成事实清单
3. 选择 README 章节
4. 生成徽章与头部
5. 编写功能、技术栈、快速开始
6. 补充 MCP / API、数据库、部署
7. 引用截图与交付文档
8. 执行检查清单
9. 写入 `README.md`

## 检查清单

- 项目名和版本正确
- 技术栈版本来自 package.json
- 启动命令可执行
- 端口和演示账号正确
- 截图路径存在
- 仓库地址正确
- 环境变量与实际代码一致
- 数据库描述与实际运行方式一致
- 没有真实密钥
- 没有空泛宣传语
- 没有不存在的许可证
- 表格和代码块渲染正常

## 资源

- README 模板：`assets/readme.template.md`
- 验收清单：`references/checklist.md`
