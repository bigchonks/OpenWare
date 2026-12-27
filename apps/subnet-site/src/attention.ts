import type { Controls, Dashboard } from "./api.ts";
import { formatCount } from "./format.ts";
import { appName } from "./names.ts";
import type { Assistant, ReleaseState } from "./release-api.ts";
import type { OwnerSection } from "./router.ts";

export interface Attention {
	title: string;
	detail: string;
	section: OwnerSection;
	/** Something is blocked or broken, rather than switched off on purpose. */
	urgent: boolean;
}

export interface OwnerState {
	dashboard: Dashboard | null;
	releases: ReleaseState | null;
	assistant: Assistant | null;
	controls: Controls | null;
}

const RECENT_MS = 24 * 60 * 60 * 1000;

const name = (id: string) => appName(id, undefined);
const names = (ids: string[]) => ids.map(name).join(", ");

function fromMerges({ audits, owner_merges, audit_model }: Dashboard, now: number): Attention[] {
	const recent = (item: { created_at: string }) => now - Date.parse(item.created_at) < RECENT_MS;
	const refused = owner_merges.filter((merge) => merge.status === "refused" && recent(merge));
	const failed = audits.filter((audit) => audit.status === "error" && recent(audit));
	const found: Attention[] = [];
	if (!audit_model.configured)
		found.push({
			title: "No AI model for security reviews",
			detail: "Winners merge unreviewed, and new builds wait before production.",
			section: "ai",
			urgent: true,
		});
	if (failed.length > 0)
		found.push({
			title: `${formatCount(failed.length, "security review")} failed today`,
			detail: names([...new Set(failed.map((audit) => audit.project))]),
			section: "merges",
			urgent: true,
		});
	if (refused.length > 0)
		found.push({
			title: `${formatCount(refused.length, "owner merge")} refused today`,
			detail: names([...new Set(refused.map((merge) => merge.project))]),
			section: "merges",
			urgent: true,
		});
	return found;
}

function fromReleases({ reviews, schedule, disabled_tools }: ReleaseState): Attention[] {
	const found = Object.entries(reviews).flatMap(([tool, review]): Attention[] =>
		review?.verdict === "held"
			? [
					{
						title: `${name(tool)} is held back from production`,
						detail: `Its security review found a ${review.severity} issue.`,
						section: "releases",
						urgent: true,
					},
				]
			: [],
	);
	if (!schedule.enabled)
		found.push({
			title: "Scheduled promotion is off",
			detail: "Staging reaches production only when you promote it.",
			section: "releases",
			urgent: false,
		});
	if (disabled_tools.length > 0)
		found.push({
			title: `${formatCount(disabled_tools.length, "app")} turned off`,
			detail: names(disabled_tools),
			section: "releases",
			urgent: false,
		});
	return found;
}

/** What waits for the owner, urgent things first. A part that has not loaded adds nothing. */
export function attention(state: OwnerState, now = Date.now()): Attention[] {
	const { dashboard, releases, assistant, controls } = state;
	const found = [
		...(releases === null ? [] : fromReleases(releases)),
		...(dashboard === null ? [] : fromMerges(dashboard, now)),
	];
	if (assistant !== null && !assistant.configured)
		found.push({
			title: "The assistant on openware.app is off",
			detail: "It needs a model and an API key.",
			section: "ai",
			urgent: false,
		});
	if (controls !== null && controls.paused_projects.length > 0)
		found.push({
			title: `${formatCount(controls.paused_projects.length, "app")} with merges paused`,
			detail: names(controls.paused_projects),
			section: "controls",
			urgent: false,
		});
	return found.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}
