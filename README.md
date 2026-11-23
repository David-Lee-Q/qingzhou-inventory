# 轻舟进销存

轻舟进销存是一套面向中小门店与仓库的轻量进销存系统，基于 Vue 3 + Express + SQLite 构建，支持多账号数据隔离、电脑与手机实时同步、AI 识图、语音开单、库存台账和经营统计。

当前版本：`1.6.3`

## 功能

- 商品管理
  - 商品名称、编码、分类、单位、规格、型号、参数、简介、条码、SN、进价、售价、预警库存
  - 41 个常用分类，按拼音排序
  - 商品照片最多 6 张，支持相册多选、异步上传、封面设置
  - 列表支持库存与进价双向排序
- AI 识图
  - 最多 3 张包装图合并识别
  - 本地 OCR 与视觉模型结合，自动提取名称、规格、条码、SN、分类、单位与价格
  - 识别结果一键填入，可修改后重新保存
- 语音开单
  - 浏览器语音识别，结合 AI 语义解析匹配商品与数量
  - 识别文本可编辑后重新解析
- 出入库开单
  - 入库、出库分开展示
  - 必须上传凭证照片
  - 提交后实时更新库存与台账
- 实时库存
  - 库存清单、分类统计、补货提醒、库存盘点与导出
- 库存台账
  - 入库、出库、盘点记录可追溯
  - 支持搜索、筛选和 CSV 导出
- 经营统计
  - 金额与数量趋势，固定为出库、入库两条线
  - 库存结构、热销商品、客户/渠道贡献
- 系统设置
  - 按账号工作区隔离品牌名称、副标题、Logo、默认预警库存和主题
  - 7 套主题：薄荷绿、海盐蓝、暖沙棕、雾紫、深色、纯白、跟随系统
  - 账号安全、成员管理、桌面安装引导、数据存储、导出备份、版本记录
- 数据持久化
  - SQLite WAL、本地快照、S3 兼容云端同步与恢复
- 飞书通知
  - 仅出入库开单、库存盘点、商品维护发送通知
  - 系统设置、修改密码、成员操作不发送通知

## 技术栈

- 前端：Vue 3、Vue Router、Vite
- 后端：Express、Node.js `node:sqlite`
- 数据：SQLite WAL、S3 兼容对象存储
- 识别：Tesseract OCR、OpenAI 兼容视觉与文本模型
- 通知：飞书群机器人 Webhook
- PWA：Service Worker、桌面图标、favicon

Node.js 需要支持内置 `node:sqlite`，建议使用 Node.js 22 或更高版本。

## 快速开始

```bash
npm install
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

`npm run dev` 会先构建前端，再启动后端并托管 `dist`。

## 账号

- 演示账号：`demo / 123456`
- 管理账号：首次初始化时生成 `openlabadmin / 123456`，上线后请及时修改密码

演示账号与管理账号使用独立工作区，商品、库存、台账和品牌配置互不影响。

## 目录结构

```text
.
├── src/
│   ├── components/         通用与业务组件
│   ├── views/              经营总览、商品、开单、库存、台账、统计、设置
│   ├── lib/                API、格式化、图片、语音、主题、PWA 工具
│   ├── App.vue             应用外壳与导航
│   ├── router.js           路由
│   └── store.js            全局状态与实时同步
├── server/
│   ├── index.js            API、认证、开单、库存、设置
│   ├── db.js               SQLite 结构、迁移、账号初始化
│   ├── categories.js       商品分类与归一化
│   ├── ocr.js              本地 OCR 与字段解析
│   ├── vision.js           视觉模型识别
│   ├── voice-ai.js         语音语义解析
│   ├── storage.js          快照与云端同步
│   ├── cloud-store.js      S3 对象存储
│   ├── cloud-restore.js    启动云端恢复
│   └── feishu.js           飞书通知与商品卡片
├── public/                 图标、Service Worker
├── docs/                   交付文档与使用说明书
├── data/                   SQLite、上传图片、备份快照
├── start.sh                生产构建与启动
├── stop.sh                 停止服务
└── .env.example            环境变量模板
```

## 环境变量

复制 `.env.example` 为 `.env` 后按需填写。`.env` 不提交到仓库。

常用配置：

| 变量 | 说明 |
|---|---|
| `DATA_DIR` | 数据目录，默认 `./data` |
| `PORT` | 服务端口，默认 `8000` |
| `S3_BUCKET` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | S3 兼容存储配置 |
| `S3_ENDPOINT` / `S3_REGION` / `S3_PREFIX` / `S3_FORCE_PATH_STYLE` | S3 连接参数 |
| `CLOUD_SYNC_INTERVAL_MS` | 云端同步间隔，默认 5 分钟 |
| `VISION_API_BASE_URL` / `VISION_API_KEY` / `VISION_MODEL` | 视觉模型配置 |
| `MCAI_LLM_BASE_URL` / `MCAI_LLM_API_KEY` / `MCAI_LLM_MODEL` | 平台模型配置 |
| `VISION_DISABLED` | 设为 `1` 时仅使用 OCR |
| `FEISHU_WEBHOOK_URL` | 飞书群机器人 Webhook |
| `FEISHU_NOTIFY_ACCOUNT` | 需要通知的账号，默认 `openlabadmin` |
| `PUBLIC_BASE_URL` | 飞书卡片中的图片外链域名 |

## 数据与备份

- 数据库：`data/inventory.db`，使用 WAL 模式
- 上传图片：`data/uploads/`
- 本地快照：`data/backups/`
- 配置 S3 后，系统会生成 `latest.db` 与每日快照，并在启动时按需恢复
- 数据库缺失时，启动过程会优先尝试本地快照恢复

## 文档

- `docs/轻舟进销存-V1.6.3-源程序文档.docx`
- `docs/轻舟进销存-V1.6.3-源程序鉴别材料.docx`
- `docs/轻舟进销存-V1.6.3-使用说明书.docx`
- `docs/README.md`：交付文档说明与校验结果

## 页面路由

| 路由 | 页面 |
|---|---|
| `/` | 经营总览 |
| `/products` | 商品管理 |
| `/orders` | 开单中心 |
| `/inventory` | 实时库存 |
| `/ledger` | 库存台账 |
| `/stats` | 经营统计 |
| `/settings` | 系统设置 |
| `/login` | 登录 |

## 说明

- 出入库必须上传凭证照片，后端会再次校验
- 商品照片最多 6 张，AI 识图图片最多 3 张
- 品牌与主题按账号工作区保存，登录页和 PWA manifest 使用默认品牌
- 飞书通知仅覆盖出入库、库存盘点和商品维护
