<h1 align="center"><a href="https://jay1023cn.github.io/school_wall/"><img src="docs/public/readme/banner.svg" width="100%" alt="校园墙 Campus Wall：校园动态、广播点歌和共建反馈"></a></h1>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-20%2B-FF6B9D?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20+">
  <img src="https://img.shields.io/badge/Express-API-A78BFA?style=for-the-badge&logo=express&logoColor=white" alt="Express">
  <img src="https://img.shields.io/badge/MySQL-数据库-3B82F6?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL">
  <img src="https://img.shields.io/badge/前端-原生_HTML%2FCSS%2FJS-F59E0B?style=for-the-badge" alt="原生 HTML、CSS、JavaScript">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache_2.0-10B981?style=for-the-badge" alt="Apache License 2.0"></a>
</p>

<p align="center">
  <a href="https://jay1023cn.github.io/school_wall/"><img src="docs/public/readme/btn-demo.png" width="266" alt="在线体验，浏览校园动态"></a>
  <a href="#本地启动"><img src="docs/public/readme/btn-start.png" width="266" alt="本地启动，搭建自己的校园墙"></a>
  <a href="docs/README.md"><img src="docs/public/readme/btn-docs.png" width="266" alt="项目文档，查找功能与配置"></a>
</p>

> 一个可以自己部署的校园社区：同学发帖、点歌、提建议，运营同学在后台审核，再同步到公众号。

<a id="能做什么"></a>
<h2 align="center"><img src="docs/public/readme/section-features.png" width="600" alt="能做什么"></h2>

<p align="center">
  <img src="docs/public/readme/feat-feed.png" width="266" alt="校园动态：发帖可带图片、投票或匿名，能评论、收藏和关注">
  <img src="docs/public/readme/feat-radio.png" width="266" alt="广播点歌：选时段和日期，看剩余名额，留一句祝福">
  <img src="docs/public/readme/feat-mod.png" width="266" alt="内容审核：审核帖子与点歌，处理用户反馈">
  <img src="docs/public/readme/feat-co.png" width="266" alt="共建反馈：把采纳的建议登记到贡献墙">
  <img src="docs/public/readme/feat-wx.png" width="266" alt="公众号同步：选帖、预览图文，同步到草稿">
  <img src="docs/public/readme/feat-self.png" width="266" alt="自行部署：Node.js 加 MySQL，写入走事务与幂等处理">
</p>

<a id="界面预览"></a>
<h2 align="center"><img src="docs/public/readme/section-preview.png" width="600" alt="界面预览"></h2>

<p align="center"><a href="https://jay1023cn.github.io/school_wall/"><img src="docs/public/readme/shot-home.png" width="830" alt="桌面首页：校园公告、帖子列表、每日签到和天气"></a><br><sub><b>首页</b>　公告、帖子、签到和天气放在一屏。</sub></p>

<p align="center"><a href="https://jay1023cn.github.io/school_wall/radio.html"><img src="docs/public/readme/shot-radio.png" width="830" alt="点歌页：播放日期卡、剩余名额和待播歌单"></a><br><sub><b>广播点歌</b>　选时段和日期，审核通过后进入待播歌单。</sub></p>

<p align="center"><a href="https://jay1023cn.github.io/school_wall/admin/"><img src="docs/public/readme/shot-moderation.png" width="830" alt="后台帖子列表：审核状态、查看与审核操作"></a><br><sub><b>审核后台</b>　运营同学在这里审帖、审点歌、处理反馈。</sub></p>

<details>
<summary>查看手机深色界面</summary>

<p align="center"><img src="docs/public/readme/mobile.png" width="320" alt="深色手机首页，显示校园公告、签到、帖子和底部导航"></p>

</details>

> [!NOTE]
> 界面来自公开演示，使用示例数据。演示操作保存在当前浏览器，点「重新体验」可以重置。邮件、公众号同步和 AI 需要部署后配置。

<a id="本地启动"></a>
<h2 align="center"><img src="docs/public/readme/section-start.png" width="600" alt="本地启动"></h2>

需要 **Node.js 20+、npm 和 MySQL**。

<p align="center">
  <img src="docs/public/readme/step-1.png" width="266" alt="第 1 步：安装，npm ci">
  <img src="docs/public/readme/step-2.png" width="266" alt="第 2 步：配置，cp config/env.example .env">
  <img src="docs/public/readme/step-3.png" width="266" alt="第 3 步：启动，npm start">
</p>

已有 `.env` 时直接编辑，保留原配置。完整过程：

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

<details>
<summary>创建第一个管理员</summary>

在私有配置中填写 `INITIAL_ADMIN_USERNAME`、`INITIAL_ADMIN_PASSWORD`（至少 12 位），再运行 `npm run admin:create`。昵称可通过 `INITIAL_ADMIN_NICKNAME` 设置。已有账号会被保留。完整变量见[配置样例](config/env.example)。

</details>

<a id="架构与开发"></a>
<h2 align="center"><img src="docs/public/readme/section-architecture.png" width="600" alt="架构与开发"></h2>

<p align="center"><img src="docs/public/readme/arch.png" width="800" alt="架构：前端到 Express 路由、服务层、MySQL，后台任务保存在数据库"></p>

前端使用原生 HTML、CSS 和 JavaScript，Express 负责 API，MySQL 保存业务数据。点歌、发帖和评论等写入使用事务与幂等处理。

| 入口 | 用途 |
| :--- | :--- |
| [frontend/](frontend/) → [public/](public/) | 页面源码与运行镜像 |
| [server.js](server.js) · [app.js](app.js) · [routes/](routes/) | 服务生命周期、HTTP 组装与业务接口 |
| [services/](services/) · [jobs/](jobs/) | 业务逻辑与后台任务 |
| [架构与维护](docs/ARCHITECTURE.md) · [源码索引](docs/PROJECT_INDEX.md) | 查找功能入口、部署与回滚流程 |

<details>
<summary>展开详细架构图</summary>

![校园墙前端、Express 路由、服务层、后台任务与 MySQL 的关系](docs/architecture-overview.png)

</details>

<details>
<summary>常用命令</summary>

| 命令 | 用途 |
| :--- | :--- |
| `npm run dev` | 监听服务端文件变化 |
| `npm run sync:frontend` · `npm run check:mirrors` | 同步并核对运行镜像 |
| `npm run check:privacy` · `npm run check:deployment` | 检查公开内容和部署流程 |
| `npm test` | 运行项目回归检查 |
| `npm run build` | 生成静态文件和哈希清单 |
| `npm run build:demo` | 构建独立的浏览器演示 |

部署需要显式设置 `DEPLOY_REPO_URL`。演示用法与公开范围见 [GitHub Pages 演示](docs/PAGES_DEMO.md)和[公开快照说明](docs/PUBLIC_RELEASE.md)。

</details>

<a id="文档与参与"></a>
<h2 align="center"><img src="docs/public/readme/section-docs.png" width="600" alt="文档与参与"></h2>

| 想做什么 | 去哪里 |
| :--- | :--- |
| 了解页面、接口和测试入口 | [源码索引](docs/PROJECT_INDEX.md) |
| 看运行方式、部署与回滚 | [架构与维护](docs/ARCHITECTURE.md) |
| 改页面配色和组件 | [视觉风格指南](docs/校墙整体视觉风格指南.md) |
| 配置公众号 | [项目文档](docs/README.md) |
| 反馈问题 | [Issue](https://github.com/Jay1023CN/school_wall/issues) |
| 提交修改 | [贡献说明](CONTRIBUTING.md) |
| 报告安全问题 | [安全报告渠道](SECURITY.md) |

README 的配图由 [readme_style.py](docs/readme_style.py)（横幅、章节条、卡片）和 [readme_art.py](docs/readme_art.py)（演示截图）生成。

项目使用 [Apache License 2.0](LICENSE)，分发时请保留 [NOTICE](NOTICE) 中的作者归属。
