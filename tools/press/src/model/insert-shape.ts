import { anchorOn } from "./anchor-on-page.ts";
import { withHeaderAt } from "./blank-headers.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { type DrawnFrame, drawnShape } from "./drawn-shape.ts";
import type { Change } from "./edit-text.ts";
import { paragraphTop } from "./float-position.ts";
import { floatingObject } from "./floating-object.ts";
import { type HeaderSide, headerIn } from "./header-place.ts";
import { insertedAt } from "./insert-runs.ts";
import type { LaidPage } from "./layout.ts";
import { newObject } from "./new-object.ts";
import type { OpenDocument } from "./open-document.ts";
import { storyAt } from "./places.ts";
import { cursorAt } from "./selection.ts";
import { galleryShape, type ShapeId, shapeObjectName } from "./shape-gallery.ts";

/** How far text that wraps around a new shape stays from its sides, in points. */
const GAP = 9;

/** Draws a shape in front of the text of a page, or of the header or footer of it that is edited, and selects it alone, or puts the cursor in a text box. */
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
		down: {
			from: line ? "paragraph" : "page",
			offset: frame.top - (line ? paragraphTop(line) : 0),
		},
		...{ width: frame.width, height: frame.height, gap: GAP },
		shape: drawnShape(galleryShape(id), frame),
	});
	const { name } = identity;
	const { isTextBox } = galleryShape(id);
	return {
		name,
		pack: changeParagraphs(document, new Map([[block, insertedAt(0, [run])]])),
		selection: isTextBox
			? cursorAt({ in: { object: name }, paragraph: 1, offset: 0 })
			: { kind: "objects", names: [name] },
	};
}
