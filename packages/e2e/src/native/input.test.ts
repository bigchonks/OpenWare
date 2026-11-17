import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as string[][]);

vi.mock("node:child_process", () => ({
	execFile: (file: string, args: string[], done: (error: Error | null) => void) => {
		calls.push([file, ...args]);
		done(null);
	},
}));

const { input, xdotoolKey } = await import("./input.ts");

/** The argument lists xdotool was run with, for one of its commands. */
const ran = (command: string) =>
	calls.filter((call) => call[1] === command).map((call) => call.slice(2));

beforeEach(() => {
	calls.length = 0;
});

describe("input", () => {
	it("types text that starts with a minus sign as text", async () => {
		await input.type("-6");
		expect(calls).toEqual([["xdotool", "type", "--delay", "10", "--", "-6"]]);
	});

	it("moves to coordinates left of or above the screen's origin", async () => {
		await input.click({ x: -5.2, y: 10 });
		await input.move({ x: 3, y: -7 });
		await input.wheel({ x: -1, y: -1 }, -2);
		expect(ran("mousemove")).toEqual([
			["--sync", "--", "-5", "10"],
			["--sync", "--", "3", "-7"],
			["--sync", "--", "-1", "-1"],
		]);
		expect(ran("click")).toEqual([
			["--repeat", "1", "1"],
			["--repeat", "2", "4"],
		]);
	});

	it("drags through every step after the option terminator", async () => {
		await input.drag({ x: -12, y: 0 }, { x: 12, y: 24 }, ["Shift"]);
		const moves = ran("mousemove");
		expect(moves.length).toBe(13);
		expect(moves.every((args) => args[0] === "--sync" && args[1] === "--")).toBe(true);
		expect([moves[0], moves.at(-1)]).toEqual([
			["--sync", "--", "-12", "0"],
			["--sync", "--", "12", "24"],
		]);
		expect(calls.map((call) => call[1])).toEqual([
			"keydown",
			"mousemove",
			"mousedown",
			...new Array(12).fill("mousemove"),
			"mouseup",
			"keyup",
		]);
	});

	it("names keys as xdotool does", () => {
		expect(xdotoolKey("ControlOrMeta+K")).toBe(
			process.platform === "darwin" ? "super+k" : "ctrl+k",
		);
		expect(xdotoolKey("Shift+-")).toBe("shift+minus");
	});
});
