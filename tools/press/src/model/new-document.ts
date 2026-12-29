import { builtInStyles } from "./built-in-styles.ts";
import { builtInTheme } from "./built-in-themes.ts";
import {
	emptyPackage,
	type OfficePackage,
	readPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { readTheme } from "./theme.ts";
import { childrenNamed, element, findChild, withChildren, type XmlElement } from "./xml.ts";

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
/** How the content types of WordprocessingML's parts start. */
export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";
/** Where a document that Press makes has its theme, and the content type of such a part. */
export const THEME_PART = "word/theme/theme1.xml";
export const THEME_TYPE = "application/vnd.openxmlformats-officedocument.theme+xml";
const MAIN = "word/document.xml";

/** The setting that has other editors lay the document out by their latest rules. */
const LAYOUT_RULES = {
	"w:name": "compatibilityMode",
	"w:uri": "http://schemas.microsoft.com/office/word",
	"w:val": 15,
};

/** One empty paragraph on A4 paper with margins of 72 pt. */
function mainPart(): XmlElement {
	const margins = {
		"w:top": 1440,
		"w:right": 1440,
		"w:bottom": 1440,
		"w:left": 1440,
		"w:header": 708,
		"w:footer": 708,
		"w:gutter": 0,
	};
	const section = element("w:sectPr", {}, [
		element("w:pgSz", { "w:w": 11_906, "w:h": 16_838 }),
		element("w:pgMar", margins),
		element("w:cols", { "w:space": 708 }),
	]);
	return element("w:document", { "xmlns:w": WORD, "xmlns:r": RELATIONSHIPS }, [
		element("w:body", {}, [element("w:p"), section]),
	]);
}

function settingsPart(): XmlElement {
	return element("w:settings", { "xmlns:w": WORD }, [
		element("w:defaultTabStop", { "w:val": 720 }),
		element("w:characterSpacingControl", { "w:val": "doNotCompress" }),
		element("w:compat", {}, [element("w:compatSetting", LAYOUT_RULES)]),
	]);
}

/** The package of a new document: one empty Normal paragraph in the Openware theme. */
export function newDocumentPackage(): OfficePackage {
	const theme = builtInTheme("Openware");
	const parts = [
		["styles", "word/styles.xml", `${WORD_TYPE}.styles+xml`, builtInStyles(readTheme(theme), WORD)],
		["settings", "word/settings.xml", `${WORD_TYPE}.settings+xml`, settingsPart()],
		["theme", THEME_PART, THEME_TYPE, theme],
	] as const;
	let pack = withPart(emptyPackage(), MAIN, mainPart());
	pack = withContentType(pack, MAIN, `${WORD_TYPE}.document.main+xml`);
	pack = relateParts(pack, "", "officeDocument", MAIN).pack;
	for (const [kind, path, type, root] of parts) {
		pack = withContentType(withPart(pack, path, root), path, type);
		pack = relateParts(pack, MAIN, kind, path).pack;
	}
	return pack;
}

/** The package of a new document with other blocks in place of its empty paragraph, and with another page where one is given. */
export function withBody(
	pack: OfficePackage,
	blocks: readonly XmlElement[],
	page?: XmlElement,
): OfficePackage {
	const root = readPart(pack, MAIN);
	const section = page ? [page] : childrenNamed(findChild(root, "w:body"), "w:sectPr");
	const body = element("w:body", {}, [...blocks, ...section]);
	return withPart(pack, MAIN, withChildren(root, [body]));
}
