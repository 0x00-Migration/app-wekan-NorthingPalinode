# 上游交接：总管在真实 WeKan 窗口执行实体指针拖拽

**状态（2026-12-10）：未修复，端到端不通过。** 只接受真实桌面总管从源卡按下、保持按下、跨过目标、再释放。移卡按钮、键盘拾放、应用 Actions、脚本派发 DOM 事件或由人/测试器执行，都不算该用例成功。下列是给平台维护者的诊断和建议，未提交到上游。

## 为什么更新宿主工具不解决这项测试

- 本次官网 CES 安装器默认宿主版本已经是 **acdev 1.2.3-ces.12**；校验过[固定发行包清单](https://dl.0x00.community/ces/acdev/ces-12/SHA256SUMS)中的 Linux/通用 CLI 小归档，SHA256 为 `5e858714c287425ccf151bbc99bce11f9284150f7555eb577c2318de0b31919d`。未修改机器上的工具安装。
- [官方当前镜像索引](https://dl.0x00.community/ces/iso/latest-x86_64.json)和[本次保存的完整索引快照](evidence/wekan-core-ui-ces11/official-image-index-20261210.json)均指向 **20261209-1**。其中 acdes 为 `0.2.1-ces.15`，客机 acdev 为 `1.2.3-ces.11`，dopame 为 `0.1.0`（tag `ces-3`，commit `f11b4e3dc99eddc3cde0695a5d474596cc557379`）。[固定批次 QCOW2 校验文件](https://dl.0x00.community/ces/iso/20261209-1/dopameos-20261209-1-x86_64.qcow2.sha256)与重新计算的本地干净基础盘 SHA256 完全相同：`b164a0ac106c479fcbce5578fd23ffa011648acf1446ca1d28baf86ec68060a2`。不是拿另一张镜像的结果外推。
- 公开 [acdev](https://github.com/0x00-Community/acdev) 是开发工具，[libacde](https://github.com/0x00-Community/libacde) 是运行时依赖。清单将 dopame 单列，给出提交及其 libacde 依赖，但没有给出 Dopa 推理工具注册表的可访问源码仓库。对官方公开仓库目录和该提交的公开搜索未定位到可验证的注册文件，故不把下述改法指派给猜测的文件，也不声称平台补丁已经构建或测试过。

## 同一类卡片拖放的 A/B：事件在哪里停下

| 路径 | 实际行为 | 证据 |
| --- | --- | --- |
| A：真实 Dopa、WeKan 普通应用窗、只用具名控件 | `look` 能区分源卡和目标卡。发送实体拖放的 `act` 在参数校验处被拒绝，未到达 WeKan；卡未移动。模型能正常处理其他 GUI 任务。 | [工具原始拒绝](evidence/wekan-core-ui-ces11/09-strict-tool-error.txt)、[终态](evidence/wekan-core-ui-ces11/09-strict-drag-readback.txt)、[真实工具轨迹](evidence/wekan-core-ui-ces11/dopa-tools.tsv) |
| B：开发/验收端原生指针工具，不代表 Dopa | 同一应用运行时包及同批镜像，真实按下、移动、放开可双向移卡，另一窗口不刷新读回。 | [独立指针日志](evidence/wekan-named-move-ces11/pointer.log) |
| 另一条官方工具路径 `input` | 单独试验中，总管具名 hover 已取得源、目标坐标，但第一条 move 就被拒绝：原生程序窗口专用，WeKan 窗口应走元素引用。没有按下或放开。 | [原始工具回执](evidence/deepseek-20261209/deepseek-pointer-proof.txt) |

目前工具允许的 `act` 动作是 click、double、right、hover、type、settext、key、scroll、focus、close、minimize、restore、maximize、topmost，不含 drag。该拒绝发生在应用收到输入以前；修改卡片标签、事件监听或应用清单不会改变它。[已有反馈 #117](https://github.com/0x00-Community/acdev/issues/117) 检查时仍 open、无公开答复；[开发者 CLI 回执超时 #67](https://github.com/0x00-Community/acdev/issues/67) 是不同层次的问题。

## 建议维护者提供的最小受支持能力（未实施）

在**桌面总管自己的元素工具**提供有明确源、目标元素引用的原生拖放操作。校验与执行应同时支持单步和批量调用，并保持现有应用窗坐标输入限制。使用当前窗口的有效元素引用和已有原生拖拽实现，返回动作是否真实执行，以及可复核的状态；应用无需新增 Actions，也不应靠改变窗口分类来解锁坐标输入。

## 建议上游验收断言

1. 在新正式镜像、普通用户、看板双窗上准备源卡和不重名目标。旧版必须重现具名动作在校验阶段失败且卡未移动。
2. 新版由**真正的总管**读出同窗两个引用并发出新官方手势；在平台测试探针核实同一指针发生按下、持键移过目标、放开。仅成功布尔值、卡片终态、菜单移动或手工 CLI 均不作为手势证明。
3. 在源、目标列独立读回恰好一张目标卡；第二窗不刷新同步。关闭全部窗口后再打开，位置保持。对照卡不受影响。
4. 跨窗目标、已过期或不可用引用应失败且不更改数据；中途取消不应遗留按下状态。若发生超时，应区分“未派发”和“已派发，需读回确认”，不要自动重复写入。
5. 通过上述真实总管复验后才能将本项从“未验证通过”改为成功；最终加分由官方决定。
