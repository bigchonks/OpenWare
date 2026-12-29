// @vitest-environment node
import { strToU8 } from "fflate";
import { expect, it } from "vitest";
import { commentThreads } from "./comment-threads.ts";
import { newPresentationPackage } from "./new-presentation.ts";
import { type OfficePackage, relateParts, withPart } from "./package.ts";
import { parseXml } from "./parse-xml.ts";
import { mainPart, readPresentation } from "./presentation.ts";

const PARTS = {
	authors:
		'<p188:authorLst><p188:author id="{A}" name="Sam"/><p188:author id="{B}" name="Kim"/></p188:authorLst>',
	comments: `<p188:cmLst><p188:cm authorId="{A}" created="2026-03-01T09:30:00">
<p188:replyLst><p188:reply authorId="{B}" created="2026-03-02T10:00:00"><p188:txBody><a:p><a:r><a:t>Done</a:t></a:r></a:p></p188:txBody></p188:reply></p188:replyLst>
<p188:txBody><a:p><a:r><a:t>Check </a:t></a:r><a:r><a:t>this</a:t></a:r></a:p><a:p><a:r><a:t>Please</a:t></a:r></a:p></p188:txBody></p188:cm></p188:cmLst>`,
	commentAuthors: '<p:cmAuthorLst><p:cmAuthor id="0" name="Alex"/></p:cmAuthorLst>',
	olderComments:
		'<p:cmLst><p:cm authorId="0" dt="2010-01-01T00:00:00"><p:text>Old</p:text></p:cm></p:cmLst>',
};

function withXml(pack: OfficePackage, from: string, kind: string, xml: string): OfficePackage {
	const path = `ppt/${kind}-${pack.parts.size}.xml`;
	return relateParts(withPart(pack, path, parseXml(strToU8(xml))), from, kind, path).pack;
}

const start = newPresentationPackage();
const slidePath = readPresentation(start).slides[0]?.path ?? "";

it("reads the threads of a slide with their replies", () => {
	const authors = withXml(start, mainPart(start), "authors", PARTS.authors);
	const pack = withXml(authors, slidePath, "comments", PARTS.comments);
	expect(commentThreads(pack, slidePath)).toEqual([
		{
			author: "Sam",
			date: "2026-03-01T09:30:00",
			text: "Check this\nPlease",
			replies: [{ author: "Kim", date: "2026-03-02T10:00:00", text: "Done" }],
		},
	]);
});

it("reads the comments that older programs write", () => {
	const authors = withXml(start, mainPart(start), "commentAuthors", PARTS.commentAuthors);
	const pack = withXml(authors, slidePath, "comments", PARTS.olderComments);
	expect(commentThreads(pack, slidePath)).toEqual([
		{ author: "Alex", date: "2010-01-01T00:00:00", text: "Old", replies: [] },
	]);
});

it("finds none on a slide without comments", () => {
	expect(commentThreads(start, slidePath)).toEqual([]);
});
