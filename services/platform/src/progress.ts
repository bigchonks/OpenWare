import { held } from "./cached-source.ts";

/** How much of what an app is planned to do is built: criteria of its spec whose test passes. */
export interface AppProgress {
	met: number;
	total: number;
}

/** What the shell reads at /releases/progress.json: each project's progress, by project id. */
export interface ProgressAnswer {
	projects: Record<string, AppProgress>;
}

export type ProgressSource = () => Promise<ProgressAnswer>;

const KEPT_MS = 5 * 60 * 1000;
const LONGEST_MS = 8000;

const list = (value: unknown): Record<string, unknown>[] =>
	Array.isArray(value) ? value.filter((item) => typeof item === "object" && item !== null) : [];

/** Counts the criteria in the coordinator's answer at /v1/spec. A project without one is left out. */
export function countProgress(spec: unknown): ProgressAnswer {
	const { projects } = (spec ?? {}) as { projects?: Record<string, { features?: unknown }> };
	if (typeof projects !== "object" || projects === null) throw new Error("It lists no projects");
	const counted = Object.entries(projects).map(([id, project]) => {
		const criteria = list(project?.features).flatMap((feature) => list(feature.criteria));
		const met = criteria.filter((criterion) => criterion.met === true).length;
		return [id, { met, total: criteria.length }] as const;
	});
	return { projects: Object.fromEntries(counted.filter(([, { total }]) => total > 0)) };
}

/** Reads the progress from the coordinator's spec at `address`, anew every five minutes. */
export function progressFrom(
	address: string,
	ask: typeof fetch = (...request) => fetch(...request),
	now: () => number = Date.now,
): ProgressSource {
	const read = async () => {
		const response = await ask(address, { signal: AbortSignal.timeout(LONGEST_MS) });
		if (!response.ok) throw new Error(`The coordinator answered ${response.status}`);
		return countProgress(await response.json());
	};
	return held(read, KEPT_MS, now);
}
