// @vitest-environment node
import { expect, it } from "vitest";
import { revealClip } from "./reveal-clip.ts";

const SIZE = { width: 100, height: 100 };

it("wipes from the side that the filter names", () => {
	const clip = revealClip({ filter: "wipe(left)", share: 0.5 }, null);
	expect(clip).toMatch(/^polygon\(nonzero, /);
	expect(clip).toContain("50.00% 0.00%");
	expect(clip).not.toContain("100.00% 0.00%");
});

it("keeps what lies between the outlines of a shape that closes in", () => {
	expect(revealClip({ filter: "box(in)", share: 0.5 }, SIZE)).toMatch(/^polygon\(evenodd, /);
	expect(revealClip({ filter: "box(out)", share: 0.5 }, SIZE)).toMatch(/^polygon\(nonzero, /);
});

it("shows nothing at the start, and all through a filter that it does not know", () => {
	expect(revealClip({ filter: "dissolve", share: 0 }, SIZE)).toBe("polygon(nonzero, 0 0)");
	expect(revealClip({ filter: "melt(slowly)", share: 0.5 }, SIZE)).toBeUndefined();
});
