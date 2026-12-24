import { expect, test } from "vitest";
import { fittedColumns } from "./fitted-columns.ts";

test("Columns that fit are as wide as they want", () => {
	expect(fittedColumns([20, 50], 100)).toEqual([20, 50]);
});

test("Wide columns share what the narrow ones leave", () => {
	expect(fittedColumns([300, 20, 200], 100)).toEqual([40, 20, 40]);
});
