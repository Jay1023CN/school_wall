<h1 align="center"><a href="https://jay1023cn.github.io/school_wall/"><img src="docs/public/readme/after-class.jpg" alt="校园墙 Campus Wall。午后阳光照着校园长廊。"></a></h1>

<p align="center"><strong>放学后，校园墙上见。</strong><br>发动态、点首歌，也留下一条建议。</p>

<p align="center"><a href="https://jay1023cn.github.io/school_wall/"><strong>在线体验 ↗</strong></a> &nbsp;·&nbsp; <a href="#界面预览">界面预览</a> &nbsp;·&nbsp; <a href="#本地启动">本地启动</a> &nbsp;·&nbsp; <a href="docs/README.md">文档</a></p>

## 界面预览

### 校园动态

从校园公告翻到同学的日常。发帖可以带图、发起投票或匿名发布，评论、收藏和关注都在这里。

[![校园动态双端预览。左侧是浅色桌面首页，右侧是深色手机首页。](docs/public/readme/campus-preview.jpg)](https://jay1023cn.github.io/school_wall/)

<details>
<summary>查看手机首页原图</summary>

<p align="center"><img src="docs/public/screenshots/mobile-preview.png" width="320" alt="深色手机首页，显示校园公告、签到、帖子和底部导航"></p>

</details>

### 广播点歌

挑播放日期，看看当天还有几个名额，也可以附一句祝福。审核通过的歌曲会出现在待播歌单里。

[![广播站点歌演示。右侧的演示页面显示可预约日期、剩余名额和待播歌单。](docs/public/readme/radio-preview.jpg)](https://jay1023cn.github.io/school_wall/radio.html)

[查看点歌页原图](docs/public/readme/radio.png)

### 从审核到发布

运营同学可以审核帖子和点歌、处理反馈、把采纳的建议登记到贡献墙，也可以在公众号工作台选帖、预览图文和同步草稿。

<details>
<summary>查看管理后台预览</summary>

[![后台的帖子审核页，显示待审和已发布记录，以及审核操作。](docs/public/readme/moderation-preview.jpg)](https://jay1023cn.github.io/school_wall/admin/)

</details>

> [!NOTE]
> 界面截图取自公开演示的示例数据，封面和广播站照片为生成配图。演示操作保存在当前浏览器，点「重新体验」可以重置。邮件、公众号同步和 AI 需部署后另行配置。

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
