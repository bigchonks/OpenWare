// @vitest-environment node
import { describe, expect, it } from "vitest";
import { adjustPixels, type ImagePixels } from "./adjust-pixels.ts";
import { type ImageAdjustments, NO_ADJUSTMENTS } from "./image-adjustments.ts";
import { imageSteps } from "./image-steps.ts";

type Colour = readonly [number, number, number];

/** A row of opaque pixels. */
function row(...colours: readonly Colour[]): ImagePixels {
	const pixels = Uint8ClampedArray.from(colours.flatMap((colour) => [...colour, 255]));
	return { width: colours.length, height: 1, pixels };
}

/** The pixels of a row of colours once an image is adjusted. */
function adjusted(given: Partial<ImageAdjustments>, ...colours: readonly Colour[]): number[][] {
	const image = row(...colours);
	adjustPixels(image, imageSteps({ ...NO_ADJUSTMENTS, ...given }));
	return colours.map((_, at) => [...image.pixels.subarray(at * 4, at * 4 + 4)]);
}

const RED: Colour = [255, 0, 0];
const BLUE: Colour = [0, 0, 255];
const BLACK: Colour = [0, 0, 0];
const WHITE: Colour = [255, 255, 255];
const GREY: Colour = [128, 128, 128];

describe("adjusted pixels", () => {
	it("are as they were without adjustments, and where the image shows them already", () => {
		expect(imageSteps(NO_ADJUSTMENTS)).toEqual([]);
		expect(imageSteps({ ...NO_ADJUSTMENTS, brightness: 40, isCorrected: true })).toEqual([]);
	});

	it("lose a colour made transparent, and no other", () => {
		expect(adjusted({ clearColour: "#FF0000" }, RED, [254, 0, 0], BLUE)).toEqual([
			[255, 0, 0, 0],
			[254, 0, 0, 255],
			[0, 0, 255, 255],
		]);
	});

	it("go to white and to black with brightness", () => {
		expect(adjusted({ brightness: 100 }, RED, BLACK)).toEqual([
			[255, 255, 255, 255],
			[255, 255, 255, 255],
		]);
		expect(adjusted({ brightness: -100 }, RED, WHITE)).toEqual([
			[0, 0, 0, 255],
			[0, 0, 0, 255],
		]);
	});

	it("spread from the middle with contrast, and meet there without any", () => {
		const [dark = [], light = []] = adjusted({ contrast: 50 }, [100, 100, 100], [160, 160, 160]);
		expect(dark[0]).toBeLessThan(100);
		expect(light[0]).toBeGreaterThan(160);
		expect(adjusted({ contrast: -100 }, BLACK, WHITE)[0]?.[0]).toBeCloseTo(128, -1);
		expect(adjusted({ contrast: 100 }, [100, 100, 100], [160, 160, 160])).toEqual([
			[0, 0, 0, 255],
			[255, 255, 255, 255],
		]);
	});

	it("become grey without saturation", () => {
		expect(adjusted({ saturation: 0 }, RED)).toEqual([[76, 76, 76, 255]]);
	});

	it("turn blue below daylight and orange above it", () => {
		const [cold = []] = adjusted({ temperature: 4700 }, GREY);
		const [warm = []] = adjusted({ temperature: 11_200 }, GREY);
		expect(cold[2]).toBeGreaterThan(cold[0] ?? 0);
		expect(warm[0]).toBeGreaterThan(warm[2] ?? 0);
	});

	it("differ more from the pixels around them once sharpened, and less once softened", () => {
		const edge: Colour[] = [BLACK, BLACK, BLACK, GREY, GREY, GREY];
		const sharp = adjusted({ sharpness: 50 }, ...edge);
		const soft = adjusted({ sharpness: -50 }, ...edge);
		expect(sharp[3]?.[0]).toBeGreaterThan(128);
		expect(soft[3]?.[0]).toBeLessThan(128);
		expect(soft[2]?.[0]).toBeGreaterThan(0);
		// Beyond its ends the image goes on as it ends.
		expect([soft[0]?.[0], soft[5]?.[0]]).toEqual([0, 128]);
	});

	it("are black or white by their brightness", () => {
		const recolour = { kind: "black-and-white", threshold: 0.5 } as const;
		expect(adjusted({ recolour }, [120, 120, 120], [135, 135, 135])).toEqual([
			[0, 0, 0, 255],
			[255, 255, 255, 255],
		]);
	});

	it("run from one colour to another by their brightness", () => {
		const recolour = { kind: "two-colours", dark: "#0A141E", light: "#FFFFFF" } as const;
		expect(adjusted({ recolour }, BLACK, WHITE)).toEqual([
			[10, 20, 30, 255],
			[255, 255, 255, 255],
		]);
	});
});
