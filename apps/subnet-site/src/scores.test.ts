import { expect, it } from "vitest";
import { weightShares } from "./scores.ts";

it("ranks the miners by their weight, and gives a banned one none", () => {
	expect(weightShares({ a: 40, b: 120, banned: 300 }, { a: 0.25, b: 0.75 })).toEqual([
		{ hotkey: "b", worth: 120, share: 0.75 },
		{ hotkey: "a", worth: 40, share: 0.25 },
		{ hotkey: "banned", worth: 300, share: 0 },
	]);
	expect(weightShares({}, {})).toEqual([]);
});
