// @vitest-environment node
import { expect, it } from "vitest";
import { subsetOf } from "./subset-of.ts";

it("finds the Unicode block of a character", () => {
	expect(subsetOf("A")).toBe("basic-latin");
	expect(subsetOf("±")).toBe("latin-1-supplement");
	expect(subsetOf("€")).toBe("currency-symbols");
	expect(subsetOf("→")).toBe("arrows");
});

it("finds none for a block that no bundled font has", () => {
	expect(subsetOf("中")).toBeUndefined();
});
