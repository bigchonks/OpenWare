import { expect, it } from "vitest";
import { type DeviceFiles, filesOf, namedPaths } from "./session-files.ts";

it("finds the texts that could be paths, with the name beside them", () => {
	const state = {
		name: "Deck",
		parts: { "a.png": { name: "beach.png", scratch: "files/1f.png" }, xml: "x".repeat(2000) },
		list: ["files/2e.mp4", 5, null, ""],
	};
	expect([...namedPaths(state)]).toEqual([
		["Deck", "Deck"],
		["beach.png", "beach.png"],
		["files/1f.png", "beach.png"],
		["files/2e.mp4", "2e.mp4"],
	]);
	expect([...namedPaths("files/alone.txt")]).toEqual([["files/alone.txt", "alone.txt"]]);
});

it("takes this device's file before the account's, and works without device storage", async () => {
	const known = [
		{ path: "a", hash: "old", size: 1 },
		{ path: "b", hash: "far", size: 2 },
		{ path: "unused", hash: "x", size: 3 },
	];
	const device = {
		paths: async () => new Set(["a", "other"]),
		fingerprint: async () => ({ hash: "new", size: 9 }),
	} as unknown as DeviceFiles;
	expect(await filesOf(device, "t", ["a", "b"], known)).toEqual([
		{ path: "a", hash: "new", size: 9, name: "a" },
		{ path: "b", hash: "far", size: 2, name: "b" },
	]);
	device.paths = async () => {
		throw new Error("no storage");
	};
	expect((await filesOf(device, "t", ["a"], known)).map(({ hash }) => hash)).toEqual(["old"]);
});
