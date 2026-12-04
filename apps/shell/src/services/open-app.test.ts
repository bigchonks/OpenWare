import { beforeEach, describe, expect, it, vi } from "vitest";
import { openApp } from "./open-app.ts";
import { recent } from "./recent.ts";

vi.mock("../releases.ts", () => ({
	releases: {
		find: (id: string) => (id === "example" ? { id, name: "Example" } : undefined),
	},
}));

describe("opening an app", () => {
	beforeEach(() => localStorage.clear());

	it("records it in Recently used", () => {
		expect(openApp("example")?.name).toBe("Example");
		expect(recent.ids()).toEqual(["example"]);
		expect(localStorage.getItem("openware.recent")).toBe(JSON.stringify(["example"]));
	});

	it("records nothing for an app that is not in the release", () => {
		const before = recent.ids();
		expect(openApp("missing")).toBeUndefined();
		expect(recent.ids()).toEqual(before);
	});
});
