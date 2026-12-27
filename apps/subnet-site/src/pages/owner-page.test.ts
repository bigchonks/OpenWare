import { createComponent, createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { OwnerSection } from "../router.ts";
import { settings } from "../settings.ts";
import { OwnerPage } from "./owner-page.tsx";

const ANSWERS: Record<string, unknown> = {
	"/v1/admin/session": { release_token: "release" },
	"/admin/assistant": { assistant: { configured: true, model: "helper" } },
	"/admin/credits": { credits: { free: 500, openware: 3000 } },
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
let sessionStatus = 200;
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
	const { pathname } = new URL(url);
	if (pathname === "/v1/admin/session" && sessionStatus !== 200)
		return Response.json({ detail: "refused" }, { status: sessionStatus });
	if (pathname === "/v1/spec" && specFails)
		return Response.json({ detail: "busy" }, { status: 503 });
	return Response.json(ANSWERS[pathname]);
});

const requested = () => fetchMock.mock.calls.map(([url]) => new URL(url).pathname).sort();
const projectField = () =>
	host.querySelector('[aria-labelledby="control-pause-heading"] .field')?.lastElementChild;

const [section, show] = createSignal<OwnerSection>("home");
const field = () => host.querySelector<HTMLInputElement>('[name="owner-key"]');
const press = (label: string) =>
	[...host.querySelectorAll("button")].find((item) => item.textContent === label)?.click();

function mount(shown: OwnerSection = "home"): void {
	show(shown);
	host = document.createElement("div");
	document.body.append(host);
	dispose = render(
		() =>
			createComponent(OwnerPage, {
				get section() {
					return section();
				},
			}),
		host,
	);
}

function signIn(key: string): void {
	const input = field();
	if (input === null) throw new Error("There is no key field.");
	input.value = key;
	input.dispatchEvent(new InputEvent("input", { bubbles: true }));
	host.querySelector("form")?.requestSubmit();
}

beforeEach(() => {
	specFails = false;
	sessionStatus = 200;
	fetchMock.mockClear();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	dispose();
	settings.signOut();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

it("asks for nothing but the key, then opens everything with it", async () => {
	mount();
	expect(host.querySelectorAll('input:not([hidden]):not([type="checkbox"])')).toHaveLength(1);
	expect(requested()).toEqual([]);

	signIn(" admin ");
	await vi.waitFor(() => expect(host.textContent).toContain("At a glance"));
	await vi.waitFor(() =>
		expect(requested()).toEqual([
			"/admin/assistant",
			"/admin/credits",
			"/admin/state",
			"/v1/admin/session",
			"/v1/controls",
			"/v1/dashboard",
			"/v1/spec",
		]),
	);
	const authorization = (path: string) => {
		const call = fetchMock.mock.calls.find(([url]) => new URL(url).pathname === path);
		return new Headers(call?.[1]?.headers).get("Authorization");
	};
	expect(authorization("/v1/dashboard")).toBe("Bearer admin");
	expect(authorization("/admin/state")).toBe("Bearer release");
	expect(authorization("/v1/controls")).toBeNull();
});

it("refuses a wrong key and keeps nothing of it", async () => {
	sessionStatus = 401;
	mount();
	signIn("wrong");
	await vi.waitFor(() =>
		expect(host.querySelector('[role="alert"]')?.textContent).toBe("That is not the owner key."),
	);
	expect(settings.stored()).toBeNull();
	expect(requested()).toEqual(["/v1/admin/session"]);
});

it("signs in by itself on the next visit, for as long as the owner chose", async () => {
	mount();
	signIn("admin");
	await vi.waitFor(() => expect(host.textContent).toContain("At a glance"));
	expect(localStorage.getItem("subnet-site.owner-key")).toBe("admin");

	settings.start({ ownerKey: "admin", releaseToken: null }, false);
	expect(localStorage.length).toBe(0);
	expect(settings.stored()).toEqual({ key: "admin", onDevice: false });
	press("Sign out");
	expect(settings.stored()).toBeNull();
	expect(field()).not.toBeNull();

	dispose();
	host.remove();
	sessionStorage.setItem("subnet-site.owner-key", "admin");
	mount();
	await vi.waitFor(() => expect(host.textContent).toContain("At a glance"));
	expect(settings.stored()).toEqual({ key: "admin", onDevice: false });
});

it("keeps the key of an earlier visit while the coordinator cannot answer", async () => {
	sessionStatus = 503;
	localStorage.setItem("subnet-site.owner-key", "admin");
	mount();
	await vi.waitFor(() => expect(host.querySelector('[role="alert"]')).not.toBeNull());
	expect(field()?.value).toBe("admin");
	expect(settings.stored()).toEqual({ key: "admin", onDevice: true });
	sessionStatus = 200;
	press("Sign in");
	await vi.waitFor(() => expect(host.textContent).toContain("At a glance"));
});

it("says what is missing when the coordinator has no release service token", async () => {
	settings.start({ ownerKey: "admin", releaseToken: null });
	mount("releases");
	expect(host.textContent).toContain("OPENWARE_RELEASE_TOKEN");
	expect(requested().some((path) => path.startsWith("/admin/"))).toBe(false);
});

it("lists what needs attention, and counts it from every section", async () => {
	settings.start({ ownerKey: "admin", releaseToken: "release" });
	mount();
	await vi.waitFor(() => expect(host.textContent).toContain("No AI model for security reviews"));
	await vi.waitFor(() => expect(host.textContent).toContain("1 app with merges paused"));
	show("controls");
	expect(host.querySelector(".tabs__count")?.textContent).toBe("1 need attention");
	expect(host.querySelector('.tabs [aria-current="page"]')?.textContent).toBe("Emergency controls");
});

it("offers the spec's projects and the paused ones to the pause control", async () => {
	settings.start({ ownerKey: "admin", releaseToken: null });
	mount("controls");
	await vi.waitFor(() => expect(projectField()?.tagName).toBe("SELECT"));
	const options = [...(projectField() as HTMLSelectElement).options].map((option) => option.value);
	expect(options).toEqual(["", "audio-editor", "pdf-toolkit", "retired"]);
});

it("lets a project be typed while the spec cannot be read", async () => {
	specFails = true;
	settings.start({ ownerKey: "admin", releaseToken: null });
	mount("controls");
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
		settings.start({ ownerKey: "admin", releaseToken: null });
		mount("merges");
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
