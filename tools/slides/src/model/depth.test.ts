// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cameraAngles, cameraElement } from "./camera-presets.ts";
import { bevelOf, depthView, viewMatrix, withCamera } from "./depth.ts";
import { element } from "./xml.ts";

const box = { width: 100, height: 100 };
const flat = element("p:pic", {}, [element("p:spPr")]);

function solid(attributes: Record<string, string>) {
	return element("p:pic", {}, [
		element("p:spPr", {}, [element("a:sp3d", {}, [element("a:bevelT", attributes)])]),
	]);
}

describe("viewMatrix", () => {
	it("shows the sides of a square as long as each other in an isometric view", () => {
		for (const preset of ["isometricLeftDown", "isometricTopUp", "isometricBottomDown"]) {
			const [a, b, c, d] = viewMatrix(cameraAngles(preset), box);
			expect(Math.hypot(a, b)).toBeCloseTo(Math.sqrt(2 / 3), 1);
			expect(Math.hypot(c, d)).toBeCloseTo(Math.sqrt(2 / 3), 1);
		}
	});

	it("keeps the middle of the object where it is", () => {
		const [a, b, c, d, e, f] = viewMatrix({ x: 30, y: 20, z: 10 }, box);
		expect(50 * a + 50 * c + e).toBeCloseTo(50);
		expect(50 * b + 50 * d + f).toBeCloseTo(50);
	});
});

describe("depthView", () => {
	it("is null for an object seen from the front", () => {
		expect(depthView(flat)).toBeNull();
		expect(depthView(withCamera(flat, cameraElement("perspectiveFront")))).toBeNull();
	});

	it("reads a camera's own angles before those of its preset, and no impossible field of view", () => {
		const rotation = element("a:rot", { lat: 600_000, lon: 1_200_000, rev: "x" });
		const camera = element("a:camera", { prst: "perspectiveLeft", fov: 99e9 }, [rotation]);
		expect(depthView(withCamera(flat, camera))).toEqual({ x: 20, y: 10, z: 0, fieldOfView: 45 });
	});
});

describe("bevelOf", () => {
	it("is 6 pt wide and high where the file gives no size, and none without any", () => {
		expect(bevelOf(solid({}))).toMatchObject({ width: 6, height: 6 });
		expect(bevelOf(solid({ w: "0" }))).toBeNull();
		expect(bevelOf(flat)).toBeNull();
	});
});
