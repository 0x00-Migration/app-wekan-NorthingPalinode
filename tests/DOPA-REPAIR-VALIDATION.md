# 图片附件与键盘移卡：修复后的评测复验

2026-12-09，干净 Dopame OS 公开镜像 `20261209-1`，用稳定版 acdev 1.2.3 从本地代码提交 `9aafa51d86a7024361f5253870645f361a145eea` 构建。测试用户在一次性看板准备普通测试卡与图片文件。真实 Dopa 总管使用 DeepSeek-V4.1-Flash，只通过有名字的界面控件操作；没有调用应用 Actions、浏览器脚本或命令，也没有代点修复用例。以下是针对两处缺口的复验，不是从零重复所有五项。

| 用例 | 本轮结果 |
|---|---|
| 图片上传与预览 | 总管在 **Image attachments: Focus** 下选择并上传 `wekan-qa.png`，应用读回新的已保存附件。总管再点 **Preview wekan-qa.png**，实际打开同名图片对话框；独立屏幕对照显示 48×32 的 1,536 个 RGB 像素与输入完全一致。关闭并重开应用后未重新上传，仍能打开同一附件。 |
| 无障碍键盘移卡 | 总管用 **Keyboard drag → Pick up Lift from Inbox → Drop Lift in Done**，界面确认目标列表已保存。关闭全部窗口后重开，Lift 仍在 Done、已不在 Inbox。此路径不是实体指针拖放。 |
| 实体鼠标拖拽回归 | 另用支持实体手势的开发者测试客户端，将 Native probe 从 Inbox 物理拖到 Done；两窗独立读回，第二窗未刷新，重开后仍在目标列表。公开镜像中的真实总管工具仍不提供对 Dopame 应用窗口的实体鼠标拖放，未试图绕开。 |

- [真实总管 22 次桌面工具调用](evidence/wekan-png-keyboard-20261209/actual-dopa-tools.json)
- [保存回执和窗口回读](evidence/wekan-png-keyboard-20261209/application-readback.txt)
- [PNG 像素比对](evidence/wekan-png-keyboard-20261209/png-pixels.txt)
- [持久化和实体拖拽回归](evidence/wekan-png-keyboard-20261209/reopen-and-pointer.txt)

稳定版 `acdev check` 和 `acdev build`、20 项 JS 测试、5 项 Python 测试、成品冷启动与窗口接管测试均通过。此处只报告独立证实的现象，不预先计入赛事 +10。
