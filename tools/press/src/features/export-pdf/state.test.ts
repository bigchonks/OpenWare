import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import {
	decodeFromBase64,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFRawStream,
	PDFString,
} from "pdf-lib";
import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { Cancelled } from "../../model/command.ts";
import { cancelExport, progress } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const NOTE_AND_LIST = "First\nSecond";

async function newSession(text: string): Promise<Session> {
	const session = await createSession();
	await session.run("text.type", { text });
	return session;
}

const DRAWINGS = "http://schemas.openxmlformats.org/drawingml/2006";
const RELATED = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SHAPES = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";

/** A picture of one transparent pixel. */
const PIXEL =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** An object in line, 100 points wide and 50 high. */
function drawing(kind: string, alt: string, content: string): string {
	const uri = `${DRAWINGS}/${kind}`;
	return `<w:p><w:r><w:drawing><wp:inline xmlns:wp="${DRAWINGS}/wordprocessingDrawing"><wp:extent cx="1270000" cy="635000"/><wp:docPr id="1" name="Object" descr="${alt}"/><a:graphic xmlns:a="${DRAWINGS}/main"><a:graphicData uri="${uri}">${content}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

const frame = (more: string) =>
	`<a:xfrm${more}><a:off x="0" y="0"/><a:ext cx="1270000" cy="635000"/></a:xfrm>`;

function picture(alt: string, id: string): string {
	const blip = `<pic:blipFill><a:blip xmlns:r="${RELATED}" r:embed="${id}"/></pic:blipFill>`;
	const shape = `<pic:spPr>${frame("")}<a:prstGeom prst="rect"/></pic:spPr>`;
	const content = `<pic:pic xmlns:pic="${DRAWINGS}/picture">${blip}${shape}</pic:pic>`;
	return drawing("picture", alt, content);
}

function shape(alt: string, geometry: string, fill: string): string {
	const line =
		'<a:ln w="12700"><a:solidFill><a:srgbClr val="102030"/></a:solidFill><a:prstDash val="dash"/></a:ln>';
	const look = `${frame(' rot="1800000" flipH="1"')}<a:prstGeom prst="${geometry}"/>${fill}${line}`;
	const text = `<wps:txbx><w:txbxContent><w:p><w:r><w:t>Inside</w:t></w:r></w:p></w:txbxContent></wps:txbx>`;
	return drawing(
		"shape",
		alt,
		`<wps:wsp xmlns:wps="${SHAPES}"><wps:spPr>${look}</wps:spPr>${text}<wps:bodyPr/></wps:wsp>`,
	);
}

/** Opens a document whose body holds `body`, with a picture as rIdPixel and a damaged one as rIdDamaged. */
async function openedWith(body: string): Promise<Session> {
	const session = await createSession();
	const files = unzipSync((await session.save()).bytes);
	const change = (path: string, before: RegExp, after: string) => {
		const text = strFromU8(files[path] ?? new Uint8Array());
		files[path] = strToU8(text.replace(before, after));
	};
	const relation = (id: string, file: string) =>
		`<Relationship Id="${id}" Type="${RELATED}/image" Target="media/${file}"/>`;
	const relations = relation("rIdPixel", "pixel.png") + relation("rIdDamaged", "damaged.png");
	change("word/document.xml", /<w:p\/>|<w:p>.*?<\/w:p>/s, body);
	change("word/_rels/document.xml.rels", /<\/Relationships>/, `${relations}</Relationships>`);
	files["word/media/pixel.png"] = new Uint8Array(decodeFromBase64(PIXEL));
	files["word/media/damaged.png"] = strToU8("no picture");
	await session.open([{ name: "made.docx", bytes: zipSync(files) }]);
	return session;
}

async function exported(session: Session, options = {}): Promise<PDFDocument> {
	const { bytes } = await session.save({ format: "pdf", ...options });
	return PDFDocument.load(bytes, { updateMetadata: false });
}

/** The types of the elements of a PDF's structure, each with those inside it. */
function structureOf(pdf: PDFDocument): string {
	const read = (value: unknown): string => {
		if (!(value instanceof PDFDict)) return "";
		const kids = value.lookup(PDFName.of("K"));
		const inside = kids instanceof PDFArray ? kids.asArray() : [];
		const texts = inside.map((kid) => read(pdf.context.lookup(kid))).filter((each) => each !== "");
		const type = value.lookup(PDFName.of("S"));
		if (!(type instanceof PDFName)) return texts.join(" ");
		const name = type.decodeText();
		return texts.length === 0 ? name : `${name}(${texts.join(" ")})`;
	};
	return read(pdf.catalog.lookup(PDFName.of("StructTreeRoot")));
}

function annotationsOf(pdf: PDFDocument): PDFDict[] {
	return pdf.getPages().flatMap(({ node }) => {
		const all = node.Annots()?.asArray() ?? [];
		return all.map((each) => pdf.context.lookup(each, PDFDict));
	});
}

test("The structure tells headings, lists and tables from other text", async () => {
	const session = await newSession("Title\nOne\nTwo\nAfter");
	await session.run("text.place", { paragraph: 1 });
	await session.run("style.apply", { style: "Heading 1" });
	await session.run("text.select", { paragraph: 2, to: 3 });
	await session.run("style.list-bullet");
	await session.run("text.place", { paragraph: 4 });
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("text.type", { text: "Cell" });
	const structure = structureOf(await exported(session));
	expect(structure).toContain("Document(H1 L(LI(Lbl LBody) LI(Lbl LBody))");
	expect(structure).toContain("Table(TR(TH(P) TH))");
	expect(structureOf(await exported(session, { tags: false }))).toBe("");
});

test("The document's properties are written only when they are asked for", async () => {
	const session = await openedWith("<w:p/>");
	const files = unzipSync((await session.save()).bytes);
	const names =
		'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"';
	const relations = strFromU8(files["_rels/.rels"] ?? new Uint8Array());
	const type =
		"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";
	const relation = `<Relationship Id="rIdCore" Type="${type}" Target="core.xml"/></Relationships>`;
	files["_rels/.rels"] = strToU8(relations.replace("</Relationships>", relation));
	files["core.xml"] = strToU8(
		`<cp:coreProperties ${names}><dc:title>Plan</dc:title><dc:creator>Ana</dc:creator></cp:coreProperties>`,
	);
	await session.open([{ name: "plan.docx", bytes: zipSync(files) }]);
	const pdf = await exported(session);
	expect([pdf.getTitle(), pdf.getAuthor(), pdf.getSubject()]).toEqual(["Plan", "Ana", undefined]);
	const plain = await exported(session, { properties: false });
	expect([plain.getTitle(), plain.getAuthor()]).toEqual([undefined, undefined]);
});

test("Only web pages and mail addresses are linked, whatever characters they hold", async () => {
	const session = await newSession("One two");
	await session.run("text.select", { paragraph: 1, start: 0, end: 3 });
	await session.run("insert.link", { address: "https://example.com/a(b)/é" });
	const [link, ...others] = annotationsOf(await exported(session));
	expect(others).toEqual([]);
	const action = link?.lookup(PDFName.of("A"), PDFDict);
	const address = action?.lookup(PDFName.of("URI"), PDFString);
	expect(address?.decodeText()).toBe("https://example.com/a(b)/%C3%A9");
});

test("Nothing selected, no pages left and a wrong setting are problems", async () => {
	const session = await newSession(NOTE_AND_LIST);
	const problem = async (options: object) => {
		await expect(exported(session, options)).rejects.toThrow();
		return session.state().problem;
	};
	expect(await problem({ range: "selection" })).toBe("Select what to export first.");
	expect(await problem({ parity: "even" })).toBe("The range has no such pages.");
	expect(await problem({ perSheet: 3 })).toBe("perSheet must be one of 1, 2, 4, 6, 8, 16.");
	expect(await problem({ name: "a/b" })).toContain("A file name cannot contain");
	expect(await problem({ range: "pages", pages: "x" })).toContain("from 1 to 1");
});

test("Selected cells and objects are exported alone", async () => {
	const session = await newSession("Above\nBelow");
	await session.run("text.place", { paragraph: 2 });
	await session.run("table.insert", { columns: 3, rows: 3 });
	const cell = { table: 1, row: 2, column: 1 };
	await session.run("text.place", { in: cell, paragraph: 1 });
	await session.run("text.type", { text: "Held" });
	await session.run("table.select", { row: 1, column: 1, toRow: 3, toColumn: 1 });
	const structure = structureOf(await exported(session, { range: "selection" }));
	expect(structure).toBe("Document(Table(TR(TH) TR(TD(P)) TR(TD)))");
	const shapes = await openedWith(`<w:p/>${picture("A pixel", "rIdPixel")}`);
	const [object] = shapes.state().objects;
	await shapes.run("object.select", { objects: [object?.name] });
	const alone = structureOf(await exported(shapes, { range: "selection" }));
	expect(alone).toBe("Document(P(Figure))");
});

test("Objects are drawn with their pictures and alternative texts", async () => {
	const stops = ["FF0000", "0000FF"].map(
		(colour, at) => `<a:gs pos="${at * 100_000}"><a:srgbClr val="${colour}"/></a:gs>`,
	);
	const gradient = `<a:gradFill><a:gsLst>${stops.join("")}</a:gsLst><a:lin ang="5400000"/></a:gradFill>`;
	const session = await openedWith(
		[
			picture("A pixel", "rIdPixel"),
			picture("Lost", "rIdDamaged"),
			shape("A turned ellipse", "ellipse", gradient),
		].join(""),
	);
	const pdf = await exported(session);
	const objects = pdf.context.enumerateIndirectObjects().map(([, object]) => object);
	const alts = objects.flatMap((object) => {
		const alt = object instanceof PDFDict ? object.get(PDFName.of("Alt")) : undefined;
		return alt instanceof PDFHexString ? [alt.decodeText()] : [];
	});
	expect(alts.sort()).toEqual(["A pixel", "A turned ellipse", "Lost"]);
	const pictures = objects.filter(
		(object) =>
			object instanceof PDFRawStream &&
			object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image") &&
			object.dict.has(PDFName.of("SMask")),
	);
	expect(pictures).toHaveLength(1);
	expect(structureOf(pdf)).toContain("Div(P)");
});

test("An export that is cancelled makes no file and no problem", async () => {
	const session = await newSession(NOTE_AND_LIST);
	const made = session.save({ format: "pdf" });
	cancelExport();
	await expect(made).rejects.toBeInstanceOf(Cancelled);
	expect(session.state().problem).toBeNull();
	expect(progress()).toBeNull();
});
