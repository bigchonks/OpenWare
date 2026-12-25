import { changesIn } from "./changes.ts";
import type { OpenDocument } from "./open-document.ts";
import { remembered } from "./remembered.ts";

/** The theme's colours for authors, in the order they first appear. */
const AUTHOR_COLOURS = ["accent", "success", "warning", "danger", "info"] as const;

export type AuthorColour = (typeof AUTHOR_COLOURS)[number];

/** Those who made the tracked changes of a document, and then those who only commented on it. */
const authorsOf = remembered((document: OpenDocument) => {
	const remarks = document.comments.flatMap(({ first, replies }) => [first, ...replies]);
	const authors = [...changesIn(document), ...remarks].map(({ author }) => author);
	return [...new Set(authors)];
});

/** The colour that an author's changes and comments show in. */
export function authorColour(document: OpenDocument, author: string): AuthorColour {
	const at = Math.max(0, authorsOf(document).indexOf(author));
	return AUTHOR_COLOURS[at % AUTHOR_COLOURS.length] ?? "accent";
}
