import { withHeaderAt } from "./blank-headers.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { type DrawnFrame, drawnShape } from "./drawn-shape.ts";
import type { Change } from "./edit-text.ts";
import { floatingObject } from "./floating-object.ts";
import { type HeaderSide, headerIn } from "./header-place.ts";
import { insertedAt } from "./insert-runs.ts";
import type { LaidPage, PlacedLine } from "./layout.ts";
import { newObject } from "./new-object.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphIn, sameWhere, storyAt } from "./places.ts";
import { galleryShape, type ShapeId, shapeObjectName } from "./shape-gallery.ts";
import type { ParagraphBlock, Story } from "./stories.ts";

/** How far text that wraps around a new shape stays from its sides, in points. */
const GAP = 9;

/** What a new shape is anchored to, and the line that its place is measured from, or undefined for the page's corner. */
interface Anchor {
	readonly block: ParagraphBlock;
	readonly line: PlacedLine | undefined;
}

/** The paragraph that a shape with its top edge at `top` is anchored to: the last one of a text that starts above that on the page, or else the first one there. */
function anchorOn(lines: readonly PlacedLine[], story: Story, top: number): Anchor {
	const own = lines.filter(({ box }) => sameWhere(box.block.story.where, story.where));
	const starts = own.filter(({ box }) => box.line.start === 0);
	// A page that a table fills shows nothing of the text itself.
	const line = starts.findLast((each) => each.top < top) ?? starts[0] ?? own[0] ?? lines[0];
	return { block: line?.box.block ?? paragraphIn(story, 1), line };
}

/** Draws a shape in front of the text of a page, or of the header or footer of it that is edited, and selects it alone. */
export function insertShape(
	before: OpenDocument,
	id: ShapeId,
	{ page, side, frame }: { page: LaidPage; side: HeaderSide | "body"; frame: DrawnFrame },
): Change & { readonly name: string } {
	const where = side === "body" ? null : headerIn(page[side].place);
	const document = withHeaderAt(before, where);
	const { block, line } = anchorOn(page[side].lines, storyAt(document, where), frame.top);
	const identity = newObject(document, shapeObjectName(id));
	const run = floatingObject({
		identity,
		across: { from: line ? "column" : "page", offset: frame.left - (line?.left ?? 0) },
		down: { from: line ? "paragraph" : "page", offset: frame.top - (line?.top ?? 0) },
		...{ width: frame.width, height: frame.height, gap: GAP },
		shape: drawnShape(galleryShape(id), frame),
	});
	return {
		name: identity.name,
		pack: changeParagraphs(document, new Map([[block, insertedAt(0, [run])]])),
		selection: { kind: "objects", names: [identity.name] },
	};
}
