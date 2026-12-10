import { PDFDict, type PDFDocument, PDFHexString, PDFName, PDFNumber, type PDFRef } from "pdf-lib";
import type { OutlineEntry } from "./read-outline.ts";

/** A bookmark to write: its title, the index of its page and the bookmarks it holds. */
export interface OutlineNode extends OutlineEntry {
	children?: OutlineNode[];
}

function linkItems(pdf: PDFDocument, refs: PDFRef[], index: number): void {
	const item = pdf.context.lookup(refs[index], PDFDict);
	const prev = refs[index - 1];
	const next = refs[index + 1];
	if (prev) item.set(PDFName.of("Prev"), prev);
	if (next) item.set(PDFName.of("Next"), next);
}

function placedNodes(pageRefs: PDFRef[], nodes: OutlineNode[]) {
	return nodes.flatMap((node) => {
		const ref = pageRefs[node.index];
		return ref ? [{ node, ref }] : [];
	});
}

/** Writes `nodes` as the items under `parent`, sets its First, Last and Count, and returns how
 * many items it holds. */
function writeItems(
	pdf: PDFDocument,
	pageRefs: PDFRef[],
	parent: { ref: PDFRef; dict: PDFDict },
	nodes: OutlineNode[],
): number {
	const placed = placedNodes(pageRefs, nodes);
	const refs = placed.map(({ node, ref }) => {
		const dict = pdf.context.obj({
			Title: PDFHexString.fromText(node.title),
			Parent: parent.ref,
			Dest: [ref, PDFName.of("Fit")],
		});
		const itemRef = pdf.context.register(dict);
		writeItems(pdf, pageRefs, { ref: itemRef, dict }, node.children ?? []);
		return itemRef;
	});
	for (const index of refs.keys()) linkItems(pdf, refs, index);
	const first = refs[0];
	const last = refs.at(-1);
	if (first && last) {
		parent.dict.set(PDFName.of("First"), first);
		parent.dict.set(PDFName.of("Last"), last);
		parent.dict.set(PDFName.of("Count"), PDFNumber.of(refs.length));
	}
	return refs.length;
}

/** Replaces the bookmarks of `pdf` with `nodes`, each pointing to its page. */
export function writeOutline(pdf: PDFDocument, nodes: OutlineNode[]): void {
	const pageRefs = pdf.getPages().map((page) => page.ref);
	const rootRef = pdf.context.nextRef();
	const root = pdf.context.obj({ Type: "Outlines" });
	if (writeItems(pdf, pageRefs, { ref: rootRef, dict: root }, nodes) === 0) {
		pdf.catalog.delete(PDFName.of("Outlines"));
		return;
	}
	pdf.context.assign(rootRef, root);
	pdf.catalog.set(PDFName.of("Outlines"), rootRef);
}
