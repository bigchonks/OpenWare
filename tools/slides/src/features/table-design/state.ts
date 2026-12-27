import type { SlidesTableStyleOptions } from "@openware/tool-sdk/headless";
import { actedCells } from "../../model/acted-cells.ts";
import { givenChoice, givenText, optionalFlag, transparencyOf } from "../../model/arguments.ts";
import { BEVEL_PRESETS, NO_BEVEL } from "../../model/bevel-presets.ts";
import { BORDER_NAMES, withBorders } from "../../model/cell-borders.ts";
import { cellObjects, changeCells, onCells } from "../../model/cell-command.ts";
import { withCellElements, withCellFill } from "../../model/cell-properties.ts";
import { changeEach } from "../../model/change-objects.ts";
import { PICTURES } from "../../model/choose-pictures.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { currentSlide, documentPackage } from "../../model/document.ts";
import {
	EFFECT_GALLERIES,
	presetElement,
	presetNamed,
	presetsIn,
} from "../../model/effect-galleries.ts";
import { withEffect } from "../../model/effect-list.ts";
import { type DrawnFill, NO_FILL } from "../../model/fill.ts";
import { givenColour } from "../../model/given-colour.ts";
import {
	type FillTarget,
	fillWithImage,
	fillWithVariation,
	givenTexture,
	NEW_LAYOUT,
} from "../../model/given-fill.ts";
import { editedTable, selectedTables } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { pictureArgument } from "../../model/picture-file.ts";
import { readyPicture } from "../../model/ready-picture.ts";
import { withStyleDefinition } from "../../model/style-definitions.ts";
import { type DrawnTable, readTable } from "../../model/table.ts";
import { tableFrame } from "../../model/table-element.ts";
import { withTableElement, withTableProperties } from "../../model/table-properties.ts";
import {
	NO_STYLE_ID,
	type PredefinedStyle,
	predefinedStyle,
	TABLE_STYLES,
} from "../../model/table-styles.ts";
import {
	changePen,
	gridlines,
	PEN_STYLE_NAMES,
	PEN_WEIGHTS,
	penLine,
	setGridlines,
} from "../../model/table-tools.ts";
import {
	childElements,
	element,
	findChild,
	withAttribute,
	type XmlElement,
} from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";

/** A part of tables that their style can draw apart. */
interface StyleOption {
	readonly name:
		| "header-row"
		| "total-row"
		| "banded-rows"
		| "first-column"
		| "last-column"
		| "banded-columns";
	/** What tells of it in a table that was read. */
	readonly option: keyof SlidesTableStyleOptions;
	/** The attribute of a:tblPr that holds it. */
	readonly attribute: string;
}

/** The parts in the order of Table > Style Options. */
export const STYLE_OPTIONS: readonly StyleOption[] = [
	{ name: "header-row", option: "headerRow", attribute: "firstRow" },
	{ name: "total-row", option: "totalRow", attribute: "lastRow" },
	{ name: "banded-rows", option: "bandedRows", attribute: "bandRow" },
	{ name: "first-column", option: "firstColumn", attribute: "firstCol" },
	{ name: "last-column", option: "lastColumn", attribute: "lastCol" },
	{ name: "banded-columns", option: "bandedColumns", attribute: "bandCol" },
];

/** Whether the style of each selected table draws a part of it apart. */
export function hasOption({ option }: StyleOption): boolean {
	const tables = selectedTables();
	return tables.length > 0 && tables.every(({ table }) => table?.options[option]);
}

function setOption(given: StyleOption, args: Arguments): void {
	const on = optionalFlag(args, "on") ?? !hasOption(given);
	const changed = selectedTables().filter(({ table }) => table?.options[given.option] !== on);
	changeEach(changed, (frame) =>
		withTableProperties(frame, (properties) =>
			withAttribute(properties, given.attribute, on ? "1" : "0"),
		),
	);
}

// Styles

/** Gives the selected tables a style, whose definition the presentation then holds. */
function giveStyle(style: PredefinedStyle | undefined): void {
	const pack = documentPackage();
	if (pack === null || style === undefined) return;
	const added = element("a:tableStyleId", {}, [style.id]);
	changeEach(
		selectedTables(),
		(frame) => withTableElement(frame, ["a:tableStyle", "a:tableStyleId"], added),
		withStyleDefinition(pack, style),
	);
}

function setStyle(args: Arguments): void {
	const names = TABLE_STYLES.map(({ name }) => name);
	const chosen = givenChoice(args, "style", names);
	giveStyle(TABLE_STYLES.find(({ name }) => name === chosen));
}

/** The style that the selected tables have in common, by its name. */
export function styleShown(): string | undefined {
	return commonValue(selectedTables().map(({ table }) => table?.style));
}

// Effects

/** The effects that a table keeps, and how the menus offer them. */
export type TableEffect = "shadow" | "reflection";

/** The a:effectLst that a table is drawn with. */
function effectsOf({ effects }: DrawnObject): XmlElement | undefined {
	return effects.list;
}

function setEffect(name: TableEffect, args: Arguments): void {
	const { elements, none, presets } = EFFECT_GALLERIES[name];
	const names = [none.name, ...presetsIn(presets).map((preset) => preset.name)];
	const effect = presetElement(presets, givenChoice(args, name, names)) ?? null;
	changeEach(selectedTables(), (frame, object) =>
		withTableElement(frame, ["a:effectLst"], withEffect(effectsOf(object), elements, effect)),
	);
}

/** The preset of an effect that the selected tables have in common, by its name. */
export function tableEffectShown(name: TableEffect): string | undefined {
	const gallery = EFFECT_GALLERIES[name];
	return commonValue(
		selectedTables().map((object) => {
			const own = childElements(effectsOf(object)).find((each) =>
				gallery.elements.includes(each.name),
			);
			return presetNamed(gallery, own);
		}),
	);
}

/** Bevels as the edges of cells have them. */
export const CELL_BEVELS = { none: NO_BEVEL, presets: BEVEL_PRESETS } as const;

function setBevel(args: Arguments): void {
	const names = [NO_BEVEL.name, ...presetsIn(BEVEL_PRESETS).map(({ name }) => name)];
	const preset = presetElement(BEVEL_PRESETS, givenChoice(args, "bevel", names));
	// Cells name their bevel in another way than shapes do.
	const bevels = preset === undefined ? [] : [{ ...preset, name: "a:bevel" }];
	const solid = bevels.map((bevel) => element("a:cell3D", {}, [bevel]));
	changeCells((cell) => withCellElements(cell, ["a:cell3D"], solid));
}

/** The bevel that the cells acted on have in common, by its name. */
export function bevelShown(): string | undefined {
	return commonValue(
		actedCells().map(({ source }) => {
			const bevel = findChild(source, "a:tcPr/a:cell3D/a:bevel");
			return presetNamed(CELL_BEVELS, bevel && { ...bevel, name: "a:bevelT" });
		}),
	);
}

// Shading

/** What Shading fills. */
const CELLS: FillTarget = { objects: cellObjects, withFill: withCellFill };

function shadeWithColour(args: Arguments): void {
	const [name, transparency] = [givenText(args, "colour"), transparencyOf(args)];
	const fill =
		name === "none"
			? element("a:noFill")
			: element("a:solidFill", {}, [givenColour(name, transparency)]);
	changeCells((cell) => withCellFill(cell, fill));
}

async function shadeWithFile(args: Arguments): Promise<void> {
	const picture = await readyPicture(pictureArgument(args, "problem.picture", PICTURES));
	fillWithImage(CELLS, { picture, layout: NEW_LAYOUT });
}

/** The ways to shade cells, by the argument that asks for each. */
const SHADINGS: Readonly<Record<string, Command["run"]>> = {
	colour: shadeWithColour,
	gradient: (args) => fillWithVariation(CELLS, args, "gradient"),
	texture: async (args) => fillWithImage(CELLS, await givenTexture(args)),
	files: shadeWithFile,
};

function shade(args: Arguments): unknown {
	const [name, ...others] = Object.keys(SHADINGS).filter((each) => args[each] !== undefined);
	if (name === undefined || others.length > 0) throw new Error(t("problem.shading"));
	return SHADINGS[name]?.(args);
}

/** The fill of the first cell acted on, which its gradients are made from. */
export function shadingShown(): DrawnFill {
	return actedCells()[0]?.fill ?? NO_FILL;
}

// Borders

function setBorders(args: Arguments): void {
	const border = givenChoice(args, "border", BORDER_NAMES);
	const object = editedTable()?.object;
	if (object === undefined) return;
	changeEach([object], (frame) => withBorders(frame, border, penLine));
}

function setPenWeight({ weight: given }: Arguments): void {
	const weight = PEN_WEIGHTS.find((each) => each === given);
	if (weight === undefined) {
		throw new Error(t("problem.choice", { name: "weight", choices: PEN_WEIGHTS.join(", ") }));
	}
	changePen({ weight });
}

function setPenColour(args: Arguments): void {
	changePen({ colour: givenColour(givenText(args, "colour"), transparencyOf(args)) });
}

/** A command that acts on whole tables. */
function onTables(run: Command["run"]): Command {
	return { run, disabled: () => selectedTables().length === 0 };
}

export const commands: Commands = {
	...Object.fromEntries(
		STYLE_OPTIONS.map((option) => [
			`table.${option.name}`,
			onTables((args) => setOption(option, args)),
		]),
	),
	"table.style": onTables(setStyle),
	"table.clear-style": onTables(() => giveStyle(predefinedStyle(NO_STYLE_ID))),
	"table.shading": onCells(shade),
	"table.borders": onCells(setBorders),
	"table.cell-bevel": onCells(setBevel),
	"table.shadow": onTables((args) => setEffect("shadow", args)),
	"table.reflection": onTables((args) => setEffect("reflection", args)),
	"table.pen-style": {
		run: (args) => changePen({ style: givenChoice(args, "style", PEN_STYLE_NAMES) }),
	},
	"table.pen-weight": { run: setPenWeight },
	"table.pen-colour": { run: setPenColour },
	"table.view-gridlines": {
		run(args) {
			setGridlines(optionalFlag(args, "on") ?? !gridlines());
		},
	},
};

// The gallery

/** The size of the table that a style is shown on, in points. */
const SAMPLE = { left: 0, top: 0, width: 50, rowHeight: 7, columns: 5, rows: 5 } as const;

/** A small table in a style, with the options of the first selected one, in the colours of the current slide, or null while no slide is open. */
export function styleSample(style: PredefinedStyle): DrawnTable | null {
	const slide = currentSlide();
	if (slide === undefined) return null;
	const options = selectedTables()[0]?.table?.options;
	const attributes = STYLE_OPTIONS.map(({ option, attribute }) => {
		return [attribute, options?.[option] ? "1" : "0"] as const;
	});
	const frame = tableFrame({ identity: { id: 1, name: "" }, ...SAMPLE });
	const styled = withTableProperties(frame, ({ name }) =>
		element(name, Object.fromEntries(attributes), [element("a:tableStyleId", {}, [style.id])]),
	);
	const context = slide.colours;
	return readTable(styled, { context, tableStyles: undefined, styles: [], slideNumber: 1 });
}
