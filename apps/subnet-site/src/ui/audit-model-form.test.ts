import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuditModel } from "../api.ts";
import { settings } from "../settings.ts";
import {
	AuditModelSection,
	auditModelChange,
	describeAuditModel,
	draftOf,
} from "./audit-model-form.tsx";

const SAVED: AuditModel = {
	configured: true,
	api: "anthropic",
	url: "",
	model: "claude-opus-5-5",
	settings: {},
	key_set: true,
	key_ending: "cdef",
};
const NOTHING: AuditModel = {
	...SAVED,
	configured: false,
	model: "",
	key_set: false,
	key_ending: "",
};

describe("auditModelChange", () => {
	it("sends the trimmed fields and the parsed settings", () => {
		const draft = { ...draftOf(SAVED), apiKey: " key ", settings: '{"thinking": null}' };
		expect(auditModelChange(draft)).toEqual({
			api: "anthropic",
			url: "",
			model: "claude-opus-5-5",
			api_key: "key",
			settings: { thinking: null },
		});
	});

	it("names what is missing or wrong before anything is sent", () => {
		const draft = draftOf(SAVED);
		expect(auditModelChange({ ...draft, model: " " })).toBe("Enter the model name.");
		expect(auditModelChange({ ...draft, api: "openai" })).toContain("/chat/completions");
		expect(auditModelChange({ ...draft, settings: "{" })).toContain("not valid JSON");
		expect(auditModelChange({ ...draft, settings: "[1]" })).toContain("JSON object");
	});
});

it("says which model audits use, and never more of the key than its ending", () => {
	expect(describeAuditModel(SAVED)).toBe(
		"Security reviews use claude-opus-5-5 through the Anthropic-compatible endpoint at Anthropic's API, with the key ending in cdef.",
	);
	const local = { ...SAVED, api: "openai" as const, url: "http://127.0.0.1:11434/v1" };
	expect(describeAuditModel({ ...local, key_set: false, key_ending: "" })).toContain(
		"OpenAI-compatible endpoint at http://127.0.0.1:11434/v1, without a key.",
	);
	expect(describeAuditModel(NOTHING)).toContain("No AI model is set");
});

describe("AuditModelSection", () => {
	let dispose = () => {};
	afterEach(() => {
		dispose();
		settings.save({ coordinatorUrl: "", adminToken: "", releaseUrl: "", releaseToken: "" });
		document.body.replaceChildren();
		vi.unstubAllGlobals();
	});

	function mount(saved: AuditModel, answer: Response): { host: HTMLElement; sent: () => unknown } {
		const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => answer);
		vi.stubGlobal("fetch", fetchMock);
		settings.save({ coordinatorUrl: "", adminToken: "admin", releaseUrl: "", releaseToken: "" });
		const host = document.createElement("div");
		document.body.append(host);
		const onDone = () => {};
		dispose = render(() => createComponent(AuditModelSection, { saved, onDone }), host);
		const sent = () => {
			const [url, init] = fetchMock.mock.calls[0] ?? [];
			return { path: new URL(String(url)).pathname, body: JSON.parse(String(init?.body)) };
		};
		return { host, sent };
	}

	function type(host: HTMLElement, name: string, value: string): void {
		const field = host.querySelector(`[name="${name}"]`) as HTMLInputElement;
		field.value = value;
		field.dispatchEvent(new Event("input", { bubbles: true }));
	}

	it("checks and saves the model, then clears the key field", async () => {
		const { host, sent } = mount(NOTHING, Response.json(SAVED));
		const style = host.querySelector('[name="model-api"]') as HTMLSelectElement;
		style.value = "anthropic";
		style.dispatchEvent(new Event("change", { bubbles: true }));
		type(host, "model-name", "claude-opus-5-5");
		type(host, "model-key", "sk-key");
		host.querySelector("form")?.requestSubmit();
		await vi.waitFor(() => expect(host.textContent).toContain("The model answered"));
		expect(sent()).toEqual({
			path: "/v1/admin/audit-model",
			body: {
				api: "anthropic",
				url: "",
				model: "claude-opus-5-5",
				api_key: "sk-key",
				settings: {},
			},
		});
		expect((host.querySelector('[name="model-key"]') as HTMLInputElement).value).toBe("");
		expect(host.textContent).not.toContain("Remove model");
	});

	it("shows why the coordinator refused the model", async () => {
		const detail =
			"The model did not answer, so nothing was saved. Model returned 401: invalid key";
		const { host } = mount(SAVED, Response.json({ detail }, { status: 409 }));
		expect(host.textContent).toContain("Leave it empty to keep the saved key ending in cdef.");
		host.querySelector("form")?.requestSubmit();
		await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toBe(detail));
		expect(host.textContent).toContain("Remove model");
	});
});
