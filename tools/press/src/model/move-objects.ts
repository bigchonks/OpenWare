import { carryDrawings } from "./carry-drawings.ts";
import { changeParagraphs, changeWithin } from "./change-paragraphs.ts";
import { copyObjects } from "./copy-objects.ts";
import { type FloatOffsets, withOffsets } from "./float-position.ts";
import { liftedRun } from "./lifted-run.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import type { ParagraphBlock } from "./stories.ts";
import { changeInside } from "./with-nodes.ts";
import type { XmlElement } from "./xml.ts";

/** A floating object with the paragraph it is anchored to next, and its place measured from there. */
export interface ObjectMove {
	readonly anchored: AnchoredDrawing;
	readonly block: ParagraphBlock;
	readonly offsets: FloatOffsets;
}

/** What the w:drawing of an object becomes at its new place. */
function placed({ anchored, offsets }: ObjectMove): (own: XmlElement) => XmlElement {
	return (own) => changeInside(own, (anchor) => withOffsets(anchor, anchored.drawing, offsets));
}

function staysAnchored({ anchored, block }: ObjectMove): boolean {
	return anchored.paragraph.element === block.element;
}

/** Moves floating objects to other places. That is no change to the text, so none of it is tracked. */
export function moveObjects(document: OpenDocument, moves: readonly ObjectMove[]): OfficePackage {
	const inPlace = moves.filter(staysAnchored).map((move) => {
		const { element, paragraph } = move.anchored;
		return [{ element, story: paragraph.story }, placed(move)] as const;
	});
	const leaving = moves.filter((move) => !staysAnchored(move));
	const arriving = leaving.flatMap((move) => {
		const { element, paragraph } = move.anchored;
		const run = liftedRun(paragraph.element, element);
		if (run === undefined) return [];
		const drawn = changeWithin(run, new Map([[element, placed(move)]]));
		return [{ block: move.block, offset: 0, runs: [drawn] }];
	});
	const carried = carryDrawings(
		leaving.map(({ anchored }) => anchored),
		arriving,
	);
	return changeParagraphs(document, new Map([...inPlace, ...carried]));
}

/** Puts copies of floating objects at other places, in front of all others, and tells their names. */
export function copyFloating(
	document: OpenDocument,
	moves: readonly ObjectMove[],
): { readonly pack: OfficePackage; readonly names: string[] } {
	const changes = new Map(moves.map((move) => [move.anchored.element, placed(move)]));
	const objects = moves.map(({ anchored }) => anchored);
	const copies = copyObjects(document, objects, changes);
	const arriving = moves.map(({ anchored, block }) => {
		const runs = copies.flatMap(({ source, run }) => (source === anchored ? [run] : []));
		return { block, offset: 0, runs };
	});
	return {
		pack: changeParagraphs(document, carryDrawings([], arriving)),
		names: copies.map(({ name }) => name),
	};
}
