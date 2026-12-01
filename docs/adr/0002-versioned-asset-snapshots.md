# 0002　以持久版本的完整快照恢复角色资产

一次操作可能同时改变钱包、背包和英雄，例如穿戴装备。逐页查询会让不同页面读到交易两侧的不同版本。项目在角色资产事务内推进持久版本，提交后发出变化通知，登录或重连时从服务端取得完整快照。代价是快照随资产规模增长，收益是断线后可直接恢复到已提交的状态。[资产事务](../../backend/src/main/java/com/funsgamex/mxzg/network/AssetSyncService.java) · [背包通信与状态模板](../bag-mvc-maintenance.md#固定通信与状态模板)

应用核对角色、区服和版本，再在同一通知批次交付给各模块。相同版本的重复推送丢弃，同版本鉴权首包仍可校准时间并恢复模块。操作回执另行说明这一次请求的结果和奖励，回放与获得窗口都只展示已确认的数据。[资产交付入口](../../client/assets/scripts/app/remake/AssetStateBinding.ts) · [奖励反馈](../reward-feedback.md)
