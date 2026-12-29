// @vitest-environment node
import { expect, it } from "vitest";
import { objectsInside } from "./objects-inside.ts";

it("leaves out what is partly outside, turned objects as they are drawn", () => {
	const flat = { left: 10, top: 40, width: 80, height: 20, rotation: 0 };
	const turned = { ...flat, rotation: 90 };
	expect(objectsInside([flat, turned], { left: 0, top: 30, width: 100, height: 40 })).toEqual([
		flat,
	]);
	expect(objectsInside([flat, turned], { left: 30, top: 0, width: 40, height: 100 })).toEqual([
		turned,
	]);
});
