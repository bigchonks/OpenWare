import { sized } from "./layout-patterns.ts";
import { COLOUR_MAP, FOOTER_SIZE, frameXml, numberParagraph, plainLevels } from "./new-master.ts";
import { pageSize, withNotesLayout } from "./notes-layout.ts";
import {
	freePartPath,
	type OfficePackage,
	readPart,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { placeholderName } from "./placeholder.ts";
import { mainPart, readPresentation } from "./presentation.ts";
import { placeholderShape, SHEET_NAMESPACES, shapeTree } from "./sheet-xml.ts";
import { element, withElements, type XmlElement } from "./xml.ts";

const PRESENTATION_TYPE = "application/vnd.openxmlformats-officedocument.presentationml";
const THEME_TYPE = "application/vnd.openxmlformats-officedocument.theme+xml";

/** The size of notes, in hundredths of a point. */
const NOTES_SIZE = 1200;

/** The page that the placeholders are placed for: 540 x 720 pt, in EMU. */
const USUAL_PAGE = { cx: 6_858_000, cy: 9_144_000 };

/** A placeholder of a notes or handout master. */
interface PagePlaceholder {
	readonly type: string;
	readonly size?: "quarter";
	/** Its left, top, width and height on the usual page, in EMU. */
	readonly frame: readonly [number, number, number, number];
	/** The end of its frame that its text is at, for one at the foot of the page. */
	readonly anchor?: "b";
	/** The side that its text is at, for one in a corner of the page. */
	readonly align?: "l" | "r";
}

/** The placeholders at the top of a page, and those at its foot. */
const HEADERS: readonly PagePlaceholder[] = [
	{ type: "hdr", size: "quarter", frame: [0, 0, 2_971_800, 458_788], align: "l" },
	{ type: "dt", frame: [3_884_613, 0, 2_971_800, 458_788], align: "r" },
];
const FOOTERS: readonly PagePlaceholder[] = [
	{
		type: "ftr",
		size: "quarter",
		frame: [0, 8_685_213, 2_971_800, 458_787],
		anchor: "b",
		align: "l",
	},
	{
		type: "sldNum",
		size: "quarter",
		frame: [3_884_613, 8_685_213, 2_971_800, 458_787],
		anchor: "b",
		align: "r",
	},
];

/** The slide's picture and the notes, which a notes page has between them. */
const NOTES: readonly PagePlaceholder[] = [
	{ type: "sldImg", frame: [685_800, 1_143_000, 5_486_400, 3_086_100] },
	{ type: "body", size: "quarter", frame: [685_800, 4_400_550, 5_486_400, 3_600_450] },
];

/** A master of pages that are no slides, of which a presentation has at most one of each kind. */
interface PageMaster {
	/** What the relationship to it is called, as its content type and its parts are. */
	readonly kind: "notesMaster" | "handoutMaster";
	/** Its placeholders in the order of their p:ph's idx. */
	readonly placeholders: readonly PagePlaceholder[];
	/** What its root element holds after its colour map. */
	readonly styles: readonly XmlElement[];
}

const NOTES_MASTER: PageMaster = {
	kind: "notesMaster",
	placeholders: [...HEADERS, ...NOTES, ...FOOTERS],
	styles: [element("p:notesStyle", {}, plainLevels(NOTES_SIZE))],
};

const HANDOUT_MASTER: PageMaster = {
	kind: "handoutMaster",
	placeholders: [...HEADERS, ...FOOTERS],
	styles: [],
};

/** A placeholder's paragraph: the page number's field, and nothing in the others. */
function paragraphOf(type: string): XmlElement {
	return type === "sldNum" ? numberParagraph() : element("a:p");
}

function masterShape(
	{ type, size, frame, anchor, align }: PagePlaceholder,
	index: number,
): XmlElement {
	const levels = align === undefined ? [] : [sized(FOOTER_SIZE, { algn: align })];
	const text = [
		element("a:bodyPr", { anchor }),
		element("a:lstStyle", {}, levels),
		paragraphOf(type),
	];
	return placeholderShape({
		id: index + 2,
		name: type === "body" ? "Notes Placeholder" : placeholderName({ type, index, vertical: false }),
		mark: element("p:ph", { type, sz: size, idx: index === 0 ? undefined : index }),
		properties: [frameXml(frame), element("a:prstGeom", { prst: "rect" }, [element("a:avLst")])],
		...(type === "sldImg" ? {} : { text }),
	});
}

function masterXml({ kind, placeholders, styles }: PageMaster): XmlElement {
	const background = element("p:bg", {}, [
		element("p:bgRef", { idx: 1001 }, [element("a:schemeClr", { val: "bg1" })]),
	]);
	return element(`p:${kind}`, SHEET_NAMESPACES, [
		element("p:cSld", {}, [background, shapeTree(placeholders.map(masterShape))]),
		element("p:clrMap", COLOUR_MAP),
		...styles,
	]);
}

/** The master laid out for the presentation's notes pages and slides. */
function fittedMaster(pack: OfficePackage, master: PageMaster): XmlElement {
	const { size, notesSize } = readPresentation(pack);
	return withNotesLayout(masterXml(master), {
		from: USUAL_PAGE,
		page: pageSize(notesSize),
		slide: pageSize(size),
	});
}

/** The path of a part that a presentation has one of. Two people who both add it add the same one. */
function singlePath(pack: OfficePackage, prefix: string): string {
	const usual = `${prefix}1.xml`;
	return pack.parts.has(usual) ? freePartPath(pack, prefix) : usual;
}

/** Adds a theme part for a master of a kind, which has one of its own: a copy of the first slide master's. Gives its path too. */
function addTheme(
	start: OfficePackage,
	kind: PageMaster["kind"],
): { pack: OfficePackage; path: string } {
	const [slideMaster] = readPresentation(start).masters;
	const source = relatedPart(start, slideMaster?.path ?? "", "theme") ?? "";
	const path = singlePath(start, `ppt/theme/${kind}Theme`);
	const pack = withPart(start, path, readPart(start, source));
	return { pack: withContentType(pack, path, THEME_TYPE), path };
}

/** Lists the master of a kind that the main part has the relationship `id` to. */
function listMaster(pack: OfficePackage, kind: PageMaster["kind"], id: string): OfficePackage {
	const main = mainPart(pack);
	const list = element(`p:${kind}IdLst`, {}, [element(`p:${kind}Id`, { "r:id": id })]);
	const root = withElements(readPart(pack, main), {
		order: ["p:sldMasterIdLst", "p:notesMasterIdLst", "p:handoutMasterIdLst"],
		replaced: [list.name],
		added: [list],
	});
	return withPart(pack, main, root);
}

/** The package with a master of a kind, the usual one where it has none, and that master's path. */
function withPageMaster(
	start: OfficePackage,
	master: PageMaster,
): { pack: OfficePackage; path: string } {
	const { kind } = master;
	const known = relatedPart(start, mainPart(start), kind);
	if (known !== undefined) return { pack: start, path: known };
	const theme = addTheme(start, kind);
	const path = singlePath(theme.pack, `ppt/${kind}s/${kind}`);
	let pack = withPart(theme.pack, path, fittedMaster(start, master));
	pack = withContentType(pack, path, `${PRESENTATION_TYPE}.${kind}+xml`);
	pack = relateParts(pack, path, "theme", theme.path).pack;
	const related = relateParts(pack, mainPart(pack), kind, path);
	return { pack: listMaster(related.pack, kind, related.id), path };
}

/** The package with a notes master, the usual one where it has none, and that master's path. */
export function withNotesMaster(start: OfficePackage): { pack: OfficePackage; path: string } {
	return withPageMaster(start, NOTES_MASTER);
}

/** The package with a handout master, the usual one where it has none, and that master's path. */
export function withHandoutMaster(start: OfficePackage): { pack: OfficePackage; path: string } {
	return withPageMaster(start, HANDOUT_MASTER);
}
