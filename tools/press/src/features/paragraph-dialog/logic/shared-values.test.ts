import { expect, test } from "vitest";
import { sharedValues } from "./shared-values.ts";

test("Values that are the same everywhere stay, and others are blank", () => {
	const first = { left: 36, special: "Hanging", by: 18 };
	expect(sharedValues(first, [])).toEqual(first);
	expect(sharedValues(first, [{ ...first, by: 20 }, first])).toEqual({ ...first, by: null });
});
