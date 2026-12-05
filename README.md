# WeKan for Dopame OS

在 Dopame OS 桌面使用 WeKan，通过看板、列表和卡片管理工作。应用自带数据库和运行依赖。同一看板可以开在两个窗口中实时更新。

## 安装与首次使用

1. 使用 **Linux x86_64 Dopame OS**。在提交仓库的 Actions 构建产物中下载 `package-<提交 SHA>`。下载独立验收包时，文件名为 `WeKan-Dopame-linux-x64.tar`。
2. 用文件管理器解压，把含有 `package.json`、`web/`、`backend/` 的目录命名为 `wekan`，放进主目录下的 `.local/share/acde/packages/`。文件管理器需要显示隐藏文件夹。目录最终应为 `~/.local/share/acde/packages/wekan/package.json`。
3. 从应用列表打开 **WeKan**。若桌面在复制包之前已经打开，重新登录 Dopame 后再打开应用。首次启动会在应用数据目录解包并初始化 SQLite。看到 **Preparing the local board database…** 时等待登录页出现。
4. 在 **Register** 填入用户名、邮箱格式的地址和密码。使用本地测试地址（例如 `qa@example.test`）即可完成验收，无需设置邮件服务。随后可以用同一个用户名和密码登录。

安装包已包含 Node.js、FerretDB、SQLite 以及原生模块。在 Dopame OS 中使用预构建包无需运行终端命令。更新时替换 `packages/wekan` 目录。账号、看板和附件位于 Dopame 的应用数据目录，检查点位于该用户的 WeKan 页面存储中。

## 核心功能怎么验

建议用两块独立的测试板把以下流程各走一遍。第二窗口需提前打开，观察变更时保持该窗口所在页面。

1. **账号。** 新建本地账号，退出，再从 **Sign In** 登录。
2. **建板、建列表、拖卡及重开。** 点 **Add Board**，建立 `待处理` 和 `已验证` 两列。新建两张卡，把目标卡拖入 `已验证`。关闭全部 WeKan 窗口后重新打开，确认卡片仍在该列。需要键盘操作时可通过 **Board tools → Move card** 选中卡片和目标列。
3. **双窗口同步。** 在看板顶部点 **New window**。在首窗创建或移动卡，再切到第二窗确认同一张卡已出现或换列。第二窗保持打开即可收到更新。
4. **卡片详情。** 打开卡片，在 **Labels** 添加命名标签，设置截止日期，新建带条目的清单，发一条评论。通过 **添加附件 → 从本机上传** 上传 PNG 或 JPEG，点缩略图确认可预览。关闭全部窗口再重开，逐项读回。
5. **筛选。** 给两张卡中的一张打上命名标签，打开 **Filter** 勾选该标签。确认另一张卡隐藏，再用 **Clear filters** 恢复。

## 总管能操作

可以把上面五步交给总管。Dopame 适配为建板、建列、建卡、卡片菜单、标签、截止日期、清单、评论、图片上传和筛选提供可读的控件名称。移动卡片可用 **Board tools → Move card**，其中有 **Card to move**、**Destination list** 和 **Move selected card**。给总管一张实际存在的测试图片，方便核对上传后的缩略图。

## 总管能调用

应用在 [acde.config.jsonc](acde.config.jsonc) 中声明动作名称、参数、输出和写入风险。动作使用当前 WeKan 会话及上游权限。先在 WeKan 登录。总管侧的调用和写入审批需要评测桌面提供动作接口。

| 验收流程 | 动作和成功条件 |
| --- | --- |
| 建板、建列、新建及移动卡片 | `create_wekan_board`、`create_wekan_list`、`create_wekan_card`、`move_wekan_card`。用 `read_wekan_board` 读回目标列。 |
| 两窗实时同步 | `open_wekan_board` 打开同一看板，再调用一次并传 `newWindow: true`。用创建或移动动作改一张卡，两个窗口应显示同一结果。 |
| 卡片字段与评论 | `create_wekan_label`、`label_wekan_card`、`set_wekan_card_due_date`、`add_wekan_card_checklist` 和 `add_wekan_card_comment`。用 `read_wekan_card` 读回。图片通过界面上传，读取动作列出附件名称。 |
| 按标签筛选 | 用 `read_wekan_board` 查标签 ID，再调用 `filter_wekan_board_by_label`。结果返回命中的卡，当前窗口使用 WeKan 的标签筛选打开看板。 |

总管可以用 `list_wekan_boards` 获取当前账号加入的看板 ID。开发态可通过 `acdev action wekan <动作名> '<JSON 参数>'` 调用这些动作。

## 新功能

打开一块已登录的看板，点顶部 **Board tools**。每项功能可以单独验收。

| 功能 | 用途 | 验收方法 |
| --- | --- | --- |
| **Card readiness** 卡片就绪检查 | 按列表查找缺少负责人、截止日期或标签的卡，直接打开卡片补齐。 | 选择有两张卡的列表，只为其中一张填齐三项。检查计数、缺失字段和跳转。 |
| **Shift due dates** 工作日改期 | 列表延期时，一次预览多张卡的新日期，再选择实际要更新的卡。按本地时区保留时刻，跳过周六和周日。 | 将周五和下周一各设为一张卡的截止日期，预览推迟一个工作日，只勾选周五那张。读回周一同一时刻，另一张卡维持原日期。每次预览最多 100 张有截止日期的卡。 |
| **Compare with checkpoint** 看板检查点对比 | 在交接时保存当前看板状态，下次打开集中核对卡片新增、移出、移列、改名和截止日期变化。 | 保存检查点，移动一张卡并给另一张改日期，关闭应用重开。检查两项变化及卡片链接。一个账号在每块板上可保存一个本地检查点。 |
| **Anonymous overview** 匿名看板概览 | 共享当前窗口时仅展示每列的卡片数、已分配数、有截止日期数和有标签数，适用于快速汇报。 | 用一块含实际标题与成员的测试板打开概览，核对统计，并确认窗口中的板名、列名、卡名和成员信息被隐藏。关闭后返回正常看板。概览只覆盖当前打开的窗口。 |

## 与上游的差异

基于赛事指定的 [WeKan v13.37](https://github.com/wekan/wekan/releases/tag/v13.37)，Meteor 3.6.1。上游子模块固定到 `b4d1da83d60a3aeae280f8a31df1feb59f775387`。[Star Hunter 项目卡](https://0x00.community/zh-CN/events/star-hunter/projects/#sh-025) · [MIT 许可证](LICENSE)

- [启动层](src/server.js) 使用 Bun。Meteor 继续使用上游随包的 Node.js 26.13.1，保留原生模块。FerretDB v1.116.0 使用 SQLite。Dopame、Meteor 和数据库通过私有 Unix 套接字通信。
- [打包适配](scripts/adapt-bundle.py) 提供离线字体回退，并替换归档看板、删除选中的归档看板和清空通知所用的浏览器确认框。Dopame 中由应用内对话框确认。
- [桌面桥接](public/dopame-bridge.js) 增加就绪进度、同看板多窗口、语义操作和总管动作。工作流固定上游归档的校验值。

## 已知限制

- 发行包仅支持 Dopame OS 的 Linux x86_64 桌面。应用为本机使用，两个窗口共享账号和后端。
- 邮件邀请、密码邮件、外部账号登录及跨设备部署需要各自的服务配置。比赛核心流程可离线使用。
- 看板工具使用上游会话权限。上游仅允许查看分配给自己的卡时，整板工具和整板读取动作可能拒绝访问。检查点只存于当前 Dopame 用户的应用页面存储。

## 从源码构建

Linux x86_64 构建机需要 Bun 1.4.5、acdev 1.2.3、Python 3、Git、curl、tar 和 gzip。工具链版本、下载校验和和构建产物见 [GitHub Actions 工作流](.github/workflows/check.yml)。

```sh
git submodule update --init
bun install --frozen-lockfile
bun run stage
acdev check --platform linux
acdev build
bun run test
```

- `.acde/` 是安装包目录。测试在临时数据目录冷启动包内服务，验证私有套接字、SQLite 和打过补丁的客户端。
- 使用 Codex 开发适配层、打包及验证。Node 和 FerretDB 许可证随包分发。 [Node.js 26.13.1](https://github.com/nodejs/node/tree/v26.13.1) · [FerretDB v1.116.0](https://github.com/wekan/FerretDB/releases/tag/v1.116.0)
