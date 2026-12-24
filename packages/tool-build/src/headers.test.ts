import { expect, it } from "vitest";
import { shellHeaders, toolHeaders } from "./headers.ts";

it("gives neither the shell nor a tool a device, a payment or a passkey", () => {
	for (const headers of [shellHeaders, toolHeaders]) {
		const policy = headers("https://demo.tools.example", "https://app.example")[
			"Permissions-Policy"
		];
		for (const feature of ["camera", "payment", "publickey-credentials-get"])
			expect(policy).toContain(`${feature}=()`);
	}
});
