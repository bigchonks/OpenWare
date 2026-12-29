import { drawingUnits } from "./floating-object.ts";
import { element, type XmlElement } from "./xml.ts";

/** A colour of the theme as shapes name it, or a lighter or darker one: its lightness times `keeps` and plus `adds`, in per cent. */
export interface ShapeColour {
	readonly scheme: "accent1" | "accent2" | "bg1" | "tx1";
	readonly keeps?: number;
	readonly adds?: number;
}

/** What a design fills a shape with, and the outline it draws round it, its width in points. */
export interface ShapePaint {
	readonly fill: ShapeColour | null;
	readonly line: { readonly colour: ShapeColour; readonly width: number } | null;
}

/** How many units of drawings a per cent of a colour's lightness has. */
const UNITS_IN_PERCENT = 1000;

function solidFill({ scheme, keeps, adds }: ShapeColour): XmlElement {
	const changes = [
		...(keeps === undefined ? [] : [element("a:lumMod", { val: keeps * UNITS_IN_PERCENT })]),
		...(adds === undefined ? [] : [element("a:lumOff", { val: adds * UNITS_IN_PERCENT })]),
	];
	return element("a:solidFill", {}, [element("a:schemeClr", { val: scheme }, changes)]);
}

/** The fill and the outline of a design as its wps:spPr holds them. */
export function shapePaint({ fill, line }: ShapePaint): XmlElement[] {
	const none = element("a:noFill");
	const width = line === null ? undefined : drawingUnits(line.width);
	return [
		fill === null ? none : solidFill(fill),
		element("a:ln", { w: width }, [line === null ? none : solidFill(line.colour)]),
	];
}
