// @vitest-environment node
import { describe, expect, it } from "vitest";
import { viewTransform } from "./view-transform.ts";

const box = { width: 200, height: 100 };

describe("viewTransform", () => {
	it("turns a box without perspective where the camera is far away", () => {
		const transform = viewTransform({ x: 45, y: 35, z: 10, fieldOfView: 0 }, box);
		expect(transform).toBe("rotateZ(-10deg) rotateX(-35deg) rotateY(-45deg)");
	});

	it("puts the camera where the box fills what it sees", () => {
		const transform = viewTransform({ x: 20, y: 0, z: 0, fieldOfView: 90 }, box);
		expect(Number(/perspective\((.+?)px\)/.exec(transform)?.[1])).toBeCloseTo(100);
	});
});
