import topics from "./search-topics.json" with { type: "json" };

/**
 * What apps are about, and the software people already know for it. `terms` name the topic in an
 * app's own text and in a search, and `label` is the tag an app about it gets. `hints` only count
 * in a search, as `software` does: well-known programs, each with its spellings split by "|". None
 * of their names is shown.
 */
export interface Topic {
	id: string;
	label: string;
	terms: string[];
	hints: string[];
	software: string[];
}

export const TOPICS: readonly Topic[] = topics;
