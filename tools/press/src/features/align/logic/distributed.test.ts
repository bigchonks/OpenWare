import { expect, test } from "vitest";
import { distributed, type Span } from "./distributed.ts";

const span = (start: number, length: number): Span => ({ start, length });
const starts = (spans: Span[], area?: Span) => {
	const places = distributed(spans, area);
	return spans.map((each) => places.get(each));
};

test("Without an area the outermost two stay and the others get the same gaps", () => {
	expect(starts([span(300, 40), span(100, 40), span(150, 20)])).toEqual([300, 100, 210]);
	expect(starts([span(0, 100), span(20, 10), span(40, 30)])).toEqual([0, 65, 40]);
});

test("In an area the outermost two go to its edges, also where the spans overlap", () => {
	expect(starts([span(100, 40), span(150, 40)], span(72, 400))).toEqual([72, 432]);
	expect(starts([span(5, 60), span(6, 60), span(7, 60)], span(0, 100))).toEqual([0, 20, 40]);
});

test("One alone goes to the middle of the area, and none to nowhere", () => {
	expect(starts([span(5, 20)], span(100, 100))).toEqual([140]);
	expect(distributed([]).size).toBe(0);
});
