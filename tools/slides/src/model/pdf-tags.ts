import { type PDFDocument, PDFHexString, PDFName, type PDFRef } from "pdf-lib";

/** What a part of a page is to assistive technologies, as PDF's structure names it, such as H1, P or Figure. */
export interface TagKind {
	readonly role: string;
	/** Its alternative text. */
	readonly alt?: string;
}

/** Content of a page, by the number that marks it there. */
interface MarkedContent {
	readonly page: PDFRef;
	readonly number: number;
}

/** An element of the structure, in reading order. */
interface TagNode extends TagKind {
	readonly ref: PDFRef;
	readonly parent: PDFRef;
	readonly children: (TagNode | MarkedContent)[];
}

/** The structure of a tagged PDF, gathered as its pages are drawn. */
export class PdfTags {
	private readonly document: PDFDocument;
	private readonly rootRef: PDFRef;
	private readonly top: TagNode;
	private open: TagNode;
	/** The element of each marked content of each page, in the order of their numbers. */
	private readonly marked: { readonly page: PDFRef; readonly elements: PDFRef[] }[] = [];

	constructor(document: PDFDocument) {
		this.document = document;
		this.rootRef = document.context.nextRef();
		this.top = this.node({ role: "Document" }, this.rootRef);
		this.open = this.top;
	}

	private node(kind: TagKind, parent: PDFRef): TagNode {
		return { ...kind, ref: this.document.context.nextRef(), parent, children: [] };
	}

	/** Starts a page, and gives the number that its StructParents names it by. */
	startPage(page: PDFRef): number {
		this.marked.push({ page, elements: [] });
		return this.marked.length - 1;
	}

	/** Puts the elements that `draw` adds inside of a new one. */
	async inside(kind: TagKind, draw: () => Promise<void>): Promise<void> {
		const outer = this.open;
		const node = this.node(kind, outer.ref);
		outer.children.push(node);
		this.open = node;
		try {
			await draw();
		} finally {
			this.open = outer;
		}
	}

	/** Adds the next content of the last page to the open element, and gives the number to mark it with. */
	markContent(): number {
		const page = this.marked.at(-1);
		if (page === undefined) throw new Error("No page is started");
		const number = page.elements.push(this.open.ref) - 1;
		this.open.children.push({ page: page.page, number });
		return number;
	}

	private writeNode(node: TagNode): void {
		const { context } = this.document;
		const children = node.children.map((child) => {
			if (!("role" in child)) return { Type: "MCR", Pg: child.page, MCID: child.number };
			this.writeNode(child);
			return child.ref;
		});
		const element = context.obj({ Type: "StructElem", S: node.role, P: node.parent, K: children });
		if (node.alt !== undefined) element.set(PDFName.of("Alt"), PDFHexString.fromText(node.alt));
		context.assign(node.ref, element);
	}

	/** Writes the structure into the document. */
	write(): void {
		const { context, catalog } = this.document;
		this.writeNode(this.top);
		const numbers = this.marked.flatMap(({ elements }, page) => [page, elements]);
		const root = context.obj({
			Type: "StructTreeRoot",
			K: this.top.ref,
			ParentTree: { Nums: numbers },
			ParentTreeNextKey: this.marked.length,
		});
		context.assign(this.rootRef, root);
		catalog.set(PDFName.of("StructTreeRoot"), this.rootRef);
		catalog.set(PDFName.of("MarkInfo"), context.obj({ Marked: true }));
	}
}
