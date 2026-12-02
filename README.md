<h1 align="center"><a href="https://jay1023cn.github.io/school_wall/"><img src="docs/public/readme/cover.png" alt="校园墙 Campus Wall，校园里的消息、交流和音乐"></a></h1>

<p align="center"><img src="docs/public/readme/stack.png" width="336" alt="Node.js 20+、Express 4、MySQL、Apache 2.0"></p>

<div align="center">

**[在线演示 ↗](https://jay1023cn.github.io/school_wall/)** &nbsp;·&nbsp; [界面预览](#界面预览) &nbsp;·&nbsp; [本地启动](#本地启动) &nbsp;·&nbsp; [文档](docs/README.md)

</div>

> 一套可自行部署的校园社区。学生可以发动态、回评论，也可以给广播站点一首歌。运营同学可以排歌单、整理公众号图文和处理反馈。

## 界面预览

### 校园动态

从首页看校园消息。帖子支持图片、投票与匿名发布，也可以收藏、关注和评论。签到积分和站内通知可以在个人页查看。

[![演示首页，示例帖子包括校园广播征歌与傍晚的操场](docs/public/screenshots/home-desktop-preview.png)](https://jay1023cn.github.io/school_wall/)

### 广播点歌

选歌和播放日期，附上想说的话。审核通过的请求会进入公开歌单。

[![广播点歌演示页，左侧选择时段和日期，右侧查看待播歌单](docs/public/readme/radio.png)](https://jay1023cn.github.io/school_wall/radio.html)

<details>
<summary><b>查看手机界面与管理后台</b></summary>

<p align="center"><img src="docs/public/screenshots/mobile-preview.png" width="320" alt="手机上的校园墙帖子流和底部导航"></p>

管理后台按角色分配权限，可审核帖子和点歌、处理公告与反馈，也可预览公众号图文并同步草稿。

![管理后台演示，左侧是功能入口，主区域显示项目概览](docs/public/screenshots/admin-preview.png)

</details>

> [!NOTE]
> 截图来自 2026-12-02 公开快照的演示，使用示例数据。评论、点歌和审核体验保存在当前浏览器，点「重新体验」可恢复初始状态。邮件、公众号同步和 AI 需自行部署后按需配置。

## 本地启动

需要 **Node.js 20+、npm 和 MySQL**。已有 `.env` 时直接编辑，保留原配置。

```bash
git clone https://github.com/Jay1023CN/school_wall.git
cd school_wall
npm ci
cp config/env.example .env
```

Windows PowerShell 用 `Copy-Item config/env.example .env`。在 `.env` 填写 MySQL 连接信息，为 `JWT_SECRET` 设置随机密钥，再启动服务。

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm start
```

默认在 [localhost:3000](http://localhost:3000) 打开。首次启动会初始化数据库，`.env.local` 可覆盖 `.env` 的同名配置。开发时使用独立数据库。

创建首个管理员时，在私有配置中填写 `INITIAL_ADMIN_USERNAME`、`INITIAL_ADMIN_PASSWORD`（至少 12 位），再运行 `npm run admin:create`。昵称可通过 `INITIAL_ADMIN_NICKNAME` 设置。已有账号会被保留。完整变量见[配置样例](config/env.example)。

## 架构与开发

前端使用原生 HTML、CSS 和 JavaScript。Express 负责 API，MySQL 保存业务数据。点歌、发帖和评论等写入使用事务与幂等处理，公众号同步和通知任务保存在数据库中。

| 入口 | 用途 |
| :--- | :--- |
| [frontend/](frontend/) → [public/](public/) | 页面源码与运行镜像 |
| [server.js](server.js) · [app.js](app.js) · [routes/](routes/) | 服务生命周期、HTTP 组装与业务接口 |
| [services/](services/) · [jobs/](jobs/) | 业务逻辑与后台任务 |
| [架构与维护](docs/ARCHITECTURE.md) · [源码索引](docs/PROJECT_INDEX.md) | 查找功能入口、部署与回滚流程 |

<details>
<summary><b>展开业务与技术架构图</b></summary>

![校园墙前端、Express 路由、服务层、后台任务与 MySQL 的关系](docs/architecture-overview.png)

</details>

| 命令 | 用途 |
| :--- | :--- |
| `npm run dev` | 监听服务端文件变化 |
| `npm run sync:frontend` · `npm run check:mirrors` | 同步并核对运行镜像 |
| `npm run check:privacy` · `npm run check:deployment` | 检查公开内容和部署流程 |
| `npm test` | 运行项目回归检查 |
| `npm run build` | 生成静态文件和哈希清单 |
| `npm run build:demo` | 构建独立的浏览器演示 |

部署需要显式设置 `DEPLOY_REPO_URL`。演示用法与公开范围见 [GitHub Pages 演示](docs/PAGES_DEMO.md)和[公开快照说明](docs/PUBLIC_RELEASE.md)。

## 参与与许可

使用 [Issue](https://github.com/Jay1023CN/school_wall/issues) 反馈问题，或按[贡献说明](CONTRIBUTING.md)提交修改。安全问题请走[安全报告渠道](SECURITY.md)。后台与公众号的配置入口见[项目文档](docs/README.md)。

项目使用 [Apache License 2.0](LICENSE)，分发时请保留 [NOTICE](NOTICE) 中的作者归属。
