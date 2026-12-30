import { addSlide } from "./add-slide.ts";
import { type BuiltInTheme, OPENWARE } from "./built-in-themes.ts";
import { withVariant } from "./change-masters.ts";
import { addMaster, plainLevels, USUAL_SIZE } from "./new-master.ts";
import {
	emptyPackage,
	type OfficePackage,
	relateParts,
	withContentType,
	withPart,
} from "./package.ts";
import { mainPart, readPresentation } from "./presentation.ts";
import { SHEET_NAMESPACES } from "./sheet-xml.ts";
import type { Variant } from "./theme-variant.ts";
import { element, type XmlElement } from "./xml.ts";

const MAIN = "ppt/presentation.xml";
/** The first slide of a new presentation, to which nobody else can add one yet. */
const FIRST_SLIDE = "ppt/slides/slide1.xml";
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

/** The package of a presentation without slides: a built-in theme, one slide master and its eleven layouts, at 960 x 540 pt. */
export function newPresentationPackage(theme: BuiltInTheme = OPENWARE): OfficePackage {
	let pack = withPart(emptyPackage(), MAIN, presentationXml());
	pack = withContentType(pack, MAIN, MAIN_TYPE);
	pack = relateParts(pack, "", "officeDocument", MAIN).pack;
	const master = addMaster(pack, theme);
	return relateParts(master.pack, MAIN, "theme", master.theme).pack;
}

/** The package of a new presentation in a variant of a built-in theme, holding one empty Title Slide. */
export function titleSlidePackage(
	theme: BuiltInTheme = OPENWARE,
	variant: Variant = 1,
): OfficePackage {
	const start = newPresentationPackage(theme);
	const [master] = readPresentation(start).masters;
	if (master === undefined) return start;
	const pack = withVariant(start, master.path, variant);
	const layout = readPresentation(pack).masters[0]?.layouts[0];
	return layout === undefined ? pack : addSlide(pack, layout, 0, FIRST_SLIDE).pack;
}

/** The package of a template or show as that of a presentation, which a save writes as a .pptx. */
export function asPresentation(pack: OfficePackage): OfficePackage {
	return withContentType(pack, mainPart(pack), MAIN_TYPE);
}
