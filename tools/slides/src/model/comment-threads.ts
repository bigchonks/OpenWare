import { findPart, type OfficePackage, relationshipsOf } from "./package.ts";
import { mainPart } from "./presentation.ts";
import { childElements, childrenNamed, findChild, textInside, type XmlElement } from "./xml.ts";

/** What a person wrote about a slide or an object on it. */
interface Comment {
	readonly author: string;
	/** When it was posted, as the file writes it, or empty. */
	readonly date: string;
	/** Its paragraphs, joined by "\n". */
	readonly text: string;
}

/** A comment with the replies to it. */
export interface CommentThread extends Comment {
	readonly replies: readonly Comment[];
}

/** The names of authors by their ids. */
type Authors = ReadonlyMap<string, string>;

/** The roots of the parts that the part at `path` is related to as one of `kinds`. */
function relatedRoots(pack: OfficePackage, path: string, kinds: readonly string[]): XmlElement[] {
	return relationshipsOf(pack, path)
		.filter(({ kind }) => kinds.includes(kind))
		.map(({ target }) => findPart(pack, target))
		.filter((root) => root !== undefined);
}

/** The authors of modern comments, and of those that older programs write. */
function readAuthors(pack: OfficePackage): Authors {
	const roots = relatedRoots(pack, mainPart(pack), ["authors", "commentAuthors"]);
	const authors = roots.flatMap(childElements);
	return new Map(authors.map(({ attributes: { id = "", name = "" } }) => [id, name]));
}

function modernComment(comment: XmlElement, authors: Authors): Comment {
	const { authorId = "", created = "" } = comment.attributes;
	const paragraphs = childrenNamed(findChild(comment, "p188:txBody"), "a:p");
	return {
		author: authors.get(authorId) ?? "",
		date: created,
		text: paragraphs.map(textInside).join("\n"),
	};
}

function modernThreads(root: XmlElement, authors: Authors): CommentThread[] {
	return childrenNamed(root, "p188:cm").map((comment) => ({
		...modernComment(comment, authors),
		replies: childrenNamed(findChild(comment, "p188:replyLst"), "p188:reply").map((reply) =>
			modernComment(reply, authors),
		),
	}));
}

/** The comments of a file that an older program wrote, each a thread of its own. */
function olderThreads(root: XmlElement, authors: Authors): CommentThread[] {
	return childrenNamed(root, "p:cm").map((comment) => ({
		author: authors.get(comment.attributes.authorId ?? "") ?? "",
		date: comment.attributes.dt ?? "",
		text: textInside(findChild(comment, "p:text")),
		replies: [],
	}));
}

/** The comment threads of the slide at `slidePath`, in the order they were posted. */
export function commentThreads(pack: OfficePackage, slidePath: string): CommentThread[] {
	const roots = relatedRoots(pack, slidePath, ["comments"]);
	if (roots.length === 0) return [];
	const authors = readAuthors(pack);
	return roots.flatMap((root) => [...modernThreads(root, authors), ...olderThreads(root, authors)]);
}
