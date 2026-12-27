import { t } from "../text.ts";
import { givenText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import type { Preset } from "./preset-outline.ts";

/** How a line ends: with nothing, or with an arrow at its end or at both ends. */
type Arrows = "none" | "end" | "both";

/** How points make a path: as corners, as a curve through them, or as the pointer went. */
export type PathKind = "corners" | "curve" | "scribble";

/** What drawing a shape of the gallery makes. */
export interface GalleryShape {
	readonly preset: Preset;
	/** Of a line or connector, which arrows it has; undefined for a shape. */
	readonly arrows?: Arrows;
	readonly isTextBox?: boolean;
	/** How it is drawn from points that are clicked or dragged through, for one that is not drawn in a frame. */
	readonly path?: PathKind;
	/** Whether it is lines around a space, such as a bracket, which gets no fill. */
	readonly isOpen?: boolean;
}

/** The gallery's shapes by category, in its order. A shape's text in the catalog is shape.<id>. */
const CATEGORIES = {
	lines: {
		line: { preset: "line", arrows: "none" },
		"line-arrow": { preset: "straightConnector1", arrows: "end" },
		"line-arrow-double": { preset: "straightConnector1", arrows: "both" },
		"connector-elbow": { preset: "bentConnector3", arrows: "none" },
		"connector-elbow-arrow": { preset: "bentConnector3", arrows: "end" },
		"connector-elbow-double-arrow": { preset: "bentConnector3", arrows: "both" },
		"connector-curved": { preset: "curvedConnector3", arrows: "none" },
		"connector-curved-arrow": { preset: "curvedConnector3", arrows: "end" },
		"connector-curved-double-arrow": { preset: "curvedConnector3", arrows: "both" },
		curve: { preset: "rect", path: "curve" },
		"freeform-shape": { preset: "rect", path: "corners" },
		"freeform-scribble": { preset: "rect", path: "scribble" },
	},
	rectangles: {
		rectangle: { preset: "rect" },
		"rounded-corners": { preset: "roundRect" },
		"single-corner-snipped": { preset: "snip1Rect" },
		"top-corners-snipped": { preset: "snip2SameRect" },
		"diagonal-corners-snipped": { preset: "snip2DiagRect" },
		"top-corners-one-rounded-one-snipped": { preset: "snipRoundRect" },
		"single-corner-rounded": { preset: "round1Rect" },
		"top-corners-rounded": { preset: "round2SameRect" },
		"diagonal-corners-rounded": { preset: "round2DiagRect" },
	},
	basic: {
		"text-box": { preset: "rect", isTextBox: true },
		oval: { preset: "ellipse" },
		"isosceles-triangle": { preset: "triangle" },
		"right-triangle": { preset: "rtTriangle" },
		parallelogram: { preset: "parallelogram" },
		trapezoid: { preset: "trapezoid" },
		diamond: { preset: "diamond" },
		pentagon: { preset: "pentagon" },
		hexagon: { preset: "hexagon" },
		heptagon: { preset: "heptagon" },
		octagon: { preset: "octagon" },
		decagon: { preset: "decagon" },
		dodecagon: { preset: "dodecagon" },
		"partial-circle": { preset: "pie" },
		chord: { preset: "chord" },
		teardrop: { preset: "teardrop" },
		frame: { preset: "frame" },
		"half-frame": { preset: "halfFrame" },
		"l-shape": { preset: "corner" },
		"diagonal-stripe": { preset: "diagStripe" },
		cross: { preset: "plus" },
		plaque: { preset: "plaque" },
		cylinder: { preset: "can" },
		cube: { preset: "cube" },
		"rectangle-bevelled": { preset: "bevel" },
		donut: { preset: "donut" },
		"not-allowed": { preset: "noSmoking" },
		"block-arc": { preset: "blockArc" },
		"rectangle-folded-corner": { preset: "foldedCorner" },
		"smiley-face": { preset: "smileyFace" },
		heart: { preset: "heart" },
		"lightning-bolt": { preset: "lightningBolt" },
		sun: { preset: "sun" },
		moon: { preset: "moon" },
		cloud: { preset: "cloud" },
		arc: { preset: "arc", isOpen: true },
		"double-bracket": { preset: "bracketPair", isOpen: true },
		"double-brace": { preset: "bracePair", isOpen: true },
		"left-bracket": { preset: "leftBracket", isOpen: true },
		"right-bracket": { preset: "rightBracket", isOpen: true },
		"left-brace": { preset: "leftBrace", isOpen: true },
		"right-brace": { preset: "rightBrace", isOpen: true },
	},
	arrows: {
		"arrow-right": { preset: "rightArrow" },
		"arrow-left": { preset: "leftArrow" },
		"arrow-up": { preset: "upArrow" },
		"arrow-down": { preset: "downArrow" },
		"arrow-left-right": { preset: "leftRightArrow" },
		"arrow-up-down": { preset: "upDownArrow" },
		"arrow-quad": { preset: "quadArrow" },
		"arrow-left-right-up": { preset: "leftRightUpArrow" },
		"arrow-bent": { preset: "bentArrow" },
		"arrow-u-turn": { preset: "uturnArrow" },
		"arrow-left-up": { preset: "leftUpArrow" },
		"arrow-bent-up": { preset: "bentUpArrow" },
		"arrow-curved-right": { preset: "curvedRightArrow" },
		"arrow-curved-left": { preset: "curvedLeftArrow" },
		"arrow-curved-up": { preset: "curvedUpArrow" },
		"arrow-curved-down": { preset: "curvedDownArrow" },
		"arrow-striped-right": { preset: "stripedRightArrow" },
		"arrow-notched-right": { preset: "notchedRightArrow" },
		"arrow-pentagon": { preset: "homePlate" },
		"arrow-chevron": { preset: "chevron" },
		"callout-right-arrow": { preset: "rightArrowCallout" },
		"callout-down-arrow": { preset: "downArrowCallout" },
		"callout-left-arrow": { preset: "leftArrowCallout" },
		"callout-up-arrow": { preset: "upArrowCallout" },
		"callout-left-right-arrow": { preset: "leftRightArrowCallout" },
		"callout-quad-arrow": { preset: "quadArrowCallout" },
		"arrow-circular": { preset: "circularArrow" },
	},
	equation: {
		"plus-sign": { preset: "mathPlus" },
		"minus-sign": { preset: "mathMinus" },
		"multiplication-sign": { preset: "mathMultiply" },
		"division-sign": { preset: "mathDivide" },
		equals: { preset: "mathEqual" },
		"not-equal": { preset: "mathNotEqual" },
	},
	flowchart: {
		"flowchart-process": { preset: "flowChartProcess" },
		"flowchart-alternate-process": { preset: "flowChartAlternateProcess" },
		"flowchart-decision": { preset: "flowChartDecision" },
		"flowchart-data": { preset: "flowChartInputOutput" },
		"flowchart-predefined-process": { preset: "flowChartPredefinedProcess" },
		"flowchart-internal-storage": { preset: "flowChartInternalStorage" },
		"flowchart-document": { preset: "flowChartDocument" },
		"flowchart-multidocument": { preset: "flowChartMultidocument" },
		"flowchart-terminator": { preset: "flowChartTerminator" },
		"flowchart-preparation": { preset: "flowChartPreparation" },
		"flowchart-manual-input": { preset: "flowChartManualInput" },
		"flowchart-manual-operation": { preset: "flowChartManualOperation" },
		"flowchart-connector": { preset: "flowChartConnector" },
		"flowchart-off-page-connector": { preset: "flowChartOffpageConnector" },
		"flowchart-card": { preset: "flowChartPunchedCard" },
		"flowchart-punched-tape": { preset: "flowChartPunchedTape" },
		"flowchart-summing-junction": { preset: "flowChartSummingJunction" },
		"flowchart-or": { preset: "flowChartOr" },
		"flowchart-collate": { preset: "flowChartCollate" },
		"flowchart-sort": { preset: "flowChartSort" },
		"flowchart-extract": { preset: "flowChartExtract" },
		"flowchart-merge": { preset: "flowChartMerge" },
		"flowchart-stored-data": { preset: "flowChartOnlineStorage" },
		"flowchart-delay": { preset: "flowChartDelay" },
		"flowchart-sequential-access-storage": { preset: "flowChartMagneticTape" },
		"flowchart-magnetic-disk": { preset: "flowChartMagneticDisk" },
		"flowchart-direct-access-storage": { preset: "flowChartMagneticDrum" },
		"flowchart-display": { preset: "flowChartDisplay" },
	},
	stars: {
		"explosion-8": { preset: "irregularSeal1" },
		"explosion-14": { preset: "irregularSeal2" },
		"star-4": { preset: "star4" },
		"star-5": { preset: "star5" },
		"star-6": { preset: "star6" },
		"star-7": { preset: "star7" },
		"star-8": { preset: "star8" },
		"star-10": { preset: "star10" },
		"star-12": { preset: "star12" },
		"star-16": { preset: "star16" },
		"star-24": { preset: "star24" },
		"star-32": { preset: "star32" },
		"ribbon-tilted-up": { preset: "ribbon2" },
		"ribbon-tilted-down": { preset: "ribbon" },
		"ribbon-curved-tilted-up": { preset: "ellipseRibbon2" },
		"ribbon-curved-tilted-down": { preset: "ellipseRibbon" },
		"scroll-vertical": { preset: "verticalScroll" },
		"scroll-horizontal": { preset: "horizontalScroll" },
		wave: { preset: "wave" },
		"double-wave": { preset: "doubleWave" },
	},
	callouts: {
		"bubble-rectangle": { preset: "wedgeRectCallout" },
		"bubble-rounded-rectangle": { preset: "wedgeRoundRectCallout" },
		"bubble-oval": { preset: "wedgeEllipseCallout" },
		"bubble-cloud": { preset: "cloudCallout" },
		"callout-line": { preset: "borderCallout1" },
		"callout-bent-line": { preset: "borderCallout2" },
		"callout-double-bent-line": { preset: "borderCallout3" },
		"callout-line-accent": { preset: "accentCallout1" },
		"callout-bent-line-accent": { preset: "accentCallout2" },
		"callout-double-bent-line-accent": { preset: "accentCallout3" },
		"callout-line-no-border": { preset: "callout1" },
		"callout-bent-line-no-border": { preset: "callout2" },
		"callout-double-bent-line-no-border": { preset: "callout3" },
		"callout-line-border-accent": { preset: "accentBorderCallout1" },
		"callout-bent-line-border-accent": { preset: "accentBorderCallout2" },
		"callout-double-bent-line-border-accent": { preset: "accentBorderCallout3" },
	},
	actions: {
		"action-back": { preset: "actionButtonBackPrevious" },
		"action-forward": { preset: "actionButtonForwardNext" },
		"action-beginning": { preset: "actionButtonBeginning" },
		"action-end": { preset: "actionButtonEnd" },
		"action-home": { preset: "actionButtonHome" },
		"action-information": { preset: "actionButtonInformation" },
		"action-return": { preset: "actionButtonReturn" },
		"action-video": { preset: "actionButtonMovie" },
		"action-document": { preset: "actionButtonDocument" },
		"action-sound": { preset: "actionButtonSound" },
		"action-help": { preset: "actionButtonHelp" },
		"action-blank": { preset: "actionButtonBlank" },
	},
} as const satisfies Record<string, Record<string, GalleryShape>>;

type Category = keyof typeof CATEGORIES;
type IdsOf<Name extends Category> = Name extends Category
	? keyof (typeof CATEGORIES)[Name] & string
	: never;

/** What the gallery's shapes are called in the catalog, after shape. */
export type ShapeId = IdsOf<Category>;

const SHAPES: ReadonlyMap<string, GalleryShape> = new Map(
	Object.values(CATEGORIES).flatMap((shapes) => Object.entries<GalleryShape>(shapes)),
);

/** A category of the gallery: its key after shapes. in the catalog, and its shapes in order. */
interface GalleryCategory {
	readonly name: Category;
	readonly shapes: readonly ShapeId[];
}

export const GALLERY: readonly GalleryCategory[] = Object.entries(CATEGORIES).map(
	([name, shapes]) => ({
		name: name as Category,
		shapes: Object.keys(shapes) as ShapeId[],
	}),
);

/** A shape's name as the gallery shows it, such as Arrow: Right. */
export function galleryName(id: ShapeId): string {
	return t(`shape.${id}`);
}

export function galleryShape(id: ShapeId): GalleryShape {
	return SHAPES.get(id) ?? { preset: "rect" };
}

/** The shape that the gallery shows as `name`, or undefined when it holds none that can be drawn. */
export function shapeNamed(name: string): ShapeId | undefined {
	return GALLERY.flatMap(({ shapes }) => shapes).find((id) => galleryName(id) === name);
}

/** The categories of the gallery whose shapes hold something, so all but its lines. */
export const AREA_SHAPES = GALLERY.filter(({ name }) => name !== "lines");

/** The shape that the `shape` argument names. Throws when it is none of those in `categories`. */
export function givenShapeOf(
	args: Arguments,
	categories: readonly Pick<GalleryCategory, "shapes">[],
): ShapeId {
	const name = givenText(args, "shape");
	const id = shapeNamed(name);
	if (id !== undefined && categories.some(({ shapes }) => shapes.includes(id))) return id;
	throw new Error(t("problem.no-shape", { name }));
}

/** What the names of some shapes on a slide start with, where that is not the gallery's name. */
const OBJECT_NAMES: Partial<Record<ShapeId, string>> = {
	"text-box": "TextBox",
	line: "Straight Connector",
	"line-arrow": "Straight Arrow Connector",
	"line-arrow-double": "Straight Arrow Connector",
	curve: "Freeform: Shape",
};

/** What the name of a shape on a slide starts with, before its number. */
export function shapeObjectName(id: ShapeId): string {
	return OBJECT_NAMES[id] ?? galleryName(id);
}

/** The first shape of the gallery with a preset geometry, or undefined when it holds none. Text boxes, which are rectangles too, and paths, which have no preset, are left out. */
export function shapeWithPreset(preset: string): ShapeId | undefined {
	return GALLERY.flatMap(({ shapes }) => shapes).find((id) => {
		const shape = galleryShape(id);
		return shape.preset === preset && !shape.isTextBox && shape.path === undefined;
	});
}

/** Whether a shape is drawn from points, instead of in a frame. */
export function isPath(id: ShapeId): boolean {
	return galleryShape(id).path !== undefined;
}
