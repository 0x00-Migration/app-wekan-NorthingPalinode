# WeKan for Dopame OS

在 Dopame OS 桌面运行 WeKan 看板。保留上游 Meteor 界面、账号、卡片、附件和 DDP 实时同步。

## 原项目

使用 Star Hunter 项目卡指定的 [WeKan v13.37](https://github.com/wekan/wekan/releases/tag/v13.37)，上游子模块固定到 `b4d1da83d60a3aeae280f8a31df1feb59f775387`，许可证为 MIT。Meteor 版本为 3.6.1。[上游许可证](LICENSE)

## 改了什么

- [启动层](src/server.js) 启动官方发行包内的 Node.js 26.13.1 与 FerretDB v1.116.0。Dopame 通过私有 `3000.sock` 访问应用。启动层用 `meteor.sock` 转发 HTTP 和 DDP WebSocket，并通过 `db.sock` 接入 FerretDB。SQLite、附件和头像写入该应用的数据目录。
- [打包适配](scripts/adapt-bundle.py) 给发行包接入 Dopame 页面模块，并替换归档看板、删除选中的归档看板和清空通知的确认方式。构建校验固定上游发行包的 SHA-256。
- [桌面适配](public/dopame-bridge.js) 在冷启动时等待服务就绪。看板顶部的 **New window** 让第二个窗口打开同一页面。确认动作在应用内弹窗完成。
- Bun 负责 Dopame 启动层。Meteor 使用上游附带的 Node，因为直接运行官方 bundle 时 Bun 1.4.5 缺少 Meteor 引导依赖的 `Module._resolveFilename`。

## 构建和验证

目标为 Star Hunter 的 Linux x86_64 Dopame 桌面。首次构建需要 Bun 1.4.5、acdev 1.2.3、Python 3、Git、curl、tar 和 gzip。包内自带数据库，评测时可离线注册本地账号，附件保存在应用私有目录。环境准备及 acdev 的固定校验和见工作流。[构建工作流](.github/workflows/check.yml)

```sh
git submodule update --init
bun install --frozen-lockfile
bun run stage
acdev check --platform linux
acdev build
bun run test
acdev dev
```

`.acde/` 为安装包目录。测试命令用临时目录冷启动包内服务，并检查私有套接字、SQLite 和打过补丁的前端资源。要验证两个原生窗口，请在 Dopame 桌面启动应用。

## 核心功能怎么验

1. 打开应用，点 **Register** 创建本地账号。提交后进入看板首页。退出后用同一用户名和密码重新登录。
2. 点 **Add Board** 创建看板，建立两列和一张卡。把卡拖到第二列。关窗并重新打开同一看板，检查卡仍在第二列。
3. 在看板顶部点 **New window**。在一个窗口新建或移动卡。切换到另一个窗口，观察卡随之更新。
4. 打开卡片，设置标签和截止日期、新建清单、添加评论、上传图片。重开卡片逐项检查。
5. 让看板有一张带标签的卡和一张无标签的卡。从顶部打开 **Filter** 并选中标签，确认只显示带此标签的卡。

## AI 工具和依赖

使用 Codex 完成兼容层、打包和验证。发行包使用上游附带的 Node 与 FerretDB，许可证一并分发。 [Node.js 26.13.1](https://github.com/nodejs/node/tree/v26.13.1) · [WeKan 的 FerretDB v1.116.0](https://github.com/wekan/FerretDB/releases/tag/v1.116.0)
