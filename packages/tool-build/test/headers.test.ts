import { describe, expect, it } from "vitest";
import { shellHeaders, toolHeaders } from "../src/headers.ts";

function directives(csp: string | undefined): Map<string, string> {
	return new Map(
		(csp ?? "").split("; ").map((part) => {
			const [name = "", ...values] = part.split(" ");
			return [name, values.join(" ")];
		}),
	);
}

describe("toolHeaders", () => {
	const headers = toolHeaders("https://pdf.tools.example", "https://app.example");
	const csp = directives(headers["Content-Security-Policy"]);

	it("limits tools to their own origin, named explicitly for WebKit", () => {
		expect(csp.get("default-src")).toBe("'none'");
		expect(csp.get("connect-src")).toBe("'self' https://pdf.tools.example");
		expect(csp.get("script-src")).toBe("'self' https://pdf.tools.example 'wasm-unsafe-eval'");
		expect(csp.get("form-action")).toBe("'none'");
	});

	it("keeps every kind of connection to the tool's own origin", () => {
		expect(headers["Connection-Allowlist"]).toBe("(response-origin)");
	});

	it("only allows the shell to frame a tool", () => {
		expect(csp.get("frame-ancestors")).toBe("https://app.example");
	});

	it("serves assets to the opaque-origin frame", () => {
		expect(headers["Access-Control-Allow-Origin"]).toBe("*");
	});

	it("keeps the opener policy for the shell, as a tool only ever runs in a frame", () => {
		expect(headers["Cross-Origin-Opener-Policy"]).toBeUndefined();
	});
});

describe("shellHeaders", () => {
	const headers = shellHeaders("https://*.tools.example", "https://app.example");

	it("frames tool origins and its own blobs, and cannot itself be framed", () => {
		const csp = directives(headers["Content-Security-Policy"]);
		expect(csp.get("frame-src")).toBe("https://*.tools.example blob:");
		const closed = directives(
			shellHeaders("'none'", "https://app.example")["Content-Security-Policy"],
		);
		expect(closed.get("frame-src")).toBe("'none'");
		expect(csp.get("frame-ancestors")).toBe("'none'");
		expect(csp.get("script-src")).toBe("'self'");
	});

	it("cuts the shell off from a window that opened it", () => {
		expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin");
	});
});

describe("transport security", () => {
	const HSTS = "Strict-Transport-Security";

	it("pins https origins for a year, without their subdomains", () => {
		const shell = shellHeaders("https://*.tools.example", "https://app.example");
		const tool = toolHeaders("https://pdf.tools.example", "https://app.example");
		expect(shell[HSTS]).toBe("max-age=31536000");
		expect(tool[HSTS]).toBe("max-age=31536000");
	});

	it("is left out for the http origins of a local stack", () => {
		const shell = shellHeaders("http://*.tools.localhost:4174", "http://app.localhost:4173");
		const tool = toolHeaders("http://pdf.tools.localhost:4174", "https://app.example");
		expect(HSTS in shell).toBe(false);
		expect(HSTS in tool).toBe(false);
	});
});
