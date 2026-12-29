// @vitest-environment node
import { describe, expect, it } from "vitest";
import { adjustHandles, draggedAdjustments } from "./preset-handles.ts";
import { boxOf, presetOutline } from "./preset-outline.ts";
import { GALLERY, galleryShape } from "./shape-gallery.ts";

const SIZES = [
	[200, 100],
	[90, 240],
] as const;

const presets = GALLERY.filter(({ name }) => name !== "lines")
	.flatMap(({ shapes }) => shapes)
	.map((id) => galleryShape(id).preset);

/** The adjustments that drawing a preset asks for. */
function adjustmentsOf(preset: string): Set<string> {
	const asked = new Set<string>();
	const adjustments = new Proxy<Record<string, number>>(
		{},
		{
			getOwnPropertyDescriptor(_, name) {
				asked.add(String(name));
				return undefined;
			},
		},
	);
	presetOutline({ preset, adjustments, width: 200, height: 100 });
	return asked;
}

const namesOf = (preset: string) =>
	adjustHandles({ preset, adjustments: {}, width: 200, height: 100 }).flatMap((handle) =>
		[handle.turn, handle.across, handle.down, handle.away].flatMap((each) => each?.name ?? []),
	);

describe("adjustHandles", () => {
	it("gives every adjustment of every preset a handle", () => {
		// Flowchart shapes have none, also where they are drawn as a basic shape that has.
		for (const preset of presets.filter((name) => !name.startsWith("flowChart"))) {
			const drawn = adjustmentsOf(preset);
			// Office Open XML gives the corners of this bubble no handle.
			if (preset === "wedgeRoundRectCallout") drawn.delete("adj3");
			expect([...new Set(namesOf(preset))].sort(), preset).toEqual([...drawn].sort());
		}
	});

	it("follows the pointer, and stays where it is when it is dropped there", () => {
		for (const preset of presets) {
			for (const [width, height] of SIZES) {
				const shape = { preset, adjustments: {}, width, height };
				for (const [index, { at }] of adjustHandles(shape).entries()) {
					const label = `${preset} ${index} ${width}`;
					const near = [at[0] + 3, at[1] + 2] as const;
					const moved = { ...shape, adjustments: draggedAdjustments(shape, index, near) };
					const back = draggedAdjustments(moved, index, at);
					const there = adjustHandles({ ...shape, adjustments: back })[index]?.at ?? [0, 0];
					expect(Math.hypot(there[0] - at[0], there[1] - at[1]), label).toBeLessThan(0.05);
				}
			}
		}
	});

	it("holds adjustments among the values that the preset takes", () => {
		const shape = { preset: "roundRect", adjustments: {}, width: 200, height: 100 };
		expect(draggedAdjustments(shape, 0, [25, 0])).toEqual({ adj: 25_000 });
		expect(draggedAdjustments(shape, 0, [150, 0])).toEqual({ adj: 50_000 });
		expect(draggedAdjustments(shape, 0, [-20, 0])).toEqual({ adj: 0 });
		const pie = { ...shape, preset: "pie" };
		expect(draggedAdjustments(pie, 1, [100, 100])).toEqual({ adj2: 5_400_000 });
		const sign = { ...shape, preset: "mathNotEqual" };
		expect(draggedAdjustments(sign, 1, [100, 0])).toEqual({ adj2: 5_400_000 });
		expect(draggedAdjustments(sign, 1, [200, 50])).toEqual({ adj2: 6_600_000 });
	});

	it("has none for a preset it does not know", () => {
		expect(adjustHandles({ preset: "no-such", adjustments: {}, width: 1, height: 1 })).toEqual([]);
		expect(boxOf({ preset: "rect", adjustments: {}, width: 0, height: 0 }).s).toBeGreaterThan(0);
	});
});
