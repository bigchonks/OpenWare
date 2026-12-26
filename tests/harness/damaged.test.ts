import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Damage } from "./damage.ts";
import { damagedLimit, takesDamagedFiles } from "./damaged.ts";

// A stand-in for a tool whose session opens any file, and does what the file says.
const TOOL = `
const { readFileSync, writeFileSync } = require("node:fs");
const { createInterface } = require("node:readline");
let open = "nothing";
const orders = {
	refuse: () => { throw new Error("It is damaged"); },
	replace: (text) => { open = text; throw new Error("It is damaged"); },
	stop: () => process.exit(3),
	fill: () => { new Uint8Array(3e9); process.exit(4); },
};
function answer({ op, files, path, command }) {
	if (op === "commands") return [];
	if (op === "state") return { open, problem: null };
	if (op === "run") throw new Error("There is no command " + command);
	if (op === "save") { writeFileSync(path, open); return "saved"; }
	const text = readFileSync(files[0].path, "utf8");
	orders[text]?.(text);
	open = text;
}
createInterface({ input: process.stdin }).on("line", (line) => {
	const request = JSON.parse(line);
	let response = { ok: true };
	try { response.result = answer(request); }
	catch (error) { response = { ok: false, error: error.message }; }
	console.log(JSON.stringify({ id: request.id, ...response }));
});
`;

const folder = mkdtempSync(join(tmpdir(), "openware-damaged-"));
const kept = join(folder, "kept");

/** Gives the stand-in tool a file for each order, in place of a fixture. */
function given(...orders: string[]): Promise<void> {
	const damage = (order: string): Damage => ({ how: order, bytes: Buffer.from(order) });
	return takesDamagedFiles({ command: "open" }, "notes.txt", () => orders.map(damage))();
}

describe.skipIf(process.platform === "win32")("a tool given damaged files", () => {
	beforeAll(() => {
		const binary = join(folder, "headless");
		writeFileSync(`${binary}.cjs`, TOOL);
		writeFileSync(binary, `#!/bin/sh\nexec '${process.execPath}' '${binary}.cjs'\n`);
		chmodSync(binary, 0o755);
		vi.stubEnv("OPENWARE_HEADLESS", binary);
		vi.stubEnv("OPENWARE_PROJECT", "pdf-toolkit");
		vi.stubEnv("OPENWARE_DAMAGED_FILES", kept);
	});
	afterAll(() => {
		vi.unstubAllEnvs();
		rmSync(folder, { recursive: true, force: true });
	});

	it("passes when it opens or refuses each and keeps working", { timeout: damagedLimit(2) }, () =>
		given("opened", "refuse"),
	);

	it("fails when one ends it, and keeps that file", async () => {
		await expect(given("refuse", "stop")).rejects.toThrow(
			/^notes\.txt stop: the tool stopped: .*exited with 3/,
		);
		expect(readFileSync(join(kept, "stop-notes.txt"), "utf8")).toBe("stop");
	});

	it("fails when one it refuses takes the place of the open document", async () => {
		await expect(given("replace")).rejects.toThrow("refused, yet the open document changed");
	});

	it.runIf(process.platform === "linux")(
		"is refused more memory than its limit, and goes on",
		async () => {
			await given("fill");
		},
	);
});
