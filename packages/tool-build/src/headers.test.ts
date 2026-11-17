import { describe, expect, it } from "vitest";
import { shellHeaders, toolHeaders } from "./headers.ts";

describe("permissions policy", () => {
	it("lets the shell use passkeys on its own origin only", () => {
		const policy = shellHeaders("https://*.tools.example", "https://app.example")[
			"Permissions-Policy"
		];
		expect(policy).toContain("publickey-credentials-get=(self)");
		expect(policy).toContain("publickey-credentials-create=(self)");
		expect(policy).toContain("camera=()");
	});

	it("never lets a tool use passkeys", () => {
		const policy = toolHeaders("https://demo.tools.example", "https://app.example")[
			"Permissions-Policy"
		];
		expect(policy).toContain("publickey-credentials-get=()");
		expect(policy).toContain("publickey-credentials-create=()");
	});
});
