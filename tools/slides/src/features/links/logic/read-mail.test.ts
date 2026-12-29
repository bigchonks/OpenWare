// @vitest-environment node
import { expect, it } from "vitest";
import { mailAddress } from "./mail-address.ts";
import { readMail } from "./read-mail.ts";

it("reads what mailAddress writes", () => {
	const mail = { email: "me@example.com", subject: "Q1 & Q2?" };
	expect(mailAddress(mail)).toBe("mailto:me@example.com?subject=Q1%20%26%20Q2%3F");
	expect(readMail(mailAddress(mail))).toEqual(mail);
	expect(readMail(mailAddress({ ...mail, subject: "" }))).toEqual({ ...mail, subject: "" });
});

it("keeps what is not encoded, and leaves other addresses", () => {
	expect(readMail("mailto:me@example.com?cc=a&subject=100%")).toEqual({
		email: "me@example.com",
		subject: "100%",
	});
	expect(readMail("https://example.com")).toBeUndefined();
});
