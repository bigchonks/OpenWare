import type { AppProgress } from "@openware/platform/progress";
import { createRoot, createSignal } from "solid-js";

export type { AppProgress };

const ADDRESS = "/releases/progress.json";

/** A whole percentage that reads 100 only when everything is done, and 0 only when nothing is. */
export function percentOf({ met, total }: AppProgress): number {
	if (met <= 0 || total <= 0) return 0;
	return Math.max(1, Math.floor((met / total) * 100));
}

const isCount = (value: unknown): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= 0;

function readOne(value: unknown): AppProgress | null {
	const { met, total } = (value ?? {}) as Partial<AppProgress>;
	if (!isCount(met) || !isCount(total) || total === 0 || met > total) return null;
	return { met, total };
}

async function readAnswer(): Promise<Map<string, AppProgress>> {
	try {
		const response = await fetch(ADDRESS);
		const answer = response.ok ? await response.json() : {};
		const { projects } = answer as { projects?: Record<string, unknown> };
		const read = Object.entries(projects ?? {}).map(([id, value]) => [id, readOne(value)] as const);
		return new Map(read.filter((entry): entry is [string, AppProgress] => entry[1] !== null));
	} catch {
		return new Map();
	}
}

/** How far each project's app is built. One that the site does not know or counted nothing of is missing. */
export async function readEveryProgress(): Promise<ReadonlyMap<string, AppProgress>> {
	return new Map([...(await readAnswer())].filter(([, { met }]) => met > 0));
}

export const readProgress = async (project: string): Promise<AppProgress | null> =>
	(await readEveryProgress()).get(project) ?? null;

export type Stage = "Alpha" | "Beta";

const BETA_FROM = 50;
const DONE_FROM = 90;
const ATTEMPTS = 3;
const AGAIN_MS = 5000;

/** An app is an alpha until half of what is planned for it is built, and a beta until nearly all is. */
export function stageOf(progress: AppProgress): Stage | null {
	const percent = percentOf(progress);
	if (percent < BETA_FROM) return "Alpha";
	return percent < DONE_FROM ? "Beta" : null;
}

/** The stage of every project's app, for the tag on its icon. Read once, when the site starts. */
export const stages = createRoot(() => {
	const [known, setKnown] = createSignal<ReadonlyMap<string, Stage | null>>(new Map());
	return {
		/** Asks again a few times while there is no answer, as just after the site was updated. */
		async load(attempts = ATTEMPTS): Promise<void> {
			const answer = await readAnswer();
			setKnown(new Map([...answer].map(([id, built]) => [id, stageOf(built)])));
			if (answer.size === 0 && attempts > 1)
				setTimeout(() => void this.load(attempts - 1), AGAIN_MS);
		},
		/** Null for an app that is done, and for one the site knows no progress of. */
		of: (project: string): Stage | null => known().get(project) ?? null,
	};
});
