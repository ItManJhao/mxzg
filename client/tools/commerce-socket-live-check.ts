/** 商业化真实二进制验收。隔离服务用随机身份，个人服只允许专用验收号。 */
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { GameProtocolCodecUtils, GAME_SOCKET_PROTOCOL } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import type { GameFrame } from "../assets/scripts/kernel/network/GlobalSocket";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";

interface TestSnapshot {
    revision: number;
    role: { id: string; serverId: string; diamonds: number; level: number };
    vip?: { level: number };
}
interface Catalog {
    catalogVersion: string;
    products: { productId: string; baseDiamonds: number; firstBonusDiamonds: number;
        firstBonusAvailable: boolean; priceMinor: number; rechargeCredit: number; currency: string; minLevel: number }[];
    totalRecharge: number;
    sandboxEnabled: boolean;
}
interface Order { orderId: string; status: string }
interface Created { order: Order; sandboxToken: string }
interface Receipt {
    orderId: string; receiptId: string; roleId: string; serverId: string; productId: string;
    actualBaseDiamonds: number; actualBonusDiamonds: number; rechargeCredit: number;
    totalRecharge: number; assetRevision: number;
}
interface Orders { orders: Order[]; receipts: Receipt[]; totalRecharge: number; nextCursor?: string }
type Intent = { productId: string; catalogVersion: string; requestId: string };
type Result = { order: Order; receipt?: Receipt };

class Peer {
    private readonly wire: WebSocket;
    private readonly opened: Promise<void>;
    private readonly pending = new Map<string, (frame: GameFrame) => void>();
    private connectionId: string | undefined;
    readonly receipts: Receipt[] = [];
    state!: TestSnapshot;

    constructor(private readonly endpoint: string) {
        this.wire = new WebSocket(endpoint, GAME_SOCKET_PROTOCOL);
        this.wire.binaryType = "arraybuffer";
        this.opened = new Promise((resolve, reject) => {
            this.wire.addEventListener("open", () => {
                if (this.wire.protocol === GAME_SOCKET_PROTOCOL) {
                    resolve();
                } else {
                    reject(new Error("Unexpected WebSocket subprotocol"));
                }
            }, { once: true });
            this.wire.addEventListener("error", () => reject(new Error("WebSocket connection failed")), { once: true });
        });
        this.wire.addEventListener("message", event => {
            const frame = GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(event.data));
            if (frame.kind === "response" && frame.id) {
                this.pending.get(frame.id)?.(frame);
            } else if (frame.name === Protocol.STATE_CHANGED) {
                this.state = frame.body as TestSnapshot;
            } else if (frame.name === "commerce.order.fulfilled") {
                this.receipts.push(frame.body as Receipt);
            }
        });
    }

    /** 通过真实目录证明本次读写的目标及协议。 */
    async login(account: string, serverId: string): Promise<void> {
        const directory = await this.request<{ items: { id: string; enabled: boolean; socketUrl?: string }[] }>(Protocol.SERVERS_LIST);
        const server = directory.items.find(row => row.id === serverId);
        assert(server?.enabled);
        assert.equal(server.socketUrl ?? this.endpoint, this.endpoint);
        console.log(JSON.stringify({ stage: "servers.list", id: server.id, enabled: server.enabled, endpoint: this.endpoint }));
        const session = await this.request<{ connectionId: string; initial: TestSnapshot }>(
            Protocol.SESSION_LOGIN, { account, serverId, clientInstanceId: randomUUID() });
        this.connectionId = session.connectionId;
        this.state = session.initial;
        assert.equal(this.state.role.serverId, serverId);
    }

    /** 注册请求关联与超时，再写入真实生成协议字节。 */
    async request<T>(name: string, body: object = {}): Promise<T> {
        await this.opened;
        const id = randomUUID();
        let timeout: ReturnType<typeof setTimeout> | undefined;
        try {
            const frame = await new Promise<GameFrame>((resolve, reject) => {
                timeout = setTimeout(() => reject(new Error("Timed out " + name)), 5000);
                this.pending.set(id, resolve);
                this.wire.send(GameProtocolCodecUtils.encodeGameFrame({
                    version: 1, kind: "request", name, id, connectionId: this.connectionId, body,
                }));
            });
            assert.equal(frame.name, name);
            assert.equal(frame.ok, true, frame.error?.code);
            return frame.body as T;
        } finally {
            clearTimeout(timeout);
            this.pending.delete(id);
        }
    }

    close(): void {
        this.wire.close();
    }
}

async function waitForCommit(peer: Peer, receipt: Receipt): Promise<void> {
    for (let retry = 0; retry < 200; retry++) {
        if (peer.state.revision === receipt.assetRevision && peer.receipts.some(x => x.receiptId === receipt.receiptId)) {
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 15));
    }
    assert.fail("Missing committed snapshot or commerce event");
}

interface Checkpoint { intent: Intent; receipt: Receipt; diamonds: number }

async function newOrders(peer: Peer): Promise<Checkpoint> {
    const catalog = await peer.request<Catalog>("commerce.catalog");
    assert(catalog.sandboxEnabled);
    assert.equal(peer.state.role.level, 1);
    const quantities = [60, 180, 300, 680, 1280, 3280, 6480];
    assert.deepEqual(catalog.products.map(row => row.productId), quantities.map((_, index) => "recharge_gem_" + (index + 1)));
    assert.deepEqual(catalog.products.map(row => row.baseDiamonds), quantities);
    assert.deepEqual(catalog.products.map(row => row.firstBonusDiamonds), quantities);
    assert.deepEqual(catalog.products.map(row => row.priceMinor), quantities.map(value => value * 10));
    assert.deepEqual(catalog.products.map(row => row.rechargeCredit), quantities.map(value => value * 10));
    assert(catalog.products.every(row => row.currency === "CNY" && row.minLevel === 1));
    const product = catalog.products.find(row => row.firstBonusAvailable);
    assert(product, "Use a dedicated fixture with one unpurchased tier");
    const vip = peer.state.vip;
    const makeIntent = () => ({ productId: product.productId, catalogVersion: catalog.catalogVersion, requestId: randomUUID() });
    const intent = makeIntent();
    const created = await peer.request<Created>("commerce.order.create", intent);
    assert.equal(created.order.status, "PENDING");
    assert(created.sandboxToken);
    assert.deepEqual(await peer.request<Created>("commerce.order.create", intent), created);

    const confirm = (order: Created, outcome: string) => peer.request<Result>("commerce.sandbox.confirm", {
        orderId: order.order.orderId, sandboxToken: order.sandboxToken, outcome,
    });
    async function buy(order: Created, bonus: number, total: number): Promise<Receipt> {
        const before = peer.state;
        const response = await confirm(order, "SUCCESS");
        const receipt = response.receipt;
        assert(receipt);
        assert.equal(response.order.status, "FULFILLED");
        assert.equal(receipt.orderId, order.order.orderId);
        assert.equal(receipt.roleId, before.role.id);
        assert.equal(receipt.serverId, before.role.serverId);
        assert.equal(receipt.productId, product.productId);
        assert.equal(receipt.actualBaseDiamonds, product.baseDiamonds);
        assert.equal(receipt.actualBonusDiamonds, bonus);
        assert.equal(receipt.rechargeCredit, product.rechargeCredit);
        assert.equal(receipt.totalRecharge, total);
        assert.equal(receipt.assetRevision, before.revision + 1);
        await waitForCommit(peer, receipt);
        assert.equal(peer.state.role.diamonds, before.role.diamonds + product.baseDiamonds + bonus);
        assert.deepEqual(peer.state.vip, vip);
        assert.deepEqual(await confirm(order, "SUCCESS"), response);
        assert.equal(peer.receipts.filter(row => row.receiptId === receipt.receiptId).length, 1);
        return receipt;
    }
    const firstTotal = catalog.totalRecharge + product.rechargeCredit;
    const receipt = await buy(created, product.firstBonusDiamonds, firstTotal);
    const repeat = await peer.request<Created>("commerce.order.create", makeIntent());
    await buy(repeat, 0, firstTotal + product.rechargeCredit);
    const revision = peer.state.revision;
    for (const outcome of ["FAILED", "CANCELLED"]) {
        const order = await peer.request<Created>("commerce.order.create", makeIntent());
        const terminal = await confirm(order, outcome);
        assert.equal(terminal.order.status, outcome);
        assert.equal(terminal.receipt, undefined);
        assert.deepEqual(await confirm(order, outcome), terminal);
    }
    assert.equal(peer.state.revision, revision);
    const page = await peer.request<Orders>("commerce.order.sync", { limit: 2 });
    assert.equal(page.totalRecharge, firstTotal + product.rechargeCredit);
    assert.equal(page.orders.length, 2);
    assert(page.nextCursor);
    const next = await peer.request<Orders>("commerce.order.sync", { limit: 2, cursor: page.nextCursor });
    assert.equal(next.orders.length, 2);
    assert(next.orders.every(row => !page.orders.some(previous => previous.orderId === row.orderId)));
    console.log(JSON.stringify({ stage: "sandbox", server: peer.state.role.serverId, catalogProducts: 7,
        firstBase: receipt.actualBaseDiamonds, firstBonus: receipt.actualBonusDiamonds, repeatBonus: 0,
        deltaRecharge: product.rechargeCredit * 2, terminalOutcomes: 2, receipts: peer.receipts.length }));
    return { intent, receipt, diamonds: peer.state.role.diamonds };
}

/** 新连接或服务重启后读同一持久回执，并重放原请求和可信测试凭证。 */
async function replay(peer: Peer, checkpoint: Checkpoint): Promise<void> {
    const { intent, receipt, diamonds } = checkpoint;
    const revision = peer.state.revision;
    const orders = await peer.request<Orders>("commerce.order.sync", { orderId: receipt.orderId });
    assert.deepEqual(orders.receipts, [receipt]);
    assert.equal(orders.orders[0].status, "FULFILLED");
    const order = await peer.request<Created>("commerce.order.create", intent);
    assert.equal(order.order.orderId, receipt.orderId);
    const result = await peer.request<Result>("commerce.sandbox.confirm", {
        orderId: receipt.orderId, sandboxToken: order.sandboxToken, outcome: "SUCCESS",
    });
    assert.deepEqual(result.receipt, receipt);
    assert.equal(peer.state.role.diamonds, diamonds);
    assert.equal(peer.state.revision, revision);
    assert.equal(peer.receipts.length, 0);
    console.log(JSON.stringify({ stage: "persisted-replay", receiptStable: true, walletStable: true, revisionStable: true }));
}

async function run(): Promise<void> {
    const [mode, arg, runId] = process.argv.slice(2);
    let endpoint = "wss://192.168.0.33:18083/api/v1/game/socket";
    let account = "commerce_verify_01";
    let server = "dev-hao";
    if (mode === "isolated") {
        assert(/^[1-9][0-9]{3,4}$/.test(arg) && Number(arg) > 20000 && Number(arg) < 65536);
        assert(runId && /^[a-f0-9-]{36}$/.test(runId));
        const host = "http://127.0.0.1:" + arg;
        const response = await fetch(host + "/api/v1/socket-test-identity", { signal: AbortSignal.timeout(5000) });
        assert(response.ok);
        assert.deepEqual(await response.json(), { kind: "mxzg-owned-socket-it", run: runId });
        endpoint = host.replace("http:", "ws:") + "/api/v1/game/socket";
        account = "commerce_it_" + randomUUID().slice(0, 8);
        server = "local-1";
    } else {
        assert(mode === "dev-write" || mode === "dev-replay", "Use isolated, dev-write or dev-replay");
    }
    const checkpointPath = "client/temp/commerce-live/checkpoint.json";
    const peer = new Peer(endpoint);
    try {
        await peer.login(account, server);
        if (mode === "dev-replay") {
            await replay(peer, JSON.parse(readFileSync(checkpointPath, "utf8")) as Checkpoint);
            return;
        }
        const checkpoint = await newOrders(peer);
        peer.close();
        const reconnect = new Peer(endpoint);
        try {
            await reconnect.login(account, server);
            await replay(reconnect, checkpoint);
        } finally {
            reconnect.close();
        }
        if (mode === "dev-write") {
            writeFileSync(checkpointPath, JSON.stringify(checkpoint, null, 2) + "\n");
        }
    } finally {
        peer.close();
    }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
