import {
	type PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	PDFOperator,
	PDFOperatorNames,
	type PDFPage,
	type PDFRef,
} from "pdf-lib";
import type { Canvas } from "./pdf-canvas.ts";

/** What a tag tells of an element besides its type. */
export interface TagDetails {
	/** What stands for a picture where it is read aloud. */
	readonly alt?: string;
	/** What a header cell is the header of. */
	readonly scope?: "Column";
	readonly columns?: number;
	readonly rows?: number;
}

/** Something drawn on a page: a stretch of its drawing by its number, or an annotation. */
type Content =
	| { readonly page: PDFPage; readonly number: number }
	| { readonly page: PDFPage; readonly annotation: PDFRef };

/** The elements that keep the ones inside them that hold nothing, so that a table stays a grid. */
const KEEPING = new Set(["Table", "TR"]);

/** An element of the structure of a tagged PDF, such as a paragraph. */
export class Tag {
	/** Its structure type, such as P or H1. */
	readonly type: string;
	readonly details: TagDetails;
	readonly inside: (Tag | Content)[] = [];

	constructor(type: string, details: TagDetails = {}) {
		this.type = type;
		this.details = details;
	}

	/** Puts an element at the end of this one, and returns it. */
	add(type: string, details?: TagDetails): Tag {
		const tag = new Tag(type, details);
		this.inside.push(tag);
		return tag;
	}

	/** Puts an element after one that this holds, or at its end where it does not hold that, and returns it. */
	addAfter(before: Tag, type: string): Tag {
		const at = this.inside.indexOf(before);
		const tag = new Tag(type);
		this.inside.splice(at < 0 ? this.inside.length : at + 1, 0, tag);
		return tag;
	}

	/** Whether something is drawn for it or for an element inside it. */
	holdsAny(): boolean {
		return this.inside.some((each) => !(each instanceof Tag) || each.holdsAny());
	}
}

/** Tells which element of the structure each thing drawn is part of. */
export class PdfTags {
	readonly root = new Tag("Document");
	private readonly pdf: PDFDocument;
	private readonly isOn: boolean;
	/** The elements of the numbered drawing of each page. */
	private readonly numbered = new Map<PDFPage, Tag[]>();
	/** What each number of the parent tree leads to: the elements on a page, or that of an annotation. */
	private readonly parents: (readonly Tag[] | Tag)[] = [];
	private readonly refs = new Map<Tag, PDFRef>();

	constructor(pdf: PDFDocument, isOn: boolean) {
		this.pdf = pdf;
		this.isOn = isOn;
	}

	/** Draws what is part of an element, or what is no part of the text where that is undefined. Such drawing never holds other. */
	mark(canvas: Canvas, tag: Tag | undefined, draw: () => void): void {
		if (!this.isOn) {
			draw();
			return;
		}
		if (tag === undefined) {
			const artifact = [PDFName.of("Artifact")];
			canvas.marked(PDFOperator.of(PDFOperatorNames.BeginMarkedContent, artifact), draw);
			return;
		}
		const { page } = canvas;
		const tags = this.numbered.get(page) ?? [];
		const number = tags.length;
		const properties = [PDFName.of(tag.type), `<</MCID ${number}>>`];
		const start = PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, properties);
		if (!canvas.marked(start, draw)) return;
		this.numbered.set(page, [...tags, tag]);
		tag.inside.push({ page, number });
	}

	/** Makes an annotation part of an element, and returns its number in the parent tree. */
	annotate(page: PDFPage, annotation: PDFRef, tag: Tag | undefined): number | undefined {
		if (!this.isOn || tag === undefined) return undefined;
		tag.inside.push({ page, annotation });
		this.parents.push(tag);
		return this.parents.length - 1;
	}

	/** Writes the structure to the PDF, whose text is in a language. */
	finish(language: string): void {
		const { catalog, context } = this.pdf;
		catalog.set(PDFName.of("Lang"), PDFHexString.fromText(language));
		if (!this.isOn) return;
		for (const [{ node }, tags] of this.numbered) {
			node.set(PDFName.of("StructParents"), context.obj(this.parents.length));
			node.set(PDFName.of("Tabs"), PDFName.of("S"));
			this.parents.push(tags);
		}
		const root = context.nextRef();
		const document = this.write(this.root, root);
		const refsOf = (tag: Tag) => this.refs.get(tag) ?? document;
		const numbers = this.parents.flatMap((held, at) => [
			at,
			held instanceof Tag ? refsOf(held) : held.map(refsOf),
		]);
		const tree = { Type: "StructTreeRoot", K: [document], ParentTree: { Nums: numbers } };
		const next = { ParentTreeNextKey: this.parents.length };
		context.assign(root, context.obj({ ...tree, ...next }));
		catalog.set(PDFName.of("StructTreeRoot"), root);
		catalog.set(PDFName.of("MarkInfo"), context.obj({ Marked: true }));
	}

	/** Writes an element and those inside it that hold something. */
	private write(tag: Tag, parent: PDFRef): PDFRef {
		const { context } = this.pdf;
		const ref = context.nextRef();
		this.refs.set(tag, ref);
		const keepsAll = KEEPING.has(tag.type);
		const kept = tag.inside.filter((each) => keepsAll || !(each instanceof Tag) || each.holdsAny());
		const inside = kept.map((each) =>
			each instanceof Tag ? this.write(each, ref) : this.writeContent(each),
		);
		const { alt } = tag.details;
		const attributes = tableAttributes(tag.details);
		const element = context.obj({
			...{ Type: "StructElem", S: tag.type, P: parent, K: inside },
			...(alt === undefined ? {} : { Alt: PDFHexString.fromText(alt) }),
			...(attributes === undefined ? {} : { A: attributes }),
		});
		context.assign(ref, element);
		return ref;
	}

	private writeContent(content: Content): PDFDict {
		const pointer =
			"number" in content
				? { Type: "MCR", MCID: content.number }
				: { Type: "OBJR", Obj: content.annotation };
		return this.pdf.context.obj({ ...pointer, Pg: content.page.ref });
	}
}

/** What the tag of a cell tells of its place in the table, or undefined for nothing. */
function tableAttributes({ scope, columns = 1, rows = 1 }: TagDetails) {
	if (scope === undefined && columns === 1 && rows === 1) return undefined;
	return {
		O: "Table",
		...(scope === undefined ? {} : { Scope: scope }),
		...(columns === 1 ? {} : { ColSpan: columns }),
		...(rows === 1 ? {} : { RowSpan: rows }),
	};
}
