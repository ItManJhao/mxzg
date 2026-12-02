# 场景入口

唯一有效入口为 `MainScene.scene`。在 Creator 打开并选择预览当前场景。

Canvas 上的 MainApp 创建账号连接、初始化模块和 GlobalUI，并切换登录页与主城。StartupHost 展示加载过程，PageHost 承载根页面。功能页面复用主城内容宿主，出阵和选服使用弹层。

使用 `scripts/start-remake-backend.bat` 启动新后端，客户端默认连接 `ws://127.0.0.1:18080/api/v1/game/socket`。

主线挑战由 [MainChapterController](../scripts/features/battle/MainChapterController.ts) 发起，在当前场景打开战场并播放服务端战报。布阵、结算和重连的代码入口见[开发交接](../../../docs/handoff.md#玩法与资产)。

当前以本机预览为主，不自动构建任何平台包。Prefab 保留静态层级、布局、图片和 Inspector 绑定；只在确有独立生命周期时新增场景。
