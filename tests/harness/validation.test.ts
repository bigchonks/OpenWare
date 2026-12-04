import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { session } from "./validation.ts";

// A stand-in for a native tool's headless binary. FAKE_HEADLESS picks how it misbehaves on save.
const HEADLESS = `
const { closeSync, writeFileSync } = require("node:fs");
const { createInterface } = require("node:readline");
const fault = process.env.FAKE_HEADLESS;
let saves = 0;
let stuck = false;
const answer = (id, result) => console.log(JSON.stringify({ id, ok: true, result }));
createInterface({ input: process.stdin }).on("line", (line) => {
	const request = JSON.parse(line);
	if (request.op === "commands") answer(request.id, ["file.save-project"]);
	else if (request.op === "state") answer(request.id, { saves, problem: saves < 0 ? "Nothing to save" : null });
	else if (request.op === "save" && request.options.empty) {
		saves = -1;
		console.log(JSON.stringify({ id: request.id, ok: false, error: "Nothing to save" }));
	} else if (request.op === "save") {
		if (fault === "chatty") console.log("writing " + request.path);
		if (fault === "null") console.log("null");
		saves++;
		writeFileSync(request.path, "saved " + saves);
		answer(request.id, "project.aup4");
	} else if (request.op === "run" && fault === "dying" && !stuck) {
		// Stops reading requests a moment before it ends, as a binary that panics does.
		stuck = true;
		closeSync(0);
		console.error("panicked at the command");
		setTimeout(() => process.exit(3), 60);
	} else if (request.op === "run" && !stuck) {
		// Stops reading requests without ending, as a binary stuck in a command does.
		stuck = true;
		closeSync(0);
		setInterval(() => undefined, 1000);
	}
});
`;

interface FakeState {
	saves: number;
	problem: string | null;
}

const folder = mkdtempSync(join(tmpdir(), "openware-validation-support-"));
const previous = process.env.OPENWARE_HEADLESS;
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe.skipIf(process.platform === "win32")("a native tool's session", () => {
	beforeAll(() => {
		const binary = join(folder, "headless");
		writeFileSync(`${binary}.cjs`, HEADLESS);
		writeFileSync(binary, `#!/bin/sh\nexec '${process.execPath}' '${binary}.cjs'\n`);
		chmodSync(binary, 0o755);
		process.env.OPENWARE_HEADLESS = binary;
	});
	afterAll(() => {
		if (previous === undefined) delete process.env.OPENWARE_HEADLESS;
		else process.env.OPENWARE_HEADLESS = previous;
		rmSync(folder, { recursive: true, force: true });
	});

	it("gives the state as it is after a save", async () => {
		const tool = await session<FakeState>();
		expect(tool.commands()).toEqual(["file.save-project"]);
		expect(tool.state().saves).toBe(0);
		const saved = await tool.save();
		expect([saved.name, text(saved.bytes)]).toEqual(["project.aup4", "saved 1"]);
		expect(tool.state().saves).toBe(1);
		await expect(tool.save({ empty: true })).rejects.toThrow("Nothing to save");
		expect(tool.state().problem).toBe("Nothing to save");
	});

	it.each([
		["chatty", "writing "],
		["null", "null"],
	])(
		"fails a request when the binary writes a line that is no response (%s)",
		async (fault, line) => {
			const tool = await session<FakeState>({ FAKE_HEADLESS: fault });
			await expect(tool.save()).rejects.toThrow(
				`the headless binary wrote a line that is not a response: ${line}`,
			);
			expect(tool.state().saves).toBe(1);
		},
	);

	it("fails the requests of a binary that stops reading them", async () => {
		const tool = await session<FakeState>();
		let settled = false;
		const stuck = tool.run("transport.wait").finally(() => {
			settled = true;
		});
		stuck.catch(() => undefined);
		while (!settled) {
			tool.run("transport.stop").catch(() => undefined);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		await expect(stuck).rejects.toThrow("the headless binary takes no more requests");
		await expect(tool.save()).rejects.toThrow("the headless binary takes no more requests");
	}, 15000);

	it("says how a binary ended when a request fails to reach it first", async () => {
		const tool = await session<FakeState>({ FAKE_HEADLESS: "dying" });
		let settled = false;
		const stuck = tool.run("transport.wait").finally(() => {
			settled = true;
		});
		stuck.catch(() => undefined);
		while (!settled) {
			tool.run("transport.stop").catch(() => undefined);
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		await expect(stuck).rejects.toThrow(
			"the headless binary exited with 3: panicked at the command",
		);
		await expect(tool.save()).rejects.toThrow("the headless binary exited with 3");
	}, 15000);

	it("says that a binary did not start", async () => {
		process.env.OPENWARE_HEADLESS = join(folder, "missing");
		try {
			await expect(session<FakeState>()).rejects.toThrow(/did not start|takes no more requests/);
		} finally {
			process.env.OPENWARE_HEADLESS = join(folder, "headless");
		}
	});
});
