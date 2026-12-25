import { COLOUR_MAP, frameXml, numberParagraph, plainLevels } from "./new-master.ts";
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

const MASTER_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml";
const THEME_TYPE = "application/vnd.openxmlformats-officedocument.theme+xml";

/** The size of notes, in hundredths of a point. */
const NOTES_SIZE = 1200;

/** The page that the placeholders are placed for: 540 x 720 pt, in EMU. */
const USUAL_PAGE = { cx: 6_858_000, cy: 9_144_000 };

/** The placeholders of a notes master in the order of their p:ph's idx, each with its frame on the usual page, in EMU. */
const PLACEHOLDERS = [
	{ type: "hdr", size: "quarter", frame: [0, 0, 2_971_800, 458_788] },
	{ type: "dt", size: undefined, frame: [3_884_613, 0, 2_971_800, 458_788] },
	{ type: "sldImg", size: undefined, frame: [685_800, 1_143_000, 5_486_400, 3_086_100] },
	{ type: "body", size: "quarter", frame: [685_800, 4_400_550, 5_486_400, 3_600_450] },
	{ type: "ftr", size: "quarter", frame: [0, 8_685_213, 2_971_800, 458_787] },
	{ type: "sldNum", size: "quarter", frame: [3_884_613, 8_685_213, 2_971_800, 458_787] },
] as const;

/** A placeholder's paragraph: the page number's field, and nothing in the others. */
function paragraphOf(type: string): XmlElement {
	return type === "sldNum" ? numberParagraph() : element("a:p");
}

function masterShape(
	{ type, size, frame }: (typeof PLACEHOLDERS)[number],
	index: number,
): XmlElement {
	const text = [element("a:bodyPr"), element("a:lstStyle"), paragraphOf(type)];
	return placeholderShape({
		id: index + 2,
		name: type === "body" ? "Notes Placeholder" : placeholderName({ type, index, vertical: false }),
		mark: element("p:ph", { type, sz: size, idx: index === 0 ? undefined : index }),
		properties: [frameXml(frame), element("a:prstGeom", { prst: "rect" }, [element("a:avLst")])],
		...(type === "sldImg" ? {} : { text }),
	});
}

function masterXml(): XmlElement {
	const background = element("p:bg", {}, [
		element("p:bgRef", { idx: 1001 }, [element("a:schemeClr", { val: "bg1" })]),
	]);
	return element("p:notesMaster", SHEET_NAMESPACES, [
		element("p:cSld", {}, [background, shapeTree(PLACEHOLDERS.map(masterShape))]),
		element("p:clrMap", COLOUR_MAP),
		element("p:notesStyle", {}, plainLevels(NOTES_SIZE)),
	]);
}

/** The master laid out for the presentation's notes pages and slides. */
function fittedMaster(pack: OfficePackage): XmlElement {
	const { size, notesSize } = readPresentation(pack);
	return withNotesLayout(masterXml(), {
		from: USUAL_PAGE,
		page: pageSize(notesSize),
		slide: pageSize(size),
	});
}

/** Adds a theme part for a notes master, which has one of its own: a copy of the first slide master's. Gives its path too. */
function addTheme(start: OfficePackage): { pack: OfficePackage; path: string } {
	const [slideMaster] = readPresentation(start).masters;
	const source = relatedPart(start, slideMaster?.path ?? "", "theme") ?? "";
	const path = freePartPath(start, "ppt/theme/theme");
	const pack = withPart(start, path, readPart(start, source));
	return { pack: withContentType(pack, path, THEME_TYPE), path };
}

/** Lists the notes master that the main part has the relationship `id` to. */
function listMaster(pack: OfficePackage, id: string): OfficePackage {
	const main = mainPart(pack);
	const list = element("p:notesMasterIdLst", {}, [element("p:notesMasterId", { "r:id": id })]);
	const root = withElements(readPart(pack, main), {
		order: ["p:sldMasterIdLst", "p:notesMasterIdLst"],
		replaced: ["p:notesMasterIdLst"],
		added: [list],
	});
	return withPart(pack, main, root);
}

/** The package with a notes master, the usual one where it has none, and that master's path. */
export function withNotesMaster(start: OfficePackage): { pack: OfficePackage; path: string } {
	const known = relatedPart(start, mainPart(start), "notesMaster");
	if (known !== undefined) return { pack: start, path: known };
	const theme = addTheme(start);
	const path = freePartPath(theme.pack, "ppt/notesMasters/notesMaster");
	let pack = withPart(theme.pack, path, fittedMaster(start));
	pack = withContentType(pack, path, MASTER_TYPE);
	pack = relateParts(pack, path, "theme", theme.path).pack;
	const related = relateParts(pack, mainPart(pack), "notesMaster", path);
	return { pack: listMaster(related.pack, related.id), path };
}
