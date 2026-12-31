/** One command of a `run` call. */
export interface Step {
	command: string;
	args?: Record<string, unknown>;
	files?: string[];
}

/** What a person is asked before a command runs. */
export interface Consent {
	/** Commands of one kind in one document are asked about once in a request. */
	kind: "leave" | "discard" | "replace" | "remove";
	question: (title: string) => string;
}

const LEAVE: Consent = { kind: "leave", question: (title) => `Print or send “${title}”?` };
const DISCARD: Consent = {
	kind: "discard",
	question: (title) => `Discard the unsaved changes in “${title}”?`,
};
const REMOVE: Consent = {
	kind: "remove",
	question: (title) => `Remove or replace content in “${title}”?`,
};

const REPLACE: Consent = {
	kind: "replace",
	question: (title) => `Close “${title}” here for another file?`,
};

/** The kind of what Undo takes back. */
export const UNDOABLE = "remove";

/** Words of a command's id, such as `print` in `file.print`. */
const LEAVES = new Set(["print", "send", "share", "upload", "email"]);
const REMOVES = new Set([
	"clear",
	"cut",
	"delete",
	"discard",
	"new",
	"open",
	"remove",
	"replace",
	"reset",
	"restart",
]);

/**
 * What to ask the person before a command runs, if anything. Nothing is asked about content of a
 * document the assistant made in this conversation, and work that leaves the app or is thrown away
 * is always asked about.
 */
export function consentFor(step: Step, own: boolean): Consent | null {
	const words = step.command.toLowerCase().split(/[.-]/);
	if (words.some((word) => LEAVES.has(word))) return LEAVE;
	if (own) return null;
	if (step.args?.unsaved === "discard") return DISCARD;
	// A slide or a page that is new takes nothing away; a file that is new takes the open one's place.
	const [area, ...rest] = words;
	const removes = rest.some(
		(word) => REMOVES.has(word) && ((word !== "new" && word !== "open") || area === "file"),
	);
	if (!removes) return null;
	return area === "file" ? REPLACE : REMOVE;
}
