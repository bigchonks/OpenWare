import type { Spec, SpecFeature, SpecProject } from "./api.ts";

/** `ready`: everything the feature builds on is complete. `waiting`: something is not. */
export type FeatureState = "complete" | "ready" | "waiting";

export interface FeatureProgress {
	feature: SpecFeature;
	state: FeatureState;
	met: number;
	total: number;
	/** The features it builds on that are not complete. */
	waitingOn: string[];
}

export interface AppProgress {
	features: FeatureProgress[];
	met: number;
	total: number;
	percent: number;
	complete: number;
	openBugs: number;
}

/** A whole percentage that reads 100 only when everything is done, and 0 only when nothing is. */
export function wholePercent(done: number, total: number): number {
	if (total <= 0 || done <= 0) return 0;
	return Math.max(1, Math.floor((done / total) * 100));
}

export type Stage = "Alpha" | "Beta";

/** As on the website: an alpha until half of an app is built, a beta until nearly all is. */
export function stageOf(percent: number): Stage | null {
	if (percent < 50) return "Alpha";
	return percent < 90 ? "Beta" : null;
}

const metCount = (feature: SpecFeature) => feature.criteria.filter(({ met }) => met).length;

export function appProgress(project: SpecProject): AppProgress {
	const complete = new Set(
		project.features
			.filter((feature) => metCount(feature) === feature.criteria.length)
			.map((feature) => feature.id),
	);
	const features = project.features.map((feature): FeatureProgress => {
		const waitingOn = feature.depends_on.filter((id) => !complete.has(id));
		const open = waitingOn.length === 0 ? "ready" : "waiting";
		return {
			feature,
			state: complete.has(feature.id) ? "complete" : open,
			met: metCount(feature),
			total: feature.criteria.length,
			waitingOn,
		};
	});
	const met = features.reduce((sum, item) => sum + item.met, 0);
	const total = features.reduce((sum, item) => sum + item.total, 0);
	return {
		features,
		met,
		total,
		percent: wholePercent(met, total),
		complete: complete.size,
		openBugs: project.bugs.filter((bug) => !bug.fixed).length,
	};
}

export interface Pick extends FeatureProgress {
	app: string;
}

/**
 * The features worth building next: ready ones of apps that take merges, the most valuable first
 * and, among equals, those closest to complete. Apps without emission are left out while any app
 * with emission has a ready feature.
 */
export function nextPicks(spec: Spec, limit: number): Pick[] {
	const ready = Object.entries(spec.projects)
		.filter(([, project]) => !project.paused)
		.flatMap(([app, project]) =>
			appProgress(project)
				.features.filter(({ state }) => state === "ready")
				.map((item) => ({ ...item, app, earns: project.emission_share > 0 })),
		);
	const earning = ready.filter(({ earns }) => earns);
	return (earning.length > 0 ? earning : ready)
		.sort(
			(a, b) =>
				(b.feature.value ?? 0) - (a.feature.value ?? 0) ||
				a.feature.priority - b.feature.priority ||
				b.met / b.total - a.met / a.total,
		)
		.slice(0, limit)
		.map(({ earns: _, ...pick }) => pick);
}
