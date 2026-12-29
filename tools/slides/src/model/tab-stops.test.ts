// @vitest-environment node
import { expect, it } from "vitest";
import { afterTab, type TabStop } from "./tab-stops.ts";

const place = { from: 10, marginLeft: 0, width: 30, beforePoint: 20 };
const landing = (stops: readonly TabStop[], change: Partial<typeof place> = {}) =>
	afterTab({ stops, every: 36 }, { ...place, ...change });

it("lines text up with the next stop by its alignment", () => {
	const at = (alignment: TabStop["alignment"]) => landing([{ position: 100, alignment }]);
	expect(at("l")).toBe(100);
	expect(at("ctr")).toBe(85);
	expect(at("r")).toBe(70);
	expect(at("dec")).toBe(80);
});

it("goes on to the default stops after the last one set", () => {
	const stops: TabStop[] = [{ position: 40, alignment: "l" }];
	expect(landing(stops)).toBe(40);
	expect(landing(stops, { from: 40 })).toBe(72);
	expect(landing(stops, { from: 72 })).toBe(108);
	expect(afterTab({ stops: [], every: 0 }, place)).toBe(72);
});

it("stops where a hanging line's paragraph starts", () => {
	expect(landing([], { from: -5, marginLeft: 20 })).toBe(20);
	expect(landing([{ position: 15, alignment: "l" }], { from: 5, marginLeft: 20 })).toBe(15);
});

it("starts text at once that is too long for its stop", () => {
	expect(landing([{ position: 20, alignment: "r" }])).toBe(10);
});
