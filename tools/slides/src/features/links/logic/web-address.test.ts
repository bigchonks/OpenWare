// @vitest-environment node
import { expect, it } from "vitest";
import { webAddress } from "./web-address.ts";

it.each([
	["example.com", "http://example.com"],
	[" https://example.com/a b ", "https://example.com/a%20b"],
	["localhost:8080/x", "http://localhost:8080/x"],
	["tel:+123", "tel:+123"],
	["javascript:alert(1)", "http://javascript:alert(1)"],
	["  ", ""],
])("makes %j the address %j", (typed, address) => {
	expect(webAddress(typed)).toBe(address);
});
