import { pageSize, withNotesPages } from "./notes-layout.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { mainPart, readPresentation } from "./presentation.ts";
import { type Scaling, withScaledObjects } from "./scale-objects.ts";
import { withScaledText } from "./scale-text.ts";
import { emuOf } from "./units.ts";
import { element, withAttribute, withElements, type XmlElement } from "./xml.ts";

interface Size {
	readonly width: number;
	readonly height: number;
}

/** How a presentation's pages are set up. Sizes are in points. */
export interface PageSetup {
	readonly size: Size;
	/** What p:sldSz calls the size, if it has a name for it. */
	readonly type: string | undefined;
	readonly notesSize: Size;
	/** The number that the first slide shows. */
	readonly firstNumber: number;
	/** How many times larger the content of the slides becomes. */
	readonly contentScale: number;
}

/** What p:presentation holds before the sizes and as far as them, in order. */
const MAIN_ORDER = [
	"p:sldMasterIdLst",
	"p:notesMasterIdLst",
	"p:handoutMasterIdLst",
	"p:sldIdLst",
	"p:sldSz",
	"p:notesSz",
];

/** The main part's root element with the sizes and the first slide's number. */
function withSetup(root: XmlElement, setup: PageSetup): XmlElement {
	const sized = withElements(root, {
		order: MAIN_ORDER,
		replaced: ["p:sldSz", "p:notesSz"],
		added: [
			element("p:sldSz", { ...pageSize(setup.size), type: setup.type }),
			element("p:notesSz", { ...pageSize(setup.notesSize) }),
		],
	});
	return withAttribute(sized, "firstSlideNum", String(setup.firstNumber));
}

/** The package with the objects and the text of the parts at `paths` scaled. */
function withScaledParts(
	start: OfficePackage,
	paths: readonly string[],
	{ scaling, text }: { readonly scaling: Scaling; readonly text: number },
): OfficePackage {
	return paths.reduce((pack, path) => {
		const root = withScaledObjects(readPart(pack, path), scaling);
		return withPart(pack, path, withScaledText(root, text));
	}, start);
}

/** The package with the slides' content scaled by one factor and centred, and the masters and layouts stretched to the slides' new size, so that new slides fit it. */
function withSlidesScaled(start: OfficePackage, { size, contentScale }: PageSetup): OfficePackage {
	const { size: before, masters, slides } = readPresentation(start);
	const page = pageSize(size);
	const content = {
		across: contentScale,
		down: contentScale,
		left: (page.cx - emuOf(before.width) * contentScale) / 2,
		top: (page.cy - emuOf(before.height) * contentScale) / 2,
	};
	const stretch = {
		across: size.width / before.width,
		down: size.height / before.height,
		left: 0,
		top: 0,
	};
	const patterns = masters.flatMap(({ path, layouts }) => [
		path,
		...layouts.map((layout) => layout.path),
	]);
	const stretched = withScaledParts(start, patterns, { scaling: stretch, text: contentScale });
	const paths = slides.map((slide) => slide.path);
	const scaled = withScaledParts(stretched, paths, { scaling: content, text: contentScale });
	const main = mainPart(start);
	// The text of objects that say nothing of its size follows the presentation's own.
	return withPart(scaled, main, withScaledText(readPart(scaled, main), contentScale));
}

function isSameSize(one: Size, other: Size): boolean {
	return emuOf(one.width) === emuOf(other.width) && emuOf(one.height) === emuOf(other.height);
}

/** The package with its slides and notes pages set up anew, and what they hold laid out for it. */
export function withPageSetup(start: OfficePackage, setup: PageSetup): OfficePackage {
	const before = readPresentation(start);
	const main = mainPart(start);
	const isSameSlide = isSameSize(before.size, setup.size);
	const scaled = isSameSlide ? start : withSlidesScaled(start, setup);
	const pack = withPart(scaled, main, withSetup(readPart(scaled, main), setup));
	if (isSameSlide && isSameSize(before.notesSize, setup.notesSize)) return pack;
	return withNotesPages(pack, main, {
		slides: before.slides.map((slide) => slide.path),
		layout: {
			from: pageSize(before.notesSize),
			page: pageSize(setup.notesSize),
			slide: pageSize(setup.size),
		},
	});
}
