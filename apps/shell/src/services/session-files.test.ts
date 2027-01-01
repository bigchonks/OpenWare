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

const [NEW, FAR, OLD] = ["1a", "2b", "3c"].map((pair) => pair.repeat(32)) as [
	string,
	string,
	string,
];

it("takes this device's file before the account's, and works without device storage", async () => {
	const [here, far] = [`files/${NEW}.png`, `files/${FAR}.png`];
	const known = [
		{ path: here, hash: NEW, size: 1 },
		{ path: far, hash: FAR, size: 2 },
		{ path: `files/${OLD}`, hash: OLD, size: 3 },
	];
	const device = {
		paths: async () => new Set([here, "other"]),
		fingerprint: async () => ({ hash: NEW, size: 9 }),
	} as unknown as DeviceFiles;
	expect(await filesOf(device, "t", [here, far], known)).toEqual([
		{ path: here, hash: NEW, size: 9, name: `${NEW}.png` },
		{ path: far, hash: FAR, size: 2, name: `${FAR}.png` },
	]);
	device.paths = async () => {
		throw new Error("no storage");
	};
	expect((await filesOf(device, "t", [here], known)).map(({ size }) => size)).toEqual([1]);
});

it("takes no file that is not named by what it holds, so nobody can have another one sent", async () => {
	const posed = `files/${FAR}.png`;
	const device = {
		paths: async () => new Set(["words.json", posed]),
		fingerprint: async () => ({ hash: NEW, size: 9 }),
	} as unknown as DeviceFiles;
	const planted = [
		{ path: "words.json", hash: OLD, size: 3 },
		{ path: `files/${NEW}`, hash: OLD, size: 3 },
	];
	const state = {
		parts: { a: "words.json", b: { name: "a.png", scratch: posed } },
		c: `files/${NEW}`,
	};
	expect(await filesOf(device, "t", state, planted)).toEqual([]);
});
