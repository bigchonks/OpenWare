import type { MinerScore } from "./api.ts";

export interface ProjectScores {
	project: string;
	miners: { hotkey: string; score: number }[];
}

export interface WeightShare {
	hotkey: string;
	weight: number;
	share: number;
}

export function scoresByProject(scores: MinerScore[]): ProjectScores[] {
	const projects = new Map<string, ProjectScores["miners"]>();
	for (const { hotkey, project, score } of scores) {
		const miners = projects.get(project) ?? [];
		miners.push({ hotkey, score });
		projects.set(project, miners);
	}
	return [...projects.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([project, miners]) => ({
			project,
			miners: miners.sort((a, b) => b.score - a.score || a.hotkey.localeCompare(b.hotkey)),
		}));
}

export function weightShares(weights: Record<string, number>): WeightShare[] {
	const entries = Object.entries(weights);
	const total = entries.reduce((sum, [, weight]) => sum + Math.max(0, weight), 0);
	return entries
		.map(([hotkey, weight]) => ({
			hotkey,
			weight,
			share: total > 0 ? Math.max(0, weight) / total : 0,
		}))
		.sort((a, b) => b.share - a.share || a.hotkey.localeCompare(b.hotkey));
}
