import { createComponent, createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Release, ReleaseState, Review } from "../release-api.ts";
import {
	earlierReleases,
	nextPromotion,
	parseHours,
	promotionSummary,
	ReleasesPanel,
	reviewLabel,
	rollbackTarget,
	seriousFindings,
	servedTools,
} from "./releases-panel.tsx";

const review = (verdict: Review["verdict"], changes: Partial<Review> = {}): Review => ({
	tool: "pdf-toolkit",
	build: "e".repeat(32),
	verdict,
	severity: verdict === "passed" ? "none" : "high",
	findings: [],
	commit: "b".repeat(40),
	from_commit: "a".repeat(40),
	model: "review-model",
	note: "",
	reviewed_at: "2026-11-05T08:00:00.000Z",
	...changes,
});

const HELD = review("held", {
	severity: "critical",
	findings: [
		{ severity: "critical", file: "src/upload.ts", summary: "Sends files to a new host" },
		{ severity: "medium", file: "src/log.ts", summary: "Logs file names" },
		{ severity: "high", file: "src/token.ts", summary: "Reads the session token" },
	],
});

const release = (id: string, tools: string[] = []): Release => ({
	id,
	created_at: "2026-11-05T09:00:00.000Z",
	commit: "a".repeat(40),
	origin: "build",
	from: null,
	tools: tools.map((tool) => ({ id: tool, name: tool, build: "d".repeat(32), commit: "" })),
});

/** Production serving the first of `history`; staging empty unless given. */
const stateWith = (history: string[], staging: Release | null = null): ReleaseState => ({
	environments: {
		staging: { current: staging, history: staging === null ? [] : [staging.id] },
		production: { current: release(history[0] ?? "none", ["pdf-toolkit"]), history },
	},
	schedule: { enabled: false, hours_utc: [] },
	last_promoted: null,
	disabled_tools: [],
	reviews: {},
	held: [],
});

describe("reviews", () => {
	it("says where each review stands", () => {
		expect(reviewLabel(null)).toBe("Waiting for its review");
		expect(reviewLabel(review("passed"))).toBe("Passed");
		expect(reviewLabel(HELD)).toBe("Held, critical");
	});

	it("lists only the high and critical findings of a held review", () => {
		expect(seriousFindings(HELD).map((finding) => finding.file)).toEqual([
			"src/upload.ts",
			"src/token.ts",
		]);
		expect(seriousFindings({ ...HELD, verdict: "passed" })).toEqual([]);
		expect(seriousFindings(null)).toEqual([]);
	});

	it("names the tools a promotion by hand sends without a passed review", () => {
		expect(promotionSummary({})).toBe("Production will serve the current staging release.");
		expect(promotionSummary({ a: review("passed"), b: null, c: HELD })).toBe(
			"Production will serve the current staging release as it is, including builds whose security review has not passed: b, c.",
		);
	});
});

describe("parseHours", () => {
	it.each([
		["9", [9]],
		["6, 18", [6, 18]],
		["", []],
		["24", null],
		["1.5", null],
		["3, 3", null],
	])("parses %j", (text, hours) => {
		expect(parseHours(text)).toEqual(hours);
	});
});

describe("rollbackTarget", () => {
	const earlier = earlierReleases(["r3", "r2", "r1"], "r3");

	it("offers every release but the one being served", () => {
		expect(earlier).toEqual(["r2", "r1"]);
		expect(earlierReleases(["r1"], undefined)).toEqual(["r1"]);
	});

	it("starts on the newest earlier release", () => {
		expect(rollbackTarget("", earlier)).toBe("r2");
	});

	it("keeps the release that was picked", () => {
		expect(rollbackTarget("r1", earlier)).toBe("r1");
	});

	it("drops a pick that is no longer on offer", () => {
		expect(rollbackTarget("r1", earlierReleases(["r1", "r3", "r2"], "r1"))).toBe("r3");
		expect(rollbackTarget("r1", [])).toBe("");
	});
});

describe("nextPromotion", () => {
	const at = (hours_utc: number[], hour: number, enabled = true) =>
		nextPromotion({ enabled, hours_utc }, new Date(Date.UTC(2026, 11, 26, hour, 30)));

	it("names the next hour, today or tomorrow", () => {
		expect(at([18, 9], 8)).toBe("Next promotion today at 09:00 UTC");
		expect(at([18, 9], 9)).toBe("Next promotion today at 18:00 UTC");
		expect(at([18, 9], 18)).toBe("Next promotion tomorrow at 09:00 UTC");
	});

	it("says when none is scheduled", () => {
		expect(at([], 8)).toBe("No promotion is scheduled");
		expect(at([9], 8, false)).toBe("No promotion is scheduled");
	});
});

describe("servedTools", () => {
	it("lists the tools of both environments' current releases", () => {
		const state = stateWith(["r1"], release("s1", ["audio-editor", "pdf-toolkit"]));
		expect(servedTools(state)).toEqual(["audio-editor", "pdf-toolkit", "pdf-toolkit"]);
	});

	it("is empty while nothing is released", () => {
		const state = stateWith([]);
		state.environments.production.current = null;
		expect(servedTools(state)).toEqual([]);
	});
});

describe("ReleasesPanel", () => {
	let dispose = () => {};

	function mount(initial: ReleaseState) {
		const [state, setState] = createSignal(initial);
		const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
			const sent = JSON.parse(String(init.body)) as { release?: string; tools?: string[] };
			return Response.json({ release: release(sent.release ?? ""), disabled_tools: sent.tools });
		});
		vi.stubGlobal("fetch", fetchMock);
		const host = document.createElement("div");
		document.body.append(host);
		dispose = render(
			() =>
				createComponent(ReleasesPanel, {
					get state() {
						return state();
					},
					onDone: () => {},
				}),
			host,
		);
		const card = (heading: string) =>
			[...host.querySelectorAll("section")].find(
				(section) => section.querySelector("h3")?.textContent === heading,
			) as HTMLElement;
		const press = (within: HTMLElement, label: string) =>
			[...within.querySelectorAll("button")].find((entry) => entry.textContent === label)?.click();
		const pick = (select: HTMLSelectElement, value: string) => {
			select.value = value;
			select.dispatchEvent(new Event("change", { bubbles: true }));
		};
		const sent = () =>
			fetchMock.mock.calls.map(([url, init]) => [url, JSON.parse(String(init.body))]);
		return {
			host,
			setState,
			card,
			press,
			pick,
			sent,
		};
	}

	const alert = (within: HTMLElement) => within.querySelector('[role="alert"]')?.textContent;
	const status = (within: HTMLElement) => within.querySelector('[role="status"]')?.textContent;

	afterEach(() => {
		dispose();
		document.body.replaceChildren();
		vi.unstubAllGlobals();
	});

	it("rolls back to the release that was reviewed, whatever is published meanwhile", async () => {
		const panel = mount(stateWith(["r3", "r2", "r1"]));
		const production = panel.card("Production");
		panel.press(production, "Review production rollback");
		expect(production.textContent).toContain("production will serve release r2.");

		panel.setState(stateWith(["r4", "r3", "r2", "r1"]));
		expect(production.textContent).toContain("production will serve release r2.");
		panel.press(production, "Roll back production");
		await vi.waitFor(() => expect(status(production)).toBe("production now serves r2."));
		expect(panel.sent()).toEqual([
			["http://127.0.0.1:4176/admin/environments/production/rollback", { release: "r2" }],
		]);
	});

	it("refuses a rollback whose release went away while it was reviewed", async () => {
		const panel = mount(stateWith(["r3", "r2", "r1"]));
		const production = panel.card("Production");
		panel.press(production, "Review production rollback");
		panel.setState(stateWith(["r2", "r3", "r1"]));
		panel.press(production, "Roll back production");
		await vi.waitFor(() =>
			expect(alert(production)).toBe(
				"The releases changed while this was open. Review the rollback again.",
			),
		);
		expect(panel.sent()).toEqual([]);
	});

	it("forgets the picked release once it is being served", async () => {
		const panel = mount(stateWith(["r3", "r2", "r1"]));
		const production = panel.card("Production");
		const select = production.querySelector("select") as HTMLSelectElement;
		panel.pick(select, "r1");
		panel.press(production, "Review production rollback");
		panel.press(production, "Roll back production");
		await vi.waitFor(() => expect(status(production)).toBe("production now serves r1."));

		panel.setState(stateWith(["r1", "r3", "r2"]));
		expect([...select.options].map((option) => option.value)).toEqual(["r3", "r2"]);
		expect(select.value).toBe("r3");
		panel.press(production, "Review production rollback");
		expect(production.textContent).toContain("production will serve release r3.");
	});

	it("shows each new staging build's review and what the last scheduled promotion held", () => {
		const state = stateWith(["r1"], release("s1", ["audio-editor", "pdf-toolkit", "viewer"]));
		state.reviews = {
			"audio-editor": null,
			"pdf-toolkit": HELD,
			viewer: review("passed", { note: "No risky change." }),
		};
		state.held = ["audio-editor", "pdf-toolkit"];
		const panel = mount(state);
		const rows = [...panel.host.querySelectorAll("tbody tr")].map((row) =>
			[...row.children].map((cell) => cell.textContent),
		);
		const build = expect.stringMatching(/^dddddddddddd/);
		expect(rows).toEqual([
			["pdf-toolkit", build, "Same build", expect.stringMatching(/^Held, critical2 serious/)],
			["audio-editor", "None", build, "Waiting for its review"],
			["viewer", "None", build, "PassedNo risky change."],
		]);
		expect([...panel.host.querySelectorAll("tbody li")].map((item) => item.textContent)).toEqual([
			"src/upload.ts: Sends files to a new host",
			"src/token.ts: Reads the session token",
		]);

		const promotion = panel.card("Promotion");
		expect(promotion.textContent).toContain(
			"Held back by the last scheduled promotion: audio-editor, pdf-toolkit",
		);
		expect(promotion.textContent).toContain("Promoting here sends staging to production as it is");
		panel.press(promotion, "Review promotion");
		expect(promotion.textContent).toContain(
			"including builds whose security review has not passed: audio-editor, pdf-toolkit.",
		);
	});

	it("says when no staging build waits for a review", () => {
		const panel = mount(stateWith(["r1"]));
		expect(panel.host.querySelector("tbody tr")?.textContent).toContain("Nothing new");
		expect(panel.card("Promotion").textContent).toContain(
			"Held back by the last scheduled promotion: none",
		);
	});

	it("offers the served tools to turn off, and refuses anything else", async () => {
		const panel = mount(stateWith(["r1"]));
		const tools = panel.card("Turned-off tools");
		const select = tools.querySelector("select") as HTMLSelectElement;
		expect([...select.options].map((option) => option.value)).toEqual(["", "pdf-toolkit"]);

		// Sent straight to the form, as the browser itself stops a click while nothing is chosen.
		tools.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
		expect(alert(tools)).toBe("Choose a tool.");

		panel.pick(select, "pdf-toolkit");
		panel.press(tools, "Review change");
		panel.press(tools, "Turn off tool");
		await vi.waitFor(() => expect(status(tools)).toBe("Turned-off tools: pdf-toolkit."));
		expect(panel.sent()).toEqual([
			["http://127.0.0.1:4176/admin/disabled", { tools: ["pdf-toolkit"] }],
		]);
	});
});
