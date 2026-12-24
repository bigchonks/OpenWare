import { expect, test } from "vitest";
import { mailAddress } from "./mail-address.ts";
import { mailParts } from "./mail-parts.ts";

test("writes an e-mail address with its subject", () => {
	expect(mailAddress("ana@example.com", "")).toBe("mailto:ana@example.com");
	expect(mailAddress("mailto:ana@example.com", "Q&A: 5%")).toBe(
		"mailto:ana@example.com?subject=Q%26A%3A%205%25",
	);
	expect(mailAddress("ana@example.com", "\uD800")).toBe("mailto:ana@example.com?subject=%EF%BF%BD");
});

test("reads the parts back, and none of an address that holds more", () => {
	expect(mailParts(mailAddress("ana@example.com", "Q&A: 5%"))).toEqual({
		email: "ana@example.com",
		subject: "Q&A: 5%",
	});
	expect(mailParts("mailto:ana@example.com")).toEqual({ email: "ana@example.com", subject: "" });
	expect(mailParts("mailto:ana@example.com?cc=bo@example.com")).toBeUndefined();
	expect(mailParts("mailto:ana@example.com?subject=%")).toBeUndefined();
	expect(mailParts("https://example.com")).toBeUndefined();
});
