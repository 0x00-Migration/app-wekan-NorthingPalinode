# WeKan for Dopame OS

在 Dopame OS 桌面使用 WeKan，通过看板、列表和卡片管理工作。应用自带数据库和运行依赖，启动层使用 Dopame OS 自带的 `flock` 和 `setpriv`。同一看板可以开在两个窗口中实时更新。

## 原项目

- [WeKan v13.37](https://github.com/wekan/wekan/releases/tag/v13.37)（Meteor 3.6.1），子模块 `upstream/` 固定提交 `b4d1da83d60a3aeae280f8a31df1feb59f775387`。[Star Hunter 项目卡](https://0x00.community/zh-CN/events/star-hunter/projects/#sh-025)
- [MIT 许可证](LICENSE)，随包保留 [Node.js 许可证](licenses/Node.js.txt) 与 [FerretDB 许可证](licenses/FerretDB.txt)。

## 改了什么

- [启动层](src/server.js)：由 Bun 入口层在应用数据目录首次解包并拉起随包的 FerretDB（SQLite 后端）与 Meteor Node.js 26.13.1，保留原生模块并代理同源 HTTP/DDP WebSocket。
- [打包适配](scripts/adapt-bundle.py)：移除 12 处外网 Google Fonts（Inter）以保持离线字体回退；将项目卡指出的归档看板、删除已归档看板与清空通知的 `window.confirm` 替换为应用内对话框；暴露标签筛选器桥接并注入桌面模块。
- [桌面桥接与工具](public/dopame-bridge.js)、[语义层](public/dopame-semantics.js)、[总管动作](public/dopame-actions.js) 与 [看板工具](public/dopame-board-tools.js)：增加启动就绪页、同看板多窗口、控件无障碍角色与名称、15 项总管动作及 4 项 **Board tools** 新增功能。

## 服务

- **随包携带**：Node.js 26.13.1、FerretDB v1.116.0（`--handler=sqlite`）及 WeKan Meteor bundle；SQLite 数据库、附件与状态目录全部写入应用私有数据目录。
- **现场安装**：无（本地核心看板与双窗实时同步完全离线可用）。
- **通信方式**：Dopame 窗口连接私有入口 `$ACDE_APP_SOCKETS/3000.sock`。各窗口共用应用数据目录 `.runtime/` 下的 Meteor 和 FerretDB 套接字。各窗口按沙箱挂载命名空间管理入口锁，读不到命名空间标识时按套接字目录的设备号和 inode 区分。服务子进程继承数据库所有者锁，启动进程意外退出时由 Linux 终止子进程，下一窗口在锁释放后接管。宿主移除套接字目录时，存活的入口进程会重建目录和套接字。关闭持有服务的窗口时，剩下的窗口会短暂等待接管。

## 安装与首次使用

1. 赛事从提交仓库重新构建 `.acde/` 安装包。自行安装时，可使用同一提交的 Actions 构建产物 `package-<提交 SHA>`。目标平台为 **Linux x86_64 Dopame OS**。
2. 用文件管理器解压，把含有 `package.json`、`web/`、`backend/` 的目录命名为 `wekan`，放进主目录下的 `.local/share/acde/packages/`。文件管理器需要显示隐藏文件夹。请在评测桌面登录后，由该用户自己复制和解压；自动部署也要用评测用户身份创建目录，不要用 root 创建该用户的 `~/.local`。目录最终应为 `~/.local/share/acde/packages/wekan/package.json`。
3. 从应用列表打开 **WeKan**。若桌面在复制包之前已经打开，重新登录 Dopame 后再打开应用。首次启动会在应用数据目录解包并初始化 SQLite。看到 **Preparing the local board database…** 时等待登录页出现。首次初始化取决于设备速度，启动页最长等待 3 分钟。已初始化时，入口会先短暂等待后端就绪，以减少重开时跳转启动页。
4. 在 **Register** 填入用户名、邮箱格式的地址和密码。使用本地测试地址（例如 `qa@example.test`）即可完成验收，无需设置邮件服务。随后可以用同一个用户名和密码登录。

安装包已包含 Node.js、FerretDB、SQLite 以及原生模块。在 Dopame OS 中使用预构建包无需运行终端命令。更新时替换 `packages/wekan` 目录。账号、看板和附件位于 Dopame 的应用数据目录，检查点位于该用户的 WeKan 页面存储中。

## 核心功能怎么验

第一轮创建测试板、列表和两张卡，并改一项看板设置。关掉全部窗口重开后，第二轮使用同一账号、看板和列表，先核对首轮卡片的位置、设置和详情，再添加一张新卡走第二轮拖动、双窗同步、详情、图片及筛选。观察同步时保持第二窗打开。

1. **账号。** 新建本地账号，退出，再从 **Sign In** 登录。
2. **建板、增删列表与卡片、拖卡及重开。** 点 **Add Board**，建立 `待处理`、`已验证` 与一个临时列。新建两张卡和一张临时卡，按下文[鼠标拖拽步骤](#用鼠标把卡片拖到另一列)把目标卡拖入 `已验证`；分别打开临时卡菜单（归档/删除）和临时列菜单（归档/删除），通过应用内弹层确认删除并核对已移除。关闭全部 WeKan 窗口后重新打开，确认保留的卡片仍在 `已验证` 且已删除项未恢复。无鼠标时可点看板顶部 **Keyboard drag**，按卡名和源列表点 **Pick up … from …**，再点 **Drop … in …**。在界面显示目标列表已保存后，再从目标列表及第二窗读回；**Cancel pickup** 或 Esc 可取消未提交的移动。该路径不替代实体指针拖拽验收。
3. **双窗口同步。** 在看板顶部点 **New window**。在首窗创建或移动卡，再切到第二窗确认同一张卡已出现或换列。第二窗保持打开即可收到更新。
4. **卡片详情。** 打开卡片，在 **Labels** 添加命名标签，设置截止日期，新建带条目的清单，发一条评论。在看板顶部点 **Image attachments** 并选卡，点击 **Import from Downloads** 或 **Choose image file** 上传 PNG/JPEG。确认显示保存成功后，点击 **Preview 文件名**，在原生图片预览窗确认实际图像可见；上游卡片中的原附件菜单也保留。关闭全部窗口再重开，逐项读回。
5. **筛选。** 图片预览关闭后，留在原来的看板窗口。给其中一张卡加上命名标签，按看板工具栏的 **Board filter**，再选择该标签。确认命中卡保留、无标签的对照卡隐藏；按 **Clear board filters**，确认对照卡恢复。两个按钮支持鼠标及聚焦后的 Enter/空格；清除按钮只在已启用筛选时出现。它们使用原版看板的筛选状态，不是应用 Actions。

**交叉验证：** 关闭窗口前记录原先启动服务的 A 窗，以及第二窗 B。让 B 在不刷新情况下看到 A 移动后的卡；仅关闭 A，再在 B 新建、读回一张唯一命名的卡。关闭全部窗口及重启客户机后，核对原卡、新卡、位置、设置、附件预览和登录状态。第二轮沿用同一个安装包和数据目录，不重新安装。单应用开发宿主不支持系统的多窗口打开接口；不能用该宿主或一对 HTTP 请求冒充双窗实测。

### 用鼠标把卡片拖到另一列

1. 打开有编辑权限的测试看板，在同一泳道建两列：`待处理` 里放一张 `拖拽测试`，`已验证` 里放一张 `参照卡`。先关闭卡片详情或弹窗、清空筛选，确保两列和两张卡都可见。要同时验同步，点看板顶部 **New window** 打开同一看板的第二个窗口，并保持它打开。
2. 在看板上把鼠标移到 `拖拽测试` 的卡片标题，按住左键不放，拖到 `已验证` 中 `参照卡` 所在的位置。确认卡片的放置位置已进入目标列，再松开左键。不要从卡片右上角菜单开始，也不要先点开卡片详情。
3. 确认 `拖拽测试` 从 `待处理` 消失、出现在 `已验证`。切到第二个窗口，**不要刷新**，确认位置一致。关掉所有 WeKan 窗口再打开同一看板，确认卡片仍在 `已验证`。

这是人工鼠标验收，不需要总管、模型或应用 Actions。**Keyboard drag** 是独立的具名「拿起 → 放置」路径，不能记作实体拖拽。公开评测镜像的总管拖放限制见 [acdev #117](https://github.com/0x00-Community/acdev/issues/117)；[成品鼠标拖放与重开记录](tests/evidence/wekan-png-keyboard-20261209/reopen-and-pointer.txt)可供对照。

### 卡片详情的键盘替代入口

看板顶部的 **Card details** 是一个有名字的原生对话框，不是总管 Action。先在 **Card** 选中目标卡，再填写所需字段：**Label name**（使用已有同名标签或新建）、**Due date (ISO 8601)**（包含时区，如 `2026-12-17T12:00:00Z`）、**Checklist title** 和 **Checklist item**（配对）、**Comment**。留空的字段不修改。**Save card details** 在写入后从 WeKan 重新读取数据，显示到 **Saved card details**；若保存中断，先按 **Refresh card details** 阅读当前状态再决定是否重试。**Open card** 打开原卡片界面，用上游的「添加附件」及命名文件按钮选图、预览。所有操作仍需当前用户有看板权限。

## 总管能操作
图片入口固定在看板顶部 **Image attachments**，也可由 **Card details → Add or preview image attachments** 打开，不用找上游的折叠附件区。在 **Import from Downloads** 中点 **Select 文件名** 后，确认提示已保存；再点 **Preview 文件名** 验证保存后的图像。下载入口仅显示顶层不超过 32 MiB 的支持图片；其他位置用 **Choose image file**。

**交给真实总管逐项操作**：[五条可直接发送的测试任务、前提和通过判据](tests/DOPA-UI-CHECKLIST.md)。五项使用同一组一次性数据，仅通过页面命名控件，不调用应用 Actions。独立测实体拖放时，把源卡拖到目标列的参照卡，并在第二窗读回；**Board tools → Move card** 是菜单替代路径，不算拖放。点击 **New window** 只是发起开窗，必须读到两个不同窗口中的同一标题以及另窗未刷新时的卡片变化。附件要点开预览，筛选要检查对照卡确实消失、清除后回来。

总管曾在一条单独的只读任务中按名称打开 **Board 2**，读回 **Inbox / Done**；那条指令没有要求注册、建卡、拖动或上传。两轮覆盖五项的[原生控件脚本记录](tests/TWO-ROUND-SEMANTICS.md)证明这些界面路径可操作，但不是大模型自主完成五项的记录，也不等于已得 +10。

如果评测镜像的总管具名工具不提供拖放，请分别验证「界面移卡」和「实体拖放」：让总管通过 **Keyboard drag → Pick up … from … → Drop … in …** 完成移卡（也可用原 **Board tools → Move card**），再从目标列表和第二窗读回。这条路径只操作界面，不调用 Actions，但不能当作指针拖拽记录。公开镜像 `20261209-1` 的总管坐标工具明确拒绝操作 WeKan 窗口，评测人员可在应用核心验收中亲自拖拽；不要把此工具限制记成 WeKan 拖拽功能失效。

**真实总管复测：** [修复后图片上传、预览与具名移卡](tests/DOPA-REPAIR-VALIDATION.md)；[修复前五项结果和实体拖拽限制](tests/DOPA-DEEPSEEK-VALIDATION.md)。

### 评测前置检查：总管连接与模型

WeKan 本身不需要模型或额外服务。以下检查只用于「总管能操作」界面加分。评测人员使用桌面自己的模型配置，不需要向参赛应用提供密钥。

| 现象 | 如何判断与处理 |
|---|---|
| 显示「未连上总管服务」，连不打开 WeKan 的文字对话也无法提交 | 在公开镜像 `20261209-1` 的一次试验部署中，测试工具用 root 创建了评测用户的 `~/.local`，桌面状态模块无法在其中创建 `state`。日志先报 `EACCES: permission denied, mkdir …/.local/state`，随后出现 `module boss is still waiting for store`。用干净镜像重新开始，由登录桌面的评测用户创建目录并安装，再登录桌面重试。不要以 root 启动桌面或使用 `chmod 777`。若日志不是这两条，不要套用这次诊断。 |
| 对话能提交，但纯文字请求也失败；日志报 `No API key found for the selected model.` | 这次后台已启动，但选中的模型没有可用凭据，尚未调用 WeKan 界面。在 Dopame **设置 → 总管和 Agent → 模型服务**中选择评测环境已授权且支持工具调用的模型；由评测人员在桌面设置中配置凭据，不要放进 WeKan、仓库、提示词或截图。 |

先在总管发送「只回复 READY，不用任何工具」。成功后打开 WeKan，再让总管只使用窗口控件读出登录页中一个输入框的名称，不输入数据。两项都通过才开始[五项正式界面用例](tests/DOPA-UI-CHECKLIST.md)。如果文字通过但读不到窗口控件，请记录镜像、窗口与工具报错；不要改用应用 Actions 来补记 +10。

### 用界面将卡片移到另一列（不是鼠标拖拽）

在当前看板点 **Move card to another list**。例如把 Done 的 Focus 移到 Inbox：依次点 **Move Focus from Done**、**Move Focus from Done to Inbox**，核对源列和目标列后点 **Confirm move Focus from Done to Inbox**。确认前点 **Cancel move** 或 Escape 不会写入。看到 **Moved Focus to Inbox; destination verified.** 后关掉对话框，在当前窗口及同看板另一个窗口独立检查 Focus 的位置。移卡前若另一个窗口已移走这张卡，旧选择会报过期，不覆盖新位置。

这是任何用户或总管都能点击的可见界面，不调用应用 Actions，不生成假鼠标事件。**物理拖动**仍是在卡片本体按住、拖到目标卡并松开；限定只准鼠标拖拽时，不要用这个入口替代，也不要据此认定总管获 +10。

**本地复验（CES.11，1209-1 镜像，2026-12-10）**：真实总管使用 DeepSeek-V4.1-Flash，仅靠 14 次界面工具调用（look、look_app、act）完成上述“Done → Inbox”流程。确认前两个窗口的 Focus 均在 Done，确认后两个未刷新的窗口均从 Inbox 读回 Focus。相同包另测取消不移卡、别窗已移走时拒绝过期确认，以及原生指针双向拖放不回归。[总管工具记录](tests/evidence/wekan-named-move-ces11/dopa.log) · [两窗终态](tests/evidence/wekan-named-move-ces11/peers.txt) · [取消及冲突测试](tests/evidence/wekan-named-move-ces11/named.log) · [实体拖拽对照](tests/evidence/wekan-named-move-ces11/pointer.log)。此轮只验证可见移卡与同步，不代表总管实际连续完成了全部五项，也不代表官方确认 +10。

### 评测员：移卡的两条测试要分开记

| 测什么 | 如何验证 | 已有证据 |
| --- | --- | --- |
| 项目卡第 2 条的**实体鼠标拖拽** | 按住源卡本体，拖到另一列的目标卡并松开；另窗不刷新读回，关闭重开再查位置。 | [原生按住/移动/释放，双向读回](tests/evidence/wekan-named-move-ces11/pointer.log)、[重开与指针对照](tests/evidence/wekan-png-keyboard-20261209/reopen-and-pointer.txt)。不要用下面的按键或按钮冒充鼠标。 |
| **总管只读页面、操作具名控件**的业务结果 | 给真实总管下面的任务，独立对照源、目标两列与另一窗，再全关重开。 | CES.11 / 1209-1、本地运行时 `29fde36`：[初态](tests/evidence/wekan-core-ui-ces11/03-board-readback.txt) → [两窗终态](tests/evidence/wekan-core-ui-ces11/04-peer-readback.txt) → [新窗口持久化](tests/evidence/wekan-core-ui-ces11/08-reopen-readback.txt)。如强制要求总管自身发出指针拖拽，[工具原始返回](tests/evidence/wekan-core-ui-ces11/09-strict-tool-error.txt)明确不支持 `drag`，不按通过记。 |

**给总管的可复制任务**（使用含 Inbox、Done、Focus 的测试板）：
> 在两个窗口打开同一块看板；仅用可见的具名界面控件，把 Inbox 的 Focus 移到 Done。先在源列找到卡，再用 Move card to another list，核对卡名、源列和目标列后确认。不用应用 Actions、脚本或坐标。请在两窗分别读回 Focus 的位置，不刷新；关闭全部窗口、重开同一看板后再读一次。报告你实际用的操作，不要把点击移卡说成鼠标拖拽。

**不用鼠标或模型时**：在同一看板按 Tab（反向用 Shift+Tab）直到焦点到 **Keyboard drag**，Enter 打开。Tab 到 **Pick up Focus from Done**，Enter 拾起；Tab 到 **Drop Focus in Inbox**，Enter 落入目标列。两列时唯一目的地会自动获焦。界面显示 **Moved Focus to Inbox; destination verified.** 后 Enter 关闭。落下前 Esc 关闭，不移动卡；这条“拾起／落下”路径不需要走上方“确认移动”对话框。[纯按键、Esc 取消、跨窗读回和全关重开实测](tests/evidence/wekan-core-ui-ces11/keyboard-input.txt)。

同一次真实总管从零验收还覆盖了注册及重登、[详情](tests/evidence/wekan-core-ui-ces11/05-details-readback.txt)、[PNG 实际预览](tests/evidence/wekan-core-ui-ces11/06-png-readback.txt)、[同窗标签筛选](tests/evidence/wekan-core-ui-ces11/07-filter-readback.txt)。[具名工具轨迹](tests/evidence/wekan-core-ui-ces11/dopa-tools.tsv)：8 个业务回合 144 次调用，另测严格拖拽 4 次，未使用应用 Actions。业务结果与严格拖拽分别报告；本模拟不认定官方 +10。

## 总管能调用

[动作声明](acde.config.jsonc) 包含参数、返回值和写入风险。动作使用当前 WeKan 会话和上游权限。正式调用与审批由评测桌面控制。以下示例中的 B、L1、L2、C、U 和 T 分别用前置动作返回的看板、两个列表、目标卡、对照卡和标签 ID 替换。

| 动作 | 会覆盖已有数据 | 对应核心任务 | 测试数据与预期结果 |
| --- | --- | --- | --- |
| `list_wekan_boards` | 否 | 2、3，定位验收看板 | 创建测试看板后传 `{}`，返回包含「验收板」及其 B。 |
| `create_wekan_board` | 否 | 2，建看板 | `{"title":"验收板"}` 返回 B 和默认泳道 ID，新板为私有。 |
| `read_wekan_board` | 否 | 2、3、5，读回看板 | `{"boardId":"B"}` 返回列表、卡片、标签和泳道。移卡后 C 只在 L2。 |
| `create_wekan_list` | 否 | 2，建列表 | `{"boardId":"B","title":"待处理"}` 返回 L1，再以「已验证」建 L2。 |
| `create_wekan_card` | 否 | 2、3，建卡和双窗同步 | `{"boardId":"B","listId":"L1","title":"验收卡"}` 返回 C，再建「对照卡」U。第二窗已打开时，新卡自动出现。 |
| `move_wekan_card` | 是（变更卡片所在列） | 2、3，移卡和双窗同步 | `{"cardId":"C","destinationListId":"L2"}` 返回 L2，两窗都把 C 显示在「已验证」。 |
| `set_wekan_card_due_date` | 是（覆盖卡片截止日期） | 4，设置截止日期 | `{"cardId":"C","dueAt":"2026-12-11T09:00:00+08:00"}` 返回 `2026-12-11T01:00:00.000Z`。 |
| `create_wekan_label` | 否 | 4、5，创建标签 | `{"boardId":"B","name":"验收标签","color":"blue"}` 返回标签 T。 |
| `label_wekan_card` | 否 | 4、5，贴标签 | `{"cardId":"C","labelId":"T"}` 返回包含 T 的 `labelIds`。U 保持无此标签。 |
| `add_wekan_card_checklist` | 否 | 4，新增清单 | `{"cardId":"C","title":"交付检查","items":["检查安装","确认同步"]}` 返回清单 ID 和 `itemCount: 2`。 |
| `add_wekan_card_comment` | 否 | 4，新增评论 | `{"cardId":"C","comment":"双窗验收通过"}` 返回评论 ID，随后可读回原文。 |
| `add_wekan_card_attachment` | 否 | 4，上传图片 | 传 C、文件名 `qa.png`、下方 48×32 PNG 的 Base64 和 `image/png`。返回 `attachmentId`，卡片附件中出现可预览的缩略图。 |
| `read_wekan_card` | 否 | 2、4，核对卡片内容 | `{"cardId":"C"}` 返回 L2、T、截止日期、两个清单项、评论及同一 `attachmentId`。重开后再次读回。 |
| `open_wekan_board` | 否 | 3，打开第二窗 | 先传 `{"boardId":"B"}` 打开看板，再传 `{"boardId":"B","newWindow":true}`。两个窗口显示同一看板。 |
| `filter_wekan_board_by_label` | 否 | 5，只看指定标签 | `{"boardId":"B","labelId":"T"}` 返回 C，当前看板隐藏没有 T 的 U。 |

开发态示例

```sh
acdev action wekan create_wekan_board '{"title":"验收板"}'
acdev action wekan list_wekan_boards '{}'
acdev action wekan add_wekan_card_attachment '{"cardId":"CARD_ID","filename":"qa.png","mimeType":"image/png","base64":"iVBORw0KGgoAAAANSUhEUgAAADAAAAAgCAIAAADbtmxLAAAAN0lEQVR4nO3OQQ0AMAgEMKTgD1sTOhccjyYV0Op5p1R8ICQkJJQeCAkJCaUHQkJCQumBkJDQsg9fhBpq30LlfwAAAABJRU5ErkJggg=="}'
acdev action wekan read_wekan_card '{"cardId":"CARD_ID"}'
```

开发者可在**专用测试账号**登录后运行 `python3 tests/check-actions.py /path/to/acdev SESSION_PID` 走通表中的 15 个动作并读回核对结果；脚本会创建一块新的私有板，不会清理该板。验收客户机用 `vm --new-window` 代替 PID（须先启用开发模式，并现场处理系统审批）。同窗打开成功不代表新窗口成功：第二窗必须登录、呈现指定看板并发回确认。遇到超时应先检查实际窗口，再决定是否重试，以免重复开窗。

图片动作接收最多 256 KiB 的 PNG 或 JPEG。`base64` 是标准 Base64 字符串。账号注册和登录通过 WeKan 的界面完成。

## 新功能

打开一块已登录的看板，点顶部 **Board tools**。每项功能可以单独验收。

| 功能 | 用途 | 验收方法 |
| --- | --- | --- |
| **Card readiness** 卡片就绪检查 | 对同一个列表同时检查负责人、截止日期和标签，逐卡列出所有缺项并统计就绪数。上游筛选按条件缩小当前看板的显示范围，此工具集中列出待补字段和对应卡片。 | 选择有两张卡的列表，只为其中一张填齐三项。检查计数、缺失字段和跳转。 |
| **Shift due dates** 工作日改期 | 列表延期时，一次预览多张卡的新日期，再选择实际要更新的卡。按本地时区保留时刻，跳过周六和周日。 | 将周五和下周一各设为一张卡的截止日期，预览推迟一个工作日，只勾选周五那张。读回周一同一时刻，另一张卡维持原日期。每次预览最多 100 张有截止日期的卡。 |
| **Compare with checkpoint** 看板检查点对比 | 在交接时手动保存当前看板作为基准，逐项核对新增、移出、移列、改名和截止日期的前后值。上游 **Since your last visit** 列出自上次访问以来的活动。手动检查点可跨访问保留，打开看板不会推进基准。 | 保存检查点，移动一张卡并给另一张改日期，关闭应用重开。检查两项变化及卡片链接。一个账号在每块板上可保存一个本地检查点。 |
| **Anonymous overview** 匿名看板概览 | 在上游统计之外提供共享窗口显示模式，用匿名列编号和汇总数字替换看板内容，并隐藏窗口标题中的看板名，避免在汇报中展示真实列名、卡名和成员。 | 用一块含实际标题与成员的测试板打开概览，核对统计，并确认窗口中的板名、列名、卡名和成员信息被隐藏。关闭后返回正常看板。概览只覆盖当前打开的窗口。 |

### 第五项：Duplicate title review（重复任务复核）

用途：交接项目时找出不同列表中可能被重复录入的任务，或检查同一列内的重名卡。它不复制、合并、改名或删除卡片。WeKan 的“复制卡片”、按关键词筛选和这里的**把相同规范名的卡分组**不是一件事。赛事新功能仍最多计四项；本项不把 +20 变为 +25。

1. 打开当前私有看板 **Board tools → Duplicate title review**。在两个列表分别建 `Budget review`、`ＢＵＤＧＥＴ　ＲＥＶＩＥＷ`，在同一个列表再建 `Weekly notes`、`WEEKLY NOTES`。
2. **All duplicate titles** 应有 2 组 4 张候选；选 **Across different lists only** 只剩第一组（2 张）。每条显示原列名、原始标题和指向具体卡的链接。唯一标题不出现。
3. 另一个窗口新增/修改卡或改列名后，点 **Refresh duplicate review** 读取最新值；不是实时自动刷新。报告只读取当前账号可访问的当前板、活动非链接列表中的活动卡；不会搜索其他看板。卡片 ID 去重，列 ID 用于判断“不同列表”，不按可能重复或改名的列标题判断。
4. 比较规则是 Unicode NFKC、首尾/连续空白统一、不区分大小写；**不是**语义相似度搜索，也不忽略标点或重音。相同规范名只是复核线索，并非可安全合并的证明。

## 与上游的差异

基于赛事指定的 [WeKan v13.37](https://github.com/wekan/wekan/releases/tag/v13.37)，Meteor 3.6.1。上游子模块固定到 `b4d1da83d60a3aeae280f8a31df1feb59f775387`。[Star Hunter 项目卡](https://0x00.community/zh-CN/events/star-hunter/projects/#sh-025) · [MIT 许可证](LICENSE)

- [启动层](src/server.js) 使用 Bun。Meteor 继续使用上游随包的 Node.js 26.13.1，保留原生模块。FerretDB v1.116.0 使用 SQLite。Dopame、Meteor 和数据库通过私有 Unix 套接字通信。当沙箱内缺少 `/lib64/ld-linux-x86-64.so.2`（如 NixOS 版 Dopame OS）时，启动层自动通过宿主 glibc 解释器与 `nix-ld` 库路径拉起随包二进制。
- [打包适配](scripts/adapt-bundle.py) 提供离线字体回退，并替换归档看板、删除选中的归档看板和清空通知所用的浏览器确认框。Dopame 中由应用内对话框确认。
- [桌面桥接](public/dopame-bridge.js) 增加就绪进度、同看板多窗口、语义操作和总管动作。工作流固定上游归档的校验值。

## 验证结果如何解读

- **CES.11 同窗筛选专项**：公开 Dopame OS 镜像 `20261209-1`、acdev/SDK `1.2.3-ces.11`、应用代码 `680de77`。两个测试账号分别在默认宽度与最大化的看板首窗，关闭真实 PNG 预览后，鼠标、Enter、空格三种输入各自打开筛选并清除，共 6/6。每次独立核对带标签的 Focus 保留、两张对照卡隐藏，清除后全部回到原列；没有切到第二窗。真实 Dopa（DeepSeek-V4.1-Flash）也在同一个 WeKan 窗口完成“预览→筛选→清除”，分两次停止供外部独立读回（18 + 2 次屏幕工具调用，未用应用 Actions）。[脱敏对照卡与窗口记录](tests/evidence/wekan-same-window-filter-ces11/acceptance.json)。两轮另用原生指针工具实际跨列拖卡、从另一窗观察同步；键盘拾放另外验证。这不是“总管使用鼠标拖放”的证据，也不等于官方已评分。

- `acdev check --platform linux`、`acdev build`、`bun run test`（稳定版 1.2.3）分别检查能力、构建与回归。打包回归用真实 WeKan 账号读写卡片：两路共享同一看板，关闭服务所属路由后另一端继续写入，终止服务后重开仍能读回两张卡。它不是对实时页面同步、整机重启或语义拖放的验证。
- 在 acdev 1.2.3 单应用原生宿主上，通过命名控件完成注册及建板，并从该会话直接调用了 15 个不同动作；移列、改期、标签、清单、评论、PNG 附件和筛选均有读回断言。同窗模式不显示系统审批，不能代表桌面上的允许/拒绝；该宿主也不支持 `apps.open`。
- 赛事镜像 20261208-2 的[实机验证记录](tests/GUEST-VALIDATION.md)覆盖首次安装、双窗实时同步/接管、命名附件导入及预览、整机关机重开、动作和系统确认。这份旧记录使用装过另一项参赛应用的测试用户。之后又在全新、只装 WeKan 的客户机完成了[官方五项核心的两轮语义界面验收](tests/TWO-ROUND-SEMANTICS.md)。按名操作的实测证据不等于总管模型已经自主通过，也不是主办方正式评分。

## 已知限制

- 发行包仅支持 Dopame OS 的 Linux x86_64 桌面。应用为本机使用，两个窗口共享账号和后端。
- 本文保留早期用稳定版 acdev 1.2.3 得到的实测记录。当前 CES 工作流固定为 **1.2.3-ces.11**，与仓库自带 SDK 配对；两条测试线不混记。acdev 2.0.7 原生构建器会拒绝此后端的子进程接口。
- 邮件邀请、密码邮件、外部账号登录及跨设备部署需要各自的服务配置。比赛核心流程可离线使用。
- 看板工具使用上游会话权限。上游仅允许查看分配给自己的卡时，整板工具和整板读取动作可能拒绝访问。检查点只存于当前 Dopame 用户的应用页面存储。
- 项目卡指出的归档看板、删除选中已归档看板与清空通知已替换为应用内确认框；上游其余次要管理或实验页面（如工作区删除、Scrum 迭代关闭、规则丢弃等）若仍使用浏览器原生 `window.confirm`，在 Dopame OS 上会默认取消。

## 从源码构建

Linux x86_64 构建机需要 Bun 1.4.5、acdev 1.2.3-ces.11、Python 3、curl、tar、gzip 和 util-linux（`flock`）。工具链版本、下载校验和和构建产物见 [GitHub Actions 工作流](.github/workflows/check.yml)。

```sh
acdev build
```

无需预先运行 `bun install`、初始化上游子模块或手工准备缓存。首次构建需要联网下载固定版本的 WeKan 13.37 Linux x64 ZIP，并验证 SHA-256；构建脚本自动适配和打入 Node、FerretDB、SQLite、原生库及界面资源。下载失败或校验失败会终止，不会输出缺依赖的成功包。后续构建可复用经校验的下载。构建机工具不是目标机依赖。

- 可选验包：`acdev check --platform linux`、`acdev check .acde`。独立启动页 `dopame-launch.html` 进入同源后端 `/`，不占用根页面。
- `.acde/` 是安装包目录。构建完成后运行 `bun run test`，可在临时目录验证冷启动、私有套接字、SQLite、打过补丁的客户端，以及关闭任一后端时的多窗接管。

## AI 工具

- 使用 OpenAI Codex 开发适配层、打包脚本及验收测试。Node.js 与 FerretDB 许可证随包分发：[Node.js 26.13.1](https://github.com/nodejs/node/tree/v26.13.1) · [FerretDB v1.116.0](https://github.com/wekan/FerretDB/releases/tag/v1.116.0)。

本地同一构建的[两轮核心清单、关机冷启动、附件校验、焦点与两窗重复检查记录](tests/evidence/wekan-quality-ces11/)使用合成数据。这里的实体拖拽是独立输入测试，不代表总管原生拖拽已通过。

遇到某列读取失败时，重复标题审查会显示不可用，不会把错误或部分结果报作零重复。恢复连接后按 **Refresh duplicate review** 重新读取。读取当前看板最多同时请求三列，不会读取链接看板的列。可运行 `node tests/bench-review.mjs` 复现固定延迟的 600 张卡片基准；该模拟耗时不是评测机成绩。[同条件黑盒复核协议](tests/BENCHMARK-COMMON.md)另列真实启动和跨窗口读回方法。

**Windows / WSL 构建位置：** 请把源码放在能保留 POSIX 权限的 Linux 文件系统（例如 WSL 发行版的主目录），在那里执行 `acdev build`，再复制成品。不要把官方 Linux 构建与直接在默认 `/mnt/e` 或 `/mnt/d` 的 DrvFs 上生成的包视为逐位相同：在本次复核中 36,186 个归档条目的文件字节、类型和链接目标相同，但权限位被 Windows 映射且首次暂存明显较慢。干净评测机验证的是保留 Linux 权限的成品。[最新双轮、整机冷启动与启动计时证据](tests/evidence/wekan-benchmark-ces11/README.md)。
