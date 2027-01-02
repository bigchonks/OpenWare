import type { DrawingContext } from "./colour.ts";
import { FILL_ELEMENTS, themeFormat } from "./fill.ts";
import type { DrawnLine } from "./line.ts";
import {
	type GivenLineSettings,
	LINE_CHOICES,
	type LineSettings,
	lineSettings,
} from "./line-settings.ts";
import { sketchExtensions, sketchOf } from "./line-sketch.ts";
import type { DrawnObject } from "./objects.ts";
import { withPassedColour } from "./pass-colour.ts";
import { emuOf } from "./units.ts";
import {
	childElements,
	element,
	numberAttribute,
	type OrderedElements,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The width in points of the outline that an object without one gets. */
const FIRST_WIDTH = 0.75;

const DASHES = ["a:prstDash", "a:custDash"];
const JOINS = Object.values(LINE_CHOICES.join);

/** What a:ln may hold, in the order Office Open XML wants it. */
const ORDER = [...FILL_ELEMENTS, ...DASHES, ...JOINS, "a:headEnd", "a:tailEnd", "a:extLst"];

/** The names of the elements of a:ln that say the same, of which it has one at most. */
const PARTS = [FILL_ELEMENTS, DASHES, JOINS, ["a:headEnd"], ["a:tailEnd"], ["a:extLst"]];

/** A change to an a:ln: the names of the elements to take out, and those to put in. */
type LineChange = Pick<OrderedElements, "replaced" | "added">;

function sourceOf(line: DrawnLine): XmlElement {
	return line.source ?? element("a:ln");
}

/** An element with some attributes set. Those given undefined stay as they are. */
function withGiven(
	parent: XmlElement,
	given: Readonly<Record<string, string | number | undefined>>,
): XmlElement {
	const { attributes } = element(parent.name, given);
	return { ...parent, attributes: { ...parent.attributes, ...attributes } };
}

function withPaint(line: XmlElement, paint: XmlElement): XmlElement {
	return withElements(line, { order: ORDER, replaced: FILL_ELEMENTS, added: [paint] });
}

/** A line's a:ln painted with a colour's element. One that is not drawn yet gets a width too. */
export function withLineColour(line: DrawnLine, colour: XmlElement): XmlElement {
	const painted = withPaint(sourceOf(line), element("a:solidFill", {}, [colour]));
	const hasWidth = line.kind !== "none" || painted.attributes.w !== undefined;
	return hasWidth ? painted : withGiven(painted, { w: emuOf(FIRST_WIDTH) });
}

/** A line's a:ln with nothing painting it, and no width for a colour given later to take up. */
export function withoutLineColour(line: DrawnLine): XmlElement {
	const { w: _, ...attributes } = sourceOf(line).attributes;
	return withPaint({ ...sourceOf(line), attributes }, element("a:noFill"));
}

/** The line of the theme that a style's a:lnRef names, in the colour that the style passes on. */
function referencedLine(
	reference: XmlElement | undefined,
	{ theme }: DrawingContext,
): XmlElement | undefined {
	const format = themeFormat(theme, "a:lnStyleLst", numberAttribute(reference, "idx", 0));
	const [passed] = childElements(reference);
	return format === undefined || passed === undefined ? format : withPassedColour(format, passed);
}

/** The a:ln that draws a line as it is without the style whose a:lnRef is `reference`: what the line has of its own, over what the style gives it. */
export function completeLine(
	line: DrawnLine,
	reference: XmlElement | undefined,
	context: DrawingContext,
): XmlElement {
	const [own, usual] = [sourceOf(line), referencedLine(reference, context) ?? element("a:ln")];
	const added = childElements(own);
	const given = new Set(added.map(({ name }) => name));
	const replaced = PARTS.filter((names) => names.some((name) => given.has(name))).flat();
	const whole = withElements(withGiven(usual, own.attributes), { order: ORDER, replaced, added });
	const isPainted = childElements(whole).some(({ name }) => FILL_ELEMENTS.includes(name));
	return isPainted ? whole : withPaint(whole, element("a:noFill"));
}

function dashChange({ dash }: GivenLineSettings): LineChange[] {
	if (dash === undefined) return [];
	const added = [element("a:prstDash", { val: LINE_CHOICES.dash[dash] })];
	return [{ replaced: DASHES, added }];
}

function joinChange({ join }: GivenLineSettings): LineChange[] {
	if (join === undefined) return [];
	const limit = join === "miter" ? { lim: 800_000 } : {};
	return [{ replaced: JOINS, added: [element(LINE_CHOICES.join[join], limit)] }];
}

/** The change to the arrow at one end, when `given` holds a setting of it. */
function arrowChange(
	end: "begin" | "end",
	given: GivenLineSettings,
	all: LineSettings,
): LineChange[] {
	const names = [`${end}Type`, `${end}Width`, `${end}Length`] as const;
	if (names.every((name) => given[name] === undefined)) return [];
	const name = end === "begin" ? "a:headEnd" : "a:tailEnd";
	const arrow = element(name, {
		type: LINE_CHOICES.endType[all[names[0]]],
		w: LINE_CHOICES.endWidth[all[names[1]]],
		len: LINE_CHOICES.endLength[all[names[2]]],
	});
	return [{ replaced: [name], added: [arrow] }];
}

/** The geometry that PowerPoint keeps beside a sketched style. */
function geometryElement({ geometry }: DrawnObject): XmlElement {
	if (geometry.custom !== undefined) return geometry.custom;
	return element("a:prstGeom", { prst: geometry.preset }, [element("a:avLst")]);
}

function sketchChange({ sketch }: GivenLineSettings, object: DrawnObject): LineChange[] {
	if (sketch === undefined) return [];
	const style = LINE_CHOICES.sketch[sketch];
	const added = sketchExtensions(sourceOf(object.line), style, geometryElement(object));
	return [{ replaced: ["a:extLst"], added }];
}

function changedAttributes({ width, cap, compound }: GivenLineSettings) {
	return {
		w: width === undefined ? undefined : emuOf(width),
		cap: cap === undefined ? undefined : LINE_CHOICES.cap[cap],
		cmpd: compound === undefined ? undefined : LINE_CHOICES.compound[compound],
	};
}

/** The a:ln of an object's line with the settings given. */
export function withLineSettings(object: DrawnObject, given: GivenLineSettings): XmlElement {
	const all = { ...lineSettings(object.line), ...given };
	const changes = [
		...dashChange(given),
		...joinChange(given),
		...arrowChange("begin", given, all),
		...arrowChange("end", given, all),
		...sketchChange(given, object),
	];
	return changes.reduce(
		(line, change) => withElements(line, { order: ORDER, ...change }),
		withGiven(sourceOf(object.line), changedAttributes(given)),
	);
}

/** An a:ln taken over by a new object: with the arrows that the object has of its own, if any, and a sketched style that goes along its `geometry`. */
export function withLineTakenOver(
	line: XmlElement,
	own: XmlElement | undefined,
	geometry: XmlElement,
): XmlElement {
	const isArrow = ({ name }: XmlElement) => name === "a:headEnd" || name === "a:tailEnd";
	const arrows = childElements(own).filter(isArrow);
	const sketch = sketchExtensions(line, sketchOf(line), geometry);
	return withElements(line, {
		order: ORDER,
		replaced: arrows.length === 0 ? ["a:extLst"] : ["a:headEnd", "a:tailEnd", "a:extLst"],
		added: [...arrows, ...sketch],
	});
}
