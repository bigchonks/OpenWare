// @vitest-environment node
import { expect, it } from "vitest";
import { Pen, pathData } from "./outline-path.ts";
import { shortenPath } from "./shorten-path.ts";

const bent = new Pen().move(0, 0).line([10, 0], [10, 50]).path();

it("stops short of both ends, also past a corner", () => {
	expect(pathData(shortenPath(bent, 4, 5))).toBe("M4 0L10 0L10 45");
	expect(pathData(shortenPath(bent, 15, 0))).toBe("M10 5L10 50");
	expect(shortenPath(bent, 0, 0)).toBe(bent);
});

it("leaves nothing to see of a line shorter than that", () => {
	const short = new Pen().move(0, 0).line([5, 0]).path();
	expect(pathData(shortenPath(short, 9, 9))).toBe("M5 0L5 0");
});
