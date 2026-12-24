import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { settings } from "../settings.ts";
import { OwnerPage } from "./owner-page.tsx";

const NO_TOKENS = { coordinatorUrl: "", adminToken: "", releaseUrl: "", releaseToken: "" };
const ANSWERS: Record<string, unknown> = {
	"/v1/controls": { paused_projects: ["retired"], banned_coldkeys: [] },
	"/v1/spec": { main_commit: "a".repeat(40), projects: { "pdf-toolkit": {}, "audio-editor": {} } },
	"/v1/dashboard": {
		merges: [],
		rounds: [],
		audits: [],
		owner_merges: [],
		audit_model: {
			configured: false,
			api: "openai",
			url: "",
			model: "",
			settings: {},
			key_set: false,
			key_ending: "",
		},
	},
	"/admin/state": {
		environments: {
			staging: { current: null, history: [] },
			production: { current: null, history: [] },
		},
		schedule: { enabled: false, hours_utc: [] },
		last_promoted: null,
		disabled_tools: [],
		reviews: {},
		held: [],
	},
};

let dispose = () => {};
let host: HTMLElement;
let specFails = false;
const fetchMock = vi.fn(async (url: string) => {
	const { pathname } = new URL(url);
	if (pathname === "/v1/spec" && specFails)
		return Response.json({ detail: "busy" }, { status: 503 });
	return Response.json(ANSWERS[pathname]);
});

const requested = () => fetchMock.mock.calls.map(([url]) => new URL(url).pathname).sort();
const projectField = () =>
	host.querySelector('[aria-labelledby="control-pause-heading"] .field')?.lastElementChild;

function mount(): void {
	host = document.createElement("div");
	document.body.append(host);
	dispose = render(() => createComponent(OwnerPage, {}), host);
}

beforeEach(() => {
	specFails = false;
	fetchMock.mockClear();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	dispose();
	settings.save(NO_TOKENS);
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

it("asks no owner endpoint for anything until its token is entered", async () => {
	mount();
	await vi.waitFor(() => expect(host.textContent).toContain("Paused projects"));
	expect(requested()).toEqual(["/v1/controls", "/v1/spec"]);
	expect(host.textContent).toContain("Enter the coordinator admin token to see this section.");
	expect(host.textContent).toContain("Enter the release service token to see this section.");

	fetchMock.mockClear();
	settings.save({ ...NO_TOKENS, adminToken: "admin", releaseToken: "release" });
	await vi.waitFor(() => expect(host.textContent).toContain("No merges yet."));
	await vi.waitFor(() => expect(host.textContent).toContain("Turned-off tools"));
	expect(requested()).toEqual([
		"/admin/assistant",
		"/admin/credits",
		"/admin/state",
		"/v1/controls",
		"/v1/dashboard",
		"/v1/spec",
	]);
});

it("offers the spec's projects and the paused ones to the pause control", async () => {
	settings.save({ ...NO_TOKENS, adminToken: "admin" });
	mount();
	await vi.waitFor(() => expect(projectField()?.tagName).toBe("SELECT"));
	const options = [...(projectField() as HTMLSelectElement).options].map((option) => option.value);
	expect(options).toEqual(["", "audio-editor", "pdf-toolkit", "retired"]);
});

it("lets a project be typed while the spec cannot be read", async () => {
	specFails = true;
	settings.save({ ...NO_TOKENS, adminToken: "admin" });
	mount();
	await vi.waitFor(() => expect(projectField()?.tagName).toBe("INPUT"));
	expect(host.textContent).toContain("No project list is available");
});

it("lists owner merges with what each came to", async () => {
	const merge = {
		id: 2,
		project: "pdf-toolkit",
		status: "refused",
		reason: "Foundation",
		message: "MINER_BUILD: build failed",
		commit: null,
		recorded: false,
		criteria: [],
		bugs: [],
		reopened_criteria: [],
		reopened_bugs: [],
		created_at: "2026-11-26T10:00:00+00:00",
	};
	const merged = { ...merge, id: 1, status: "merged", recorded: true, criteria: ["pdf.merge.add"] };
	const previous = ANSWERS["/v1/dashboard"];
	ANSWERS["/v1/dashboard"] = { ...(previous as object), owner_merges: [merge, merged] };
	try {
		settings.save({ ...NO_TOKENS, adminToken: "admin" });
		mount();
		await vi.waitFor(() => expect(host.textContent).toContain("MINER_BUILD: build failed"));
		expect(host.textContent).toContain("Criteria met: pdf.merge.add");
		const badges = [...host.querySelectorAll('[aria-labelledby="owner-merges-heading"] .badge')];
		expect(badges.map((badge) => badge.className)).toEqual([
			"badge badge--owner-merge-refused",
			"badge badge--owner-merge-merged",
		]);
	} finally {
		ANSWERS["/v1/dashboard"] = previous;
	}
});
