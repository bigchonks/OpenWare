import { describe, expect, it } from "vitest";
import { turned } from "./turned.ts";

describe("turned", () => {
	const pages = [
		{ key: "a", rotation: 0 },
		{ key: "b", rotation: 90 },
	];

	it("turns only the given pages and keeps the angle within a full turn", () => {
		expect(turned(pages, new Set(["b"]), 270)).toEqual([
			{ key: "a", rotation: 0 },
			{ key: "b", rotation: 0 },
		]);
		expect(turned(pages, new Set(["a"]), -90)[0]?.rotation).toBe(270);
	});
});
