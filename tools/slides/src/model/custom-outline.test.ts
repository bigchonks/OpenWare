// @vitest-environment node
import { expect, it } from "vitest";
import { customOutline, customSites } from "./custom-outline.ts";
import { element, type XmlElement } from "./xml.ts";

const SIZE = { width: 100, height: 50 };

const point = (x: string | number, y: string | number) => element("a:pt", { x, y });

function geometry(...steps: readonly XmlElement[]): XmlElement {
	return element("a:custGeom", {}, [
		element("a:gdLst", {}, [element("a:gd", { name: "far", fmla: "*/ w 3 4" })]),
		element("a:cxnLst", {}, [element("a:cxn", {}, [element("a:pos", { x: "far", y: "vc" })])]),
		element("a:pathLst", {}, [element("a:path", { w: 200, h: 200, fill: "none" }, steps)]),
	]);
}

it("scales a path to its frame, and finds its sites by its guides", () => {
	const start = element("a:moveTo", {}, [point(0, 0)]);
	const custom = geometry(start, element("a:lnTo", {}, [point(200, 100)]));
	expect(customOutline(custom, SIZE)).toEqual([
		{
			path: [
				{ command: "M", points: [[0, 0]] },
				{ command: "L", points: [[100, 25]] },
			],
			isFilled: false,
			isStroked: true,
			brightness: 1,
		},
	]);
	expect(customSites(custom, SIZE)).toEqual([[75, 25]]);
});

it("holds an arc that claims to go round endlessly to one turn, and leaves out what is damaged", () => {
	const start = element("a:moveTo", {}, [point(200, 100)]);
	const arc = element("a:arcTo", { wR: 100, hR: 100, stAng: 0, swAng: 1e15 });
	const [part] = customOutline(geometry(start, arc), SIZE);
	expect(part?.path).toHaveLength(5);
	expect(customOutline(geometry(start, element("a:lnTo", {}, [point("lost", 1)])), SIZE)).toEqual(
		[],
	);
});
