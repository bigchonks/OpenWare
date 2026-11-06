import { describe, expect, it } from "vitest";
import { sessionCookie, sessionToken } from "../src/http.ts";

const withCookie = (cookie: string) =>
	new Request("https://app.example/api/me", { headers: { Cookie: cookie } });

describe("session cookie", () => {
	it("uses the __Host- prefix and the root path over HTTPS", () => {
		expect(sessionCookie("abc", 60, true)).toBe(
			"__Host-suite_session=abc; Path=/; HttpOnly; SameSite=Lax; Max-Age=60; Secure",
		);
		expect(sessionCookie(null, 0, false)).toBe(
			"suite_session=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0",
		);
	});

	it("over HTTPS ignores a cookie without the prefix, as a sibling subdomain could set", () => {
		expect(sessionToken(withCookie("suite_session=planted"), true)).toBeNull();
		expect(sessionToken(withCookie("theme=dark; __Host-suite_session=mine"), true)).toBe("mine");
	});

	it("trusts no session cookie when the request carries two", () => {
		const doubled = withCookie("suite_session=planted; suite_session=mine");
		expect(sessionToken(doubled, false)).toBeNull();
		expect(sessionToken(withCookie("suite_session=mine"), false)).toBe("mine");
	});
});
