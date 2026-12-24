import { OPENWARE } from "./built-in-themes.ts";
import { addMaster, plainLevels, USUAL_SIZE } from "./new-master.ts";
import {
	emptyPackage,
	type OfficePackage,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { SHEET_NAMESPACES } from "./sheet-xml.ts";
import { element, type XmlElement } from "./xml.ts";

const MAIN = "ppt/presentation.xml";
const MAIN_TYPE =
	"application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";

/** The main part's root element, without slide masters or slides. */
function presentationXml(): XmlElement {
	return element("p:presentation", { ...SHEET_NAMESPACES, saveSubsetFonts: 1 }, [
		element("p:sldMasterIdLst"),
		element("p:sldIdLst"),
		element("p:sldSz", USUAL_SIZE),
		element("p:notesSz", { cx: 6_858_000, cy: 9_144_000 }),
		element("p:defaultTextStyle", {}, plainLevels(1800)),
	]);
}

/** The package of a presentation without slides: the Openware theme, one slide master and its eleven layouts, at 960 x 540 pt. */
export function newPresentationPackage(): OfficePackage {
	let pack = withPart(emptyPackage(), MAIN, presentationXml());
	pack = withContentType(pack, MAIN, MAIN_TYPE);
	pack = relateParts(pack, "", "officeDocument", MAIN).pack;
	const master = addMaster(pack, OPENWARE);
	return relateParts(master.pack, MAIN, "theme", master.theme).pack;
}
