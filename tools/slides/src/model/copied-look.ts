import { completeLine, withLineSettings } from "./change-line.ts";
import type { DrawingContext } from "./colour.ts";
import { FILL_ELEMENTS } from "./fill.ts";
import { readLine } from "./line.ts";
import { lineSettings } from "./line-settings.ts";
import { groupsAround } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { propertiesOf } from "./read-transform.ts";
import {
	withBackgroundFill,
	withEffectsAndDepth,
	withFill,
	withOutline,
	withoutThemeEffects,
} from "./shape-fill.ts";
import { effectStyleOf } from "./visual-effects.ts";
import { booleanAttribute, childElements, element, findChild, type XmlElement } from "./xml.ts";

/** What a shape without a fill, outline or effects looks like, which a look starts from. */
const BARE = element("p:sp", {}, [element("p:spPr")]);

/** Whether an object has a fill of its own to give or take: a line has none, and a picture's is its image. */
function isFilled({ kind }: DrawnObject): boolean {
	return kind === "shape" || kind === "text-box";
}

/** The element that fills an object, which one filled as its group takes from the group. */
function fillOf(object: DrawnObject): XmlElement {
	const filled = [object, ...groupsAround(object.name)].find(({ fill }) => fill.kind !== "group");
	return filled?.fill.source ?? element("a:noFill");
}

/** A look with the fill of an object in place of its own. */
function withFillOf(look: XmlElement, object: DrawnObject): XmlElement {
	if (object.fill.kind === "background") return withBackgroundFill(look);
	return withFill(look, fillOf(object));
}

/** What draws an object in three dimensions: its own elements, or those of the theme's effects that it has. */
function depthOf({ source }: DrawnObject, context: DrawingContext): XmlElement[] {
	const style = effectStyleOf(source, context);
	return ["a:scene3d", "a:sp3d"]
		.map((name) => findChild(propertiesOf(source), name) ?? findChild(style, name))
		.filter((each) => each !== undefined);
}

/** How an object looks, as a p:sp with that fill, outline and effects of its own, whatever the object takes them from. An object without a fill to give leaves it out. */
export function lookOf(object: DrawnObject, context: DrawingContext): XmlElement {
	const reference = findChild(object.source, "p:style/a:lnRef");
	const outlined = withOutline(BARE, completeLine(object.line, reference, context));
	const effects = object.effects.list ?? element("a:effectLst");
	const properties = element("p:spPr", {}, [effects, ...depthOf(object, context)]);
	const look = withEffectsAndDepth(outlined, properties);
	return isFilled(object) ? withFillOf(look, object) : look;
}

/** An object's element filled as a look is, or as before where the look or the object has no fill to give or take. */
function withLookFill(source: XmlElement, object: DrawnObject, look: XmlElement): XmlElement {
	if (!isFilled(object)) return source;
	if (booleanAttribute(look, "useBgFill")) return withBackgroundFill(source);
	const fill = childElements(propertiesOf(look)).find(({ name }) => FILL_ELEMENTS.includes(name));
	return fill === undefined ? source : withFill(source, fill);
}

/** A look's a:ln for an object. A sketched line keeps the shape that it goes along, which is the object's. */
function lineFor(object: DrawnObject, look: XmlElement, context: DrawingContext): XmlElement {
	const line = readLine(findChild(propertiesOf(look), "a:ln"), undefined, context);
	return withLineSettings({ ...object, line }, { sketch: lineSettings(line).sketch });
}

/** An object's element that looks as `look` says, one that `lookOf` gave. Its place, size, shape and text stay. */
export function withLookFrom(
	object: DrawnObject,
	look: XmlElement,
	context: DrawingContext,
): XmlElement {
	const filled = withLookFill(object.source, object, look);
	const outlined = withOutline(filled, lineFor(object, look, context));
	const properties = propertiesOf(look) ?? element("p:spPr");
	return withEffectsAndDepth(withoutThemeEffects(outlined), properties);
}
