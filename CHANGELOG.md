# Changelog

## 0.1.0 — 铭心（主动回忆）独立插件

- 从 `dsh-wish-raw` 拆出为独立插件 `dsh-recall`（中文名「铭心」）。
- 会话标题栏右上角图标组最左侧新增**圆形「铭」按钮**（`conversation.session.header.utilities`, order -20），带档位角标 1/2 与蓝色脉冲/琥珀锁定光圈。
- 档位：off → 一档（可调整、可关闭；每条用户消息开始时要求模型主动回忆一次）→ 二档（锁定，不可更改、不可关闭；每次 pre-step——每个思考/工具步骤——都强制主动回忆）。
- 一档面板：调整内容 / 关闭 / 锁定到二档；二档只读。服务端状态机同样拒绝二档的 arm/close/修改。
- 数据按对话隔离：`~/.dsh/recall/<sessionHash>.json`；`/recall [status|arm|cancel|close|lock]` 命令；sidecar 端口 8821–8840。
- 6 个单测覆盖：状态机、主动回忆捕获与一档每用户轮一次、调整/关闭、二档不可改不可关且每步注入、命令、客户端挂载与圆形样式。
