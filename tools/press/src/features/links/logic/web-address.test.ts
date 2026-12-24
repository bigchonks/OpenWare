import { expect, test } from "vitest";
import { webAddress } from "./web-address.ts";

test.each([
	["https://example.com/a?b#c", "https://example.com/a?b#c"],
	["example.com", "http://example.com"],
	["example.com:8080/a", "http://example.com:8080/a"],
	["localhost:80", "http://localhost:80"],
	["mailto:ana@example.com", "mailto:ana@example.com"],
	["MAILTO:ana@example.com", "MAILTO:ana@example.com"],
	["javascript:alert(1)", undefined],
	["JavaScript:80", undefined],
	["data:text/html,a", undefined],
	["file:///etc/passwd", undefined],
	["tel:123456", undefined],
])("reads %s", (typed, address) => {
	expect(webAddress(typed)).toBe(address);
});
