/** 应用层统一资产提交：校验角色归属、冒险点和持久版本，再把真实协议交给角色/背包/英雄 onNotify。
 * 同一通知批次完成全部 Model 更新；不查询库存、不反推玩家资产、不保存第二份资产。
 */
import type { RoleProfile } from "../../features/account/data/AccountModelData";
import type { MainChapterController } from "../../features/battle/MainChapterController";
import { MainChapterModel } from "../../features/battle/MainChapterModel";
import type {FormationController} from "../../features/hero/FormationController";
import type {HeroRosterController} from "../../features/hero/HeroRosterController";
import { HeroRosterModel } from "../../features/hero/HeroRosterModel";
import type { AccountModel } from "../../features/account/AccountModel";
import type {BagController} from "../../features/bag/BagController";
import type {RoleController} from "../../features/account/RoleController";
import { AccountApi } from "../../features/account/AccountApi";
import { BagItemDataUtils } from "../../features/bag/utils/BagItemDataUtils";
import { ProtocolStateUtils } from "../../platform/ProtocolStateUtils";
import type { ProtocolName } from "../../platform/Protocol";
import type { GameFrame } from "../../platform/GameProtocolCodecUtils";
import { ProtocolRouter, type ProtocolReceiver } from "../../platform/ProtocolRouter";
import { EventDispatcher } from "../../framework/EventDispatcher";

export class AssetStateBinding {
    /** 已接纳的区服/角色键；空值表示尚未接收初始化。 */
    private key: string | null = null;
    /** 当前角色已提交的服务端版本；身份变化后用 -1 表示尚无已提交的版本。 */
    private revision = -1;
    /** 应用持有账号订阅，销毁时解除。 */
    private readonly stop: () => void;

    /** 返回当前已提交的服务端资产版本，未初始化时为 -1。 */
    public get acceptedRevision(): number {
        return this.revision;
    }

    /**
     * 装配唯一模块和角色页面清理入口，不直接写模块资产。
     * @param account 当前账号状态，用于整包归属校验及退出清理。
     * @param bag 唯一背包协议入口。
     * @param role 唯一角色协议入口。
     * @param heroes 唯一英雄协议入口，独立测试可省略。
     * @param formation 唯一阵容保存模块，只协调过程状态重置。
     * @param identityChanged 应用关闭旧角色页面；先关闭再重置，同角色恢复不调用。
     * @param chapter 唯一主线状态协议入口。
     * @param sessions 模块初始化时登记的操作生命周期；先撤销旧任务，再提交同一份新快照。
     * @param extraReceivers 还需在同一批次读取统一快照的模块，由应用装配。
     */
    constructor(
        private readonly account: AccountModel,
        private readonly bag: BagController,
        private readonly role: RoleController,
        private readonly heroes?: HeroRosterController,
        private readonly formation?: FormationController,
        private readonly identityChanged: () => void = () => {
        },
        private readonly chapter?: MainChapterController,
        private readonly sessions: readonly { resetSession(): void }[] = [],
        private readonly extraReceivers: readonly ProtocolReceiver[] = [],
    ) {
        this.stop = account.subscribe(state => {
            if (!state.role) this.clear();
        });
    }

    /** 校验整包后按版本批量交付。等待身份就绪、旧版本及重复推送返回 false；非法包抛错。 */
    public apply(frame: GameFrame): boolean {
        const current = this.account.snapshot;
        if (!current.role || current.busy) {
            return false;
        }
        const { key, revision } = this.validateSnapshot(frame, current.role);
        if (this.key === key) {
            // 即使资产版本相同，鉴权首包仍要校准服务器时间并恢复可选模块。
            const duplicate = revision === this.revision && frame.name !== "session.authenticate";
            if (revision < this.revision || duplicate) {
                return false;
            }
        }
        EventDispatcher.batchNotifications(() => {
            if (this.key !== key) {
                this.changeIdentity(key);
            }
            const router = ProtocolRouter.instance;
            router.dispatch(this.role, frame);
            router.dispatch(this.bag, frame);
            if (this.heroes) {
                router.dispatch(this.heroes, frame);
            }
            if (this.chapter) {
                router.dispatch(this.chapter, frame);
            }
            for (const receiver of this.extraReceivers) {
                router.dispatch(receiver, frame);
            }
            this.revision = revision;
        });
        return true;
    }

    /** 写入任何模块前，核对信封、资产、挂机站位与当前角色，返回可用于比较的身份和版本。 */
    private validateSnapshot(frame: GameFrame, currentRole: Readonly<RoleProfile>): { key: string; revision: number } {
        const isSuccessResponse = frame.kind === "response" && frame.ok === true;
        if (frame.version !== 1 || (frame.kind !== "event" && !isSuccessResponse) || frame.error !== undefined) {
            throw new Error("资产信封无效");
        }
        const state = ProtocolStateUtils.statePayload(frame.name as ProtocolName, frame.body);
        const revision = Number(state.revision);
        const chapter = MainChapterModel.readState(state.mainChapter, revision);
        const idle = MainChapterModel.readIdle(state.mainChapterIdle, chapter);
        const role = AccountApi.readSnapshotRole(state);
        const formation = HeroRosterModel.readSnapshot(state).mainFormation;
        if (idle?.slots && (!formation || idle.lineupVersion !== formation.version
            || idle.slots.some(slot => !formation.slots.some(main => main.heroId === slot.heroId && main.position === slot.position)))) {
            throw new Error("挂机阵容不属于当前主线阵容");
        }
        BagItemDataUtils.readBagItems(state.inventory);
        BagItemDataUtils.readTimedItems(state.timedInventory);
        BagItemDataUtils.readSpiritItems(state.spiritInventory);
        if (role.id !== currentRole.id || role.serverId !== currentRole.serverId) {
            throw new Error("资产不属于当前角色");
        }
        return { key: (role.serverId || "") + "/" + role.id, revision };
    }

    /** 应用先关闭旧角色页面，再清空模块业务状态，不撤销服务端已提交的操作。 */
    private changeIdentity(key: string | null): void {
        this.identityChanged();
        this.key = key;
        this.revision = -1;
        this.bag.resetSession();
        this.heroes?.resetSession();
        this.formation?.resetSession();
        this.chapter?.resetSession();
        for (const module of this.sessions) {
            module.resetSession();
        }
    }

    /** 登出或登录新身份前统一清理；不查询任何模块数据。 */
    private clear(): void {
        if (this.key !== null) this.changeIdentity(null);
    }

    /** 应用结束时释放订阅和模块。 */
    dispose(): void {
        this.stop();
        this.clear();
        this.role.dispose();
        this.heroes?.dispose();
        this.formation?.dispose();
        this.chapter?.dispose();
    }
}
