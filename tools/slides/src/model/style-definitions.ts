import {
	findPart,
	type OfficePackage,
	relatedPart,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { mainPart } from "./presentation.ts";
import { MEDIUM_STYLE_2, type PredefinedStyle, styleDefinition } from "./table-styles.ts";
import { childrenNamed, element, withChildren, type XmlElement } from "./xml.ts";

const DRAWING_NAMESPACE = "http://schemas.openxmlformats.org/drawingml/2006/main";
const STYLES_PATH = "ppt/tableStyles.xml";
const STYLES_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml";

/** A presentation's list of table styles, and the presentation with a part for it. */
interface StyleList {
	readonly pack: OfficePackage;
	readonly path: string;
	readonly root: XmlElement;
}

function styleList(pack: OfficePackage): StyleList {
	const main = mainPart(pack);
	const path = relatedPart(pack, main, "tableStyles");
	const root = path === undefined ? undefined : findPart(pack, path);
	if (path !== undefined && root !== undefined) return { pack, path, root };
	const related =
		path === undefined ? relateParts(pack, main, "tableStyles", STYLES_PATH).pack : pack;
	const added = path ?? STYLES_PATH;
	const attributes = { "xmlns:a": DRAWING_NAMESPACE, def: MEDIUM_STYLE_2 };
	return {
		pack: withContentType(related, added, STYLES_TYPE),
		path: added,
		root: element("a:tblStyleLst", attributes),
	};
}

/** The presentation with the definition of a predefined table style in its list, as other applications look for it there. */
export function withStyleDefinition(given: OfficePackage, style: PredefinedStyle): OfficePackage {
	const { pack, path, root } = styleList(given);
	const isThere = childrenNamed(root, "a:tblStyle").some(
		({ attributes }) => attributes.styleId === style.id,
	);
	if (isThere) return given;
	return withPart(pack, path, withChildren(root, [...root.children, styleDefinition(style)]));
}
