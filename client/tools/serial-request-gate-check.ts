/** 验证单通道守卫的发送、断线重放及换号接口。 */
import { strict as assert } from "node:assert";
import { SerialRequestGate } from "../assets/scripts/kernel/framework/SerialRequestGate";

const gate = new SerialRequestGate<{ requestId: string }>();
const command = { requestId: "original" };
const next = { requestId: "next" };

assert.equal(gate.begin(), true);
assert.equal(gate.busy, true);
assert.equal(gate.begin(), false);
assert.equal(gate.enqueue(command), false);
assert.equal(gate.complete(), false);
assert.equal(gate.busy, false);

gate.fail(true, true);
assert.equal(gate.reloadAfterReplay, false, "没有原命令时不留下补读标记");

assert.equal(gate.enqueue(command), true);
assert.equal(gate.enqueue(next), false);
assert.equal(gate.begin(), true);
gate.fail(true, true);
assert.equal(gate.inFlight, false);
assert.equal(gate.busy, true);
assert.equal(gate.pending, command);
assert.equal(gate.reloadAfterReplay, true);
assert.equal(gate.enqueue(next), false);
assert.equal(gate.begin(), true);
assert.equal(gate.pending, command);
assert.equal(gate.complete(), true);
assert.equal(gate.pending, null);
assert.equal(gate.reloadAfterReplay, false);

assert.equal(gate.begin(next), true);
assert.equal(gate.inFlight, true);
assert.equal(gate.pending, next);
assert.equal(gate.begin(command), false);
gate.fail(false, true);
assert.equal(gate.pending, null);
assert.equal(gate.busy, false);
assert.equal(gate.reloadAfterReplay, false);

for (const clear of [() => gate.fail(true, false), () => gate.reset()]) {
    assert.equal(gate.enqueue(next), true);
    assert.equal(gate.begin(), true);
    gate.fail(true, true);
    assert.equal(gate.begin(), true);
    clear();
    assert.equal(gate.inFlight, false);
    assert.equal(gate.pending, null);
    assert.equal(gate.reloadAfterReplay, false);
    assert.equal(gate.busy, false);
}
console.log("SerialRequestGate: read, write, duplicate, interrupted replay, failure and session reset");
