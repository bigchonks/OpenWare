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

	it("only allows the shell to frame a tool", () => {
		expect(csp.get("frame-ancestors")).toBe("https://app.example");
	});

	it("serves assets to the opaque-origin frame", () => {
		expect(headers["Access-Control-Allow-Origin"]).toBe("*");
	});
});

describe("shellHeaders", () => {
	it("frames tool origins only and cannot itself be framed", () => {
		const csp = directives(shellHeaders("https://*.tools.example")["Content-Security-Policy"]);
		expect(csp.get("frame-src")).toBe("https://*.tools.example");
		expect(csp.get("frame-ancestors")).toBe("'none'");
		expect(csp.get("script-src")).toBe("'self'");
	});
});
