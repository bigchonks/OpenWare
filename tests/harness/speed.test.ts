import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, onTestFinished, TestRunner, test } from "vitest";
import { processorTime, Stopwatch } from "./speed.ts";

/** A Node process that works for the number of milliseconds it is sent, then answers. */
function worker(threads = false) {
	const busy = "const until = Date.now() + ms; while (Date.now() < until);";
	const here = `process.stdin.on("data", (d) => { const ms = Number(d); ${busy} console.log("done"); });`;
	const there = `const { Worker } = require("node:worker_threads"); process.stdin.on("data", (d) => new Worker("const ms = " + Number(d) + ";" + ${JSON.stringify(busy)}, { eval: true }).on("exit", () => console.log("done")));`;
	const child = spawn(process.execPath, ["-e", threads ? there : here]);
	onTestFinished(() => void child.kill());
	const work = async (ms: number) => {
		child.stdin.write(String(ms));
		await once(child.stdout, "data");
	};
	return { pid: child.pid, work };
}

const linux = process.platform === "linux";

test.runIf(linux)("each command gets the processor time it took, and waiting is free", async () => {
	const { pid, work } = worker();
	const watch = new Stopwatch(pid);
	await work(1);
	watch.start("open");
	await work(300);
	watch.start("save");
	await work(100);
	await new Promise((resolve) => setTimeout(resolve, 300));
	watch.start("open");
	await work(100);
	watch.stop();
	const { speed = {} } = TestRunner.getCurrentTest()?.meta ?? {};
	const [opens, opened, longest] = speed.open ?? [0, 0, 0];
	const [saves, saved] = speed.save ?? [0, 0, 0];
	expect([opens, saves]).toEqual([2, 1]);
	// A busy machine gives the process less than the clock says, never more.
	expect(opened).toBeGreaterThan(saved);
	expect(opened).toBeLessThan(500);
	expect(longest).toBeLessThan(opened);
	expect(saved).toBeLessThan(200);
	expect(speed[""]?.[1]).toBeGreaterThan(0);
});

test.runIf(linux)("threads that have ended are still counted", async () => {
	const { pid, work } = worker(true);
	await work(1);
	const before = processorTime(pid) ?? 0;
	await work(400);
	await new Promise((resolve) => setTimeout(resolve, 100));
	expect((processorTime(pid) ?? 0) - before).toBeGreaterThan(100);
});

test("a process that is gone has no reading and stops nothing", () => {
	expect(processorTime(undefined)).toBeUndefined();
	new Stopwatch(undefined).start("open");
	expect(TestRunner.getCurrentTest()?.meta.speed).toBeUndefined();
});
