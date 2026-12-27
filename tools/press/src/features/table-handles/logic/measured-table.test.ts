import { expect, test } from "vitest";
import { measuredTable } from "./measured-table.ts";

test("Puts each column where the one before it ends", () => {
	expect(measuredTable(72, [100, 50])).toEqual([
		{ start: 72, length: 100 },
		{ start: 172, length: 50 },
	]);
	expect(measuredTable(72, [])).toEqual([]);
});
