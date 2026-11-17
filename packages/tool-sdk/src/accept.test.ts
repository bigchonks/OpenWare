import { describe, expect, it } from "vitest";
import { accepts } from "./accept.ts";

describe("accept lists", () => {
	const report = { name: "Report.PDF", type: "application/pdf" };

	it("accept every file when missing or empty", () => {
		expect(accepts(report)).toBe(true);
		expect(accepts(report, [])).toBe(true);
		expect(accepts(report, [" "])).toBe(true);
	});

	it("match extensions, types and type families, ignoring case", () => {
		expect(accepts(report, [".pdf"])).toBe(true);
		expect(accepts(report, ["Application/PDF"])).toBe(true);
		expect(accepts(report, ["application/*"])).toBe(true);
		expect(accepts(report, [".txt", "image/*"])).toBe(false);
		expect(accepts({ name: "photo.png", type: "image/png" }, ["image/*"])).toBe(true);
	});

	it("match a family by its whole name only", () => {
		expect(accepts({ name: "a", type: "imagex/png" }, ["image/*"])).toBe(false);
		expect(accepts({ name: "a", type: "" }, ["image/*"])).toBe(false);
	});
});
