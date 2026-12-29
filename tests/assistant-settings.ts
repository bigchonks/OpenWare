import { type APIRequestContext, expect } from "@playwright/test";

/**
 * Switches the assistant on, as the owner page does. Its model is the stand-in of
 * services/accounts/src/local/model-fixture.ts.
 */
export async function switchAssistantOn(request: APIRequestContext): Promise<void> {
	const saved = await request.put("http://127.0.0.1:4176/admin/assistant", {
		headers: { Authorization: "Bearer local-admin" },
		data: {
			api: "openai",
			url: "http://127.0.0.1:4179/model",
			model: "test-model",
			api_key: "test-model-key",
			settings: {},
			prices: { input: 3, cached: 0.06, output: 12 },
		},
	});
	expect(await saved.text()).toContain('"configured":true');
}
