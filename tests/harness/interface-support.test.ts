import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { expectRuns, headlessCommands, used, within } from "./interface-support.ts";

const folder = mkdtempSync(join(tmpdir(), "openware-interface-support-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** A stand-in for a headless binary: a shell script that notes its process id, then runs `body`. */
function binary(name: string, body: string): { path: string; pid: () => number } {
	const path = join(folder, name);
	const pidFile = `${path}.pid`;
	writeFileSync(path, `#!/bin/sh\necho $$ > '${pidFile}'\n${body}\n`);
	chmodSync(path, 0o755);
	return { path, pid: () => Number(readFileSync(pidFile, "utf8")) };
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

const ended = (pid: number) => vi.waitFor(() => expect(alive(pid)).toBe(false));

describe("within", () => {
	it("gives the result of work that finishes in time, and its failure", async () => {
		expect(await within(Promise.resolve(["a"]), 1000)).toEqual(["a"]);
		await expect(within(Promise.reject(new Error("no")), 1000)).rejects.toThrow("no");
	});

	it("gives null for work that takes too long and drops its later failure", async () => {
		const slow = new Promise<string>((_, reject) =>
			setTimeout(() => reject(new Error("late")), 60),
		);
		expect(await within(slow, 20)).toBeNull();
		await expect(slow).rejects.toThrow("late");
	});
});

describe.skipIf(process.platform === "win32")("headlessCommands", () => {
	it("returns the commands the binary lists and ends it", async () => {
		const listing = binary(
			"listing",
			`read request\necho '{"id":1,"ok":true,"result":["edit.cut","edit.paste"]}'\nexec sleep 30`,
		);
		expect(await headlessCommands(listing.path)).toEqual(["edit.cut", "edit.paste"]);
		await ended(listing.pid());
	});

	it("gives up on a binary that reads its input and stays silent", async () => {
		const silent = binary("silent", "read request\nexec sleep 30");
		await expect(headlessCommands(silent.path, 200)).rejects.toThrow(
			"did not answer within 200 ms",
		);
		await ended(silent.pid());
	}, 5000);

	it("refuses a line that is not a response", async () => {
		const chatty = binary("chatty", "read request\necho 'loading plug-ins'\nexec sleep 30");
		await expect(headlessCommands(chatty.path)).rejects.toThrow(
			"wrote a line that is not a response: loading plug-ins",
		);
		await ended(chatty.pid());
		const empty = binary("empty", "read request\necho null\nexec sleep 30");
		await expect(headlessCommands(empty.path)).rejects.toThrow("not a response: null");
	}, 5000);

	it("rejects for a binary that fails, exits or is not there", async () => {
		const failing = binary(
			"failing",
			`read request\necho '{"id":1,"ok":false,"error":"no project"}'\nexec sleep 30`,
		);
		await expect(headlessCommands(failing.path)).rejects.toThrow("no project");
		const quits = binary("quits", "read request\nexit 3");
		await expect(headlessCommands(quits.path)).rejects.toThrow("the headless binary exited");
		await expect(headlessCommands(join(folder, "missing"))).rejects.toThrow();
	}, 5000);
});

describe("a check's failure message", () => {
	it("names the control, or the keys, that were used", () => {
		const menu = { role: "menuitem", name: "Swap Stereo Channels", menu: ["Track menu"] };
		expect(used({ kind: "control", target: menu })).toBe(
			'Using the menuitem "Track menu > Swap Stereo Channels"',
		);
		const apply = { role: "button", name: "Apply", menu: [], dialog: "Vocoder" };
		expect(used({ kind: "control", target: apply })).toBe(
			'Using the button "Apply" in the Vocoder dialog',
		);
		expect(used({ kind: "shortcut", keys: "Ctrl+Z" })).toBe("Pressing Ctrl+Z");
	});

	it("says which commands ran when the expected one did not", async () => {
		await expectRuns(
			() => ["transport.play", "transport.play-at-speed"],
			"transport.play-at-speed",
			"x",
		);
		await expect(
			expectRuns(
				() => ["transport.play", "transport.play"],
				"transport.play-at-speed",
				'Using the button "Play-at-Speed"',
			),
		).rejects.toThrow(
			'Using the button "Play-at-Speed" did not run transport.play-at-speed within 5 seconds: it ran transport.play',
		);
		await expect(expectRuns(() => [], "edit.undo", "Pressing Ctrl+Z")).rejects.toThrow(
			"Pressing Ctrl+Z did not run edit.undo within 5 seconds: it ran no command",
		);
	}, 20_000);
});
