<div align="center">
  <img src="https://img.shields.io/badge/QINGZHOU-轻量进销存-004BAA?style=for-the-badge" alt="QINGZHOU">

  <h1>轻舟进销存</h1>
  <p>面向中小门店与仓库的轻量进销存系统</p>

  <p>
    <img src="https://img.shields.io/badge/Vue-3.5-42b883?logo=vue.js" alt="Vue 3">
    <img src="https://img.shields.io/badge/Express-4.x-000000?logo=express" alt="Express">
    <img src="https://img.shields.io/badge/MySQL-8-4479A1?logo=mysql" alt="MySQL">
    <img src="https://img.shields.io/badge/Node.js-22-339933?logo=node.js" alt="Node.js">
    <img src="https://img.shields.io/badge/MCP-HTTP-6F42C1" alt="MCP">
    <img src="https://img.shields.io/badge/Version-1.8.0-004BAA" alt="Version">
  </p>

  <p>
    <a href="#特性">特性</a> ·
    <a href="#在线体验">在线体验</a> ·
    <a href="#技术栈">技术栈</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#功能模块">功能模块</a> ·
    <a href="#mcp-服务">MCP 服务</a> ·
    <a href="#项目截图">项目截图</a> ·
    <a href="#交付文档">交付文档</a>
  </p>
</div>

---

## 特性

- **商品档案** - 名称、编码、分类、单位、规格、型号、参数、简介、条码、SN、进价、售价与预警库存；条码和 SN 支持相机扫码填入
- **AI 识图** - 最多 3 张包装图合并识别，自动提取名称、规格、条码、SN、分类、单位与价格
- **语音开单** - 浏览器语音识别结合 AI 语义解析，自动匹配商品、数量与单据类型
- **出入库开单** - 入库与出库分开展示，支持扫条形码匹配商品，凭证照片必传，提交后实时更新库存与台账
- **AI 选品** - 输入活动场景、预算与份数自动匹配商品生成奖项方案；档位与份数按硬约束执行，无解时返回冲突提示，确认后可自动调整
- **选品中心** - 收藏 AI 方案或自主搭配奖项商品，总成本按零售货值核算并加粗红字展示，记录支持手动修改与删除
- **实时库存** - 库存清单、分类统计、补货提醒、扫码盘点与导出
- **库存台账** - 入库、出库、盘点记录可追溯，支持搜索、筛选与 CSV 导出
- **经营统计** - 金额与数量趋势、库存结构、热销商品、客户/渠道贡献
- **多账号隔离** - 每个工作区独立保存商品、库存、台账、成员、品牌与 MCP 密钥
- **多租户配置** - 注册时填写门店或企业名称即创建独立工作区，可改名、查看统计并导出本工作区数据
- **首用引导** - 首次登录自动展示聚光灯引导，桌面与移动端分别适配，可随时重新查看
- **手机号注册** - 注册即创建独立工作区和管理员账号，注册完成自动登录
- **品牌主题** - 7 套主题，支持深色、纯白与跟随系统；Logo 统一 PNG，可下载并以系统名称命名
- **MySQL 持久化** - 使用平台 MySQL，未配置时回退本地 SQLite
- **MCP 服务** - 提供商品、库存、台账和经营数据查询，支持 API Key、账号密码与令牌鉴权
- **桌面安装** - 支持电脑和手机浏览器添加到桌面，图标与系统 Logo 同步
- **飞书通知** - 出入库开单、库存盘点和商品维护发送通知

---

## 在线体验

**预览地址**：[https://8000-5c9a99f637d46738.code.cosmoplat.cn](https://8000-5c9a99f637d46738.code.cosmoplat.cn)

### 演示账号

- 账号：`demo`
- 密码：`123456`
- 权限：管理员，可访问系统设置、成员管理、数据存储与 MCP API Key

登录页支持手机号注册。注册后会创建独立工作区，不会影响演示账号和管理账号的数据。

---

## 技术栈

### 前端技术

| 技术 | 版本 | 说明 |
|------|------|------|
| Vue 3 | 3.5.13 | 渐进式 JavaScript 框架 |
| Vue Router | 4.5.0 | 前端路由 |
| Vite | 6.0.7 | 前端构建工具 |
| CSS Variables | - | 主题与品牌变量 |
| Web Speech API | - | 浏览器语音识别 |
| Service Worker | - | PWA 与桌面安装 |

### 后端技术

| 技术 | 版本 | 说明 |
|------|------|------|
| Node.js | 22+ | 运行时 |
| Express | 4.21.2 | Web 服务与 API |
| MySQL | 8.x | 平台持久化数据库 |
| mysql2 | 3.x | MySQL 驱动 |
| node:sqlite | Node 22 | 本地 SQLite 回退 |
| Tesseract | 5.x | 本地 OCR |
| OpenAI 兼容接口 | - | 视觉识图与语音语义解析 |
| SSE | - | 三端实时同步 |
| S3 SDK | 3.x | 云端快照存储 |

---

## 快速开始

### 环境要求

- Node.js >= 22
- npm >= 9
- MySQL 8（平台自动写入 `.cosmocode/database.env`）

### 安装依赖

```bash
npm install
```

### 构建并启动

```bash
npm run build
./start.sh
```

服务默认监听 `0.0.0.0:8000`。

停止服务：

```bash
./stop.sh
```

开发模式：

```bash
npm run dev
```

### 访问应用

- 地址：`http://127.0.0.1:8000`
- 演示账号：`demo / 123456`，管理员权限
- 管理账号：部署时初始化，登录页不展示

---

## 功能模块

<table>
  <tr>
    <td width="50%">
      <h4>经营总览</h4>
      <ul>
        <li>今日销售额、单据数量与毛利</li>
        <li>库存总值、库存总量与商品种类</li>
        <li>出入库趋势、分类结构与近期台账</li>
      </ul>
    </td>
    <td width="50%">
      <h4>商品管理</h4>
      <ul>
        <li>商品档案、型号、参数与简介</li>
        <li>41 个常用商品分类</li>
        <li>最多 6 张商品照片与封面设置</li>
        <li>库存与进价双向排序</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td>
      <h4>AI 识图</h4>
      <ul>
        <li>最多 3 张包装图合并识别</li>
        <li>OCR 与视觉模型结合</li>
        <li>字段一键填入与手动修正</li>
        <li>按分类列表归一化识别结果</li>
      </ul>
    </td>
    <td>
      <h4>语音开单</h4>
      <ul>
        <li>浏览器连续语音识别</li>
        <li>AI 语义纠错与商品匹配</li>
        <li>识别文本可编辑后重新解析</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td>
      <h4>出入库开单</h4>
      <ul>
        <li>入库、出库分开展示</li>
        <li>商品搜索、分类筛选与购物车</li>
        <li>凭证照片必传</li>
        <li>提交后实时更新库存与台账</li>
      </ul>
    </td>
    <td>
      <h4>实时库存</h4>
      <ul>
        <li>库存汇总与低库存提醒</li>
        <li>分类库存统计</li>
        <li>补货与库存盘点</li>
        <li>库存清单导出</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td>
      <h4>库存台账</h4>
      <ul>
        <li>入库、出库、盘点记录</li>
        <li>按单号、商品、操作人搜索</li>
        <li>日期与类型筛选</li>
        <li>CSV 导出</li>
      </ul>
    </td>
    <td>
      <h4>经营统计</h4>
      <ul>
        <li>金额与数量趋势</li>
        <li>出库、入库两条折线</li>
        <li>库存结构与热销排行</li>
        <li>客户/渠道贡献</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td>
      <h4>AI 选品</h4>
      <ul>
        <li>输入场景、预算与份数生成奖项方案</li>
        <li>档位数量与份数硬约束</li>
        <li>无解冲突提示与确认自动调整</li>
        <li>方案一键收藏到选品中心</li>
      </ul>
    </td>
    <td>
      <h4>选品中心</h4>
      <ul>
        <li>收藏 AI 方案与自主搭配</li>
        <li>总成本按零售货值核算</li>
        <li>预算 80%~120% 区间校验</li>
        <li>记录手动修改与明细查看</li>
      </ul>
    </td>
  </tr>
</table>

### 系统管理

- 品牌名称、副标题、Logo 与主题
- 7 套主题：薄荷绿、海盐蓝、暖沙棕、雾紫、深色、纯白、跟随系统
- 账号安全、成员管理、首用引导与桌面安装
- 工作区与多租户：工作区名称、编号、成员与数据统计、本工作区 JSON 导出
- MySQL 存储状态；本地快照与云端同步仅平台工作区可执行
- 数据导出、数据库备份与版本记录
- 手机号注册、门店名称与独立工作区

---

## MCP 服务

项目内置远程 HTTP MCP，提供只读业务查询。

### 配置

- 配置文件：`mcp/qingzhou-inventory.mcp.json`
- 接入说明：`mcp/README.md`
- 地址：`https://8000-5c9a99f637d46738.code.cosmoplat.cn/mcp`

### 鉴权方式

| 方式 | 参数 |
|------|------|
| API Key | `?api_key=qzm_...`、`X-Api-Key`、`Authorization: Bearer` |
| 账号密码 | `?username=手机号或账号&password=密码` |
| 账号令牌 | `?token=qzt_...` |
| Header | `X-Mcp-Username` + `X-Mcp-Password` |

管理员可在左侧「系统设置」下方点击「生成 MCP API Key」。密钥绑定当前账号工作区，明文只展示一次，数据库保存 SHA-256 哈希。

### 工具

| 工具 | 功能 |
|------|------|
| `list_products` | 商品列表、关键词、分类、低库存筛选 |
| `get_product` | 按 ID 或编码查询商品详情 |
| `inventory_summary` | 商品数、库存、库存成本、零售货值与低库存数量 |
| `list_categories` | 分类商品数、库存数量与库存成本 |
| `list_records` | 入库、出库、盘点台账查询 |
| `sales_summary` | 日期范围金额、数量与热销排行 |
| `list_gift_plans` | 选品中心收藏方案、奖项明细与总成本 |

所有工具均为只读查询，按账号工作区隔离。

---

## 项目截图

### 经营总览

![经营总览](docs/screenshots/dashboard.jpg)

### 商品管理

![商品管理](docs/screenshots/products.jpg)

### 开单中心

![开单中心](docs/screenshots/orders.jpg)

### 经营统计

![经营统计](docs/screenshots/stats.jpg)

---

## 数据库与迁移

数据库连接信息由 `.cosmocode/database.env` 提供：

```env
MYSQL_HOST=
MYSQL_PORT=
MYSQL_DATABASE=
MYSQL_USER=
MYSQL_PASSWORD=
MYSQL_URL=
```

检测到 MySQL 配置时，后端使用 MySQL；未配置时回退本地 SQLite。

从 SQLite 迁移到 MySQL：

```bash
node server/migrate-sqlite-to-mysql.js
```

迁移内容：用户、设置、账号品牌、商品与库存台账。

---

## 配置说明

### 环境变量

复制 `.env.example` 为 `.env` 后填写。

| 变量 | 说明 |
|------|------|
| `DATA_DIR` | 数据目录，默认 `./data` |
| `PORT` | 服务端口，默认 `8000` |
| `PUBLIC_BASE_URL` | 公网访问地址与飞书图片域名 |
| `MCP_API_KEY` | MCP 环境级 API Key |
| `MCP_OWNER_USERNAME` | API Key 模式绑定的工作区账号 |
| `MCP_TOKEN_SECRET` | MCP 账号令牌签名密钥 |
| `VISION_API_BASE_URL` / `VISION_API_KEY` / `VISION_MODEL` | 视觉模型配置 |
| `MCAI_LLM_BASE_URL` / `MCAI_LLM_API_KEY` / `MCAI_LLM_MODEL` | 平台模型配置 |
| `VISION_DISABLED` | 设为 `1` 时仅使用 OCR |
| `FEISHU_WEBHOOK_URL` | 飞书群机器人 Webhook |
| `FEISHU_NOTIFY_ACCOUNT` | 需要通知的账号 |
| `S3_BUCKET` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | S3 兼容存储 |
| `S3_ENDPOINT` / `S3_REGION` / `S3_PREFIX` / `S3_FORCE_PATH_STYLE` | S3 连接参数 |

---

## 项目结构

```text
qingzhou-inventory/
├── src/
│   ├── components/         通用与业务组件
│   ├── views/              总览、商品、开单、库存、台账、统计、设置
│   ├── lib/                API、格式化、图片、语音、主题、PWA 工具
│   ├── App.vue             应用外壳与导航
│   ├── router.js           路由
│   └── store.js            全局状态与实时同步
├── server/
│   ├── index.js            API、认证、开单、库存与设置
│   ├── db.js               数据入口、表结构与账号初始化
│   ├── mysql-config.js     MySQL 配置读取
│   ├── mysql-sync.js       MySQL 同步适配层
│   ├── mysql-worker.js     MySQL 查询工作线程
│   ├── migrate-sqlite-to-mysql.js  SQLite 数据迁移
│   ├── mcp.js              MCP JSON-RPC 服务
│   ├── mcp-token.js        MCP 账号令牌生成
│   ├── ocr.js              本地 OCR
│   ├── vision.js           视觉模型识别
│   ├── voice-ai.js         语音语义解析
│   ├── storage.js          快照与云端同步
│   ├── cloud-store.js      S3 对象存储
│   ├── cloud-restore.js    启动云端恢复
│   └── feishu.js           飞书通知
├── mcp/                    MCP 配置与接入说明
├── skills/                 MCP 业务技能文件
├── public/                 图标与 Service Worker
├── docs/                   交付文档与截图
├── data/                   上传图片、备份与 SQLite 回退数据库
├── start.sh                生产构建与启动
├── stop.sh                 停止服务
└── .env.example            环境变量模板
```

---

## 部署

### 启动

```bash
./start.sh
```

`start.sh` 会读取 `.env`、构建前端、检查云端恢复并启动服务。

### 停止

```bash
./stop.sh
```

### 健康检查

```bash
curl http://127.0.0.1:8000/api/public
```

---

## 交付文档

- `docs/轻舟进销存-V1.6.3-源程序文档.docx`
- `docs/轻舟进销存-V1.6.3-源程序鉴别材料.docx`
- `docs/轻舟进销存-V1.6.3-使用说明书.docx`
- `docs/README.md`

使用说明书包含商品、库存、开单、台账、统计、设置、MCP 和移动端截图。

---

## 安全说明

- `.env`、`.cosmocode/database.env`、`.git-credentials` 不提交到仓库
- MCP API Key 只保存 SHA-256 哈希，明文只在生成时展示
- 密码使用 scrypt 加盐哈希
- 注册账号必须使用中国大陆 11 位手机号
- 不同工作区严格隔离，工作区管理员只能导出本工作区数据
- 全库备份与云端同步仅平台工作区可用
- 飞书通知仅覆盖出入库、库存盘点和商品维护

---

## 仓库地址

- GitHub：https://github.com/David-Lee-Q/qingzhou-inventory
- GitLab：http://gitlab.cosmoplat.com/ecosystem/qingzhou-inventory

---

<div align="center">
  <p>轻舟进销存 · 让每一件货都心中有数</p>
</div>
