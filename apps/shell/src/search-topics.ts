import topics from "./search-topics.json" with { type: "json" };

/** The kinds of apps, by which the lists filter. Each is broad, so that a few cover every app. */
export const CATEGORIES = {
	audio: "Audio",
	creative: "Creative",
	developer: "Developer",
	office: "Office",
	ui: "UI",
	utilities: "Utilities",
	video: "Video",
} as const;
export type Category = keyof typeof CATEGORIES;

/**
 * What apps are about, and the software people already know for it. `terms` name the topic in an
 * app's own text and in a search, and `category` is the tag an app about it gets. `hints` only count
 * in a search, as `software` does: well-known programs, each with its spellings split by "|". None
 * of their names is shown.
 */
export interface Topic {
	id: string;
	category: Category;
	terms: string[];
	hints: string[];
	software: string[];
}

export const TOPICS = topics as readonly Topic[];
