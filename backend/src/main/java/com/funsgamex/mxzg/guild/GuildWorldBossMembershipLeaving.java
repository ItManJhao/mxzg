/**
 * 公会退出事务中的世界首领通知。公会服务在变更成员关系前发出，
 * 使尚未结束的活动轮次可以原子撤销积分，已经结束的轮次仍保留应得奖励。
 */
package com.funsgamex.mxzg.guild;

record GuildWorldBossMembershipLeaving(String roleId, String serverId, long nowSeconds) {}
