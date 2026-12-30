/**
 * 游戏 WebSocket 连接：鉴权、恢复同步、心跳、公共时钟校准、退避重连和请求关联。
 * 应用持有此实例；匿名目录与个人服状态查询各自使用短连接，游戏会话独立鉴权和恢复。
 */
import type { GlobalClock } from "../core/GlobalClock";
import { SessionProtocol } from "./SessionProtocol";

/** 内部可读信封；body 保持模块原有 DTO，网络上传输的是明确的 Protobuf 消息。 */
export interface GameFrame {
  /** 当前信封版本，与握手子协议共同约束兼容范围。 */
  version: number;
  /** 消息方向：request / response / event。 */
  kind: string;
  /** 明确的业务消息名；必须与编解码器登记的消息对应。 */
  name: string;
  /** 单次网络往返关联标识，不是业务幂等键。 */
  id?: string;
  /** 服务端分配的连接标识，用于拒绝旧连接消息。 */
  connectionId?: string;
  /** 响应是否成功；缺失与 false 不能混淆。 */
  ok?: boolean;
  /** 模块读取的 DTO，由协议编解码器交付。 */
  body?: unknown;
  /** 失败响应的稳定原因与重试信息，不与成功载荷共存。 */
  error?: unknown;
}

/** 连接通过注入的编解码器收发二进制消息。 */
export interface ISocketCodec {
  encodeGameFrame(frame: GameFrame): ArrayBuffer;
  decodeGameFrame(raw: unknown): GameFrame;
}

export type ISocketPort = Pick<WebSocket, "onopen" | "onmessage" | "onerror" | "onclose" | "send" | "close" | "readyState" | "binaryType" | "protocol">;
export class SocketFailure extends Error {
  /** 保存稳定原因；身份失败由账号层清理，网络中断不伪装成业务拒绝。 */
  constructor(readonly code: string, message = "网络连接中断，请稍后重试") { super(message); this.name = "SocketFailure"; }
  /** 判断是否必须回到登录页面，禁止自动抢回被替换的会话。 */
  get unauthorized(): boolean { return this.code === "UNAUTHENTICATED" || this.code === "SESSION_REPLACED"; }

  /** 连接被中断时业务结果可能仍已提交，允许在重新鉴权后按原操作查询。 */
  get interrupted(): boolean {
    return ["DISCONNECTED", "NOT_READY", "TIMEOUT", "SUSPENDED", "STATE_REFRESH", "SESSION_CHANGED"].includes(this.code);
  }
}
interface Pending {
  name: string;
  resolve(value: GameFrame): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}
export interface SocketOptions {
  create(url: string): ISocketPort;
  protocol: string;
  codec: ISocketCodec;
  validateSnapshot(value: unknown): void;
  /** 应用核对已解码的推送归属，返回是否接纳此消息。 */
  validatePush?(frame: GameFrame, roleId: string): boolean;
  /** 应用在成功回执交付前核对角色归属。 */
  validateResponse?(frame: GameFrame, roleId: string): void;
  /** 应用提供项目拒绝码的提示，未登记的错误由连接统一兜底。 */
  formatFailure?(code: string): string | undefined;
  /** 游戏应用提供公共时钟，收到已鉴权回包时校准。独立连接测试可省略。 */
  clock?: GlobalClock;
  /** 可选开发观察口：仅交付当前连接、已关联的服务端帧，观察异常不影响业务。 */
  onReceive?: (frame: Readonly<GameFrame>) => void;
  /** 单连接每秒允许提交的帧数，省略时仅限制并发数。 */
  requestsPerSecond?: number;
  timeoutMs?: number;
  heartbeatMs?: number;
  retryDelay?: (attempt: number) => number;
}

/** 仅使用原生 WebSocket 能力；平台适配器由应用注入，测试可注入受控连接。 */
export class GlobalSocket {
  /** 自动重连完成后应用提交登录快照。 */
  onReady: (() => void) | null = null;
  /** 资产事件交给应用统一校验并提交。 */
  onState: ((frame: GameFrame) => void) | null = null;
  /** 交付当前已认证连接上通过应用校验的事件。 */
  onPush: ((frame: GameFrame) => void) | null = null;
  /** 当前连接最近的完整帧，供本次登录交付，不另建资产 Model。 */
  latestState: GameFrame | null = null;
  onDisconnected: ((message: string) => void) | null = null;
  /** 当前连接被拒时传出所属令牌、提示和协议错误码，由账号层决定如何处理缓存。 */
  onRejected: ((token: string, message: string, code: string) => void) | null = null;
  private socket: ISocketPort | null = null;
  private token = "";
  private connectionId = "";
  private roleId = "";
  private generation = 0;
  private ready = false;
  /** 当前连接已接收的持久状态版本；旧版本不能覆盖最新初始化帧。 */
  private stateRevision = -1;
  private blocked: SocketFailure | null = null;
  private maintain = false;
  /** 应用是否在后台；后台保留凭证但停止连接与重试，重复生命周期事件无副作用。 */
  private suspended = false;
  private retries = 0;
  private connecting: Promise<void> | null = null;
  private rejectOpen: ((error: Error) => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly pending = new Map<string, Pending>();
  private readonly waiting: Array<Omit<Pending, "timer"> & { id: string; bytes: ArrayBuffer }> = [];
  private readonly releaseAt: number[] = [];
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly instanceId = this.identifier();
  /** 当前游戏会话的目标地址。登录或恢复确定，断线重连沿用，退出恢复为目录地址。 */
  private gameUrl: string;
  /** 当前会话预期的区服，可识别地址误配和跨服快照；无绑定的旧凭证首次恢复时为空。 */
  private gameServerId?: string;

  /** @param directoryUrl 构建时配置的匿名目录及共享服入口，明文连接只允许回环地址。
   * @param options 应用提供的连接工厂、协议校验、时钟及诊断回调。 */
  constructor(readonly directoryUrl: string, private readonly options: SocketOptions) {
    if (!/^wss:\/\/[^\s?#@]+$/.test(directoryUrl) && !/^ws:\/\/(?:127\.0\.0\.1|localhost):\d+\/[^\s?#@]+$/.test(directoryUrl)) {
      throw new Error("长连接地址无效");
    }
    this.gameUrl = directoryUrl;
  }

  /** 在已核对的原实例鉴权。自动重连沿用该令牌的目标，新令牌缺省仅能使用目录实例。 */
  connect(token: string, socketUrl = token === this.token ? this.gameUrl : this.directoryUrl,
      serverId = token === this.token ? this.gameServerId : undefined): Promise<void> {
    if (this.suspended) return Promise.reject(new SocketFailure("NOT_READY", "应用在后台，等待恢复"));
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return Promise.reject(new SocketFailure("UNAUTHENTICATED", "登录凭证无效"));
    if (token !== this.token || socketUrl !== this.gameUrl || serverId !== this.gameServerId) {
      this.disconnect();
      this.token = token;
      this.gameUrl = socketUrl;
      this.gameServerId = serverId;
    }
    if (this.ready) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.blocked = null;
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const generation = ++this.generation;
    const task = this.establish(token, generation);
    this.connecting = task;
    void task.then(() => { if (this.connecting === task) this.connecting = null; }, () => { if (this.connecting === task) this.connecting = null; });
    return task;
  }

  /** 在选定实例交换开发身份；先结束旧会话，个人服离线时不会回落到共享服。 */
  async login(account: string, serverId: string, socketUrl = this.directoryUrl): Promise<GameFrame> {
    if (this.suspended) throw new SocketFailure("NOT_READY", "应用在后台，等待恢复");
    this.disconnect();
    this.gameUrl = socketUrl;
    this.gameServerId = serverId;
    const generation = ++this.generation;
    await this.establish("", generation, {account, serverId});
    if (generation !== this.generation || !this.latestState) {
      throw new SocketFailure("SESSION_CHANGED");
    }
    return this.latestState;
  }
  /** 从构建入口读取共享目录。页面轮询可传取消信号与总超时毫秒数，独立于已登录会话。 */
  public catalog(signal?: AbortSignal, timeoutMs = this.options.timeoutMs || 15000): Promise<unknown> {
    return this.readCatalog(this.directoryUrl, timeoutMs, signal);
  }

  /** 校验目录登记或探测使用的 WSS 游戏入口，统一其地址格式并拒绝凭证、查询参数和片段。 */
  public static readPersonalSocketUrl(value: unknown): string {
    if (typeof value !== "string" || !/^wss:\/\/[^\s/?#@\\]+\/api\/v1\/game\/socket$/.test(value)) {
      throw new Error("个人服连接地址无效");
    }
    return new URL(value).href;
  }

  /**
   * 用目录登记的 WSS 地址匿名确认目标能受理指定区服。仅认本实例已开放的区服，
   * 防止误连回共享目录时把目录登记的远端个人服当作本机服务；连接失败或取消均返回 false。
   */
  public async probePersonalServer(socketUrl: string, serverId: string, signal: AbortSignal): Promise<boolean> {
    try {
      const url = GlobalSocket.readPersonalSocketUrl(socketUrl);
      const timeoutMs = Math.min(this.options.timeoutMs || 3000, 3000);
      const items = await this.readCatalog(url, timeoutMs, signal);
      if (!Array.isArray(items) || signal.aborted) {
        return false;
      }
      const matches = items.filter(row => row?.id === serverId);
      return matches.length === 1 && matches[0].enabled === true && matches[0].socketUrl === undefined;
    } catch {
      return false;
    }
  }

  /** 独占一条匿名连接完成一次 servers.list，从握手到收到匹配的二进制回包共用一个期限。 */
  private async readCatalog(url: string, timeoutMs: number, signal?: AbortSignal): Promise<unknown> {
    if (signal?.aborted) {
      throw new SocketFailure("CANCELLED", "已取消选服查询");
    }
    const id = this.identifier();
    const socket = this.options.create(url);
    socket.binaryType = "arraybuffer";
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (error: Error | null, items?: unknown): void => {
        if (done) {
          return;
        }
        done = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
        try {
          socket.close();
        } catch { /* 平台已释放连接时也须交付本次查询结果。 */ }
        if (error) {
          reject(error);
        } else {
          resolve(items);
        }
      };
      const cancel = (): void => finish(new SocketFailure("CANCELLED", "已取消选服查询"));
      const timer = setTimeout(() => finish(new SocketFailure("TIMEOUT")), timeoutMs);
      signal?.addEventListener("abort", cancel);
      if (signal?.aborted) {
        cancel();
        return;
      }
      socket.onopen = () => {
        if (done) {
          return;
        }
        if (socket.protocol !== this.options.protocol) {
          finish(new SocketFailure("INVALID_MESSAGE", "服务端协议版本不匹配，请重启后端"));
          return;
        }
        try {
          socket.send(this.options.codec.encodeGameFrame({
            version: 1, kind: "request", name: SessionProtocol.SERVERS_LIST, id, body: {},
          }));
        } catch {
          finish(new SocketFailure("DISCONNECTED"));
        }
      };
      socket.onmessage = event => {
        if (done) {
          return;
        }
        try {
          const frame = this.options.codec.decodeGameFrame(event.data);
          if (frame.version !== 1 || frame.kind !== "response" || frame.name !== SessionProtocol.SERVERS_LIST
              || frame.id !== id || frame.ok !== true || frame.error !== undefined) {
            throw new SocketFailure("INVALID_MESSAGE");
          }
          // 带取消信号的状态轮询不写入玩家协议日志。
          if (!signal) {
            this.traceReceived(frame);
          }
          finish(null, this.object(frame.body).items);
        } catch {
          finish(new SocketFailure("INVALID_MESSAGE"));
        }
      };
      socket.onerror = socket.onclose = () => finish(new SocketFailure("DISCONNECTED"));
    });
  }

  /** 业务入口只检查当前会话就绪，不在断线期间排队扣费请求。 */
  assertReady(token: string): void {
    if (token === this.token && this.blocked) throw this.blocked;
    if (token !== this.token || !this.ready || this.socket?.readyState !== 1) throw new SocketFailure("NOT_READY", "网络正在恢复，请稍后重试");
  }

  /** 已有账号调用只需要数据体，复用完整信封入口；不另建第二条网络链。 */
  async request(token: string, name: string): Promise<unknown> {
    return (await this.requestFrame(token, name)).body;
  }

  /** 用当前连接发送请求，信封已匹配且连接仍有效时才交付业务结果。 */
  async requestFrame(token: string, name: string, body: unknown = {}): Promise<GameFrame> {
    this.assertReady(token);
    const generation = this.generation;
    const frame = await this.send(name, body);
    if (generation !== this.generation) {
      throw new SocketFailure("SESSION_CHANGED");
    }
    return frame;
  }

  /**
   * 回执已到但提交快照缺失时，显式重建当前通道并等待统一鉴权首包。
   * 普通connect在就绪时不会刷新；这里不查询库存，也不重放任何业务命令。
   */
  async refreshSnapshot(token: string): Promise<void> {
    this.assertReady(token);
    this.drop(new SocketFailure("STATE_REFRESH", "正在恢复最新状态"), false);
    await this.connect(token);
  }

  /** 后台主动结束旧通道及计时器，保留已登录凭证；回前台只重做鉴权首包，不重放业务请求。 */
  setBackground(background: boolean): void {
    if (this.suspended === background) return;
    this.suspended = background;
    if (background) this.drop(new SocketFailure("SUSPENDED", "应用已暂停，返回后恢复同步"), false);
    else if (this.maintain && this.token && !this.blocked) void this.connect(this.token).catch(() => {});
  }

  /** 登出、换号或应用销毁时清空本次路由、请求与重连任务；迟到回包无法复活旧会话。 */
  disconnect(): void {
    this.maintain = false;
    this.gameUrl = this.directoryUrl;
    this.gameServerId = undefined;
    this.token = "";
    this.roleId = "";
    this.latestState = null;
    this.stateRevision = -1;
    this.retries = 0;
    this.blocked = null;
    this.drop(new SocketFailure("SESSION_CHANGED", "会话已切换"), false);
  }

  /** 向会话绑定的游戏实例鉴权，核对首包角色和区服后校准时钟并通知应用。 */
  private async establish(token: string, generation: number, login?: { account: string; serverId: string }): Promise<void> {
    try {
      const socket = this.options.create(this.gameUrl);
      this.socket = socket;
      socket.binaryType = "arraybuffer";
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => this.drop(new SocketFailure("TIMEOUT"), this.maintain), this.options.timeoutMs || 15000);
        this.rejectOpen = error => { clearTimeout(timer); reject(error); };
        socket.onopen = () => {
          if (generation !== this.generation) return;
          if (socket.protocol !== this.options.protocol) { this.drop(new SocketFailure("INVALID_MESSAGE", "服务端协议版本不匹配，请重启后端"), false); return; }
          clearTimeout(timer); this.rejectOpen = null; resolve();
        };
        socket.onmessage = event => { if (generation === this.generation) this.receive(event.data); };
        socket.onerror = socket.onclose = () => {
          if (generation === this.generation) this.drop(new SocketFailure("DISCONNECTED"), this.maintain);
        };
      });
      if (generation !== this.generation) throw new SocketFailure("SESSION_CHANGED");
      const frame = await this.send(login ? SessionProtocol.SESSION_LOGIN : SessionProtocol.SESSION_AUTHENTICATE, login ? { ...login, clientInstanceId: this.instanceId } : { accessToken: token, clientInstanceId: this.instanceId });
      const accepted = this.object(frame.body);
      if (generation !== this.generation) throw new SocketFailure("SESSION_CHANGED");
      if (typeof accepted.connectionId !== "string" || !accepted.connectionId || accepted.connectionId.length > 128
          || typeof accepted.roleId !== "string" || !accepted.roleId || accepted.roleId.length > 128
          || !Number.isSafeInteger(accepted.serverTimeMs) || Number(accepted.serverTimeMs) <= 0) throw new SocketFailure("INVALID_MESSAGE");
      this.connectionId = accepted.connectionId;
      if (this.roleId && this.roleId !== accepted.roleId) throw new SocketFailure("INVALID_MESSAGE");
      this.roleId = accepted.roleId;
      const snapshot = accepted.initial;
      if (login) {
        const session = this.object(accepted.session);
        if(typeof session.accessToken!=="string" || !/^[A-Za-z0-9_-]{43}$/.test(session.accessToken)) throw new SocketFailure("INVALID_MESSAGE");
        this.token=session.accessToken;
      }
      if (generation !== this.generation) throw new SocketFailure("SESSION_CHANGED");
      this.options.validateSnapshot(snapshot);
      if (generation !== this.generation) {
        throw new SocketFailure("SESSION_CHANGED");
      }
      const role = this.object(this.object(snapshot).role);
      if (role.id !== this.roleId || (this.gameServerId && role.serverId !== this.gameServerId)) {
        throw new SocketFailure("INVALID_MESSAGE", "角色与当前游戏区服不一致");
      }
      if(!Number.isSafeInteger(this.object(snapshot).revision) || Number(this.object(snapshot).revision)<0) throw new SocketFailure("INVALID_MESSAGE");
      this.stateRevision=Number(this.object(snapshot).revision);
      this.latestState=frame;
      this.ready = true; this.maintain = true; this.retries = 0;
      this.options.clock?.synchronize(Number(accepted.serverTimeMs));
      this.scheduleHeartbeat();
      this.onReady?.();
    } catch (error) {
      const failure = error instanceof SocketFailure ? error : new SocketFailure("INVALID_MESSAGE", "连接或会话数据无效");
      if (generation === this.generation) {
        if (failure.unauthorized) this.rejectSession(failure);
        else this.drop(failure, this.maintain && failure.code !== "INVALID_MESSAGE");
      }
      throw failure;
    }
  }

  /** 当前请求表的可用席位，仅供同帧调度参考。发送仍须通过连接状态和容量检查。 */
  public get availableRequestSlots(): number {
    return 16 - this.pending.size - this.waiting.length;
  }

  /** 有界请求表保存一次网络往返；超时结束连接，所有未决读取由模块决定是否重新查询。 */
  private send(name: string, body: unknown): Promise<GameFrame> {
    if (!this.socket || this.socket.readyState !== 1) return Promise.reject(new SocketFailure("DISCONNECTED"));
    if (this.availableRequestSlots <= 0) return Promise.reject(new SocketFailure("BUSY", "请求较多，请稍后重试"));
    const id = this.identifier();
    return new Promise((resolve, reject) => {
      try {
        const bytes = this.options.codec.encodeGameFrame({ version: 1, kind: "request", name, id, body,
          ...(this.connectionId ? { connectionId: this.connectionId } : {}) });
        this.waiting.push({ id, name, bytes, resolve, reject });
        this.flushRequests();
      } catch {
        const error = new SocketFailure("DISCONNECTED");
        reject(error);
        this.drop(error, this.maintain);
      }
    });
  }

  /** 首屏多路预读按提交顺序出队。回包满一秒再释放额度，避免网络积压后集中到达服务端。 */
  private flushRequests(): void {
    if (this.sendTimer !== null || !this.waiting.length) {
      return;
    }
    const now = globalThis.performance?.now() ?? Date.now();
    while (this.releaseAt[0] <= now) {
      this.releaseAt.shift();
    }
    const limit = this.options.requestsPerSecond || Infinity;
    while (this.socket && this.waiting.length) {
      if (this.pending.size + this.releaseAt.length >= limit) {
        if (this.releaseAt.length) {
          this.sendTimer = setTimeout(() => {
            this.sendTimer = null;
            this.flushRequests();
          }, Math.ceil(this.releaseAt[0] - now));
        }
        return;
      }
      const { id, bytes, ...request } = this.waiting.shift()!;
      const timer = setTimeout(() => this.drop(new SocketFailure("TIMEOUT"), this.maintain), this.options.timeoutMs || 15000);
      this.pending.set(id, { ...request, timer });
      try {
        this.socket.send(bytes);
      } catch {
        this.drop(new SocketFailure("DISCONNECTED"), this.maintain);
        return;
      }
    }
  }

  /** 校验连接标识，按服务器推送或请求回包分派。非法协议立即结束当前连接。 */
  private receive(raw: unknown): void {
    const generation = this.generation;
    try {
      const frame = this.options.codec.decodeGameFrame(raw);
      if (frame.version !== 1 || typeof frame.name !== "string"
          || (this.connectionId && frame.connectionId !== this.connectionId)) {
        throw new SocketFailure("INVALID_MESSAGE");
      }
      if (frame.kind === "event") {
        this.onServerEvent(frame);
      } else {
        this.onResponse(frame);
      }
    } catch (error) {
      if (generation === this.generation) {
        this.drop(error instanceof SocketFailure ? error : new SocketFailure("INVALID_MESSAGE"), false);
      }
    }
  }

  /** 顶号通知在连接已识别时生效，其余推送要求当前会话就绪。 */
  private onServerEvent(frame: GameFrame): void {
    if (!this.connectionId) {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    if (frame.name === SessionProtocol.SESSION_KICKED) {
      if (!this.traceReceived(frame)) {
        return;
      }
      this.rejectSession(new SocketFailure("SESSION_REPLACED", "账号已在其他连接登录，请重新登录"));
      return;
    }
    if (!this.ready) {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    if (frame.name === SessionProtocol.STATE_CHANGED) {
      this.onStateChanged(frame);
      return;
    }
    if (frame.id !== undefined || frame.ok !== undefined || frame.error !== undefined) {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    const generation = this.generation;
    if (!this.options.validatePush?.(frame, this.roleId)) {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    if (generation === this.generation && this.traceReceived(frame)) {
      this.onPush?.(frame);
    }
  }

  /** 接纳同一区服及角色的较新快照，再通知应用一次性提交各模块。 */
  private onStateChanged(frame: GameFrame): void {
    if (frame.id !== undefined || frame.ok !== undefined || frame.error !== undefined) {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    this.options.validateSnapshot(frame.body);
    const state = this.object(frame.body);
    const role = this.object(state.role);
    if (!Number.isSafeInteger(state.revision) || Number(state.revision) < 0
        || role.id !== this.roleId || (this.gameServerId && role.serverId !== this.gameServerId)) {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    if (!this.traceReceived(frame)) {
      return;
    }
    const revision = Number(state.revision);
    if (revision > this.stateRevision) {
      this.stateRevision = revision;
      this.latestState = frame;
      this.onState?.(frame);
    }
  }

  /** 按请求编号和协议名交付回执。已完成的编号可忽略，归属或内容非法则整帧拒绝。 */
  private onResponse(frame: GameFrame): void {
    if (frame.kind !== "response" || typeof frame.id !== "string" || typeof frame.ok !== "boolean") {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    const pending = this.pending.get(frame.id);
    if (!pending) {
      return;
    }
    if (pending.name !== frame.name) {
      throw new SocketFailure("INVALID_MESSAGE");
    }
    const generation = this.generation;
    let failure: SocketFailure | null = null;
    if (frame.ok) {
      if (!("body" in frame) || frame.error !== undefined) {
        throw new SocketFailure("INVALID_MESSAGE");
      }
      const handshake = pending.name === SessionProtocol.SESSION_AUTHENTICATE || pending.name === SessionProtocol.SESSION_LOGIN;
      if (handshake && this.object(frame.body).connectionId !== frame.connectionId) {
        throw new SocketFailure("INVALID_MESSAGE");
      }
      if (this.ready) {
        this.options.validateResponse?.(frame, this.roleId);
      }
    } else {
      const error = this.object(frame.error);
      if (typeof error.code !== "string" || !/^[A-Z_]{3,64}$/.test(error.code) || frame.body !== null) {
        throw new SocketFailure("INVALID_MESSAGE");
      }
      failure = new SocketFailure(error.code, this.failureMessage(error.code));
    }
    if (generation !== this.generation || !this.traceReceived(frame)) {
      return;
    }
    this.pending.delete(frame.id);
    if (this.options.requestsPerSecond) {
      this.releaseAt.push((globalThis.performance?.now() ?? Date.now()) + 1000);
    }
    clearTimeout(pending.timer);
    if (failure) {
      pending.reject(failure);
      if (failure.unauthorized) {
        this.rejectSession(failure);
      }
    } else {
      pending.resolve(frame);
    }
    this.flushRequests();
  }

  /** 优先使用通用连接提示，其余拒绝码交给应用处理。 */
  private failureMessage(code: string): string {
    switch (code) {
      case "UNAUTHENTICATED": return "登录已失效，请重新登录";
      case "SERVER_UNAVAILABLE": return "服务器暂未开放，请重新选择";
      case "BUSY": return "服务器正在处理，请稍后重试";
      case "UNKNOWN_MESSAGE": return "服务端不支持此协议，请更新并重启后端";
      default: return this.options.formatFailure?.(code) ?? "请求未完成（" + code + "），请稍后重试";
    }
  }

  /** 输出诊断后返回连接是否仍有效。监听器可同步退出游戏，此时原帧应当就地结束。 */
  private traceReceived(frame: Readonly<GameFrame>): boolean {
    const generation = this.generation;
    try {
      this.options.onReceive?.(frame);
    } catch {
      // 诊断代码失败本身不改变游戏连接或协议结果。
    }
    return generation === this.generation;
  }

  /** 拒绝当前连接后停止重连，交付具体错误码供账号层区分顶号和凭证失效。 */
  private rejectSession(error: SocketFailure): void {
    const token = this.token;
    this.maintain = false;
    this.drop(error, false);
    this.onRejected?.(token, error.message, error.code);
  }

  /** 清理连接、时钟和待响应请求；旧事件先解绑再关闭，重试只重建鉴权及同步。 */
  private drop(error: Error, retry: boolean): void {
    this.generation++;
    this.options.clock?.invalidate();
    const wasReady = this.ready;
    this.ready = false; this.connectionId = ""; this.connecting = null;
    if (!retry && error instanceof SocketFailure && error.code === "INVALID_MESSAGE") {
      this.blocked = new SocketFailure("INVALID_MESSAGE", "连接数据异常，请返回登录后重试");
    }
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    if (this.heartbeatTimer !== null) clearTimeout(this.heartbeatTimer);
    this.retryTimer = this.heartbeatTimer = null;
    const socket = this.socket; this.socket = null;
    if (socket) { socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null; try { socket.close(); } catch { /* 通道已失效。 */ } }
    const rejectOpen = this.rejectOpen; this.rejectOpen = null; rejectOpen?.(error);
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
    if (this.sendTimer !== null) {
      clearTimeout(this.sendTimer);
      this.sendTimer = null;
    }
    this.releaseAt.length = 0;
    for (const request of this.waiting.splice(0)) {
      request.reject(error);
    }
    if (retry && this.token && !this.suspended) {
      const token = this.token;
      const attempt = this.retries++;
      const delay = this.options.retryDelay?.(attempt) ?? Math.min(15000, 1000 * Math.pow(2, attempt) * (0.8 + Math.random() * 0.4));
      this.retryTimer = setTimeout(() => { this.retryTimer = null; if (this.token === token) void this.connect(token).catch(() => {}); }, delay);
    }
    if (wasReady) this.onDisconnected?.(retry ? "网络已断开，正在重新连接…" : this.blocked?.message || error.message);
  }

  /** 心跳串行等待回应；只有当前连接的有效回应可校准时钟并安排下一次心跳。 */
  private scheduleHeartbeat(): void {
    this.heartbeatTimer = setTimeout(async () => {
      this.heartbeatTimer = null;
      const generation = this.generation;
      try {
        const value = this.object((await this.send(SessionProtocol.SESSION_HEARTBEAT, {})).body);
        if (!Number.isSafeInteger(value.serverTimeMs) || Number(value.serverTimeMs) <= 0) throw new SocketFailure("INVALID_MESSAGE");
        if (generation === this.generation && this.ready) {
          this.options.clock?.synchronize(Number(value.serverTimeMs));
          this.scheduleHeartbeat();
        }
      } catch (error) {
        if (generation === this.generation) {
          if (error instanceof SocketFailure && error.code === "BUSY" && this.ready) this.scheduleHeartbeat();
          else this.drop(error instanceof Error ? error : new SocketFailure("DISCONNECTED"), false);
        }
      }
    }, this.options.heartbeatMs || 20000);
  }

  /** 只接受解码后的对象，不让数组/null 被当作合法消息或快照。 */
  private object(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new SocketFailure("INVALID_MESSAGE");
    return value as Record<string, unknown>;
  }

  /** 请求标识只用于关联，不是安全凭证或业务幂等键。 */
  private identifier(): string {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => {
      const random = Math.floor(Math.random() * 16); return (char === "x" ? random : (random & 3) | 8).toString(16);
    });
  }
}
