# 用户指令记忆

本文件记录了用户的指令、偏好和教导，用于在未来的交互中提供参考。

## 条目

### 项目启动、构建与运行数据
- Date: 2026-11-12
- Context: Agent 在搭建「轻舟进销存」系统时发现
- Category: 构建方法 / 运维部署 / 环境配置
- Instructions:
  - 前端构建：`cd /workspace && npm run build`，产物输出到 `dist/`
  - 本地启动：`cd /workspace && PORT=8000 node --disable-warning=ExperimentalWarning server/index.js`；单进程同时提供前端页面、API、上传文件与 SSE 实时同步
  - 生产启动/停止脚本：`./start.sh` 与 `./stop.sh`，固定端口 8000；start.sh 返回 0 表示已运行或启动成功，返回 2 表示启动失败；stop.sh 用 ss 提取 PID 后终止
  - 启动日志在 `logs/server.log`、构建日志在 `logs/build.log`，PID 文件在 `run/server.pid`；禁止用 timeout 包裹服务启动，脚本已使用 nohup 脱离终端
  - 数据库使用 Node 内置 `node:sqlite`，数据文件位于 `data/inventory.db`；上传图片在 `data/uploads/`；数据库备份在 `data/backups/`
  - 登录账号：管理账号 `openlabadmin` / `123456`；演示账号 `demo` / `123456`（演示数据归属 demo，openlabadmin 为独立空工作区）
  - 预览地址直接使用端口根路径，无需追加任何页面路径
  - 运行时数据目录 `data/` 已加入 `.gitignore`，不要提交数据库与上传文件

### 拍照识别能力依赖
- Date: 2026-11-12
- Context: Agent 为实现「拍照自动识别商品信息」接入 OCR 时发现
- Category: 环境配置 / 运维部署
- Instructions:
  - 拍照识别由服务端调用系统命令 `tesseract` 完成，接口为 `POST /api/ocr`，并发上限 2，单次超时 30 秒
  - 新环境部署前需安装系统依赖：`apt-get install -y tesseract-ocr tesseract-ocr-chi-sim tesseract-ocr-eng`
  - 服务启动日志会输出 `[ocr] ... ready` 或缺失提示；未安装时前端会提示手动填写，不影响其他功能

### 桌面应用（PWA）与图标
- Date: 2026-11-12
- Context: Agent 在实现 iOS 添加到主屏幕功能时发现
- Category: 构建方法 / 环境配置
- Instructions:
  - 站点清单由服务端 `/manifest.webmanifest` 动态生成，应用名称实时读取系统设置中的「系统名称」
  - PWA 图标位于 `public/icons/`：`apple-touch-icon.png`（iOS 180px）、`icon-192.png`、`icon-512.png`、`icon-maskable-512.png`、`icon.svg`；调整品牌 Logo 时需同步重新生成这些图片
  - Service Worker 位于 `public/sw.js`，负责缓存静态资源并提供离线壳；修改后需重新执行 `npm run build`
  - iOS 安装必须通过 HTTPS 访问：Safari 底部「分享」→「添加到主屏幕」；Android/Chrome 使用地址栏安装入口
  - iOS 会缓存已安装的桌面图标；更新图标后必须删除旧桌面图标并重新添加。项目同时提供版本化 `apple-touch-icon-*-v4.png`、根路径 `/apple-touch-icon.png` 和 manifest 图标，图标响应设置为 no-store

### 语音输入环境与行为
- Date: 2026-11-12
- Context: Agent 在优化语音输入识别完整度时发现
- Category: 环境配置 / 排错调试
- Instructions:
  - 语音转写仍由浏览器 Web Speech API 完成（Chrome / Edge 效果最佳），必须 HTTPS 且允许麦克风权限；当前平台未提供音频转写接口
  - 已启用候选识别（maxAlternatives=5）、连续聆听与约 5 秒静音自动结束；浏览器意外结束时自动重启识别，直到手动完成、静音超时或达到最长时长；iOS 同样自动重启
  - 语义解析由服务端 `/api/voice/parse` 调用平台文本模型，结合当前账号商品目录纠正同音字/错字并解析数量、类型与多商品；失败时回退本地规则解析
  - 开单页与快捷开单均支持编辑识别文本后点击「重新解析」；开单页重新解析会先移除本次语音加入的商品，避免重复
  - 品牌 Logo 规范源为 `public/icons/icon.svg`：页面内 `BrandMark.vue` 直接引用该文件，标签页图标使用同一 SVG，`/favicon.ico` 也由同一图形生成
  - 更新 Logo 时需同步重新生成 `public/icons/` 下图片、更新 HTML 中的版本参数并升级 `sw.js` 缓存版本，避免浏览器继续使用旧标签页图标

### 账号工作区与演示数据隔离
- Date: 2026-11-12
- Context: Agent 按要求新增演示账号并迁移历史演示数据时发现
- Category: 数据迁移 / 权限协作
- Instructions:
  - 账号体系：`openlabadmin` / `123456` 为管理账号，`demo` / `123456`（显示名「演示账号」）为演示账号；旧 `admin` 账号已不存在
  - `users`、`products`、`records` 均通过 `owner_id` 划分工作区：管理账号使用自己的工作区，演示账号使用独立工作区；新建成员继承创建者的 `owner_id`
  - 历史无归属数据在启动迁移时统一归入 demo 工作区；迁移前自动备份到 `data/backups/pre-account-scope-*.db`
  - 数据库初始化不再生成任何商品/台账 mock 数据；openlabadmin 工作区保持为空，演示数据仅存在于 demo 工作区

### 云端持久化与快照恢复
- Date: 2026-11-12
- Context: Agent 为实现数据云端存储与持久化时发现
- Category: 运维部署 / 数据可靠性
- Instructions:
  - 数据默认存放在 `DATA_DIR`（默认 `/workspace/data`）下的 SQLite（WAL 模式）；设置 `.env` 的 `DATA_DIR` 可指向持久化云盘挂载点
  - 服务启动时会检查本地快照：数据库文件缺失时自动从 `data/backups/` 最新 `.db` 快照恢复
  - `start.sh` 会先加载项目根目录 `.env`，再执行 `server/cloud-restore.js`：本地数据库缺失且已配置 S3 时，从云端 `latest.db` 恢复；恢复失败会阻止启动，避免空库覆盖云端
  - S3 兼容配置：`S3_BUCKET`、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`、`S3_REGION`、`S3_ENDPOINT`、`S3_PREFIX`、`S3_FORCE_PATH_STYLE`；模板见 `.env.example`
  - 云端对象为 `<prefix>/latest.db` 与 `<prefix>/daily/YYYY-MM-DD.db`，每 5 分钟或数据变更后约 15 秒同步；桶必须设置为私有
  - 本地每小时检查并生成自动快照（间隔可由 `LOCAL_SNAPSHOT_INTERVAL_MS` 调整），设置页提供立即备份、同步状态与手动云端同步（仅管理员）

### AI 识图模型（拍照识别增强）
- Date: 2026-11-12
- Context: Agent 为提升拍照识别字段完整度接入视觉模型时发现
- Category: 环境配置 / 运维部署
- Instructions:
  - 识图由服务端 `server/vision.js` 调用 OpenAI 兼容的 `chat/completions` 视觉接口，前端上传图片后由服务端完成识别，API Key 不下发浏览器
  - 配置优先级：`VISION_API_BASE_URL` + `VISION_API_KEY` + `VISION_MODEL`；未配置时尝试平台 `MCAI_LLM_*`，再尝试 `OPENAI_API_KEY` + `VISION_MODEL`
  - 默认并行执行 OCR 与 AI 识图，AI 字段优先、OCR 补全；AI 失败时自动回退到 OCR
  - 可用 `VISION_DISABLED=1` 强制只用 OCR，`VISION_TIMEOUT_MS` 控制超时；不得在日志或接口响应中输出 API Key、Base URL

### 出入库拍照留档规则
- Date: 2026-11-13
- Context: 用户明确要求出入库必须上传照片
- Instructions:
  - 入库/出库提交必须包含照片；无照片时前端提交按钮禁用并提示，服务端 `POST /api/records` 返回 400
  - 商品期初库存大于 0 时必须至少上传一张商品照片，期初入库记录使用第一张商品照片作为凭证

### 飞书通知与数据测试账号规则
- Date: 2026-11-13
- Context: 用户要求配置 openlabadmin 数据变动飞书通知，并强调测试不得污染主账号
- Instructions:
  - 飞书 Webhook 配置在未提交的 `.env` 中：`FEISHU_WEBHOOK_URL`、`FEISHU_NOTIFY_ACCOUNT=openlabadmin`；不要把真实 Webhook 写入代码或提交到仓库
  - 仅在 openlabadmin 工作区（owner_id 对应账号）发生商品新增/编辑/停用、库存盘点、入库/出库单据时发送飞书通知；demo 工作区变动不发送
  - 绝对不要使用 openlabadmin 账号做功能测试或数据测试；需要修改数据时只能使用 demo/试用账号，测试后清理测试数据
  - 测试飞书通知时使用 `sendFeishuTest('演示账号')` 直接发送测试消息，或使用 demo 账号操作，禁止通过 openlabadmin 制造测试数据

### 飞书商品卡片与缩略图
- Date: 2026-11-13
- Context: 新增商品通知改为完整信息卡片
- Instructions:
  - 新增商品通知使用飞书互动卡片，包含商品全部字段、备注、操作人与创建时间
  - 卡片内嵌图片需要 `FEISHU_APP_ID` / `FEISHU_APP_SECRET` 获取 tenant_access_token 后调用图片上传接口换 `img_key`；只有 Webhook 时降级为「查看商品缩略图」按钮
  - 卡片中的图片外链使用 `PUBLIC_BASE_URL` 拼接；测试只使用 demo 账号或 `sendFeishuProductCardTest`，不得修改 openlabadmin 数据

### 品牌设置按账号隔离
- Date: 2026-11-18
- Context: Agent 将系统品牌配置改为仅对当前账号工作区生效时发现
- Category: 工作流协作 / 环境配置
- Instructions:
  - 系统名称、副标题、默认预警库存、主题与 Logo 按 `owner_id` 存储在 `user_settings` 表；`settings` 表仅保留 `auth_secret` 等全局配置
  - 登录后的 `/api/settings` 只返回当前账号工作区的品牌配置；未登录的 `/api/public`、PWA manifest 与登录页始终使用默认品牌
  - 历史全局品牌配置在首次启动时自动迁移到 `openlabadmin` 工作区，其他账号保持默认
  - 品牌设置仅管理员可修改；系统设置、修改密码、成员新增/编辑/停用均不发送飞书通知
  - 做品牌设置验证时优先使用隔离服务（自定义 `PORT` 与 `DATA_DIR`）；验证后不要在生产 8000 上直接改主题或 Logo，避免影响用户正在使用的预览

### MySQL 持久化与迁移
- Date: 2026-11-23
- Context: Agent 将本地 SQLite 数据迁移到平台 MySQL 并切换运行时数据层时发现
- Category: 运维部署 / 构建方法
- Instructions:
  - MySQL 连接信息由 `.cosmocode/database.env` 提供；每次修改数据库相关代码前先读取该文件，禁止把账号密码写入源码或记忆
  - 检测到 MySQL 配置时 `server/db.js` 使用 `server/mysql-sync.js` 的同步适配层；未配置时回退本地 SQLite
  - 同步适配层通过 worker 连接 MySQL，负责 SQLite 语法转换、事务、`key`/`role` 保留字转义和 `VACUUM INTO` JSON 快照
  - SQLite 数据迁移命令：`node server/migrate-sqlite-to-mysql.js`；迁移会清空同名表并按原 ID 导入用户、设置、商品与台账
  - MySQL 模式下启动时跳过 SQLite 云端恢复；本地备份为 JSON 快照
  - 修改数据层后用 demo 账号验证读、写、事务回滚与工作区隔离，再重启生产

### 多租户工作区与隔离测试
- Date: 2026-12-14
- Context: Agent 新增首用引导与多租户配置时发现
- Category: 运维部署 / 环境配置 / 排错调试
- Instructions:
  - `tenants` 表以 `owner_id` 作为工作区 ID，启动时自动为现有账号补建；`PLATFORM_TENANT_USERNAME`（默认 `openlabadmin`）对应工作区计划为 `platform`
  - 全库备份与 S3 云端同步仅平台工作区管理员可用；独立工作区管理员只能导出本工作区 JSON 数据
  - 隔离测试或本地开发设置 `QINGZHOU_DB=sqlite` 可强制回退本地 SQLite，避免写入生产 MySQL
