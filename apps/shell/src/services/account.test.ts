import { afterEach, expect, it, vi } from "vitest";

vi.mock("@simplewebauthn/browser", () => {
	throw new TypeError("Failed to fetch dynamically imported module");
});

afterEach(() => {
	vi.unstubAllGlobals();
});

it("asks for a reload when the passkey helpers of an older build cannot load", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify({ challengeId: "c1", options: {} }))),
	);
	const { account, UPDATED_MESSAGE } = await import("./account.ts");
	await expect(account.signIn()).rejects.toThrow(UPDATED_MESSAGE);
});
