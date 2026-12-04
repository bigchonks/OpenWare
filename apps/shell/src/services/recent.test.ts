import { beforeEach, describe, expect, it } from "vitest";
import { createRecent, RECENT_LIMIT } from "./recent.ts";

describe("recently used apps", () => {
	beforeEach(() => localStorage.clear());

	it("lists the newest first without repeats", () => {
		const recent = createRecent(localStorage);
		recent.record("example");
		recent.record("pdf-toolkit");
		recent.record("example");
		expect(recent.ids()).toEqual(["example", "pdf-toolkit"]);
	});

	it("keeps at most six and remembers them across page loads", () => {
		const recent = createRecent(localStorage);
		for (let index = 0; index < 8; index += 1) recent.record(`app-${index}`);
		expect(recent.ids()).toHaveLength(RECENT_LIMIT);
		expect(recent.ids()[0]).toBe("app-7");
		expect(createRecent(localStorage).ids()).toEqual(recent.ids());
	});

	it("ignores malformed stored values", () => {
		localStorage.setItem("openware.recent", "{not json");
		expect(createRecent(localStorage).ids()).toEqual([]);
		localStorage.setItem("openware.recent", JSON.stringify(["example", 4, null, "notes"]));
		expect(createRecent(localStorage).ids()).toEqual(["example", "notes"]);
	});

	it("keeps working when storage fails", () => {
		const broken = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("full");
			},
		};
		const recent = createRecent(broken);
		expect(recent.ids()).toEqual([]);
		recent.record("example");
		expect(recent.ids()).toEqual(["example"]);
		expect(createRecent(undefined).ids()).toEqual([]);
	});
});
