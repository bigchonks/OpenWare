import { expect, test } from "vitest";
import type { Drawing } from "./drawing.ts";
import { drawnInside } from "./drawn-inside.ts";

type Frame = Pick<Drawing, "left" | "top" | "width" | "height"> & Partial<Drawing>;

/** An object with nothing but what mirroring changes. */
function drawing(own: Frame): Drawing {
	const turn = { rotation: 0, flipH: false, flipV: false };
	const axis = { from: "page", offset: 0, align: undefined };
	return {
		...{ name: "", kind: "group", wrapping: "in-front", element: undefined, names: undefined },
		...{ link: null, geometry: "rect", adjustments: {}, image: null, text: undefined },
		...{ uncropped: { across: 1, down: 1 }, keepsRatio: false, altText: "", hidden: false },
		isDecorative: false,
		...{ relativeWidth: undefined, relativeHeight: undefined, order: 0 },
		...{ horizontal: axis, vertical: axis, children: [], ...turn, ...own },
	} as unknown as Drawing;
}

const inner = drawing({ left: 20, top: 10, width: 10, height: 10 });
const child = drawing({ left: 10, top: 0, width: 40, height: 20, rotation: 30, children: [inner] });

test("A mirrored group puts what it holds on the other side, facing the other way", () => {
	const group = drawing({ left: 0, top: 0, width: 200, height: 100, flipH: true });
	const [shown] = drawnInside({ ...group, children: [child] });
	expect(shown).toMatchObject({ left: 150, top: 0, rotation: 330, flipH: true, flipV: false });
	expect(shown && drawnInside(shown)[0]).toMatchObject({ left: 170, top: 10, flipH: true });
});

test("Other groups show what they hold as it is", () => {
	const group = drawing({ left: 0, top: 0, width: 200, height: 100 });
	expect(drawnInside({ ...group, children: [child] })).toEqual([child]);
});
