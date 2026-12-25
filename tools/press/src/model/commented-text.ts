import type { PressComment, PressCommentReply, PressPlace } from "@openware/tool-sdk/headless";
import type { CommentThread, Remark } from "./comments.ts";
import { readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { sameWhere } from "./places.ts";
import { remembered } from "./remembered.ts";
import { type ParagraphBlock, paragraphsWithin, type Story } from "./stories.ts";
import type { XmlElement } from "./xml.ts";

/** The part of a paragraph that a comment is on. */
export interface CommentedPart {
	readonly thread: CommentThread;
	readonly start: number;
	readonly end: number;
}

/** The parts of the paragraphs of a document that a thread is on, each with its paragraph. */
function partsOf(
	thread: CommentThread,
	paragraphs: readonly ParagraphBlock[],
): (readonly [XmlElement, CommentedPart])[] {
	const placeOf = (place: PressPlace) =>
		paragraphs.findIndex(
			({ number, story }) => number === place.paragraph && sameWhere(story.where, place.in),
		);
	const from = placeOf(thread.start);
	const to = placeOf(thread.end);
	return paragraphs.slice(from, to + 1).map(({ element }, at) => {
		const start = at === 0 ? thread.start.offset : 0;
		const end = from + at === to ? thread.end.offset : readInline(element).text.length;
		return [element, { thread, start, end }];
	});
}

function readCommentedParts({ comments, stories }: OpenDocument) {
	const parts = new Map<XmlElement, CommentedPart[]>();
	if (comments.length === 0) return parts;
	const others = stories.filter(({ where }) => where === null || !("comment" in where));
	const paragraphs = others.flatMap(paragraphsWithin);
	for (const [element, part] of comments.flatMap((thread) => partsOf(thread, paragraphs))) {
		parts.set(element, [...(parts.get(element) ?? []), part]);
	}
	return parts;
}

const commentedParts = remembered(readCommentedParts);

/** The parts of a paragraph that comments are on, in the order of the comments. */
export function commentsOn(
	document: OpenDocument,
	{ element }: ParagraphBlock,
): readonly CommentedPart[] {
	return commentedParts(document).get(element) ?? [];
}

/** The thread whose first comment a text is, or undefined for any other text. */
export function threadOfText(
	{ comments }: OpenDocument,
	where: Story["where"],
): CommentThread | undefined {
	return where !== null && "comment" in where ? comments[where.comment - 1] : undefined;
}

function remarkState({ author, initials, date, text }: Remark): PressCommentReply {
	return { author, initials, date, text };
}

/** The comments of a document as the session's state gives them. */
export const commentStates = remembered(({ comments }: OpenDocument): PressComment[] =>
	comments.map(({ number, first, replies, resolved, start, end, object }) => ({
		...remarkState(first),
		number,
		resolved,
		replies: replies.map(remarkState),
		paragraph: start.paragraph,
		start: start.offset,
		end: end.offset,
		in: start.in,
		object,
	})),
);
