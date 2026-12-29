import type { AppProgress } from "@openware/platform/progress";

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
	if (!isCount(met) || !isCount(total) || met === 0 || met > total) return null;
	return { met, total };
}

/** How far each project's app is built. One that the site does not know or counted nothing of is missing. */
export async function readEveryProgress(): Promise<ReadonlyMap<string, AppProgress>> {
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

export const readProgress = async (project: string): Promise<AppProgress | null> =>
	(await readEveryProgress()).get(project) ?? null;
