// Part G of the spec, pictures, charts, SmartArt and equations (press.pictures to press.maths-autocorrect): the fields its criteria
// read, added to the core's interfaces in the block below.
import type { PressFill } from "./press.ts";

declare module "./press.ts" {
	// press.pictures, press.crop, press.picture-adjust, press.picture-pane
	interface PressObject {
		/** For a picture, what the Format Picture pane shows for it; null for other objects. */
		readonly picture: PressPicture | null;
	}

	// press.charts, press.chart-data
	interface PressObject {
		/** For a chart, its data and elements; null for other objects. */
		readonly chart: PressChart | null;
	}

	// press.smartart, press.smartart-design, press.picture-layout
	interface PressObject {
		/** For a SmartArt graphic, its layout, Text Pane lines and drawn shapes; null for other objects. */
		readonly smartart: PressSmartArt | null;
	}

	// press.equations
	interface PressObject {
		/** For an equation, its linear text and how it shows; null for other objects. */
		readonly equation: PressEquation | null;
	}

	// press.smartart, press.chart-format
	interface PressSelection {
		/** The shape selected inside the selected SmartArt graphic, as the number, from 1, of the Text Pane line it shows; null while the whole graphic or no graphic is selected. `objects` holds the graphic's name either way. */
		readonly smartartLine: number | null;
		/** The element selected inside the selected chart, as Chart > Chart Elements names it, such as Legend or Series "Series 1"; null while the whole chart or no chart is selected. `objects` holds the chart's name either way. */
		readonly chartElement: string | null;
	}
}

/** What the Format Picture pane shows for a picture, whether the pane is open or not. The object's own width and height are its crop frame's. */
export interface PressPicture {
	/** True while the picture is in crop mode. */
	readonly cropping: boolean;
	/** The Crop section's Picture width: the whole picture's width in points, the parts cropped away included; the object's width for a picture without a crop. */
	readonly pictureWidth: number;
	/** The Crop section's Offset X: points from the crop frame's centre to the whole picture's centre, positive to the right; 0 for a picture without a crop. */
	readonly offsetX: number;
	/** Brightness in percent, from -100 to 100; 0 for a new picture. */
	readonly brightness: number;
	/** Saturation in percent, from 0 to 400; 100 for a new picture. */
	readonly saturation: number;
	/** Transparency in percent, from 0 to 100; 0 for a new picture. */
	readonly transparency: number;
}

/** An image as the file stores it. */
export interface PressPictureImage {
	/** A BMP or WebP file is stored as png; an SVG with its PNG copy is svg. */
	readonly format: "png" | "jpeg" | "gif" | "svg";
	/** Its width and height in pixels; an SVG's as its width and height attributes give them in CSS pixels. */
	readonly width: number;
	readonly height: number;
}

/** What a chart shows and the data it is drawn from. */
export interface PressChart {
	/** The title it shows, such as Chart Title; a one-series chart whose title is automatic gives its series' name. Null while it has none. */
	readonly title: string | null;
	/** Where its legend is, as Legend Position names it; null while it has none. */
	readonly legend: "top" | "bottom" | "left" | "right" | "top-right" | null;
	/** Its categories in order, "" for one without a name. */
	readonly categories: readonly string[];
	/** Its series in order, as Legend Entries (Series) in Select Data lists them. */
	readonly series: readonly PressChartSeries[];
	/** The cells of its Edit Data grid that hold anything, keyed by reference such as B2: a number for a value, text for a name. */
	readonly grid: Readonly<Record<string, string | number>>;
	/** True while the Edit Data dialog is open on it. */
	readonly dataOpen: boolean;
}

export interface PressChartSeries {
	/** Its name, such as Series 1. */
	readonly name: string;
	/** Its value at each category in order, null where the cell is empty. */
	readonly values: readonly (number | null)[];
	/** The fill its columns, bars or areas show, its own or its palette's. */
	readonly fill: PressFill;
}

/** What a SmartArt graphic holds and draws. */
export interface PressSmartArt {
	/** Its layout, as smartart.insert names it, such as Basic Block List. */
	readonly layout: string;
	/** The Text Pane's lines in order: the text, "" for an empty line, never the prompt [Text], and the level, from 1. */
	readonly lines: readonly PressSmartArtLine[];
	/** The shapes it draws, back to front, the arrows between shapes among them. */
	readonly shapes: readonly PressSmartArtShape[];
	/** The images its picture shapes show, in the order of the lines they belong to; empty while no picture shape is filled. */
	readonly images: readonly PressPictureImage[];
	/** True while the Text Pane shows beside it. */
	readonly textPane: boolean;
}

export interface PressSmartArtLine {
	readonly text: string;
	/** From 1, the top level. */
	readonly level: number;
}

export interface PressSmartArtShape {
	/** The number, from 1, of the Text Pane line the shape shows; null for a shape that shows none, such as an arrow or a picture shape. */
	readonly line: number | null;
	/** The lines drawn in it: its own first, then those below it that it shows as bullets; empty when `line` is null. */
	readonly lines: readonly PressSmartArtLine[];
	/** Its preset geometry as a:prstGeom names it, such as rect, roundRect, ellipse or rightArrow. */
	readonly geometry: string;
	/** Its frame in points before it is turned, from the top-left corner of the graphic's own frame. */
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Degrees clockwise, from 0 up to 360. */
	readonly rotation: number;
	readonly flipH: boolean;
	/** The fill it shows, its own or what the graphic's colours and style give it. */
	readonly fill: PressFill;
}

/** An equation. Its object is in line at the equation's character, also while it is on its own line. */
export interface PressEquation {
	/** Its linear text whatever way it shows, such as a^2+b^2=c^2, in LaTeX while LaTeX is the input format; "" for a new empty equation, whose prompt is never part of it. */
	readonly text: string;
	/** professional while it is built up in two dimensions, also when it is empty; linear while it shows as one line of text. */
	readonly form: "professional" | "linear";
	/** True while it is on its own line, false while it is in line with text. */
	readonly ownLine: boolean;
}
