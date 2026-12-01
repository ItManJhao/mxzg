/**
 * 单通道请求状态。调用方发送请求、决定是否重放及何时补读，守卫保留原命令并管理在途状态。
 * 换号调用 reset；旧会话的回包由调用方的交付入口隔离。
 */
export class SerialRequestGate<TCommand = unknown> {
    private running = false;
    private command: TCommand | null = null;
    private replayNeedsReload = false;

    public get inFlight(): boolean {
        return this.running;
    }

    public get pending(): TCommand | null {
        return this.command;
    }

    public get reloadAfterReplay(): boolean {
        return this.replayNeedsReload;
    }

    public get busy(): boolean {
        return this.running || this.command !== null;
    }

    /** 空闲时接受一笔命令；等待原命令结果期间拒绝覆盖。 */
    public enqueue(command: TCommand): boolean {
        if (this.busy) {
            return false;
        }
        this.command = command;
        return true;
    }

    /** 开始读取或发送原命令；传命令时同时登记本次操作身份。 */
    public begin(command?: TCommand): boolean {
        if (this.running || (command !== undefined && !this.enqueue(command))) {
            return false;
        }
        this.running = true;
        return true;
    }

    /** 结束已确认的请求，返回是否须在重放后读取当前状态。 */
    public complete(): boolean {
        const reload = this.replayNeedsReload;
        this.reset();
        return reload;
    }

    /** 中断保留原幂等命令，明确失败则撤回命令和补读意图。 */
    public fail(hasCommand: boolean, interrupted: boolean): void {
        if (!interrupted || !hasCommand || this.command === null) {
            this.reset();
            return;
        }
        this.running = false;
        this.replayNeedsReload = true;
    }

    /** 丢弃当前会话的发送状态、命令及重放标记。 */
    public reset(): void {
        this.running = false;
        this.command = null;
        this.replayNeedsReload = false;
    }
}
