import { describe, expect, it } from "vitest";
import type { StoredFile } from "./cloud.ts";
import { carriedOver, freeName, inside, named, placeName, trail, within } from "./drive.ts";

const folder = (id: string, parent: string | null = null) => ({
	id,
	name: id.toUpperCase(),
	parent,
});
const file = (name: string, at: string | null = null): StoredFile => ({
	id: name,
	name,
	type: "text/plain",
	size: 1,
	modifiedAt: 1,
	folder: at,
});
const DRIVE = {
	folders: [folder("a"), folder("b", "a"), folder("c", "b"), folder("d")],
	files: [file("top.txt"), file("one.txt", "a"), file("deep.txt", "c")],
};

describe("the drive", () => {
	it("knows the way to a folder and what is in it", () => {
		expect(trail(DRIVE.folders, "c").map(({ id }) => id)).toEqual(["a", "b", "c"]);
		expect(trail(DRIVE.folders, null)).toEqual([]);
		expect(trail(DRIVE.folders, "gone")).toEqual([]);
		expect(placeName(DRIVE.folders, "b")).toBe("A / B");
		const top = inside(DRIVE, null);
		expect([top.folders.length, top.files.length]).toEqual([2, 1]);
		const all = within(DRIVE, "a");
		expect(all.files.map(({ name }) => name)).toEqual(["one.txt", "deep.txt"]);
		expect(all.folders.map(({ id }) => id)).toEqual(["b", "c"]);
	});

	it("finds names whatever their case and gives a taken one a number", () => {
		const taken = [{ name: "Photo.png" }, { name: "photo (2).png" }, { name: "notes" }];
		expect(named(taken, "PHOTO.PNG")).toBe(taken[0]);
		expect(freeName("photo.png", taken)).toBe("photo (3).png");
		expect(freeName("notes", taken)).toBe("notes (2)");
		expect(freeName(".env", [{ name: ".env" }])).toBe(".env (2)");
		expect(freeName("new.png", taken)).toBe("new.png");
	});

	it("keeps what did not change when it is read again", () => {
		const next = structuredClone(DRIVE);
		next.files[0] = file("renamed.txt");
		const kept = carriedOver(DRIVE, next);
		expect(kept.files[1]).toBe(DRIVE.files[1]);
		expect(kept.files[0]).not.toBe(DRIVE.files[0]);
		expect(kept.folders[2]).toBe(DRIVE.folders[2]);
	});
});
