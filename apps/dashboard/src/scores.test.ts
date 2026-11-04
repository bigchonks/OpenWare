import { describe, expect, it } from "vitest";
import { scoresByProject, weightShares } from "./scores.ts";

describe("scoresByProject", () => {
	it("groups by project and sorts miners by score", () => {
		const grouped = scoresByProject([
			{ hotkey: "b", project: "pdf-toolkit", score: 0.4 },
			{ hotkey: "a", project: "example", score: 0.2 },
			{ hotkey: "c", project: "pdf-toolkit", score: 0.9 },
			{ hotkey: "a", project: "pdf-toolkit", score: 0.4 },
		]);
		expect(grouped).toEqual([
			{ project: "example", miners: [{ hotkey: "a", score: 0.2 }] },
			{
				project: "pdf-toolkit",
				miners: [
					{ hotkey: "c", score: 0.9 },
					{ hotkey: "a", score: 0.4 },
					{ hotkey: "b", score: 0.4 },
				],
			},
		]);
	});

	it("returns nothing for no scores", () => {
		expect(scoresByProject([])).toEqual([]);
	});
});

describe("weightShares", () => {
	it("normalises weights into shares, largest first", () => {
		expect(weightShares({ a: 1, b: 3 })).toEqual([
			{ hotkey: "b", weight: 3, share: 0.75 },
			{ hotkey: "a", weight: 1, share: 0.25 },
		]);
	});

	it("gives zero shares when every weight is zero", () => {
		expect(weightShares({ a: 0 })).toEqual([{ hotkey: "a", weight: 0, share: 0 }]);
	});
});
