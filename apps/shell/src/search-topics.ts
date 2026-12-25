import topics from "./search-topics.json" with { type: "json" };

/**
 * What apps are about, and the software people already know for it. `terms` name the topic in an
 * app's own text and in a search, and `label` is the tag an app about it gets. `hints` only count in a search. `software` lists well-known
 * programs, each as its display name followed by other spellings after "|". The list is
 * `search-topics.json`, which the Openware app (apps/desktop) reads too.
 */
export interface Topic {
	id: string;
	label: string;
	terms: string[];
	hints: string[];
	software: string[];
}

export const TOPICS: readonly Topic[] = topics;
