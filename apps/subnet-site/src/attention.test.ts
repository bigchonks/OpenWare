import { expect, it } from "vitest";
import type { Audit, Dashboard, OwnerMerge } from "./api.ts";
import { attention } from "./attention.ts";
import type { Assistant, ReleaseState, Review } from "./release-api.ts";

const NOW = Date.parse("2026-12-26T12:00:00Z");
const TODAY = "2026-12-26T09:00:00Z";
const EARLIER = "2026-12-20T09:00:00Z";
const NOTHING = { dashboard: null, releases: null, assistant: null, controls: null };

const dashboard = (changes: Partial<Dashboard> = {}) =>
	({
		merges: [],
		rounds: [],
		audits: [],
		owner_merges: [],
		audit_model: { configured: true },
		...changes,
	}) as unknown as Dashboard;

const releases = (changes: Partial<ReleaseState> = {}) =>
	({
		schedule: { enabled: true, hours_utc: [9] },
		disabled_tools: [],
		reviews: {},
		held: [],
		...changes,
	}) as unknown as ReleaseState;

const titles = (state: Partial<Parameters<typeof attention>[0]>) =>
	attention({ ...NOTHING, ...state }, NOW).map((item) => item.title);

it("finds nothing while nothing has loaded, or everything is in order", () => {
	expect(titles({})).toEqual([]);
	expect(
		titles({
			dashboard: dashboard(),
			releases: releases(),
			assistant: { configured: true } as Assistant,
			controls: { paused_projects: [], banned_coldkeys: ["5F"] },
		}),
	).toEqual([]);
});

it("names each build its review holds back, and not those that passed or wait", () => {
	const review = (verdict: string) => ({ verdict, severity: "critical" }) as Review;
	const reviews = { press: review("held"), slides: review("passed"), "pdf-toolkit": null };
	expect(attention({ ...NOTHING, releases: releases({ reviews }) }, NOW)).toEqual([
		{
			title: "Press is held back from production",
			detail: "Its security review found a critical issue.",
			section: "releases",
			urgent: true,
		},
	]);
});

it("brings up refused merges and failed reviews of the last day only", () => {
	const merge = (created_at: string) =>
		({ project: "press", status: "refused", created_at }) as OwnerMerge;
	const audit = (created_at: string) =>
		({ project: "slides", status: "error", created_at }) as Audit;
	const state = dashboard({
		owner_merges: [merge(TODAY), merge(TODAY), merge(EARLIER)],
		audits: [audit(TODAY), audit(EARLIER)],
	});
	expect(titles({ dashboard: state })).toEqual([
		"1 security review failed today",
		"2 owner merges refused today",
	]);
});

it("puts what is broken before what is switched off", () => {
	expect(
		titles({
			dashboard: dashboard({
				audit_model: { configured: false } as Dashboard["audit_model"],
			}),
			releases: releases({
				schedule: { enabled: false, hours_utc: [] },
				disabled_tools: ["press"],
			}),
			assistant: { configured: false } as Assistant,
			controls: { paused_projects: ["slides", "press"], banned_coldkeys: [] },
		}),
	).toEqual([
		"No AI model for security reviews",
		"Scheduled promotion is off",
		"1 app turned off",
		"The assistant on openware.app is off",
		"2 apps with merges paused",
	]);
});
