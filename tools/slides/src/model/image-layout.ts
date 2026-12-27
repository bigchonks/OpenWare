import { type Crop, readCrop } from "./crop.ts";
import { emuOf, pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The places of a frame that tiles can start from, by the names that algn gives them, with their shares across and down. */
export const TILE_ALIGNMENTS = {
	tl: [0, 0],
	t: [0.5, 0],
	tr: [1, 0],
	l: [0, 0.5],
	ctr: [0.5, 0.5],
	r: [1, 0.5],
	bl: [0, 1],
	b: [0.5, 1],
	br: [1, 1],
} as const satisfies Readonly<Record<string, readonly [across: number, down: number]>>;

export type TileAlignment = keyof typeof TILE_ALIGNMENTS;

/** The ways that every other tile is mirrored: not, across, down or both. */
export const TILE_MIRRORS = ["none", "x", "y", "xy"] as const;
type TileMirror = (typeof TILE_MIRRORS)[number];

/** How an image repeats over what it fills. */
export interface TileSettings {
	/** How far the tiles are moved, in points. */
	readonly offsetX: number;
	readonly offsetY: number;
	/** How large they are beside the image's own size, as shares of 100 percent. */
	readonly scaleX: number;
	readonly scaleY: number;
	readonly alignment: TileAlignment;
	readonly mirror: TileMirror;
}

/** How a picture fill lays its image over a shape. */
export interface ImageLayout {
	/** A share of 100 percent. */
	readonly transparency: number;
	/** What is cut off the image. */
	readonly crop: Crop;
	/** How far inside of the shape's frame a stretched image ends at each side, as shares; below 0 for outside. */
	readonly inset: Crop;
	/** How it repeats, or null for one image stretched over the frame. */
	readonly tile: TileSettings | null;
	/** Whether it turns with the shape. */
	readonly turns: boolean;
}

/** How tiles lie until a person changes it. */
export const USUAL_TILE: TileSettings = {
	offsetX: 0,
	offsetY: 0,
	scaleX: 100,
	scaleY: 100,
	alignment: "tl",
	mirror: "none",
};

/** The units of a share of 100 percent in files. */
const PERCENT = 1000;

const OPACITY = "a:alphaModFix";

function isAlignment(name: string | undefined): name is TileAlignment {
	return name !== undefined && Object.hasOwn(TILE_ALIGNMENTS, name);
}

function readTile(tile: XmlElement): TileSettings {
	const { algn, flip } = tile.attributes;
	return {
		offsetX: pointsOf(numberAttribute(tile, "tx", 0)),
		offsetY: pointsOf(numberAttribute(tile, "ty", 0)),
		scaleX: numberAttribute(tile, "sx", 100 * PERCENT) / PERCENT,
		scaleY: numberAttribute(tile, "sy", 100 * PERCENT) / PERCENT,
		alignment: isAlignment(algn) ? algn : "tl",
		mirror: TILE_MIRRORS.find((each) => each === flip) ?? "none",
	};
}

function readInset(fill: XmlElement): Crop {
	const area = findChild(fill, "a:stretch/a:fillRect");
	const share = (name: string) => numberAttribute(area, name, 0) / (100 * PERCENT);
	return { left: share("l"), top: share("t"), right: share("r"), bottom: share("b") };
}

/** How transparent an a:blipFill or p:blipFill makes its image, a share of 100 percent. */
export function readTransparency(fill: XmlElement): number {
	const opacity = numberAttribute(findChild(fill, `a:blip/${OPACITY}`), "amt", 100 * PERCENT);
	return Math.min(100, Math.max(0, 100 - opacity / PERCENT));
}

/** How an a:blipFill lays its image. */
export function readImageLayout(fill: XmlElement): ImageLayout {
	const tile = findChild(fill, "a:tile");
	return {
		transparency: readTransparency(fill),
		crop: readCrop(fill),
		inset: readInset(fill),
		tile: tile === undefined ? null : readTile(tile),
		turns: booleanAttribute(fill, "rotWithShape") ?? true,
	};
}

function tileElement(tile: TileSettings): XmlElement {
	return element("a:tile", {
		tx: emuOf(tile.offsetX),
		ty: emuOf(tile.offsetY),
		sx: Math.round(tile.scaleX * PERCENT),
		sy: Math.round(tile.scaleY * PERCENT),
		flip: tile.mirror,
		algn: tile.alignment,
	});
}

/** An a:blip whose image is as transparent as given. */
export function withTransparency(blip: XmlElement, transparency: number): XmlElement {
	const kept = childElements(blip).filter(({ name }) => name !== OPACITY);
	const opacity = element(OPACITY, { amt: Math.round((100 - transparency) * PERCENT) });
	return withChildren(blip, transparency === 0 ? kept : [opacity, ...kept]);
}

/** What an a:blipFill's image is laid out by, apart from its crop and inset, which stay. */
export type LayoutChoice = Pick<ImageLayout, "transparency" | "tile" | "turns">;

/** An a:blipFill with its image laid out as given. */
export function withImageLayout(fill: XmlElement, layout: LayoutChoice): XmlElement {
	const { transparency, tile, turns } = layout;
	const stretch = findChild(fill, "a:stretch") ?? element("a:stretch", {}, [element("a:fillRect")]);
	const kept = childElements(fill)
		.filter(({ name }) => name !== "a:tile" && name !== "a:stretch")
		.map((each) => (each.name === "a:blip" ? withTransparency(each, transparency) : each));
	return {
		...fill,
		attributes: { ...fill.attributes, rotWithShape: turns ? "1" : "0" },
		children: [...kept, tile === null ? stretch : tileElement(tile)],
	};
}
