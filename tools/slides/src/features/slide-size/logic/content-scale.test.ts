// @vitest-environment node
import { expect, it } from "vitest";
import { contentScale } from "./content-scale.ts";

it("is the change itself while the slide keeps its shape", () => {
	expect(contentScale({ across: 0.75, down: 0.75 }, undefined)).toBe(0.75);
	expect(contentScale({ across: 1.0001, down: 1 }, undefined)).toBe(1);
});

it("is the ratio that the answer names, and none without one", () => {
	expect(contentScale({ across: 0.75, down: 1 }, "maximise")).toBe(1);
	expect(contentScale({ across: 0.75, down: 1 }, "ensure-fit")).toBe(0.75);
	expect(contentScale({ across: 0.75, down: 1 }, undefined)).toBeUndefined();
});
