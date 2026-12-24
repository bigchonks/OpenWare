import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Assistant } from "../release-api.ts";
import { settings } from "../settings.ts";
import {
	AssistantSection,
	assistantChange,
	assistantDraft,
	describeAssistant,
} from "./assistant-form.tsx";

const OFF: Assistant = {
	configured: false,
	api: "openai",
	url: "https://api.saygm.com/v1",
	model: "deepseek-v4.1-flash-1017",
	settings: {},
	prices: { input: 0.3, cached: 0.006, output: 1.2 },
	limits: { person: 0.25, everyone: 10 },
	key_ending: "",
};
const ON: Assistant = { ...OFF, configured: true, key_ending: "cdef" };

describe("assistantChange", () => {
	it("sends the model, the prices and the limits", () => {
		const draft = { ...assistantDraft(OFF), apiKey: " key ", everyone: "25" };
		expect(assistantChange(draft)).toEqual({
			api: "openai",
			url: OFF.url,
			model: OFF.model,
			api_key: "key",
			settings: {},
			prices: OFF.prices,
			limits: { person: 0.25, everyone: 25 },
		});
	});

	it("names what is missing before anything is sent", () => {
		const draft = assistantDraft(OFF);
		expect(assistantChange({ ...draft, model: "" })).toBe("Enter the model name.");
		expect(assistantChange({ ...draft, person: "" })).toContain("Daily limit for each person");
		expect(assistantChange({ ...draft, output: "-1" })).toContain("Output price");
	});
});

describe("describeAssistant", () => {
	it("says whether it is on, with what and for how much", () => {
		expect(describeAssistant(OFF)).toContain("The assistant is off");
		expect(describeAssistant(ON)).toContain(
			"deepseek-v4.1-flash-1017, with the key ending in cdef",
		);
		expect(describeAssistant(ON)).toContain("US$0.25 a day");
	});
});

describe("AssistantSection", () => {
	let dispose: (() => void) | undefined;
	afterEach(() => {
		dispose?.();
		document.body.replaceChildren();
		vi.unstubAllGlobals();
	});

	it("saves to the release service with the owner's token and clears the key", async () => {
		settings.save({
			coordinatorUrl: "",
			adminToken: "",
			releaseUrl: "https://releases.test",
			releaseToken: "owner",
		});
		const sent: { url: string; init: RequestInit }[] = [];
		vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
			sent.push({ url: String(url), init });
			return Response.json({ assistant: ON });
		});
		const onDone = vi.fn();
		dispose = render(
			() => createComponent(AssistantSection, { saved: OFF, onDone }),
			document.body,
		);
		const key = document.querySelector<HTMLInputElement>('[name="assistant-key"]');
		if (key === null) throw new Error("no key field");
		expect(key.type).toBe("password");
		key.value = "secret";
		key.dispatchEvent(new InputEvent("input", { bubbles: true }));
		document.querySelector("form")?.requestSubmit();
		await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
		expect(sent[0]?.url).toBe("https://releases.test/admin/assistant");
		expect(sent[0]?.init.method).toBe("PUT");
		expect(JSON.parse(String(sent[0]?.init.body))).toMatchObject({ api_key: "secret" });
		expect(key.value).toBe("");
		expect(document.querySelector('[role="status"]')?.textContent).toContain("now uses it");
	});
});
