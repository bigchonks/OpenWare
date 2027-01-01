import { expect, test } from "vitest";
import { toolHeaders } from "../src/headers.ts";
import { inlined } from "../src/inline.ts";

test("only what a tool may load from a data: URL is ever built into one", () => {
	const policy = toolHeaders("https://t.example", "https://app.example")["Content-Security-Policy"];
	const allowed = (policy ?? "").split("; ").filter((rule) => rule.includes(" data:"));
	expect(allowed.map((rule) => rule.split(" ")[0])).toEqual(["img-src"]);
	for (const picture of ["a/icon.svg", "b.PNG", "c.jpeg"]) expect(inlined(picture)).toBeUndefined();
	for (const file of ["index.aff", "index.dic", "tool.wasm", "Carlito.woff2", "en.json"])
		expect(inlined(file), file).toBe(false);
});
