import type { HeadlessSession } from "@openware/tool-sdk/headless";
import {
	effectsChanged,
	madeTransparent,
	recoloured,
	withClearColour,
} from "../../model/adjust-picture.ts";
import { numberWithin, requiredText } from "../../model/arguments.ts";
import { changePictures, type PictureChange } from "../../model/change-pictures.ts";
import {
	endPickingColour,
	isPickingColour,
	startPickingColour,
} from "../../model/colour-picking.ts";
import { askColour } from "../../model/colour-request.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument, isReadOnly } from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import type { PagePoint } from "../../model/hit-test.ts";
import {
	EFFECT_RANGES,
	type ImageEffect,
	type ImageEffects,
	NO_EFFECTS,
} from "../../model/image-effects.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { onlyPicture } from "../../model/only-picture.ts";
import { blipOf, PLAIN_LOOK, recolourIn, recolourOf } from "../../model/picture-look.ts";
import { openPicturePane } from "../../model/picture-pane.ts";
import { pictureSample } from "../../model/picture-sample.ts";
import { isOnObject, pointInFrame, pointInPicture } from "../../model/point-in-picture.ts";
import type { PointerDrag } from "../../model/pointer-drag.ts";
import { colourAt } from "../../model/read-pixels.ts";
import {
	DARK_COLOURS,
	LIGHT_COLOURS,
	NO_RECOLOUR,
	PLAIN_RECOLOURS,
	RECOLOURS,
	recolourElement,
	recolourName,
	VARIATIONS,
	variationElement,
} from "../../model/recolours.ts";
import type { SelectedObject } from "../../model/selected-objects.ts";
import { selectedPictures } from "../../model/selected-pictures.ts";
import { graphicOf } from "../../model/shape-text.ts";
import { drawingLayout } from "../../model/shown-layout.ts";
import type { XmlElement } from "../../model/xml.ts";
import { sharedValues } from "../../shared/shared-values.ts";
import { t } from "../../text.ts";

const CORRECTIONS = "picture.corrections";
const COLOUR = "picture.colour";
const RECOLOUR = "picture.recolour";
const CLEAR_COLOUR = "picture.set-transparent-colour";
const TRANSPARENCY = "picture.transparency";

/** The effects that each command sets. */
const CORRECTED = ["sharpness", "brightness", "contrast"] as const;
const COLOURED = ["saturation", "temperature"] as const;

/** The values that the menus offer. */
const SHARPNESSES = [-50, -25, 0, 25, 50];
const LIGHTS = [-40, -20, 0, 20, 40];
const SATURATIONS = [0, 33, 66, 100, 200, 300, 400];
const TEMPERATURES = [4700, 5300, 5900, 6500, 7200, 8800, 11200];
const TRANSPARENCIES = [0, 15, 30, 50, 65, 80, 95];

/** The colour that More Variations starts from. */
const FIRST_VARIATION = "#2563EB";

/** A value of a picture that the pane has a slider for. */
export type Adjustment = ImageEffect | "transparency";

/** What the menus and the pane show of a picture. */
interface Adjustments extends ImageEffects {
	readonly transparency: number;
	readonly recolour: string;
}

export const ADJUSTMENT_RANGES: Readonly<Record<Adjustment, readonly [number, number]>> = {
	...EFFECT_RANGES,
	transparency: [0, 100],
};

// The selected pictures

function chosenPictures(): SelectedObject[] {
	return selectedPictures(drawingLayout());
}

function takesNoChange(): boolean {
	return isReadOnly() || chosenPictures().length === 0;
}

function takesNoClick(): boolean {
	return isReadOnly() || onlyPicture() === undefined;
}

function adjustmentsOf(drawing: Drawing): Adjustments {
	const { effects, transparency } = drawing.look;
	const recolour = recolourOf(blipOf(graphicOf(drawing)));
	return {
		...effects,
		transparency,
		recolour: recolourName(recolour, currentDocument().looks.theme),
	};
}

/** What the selected pictures have in common, with null where they differ, or undefined where none is selected. */
export function sharedAdjustments() {
	const [first, ...others] = chosenPictures().map(({ drawing }) => adjustmentsOf(drawing));
	return first && sharedValues(first, others);
}

/** Changes the selected pictures as one step of Undo with a name, unless they are so already. */
function adjust(name: string, change: PictureChange): void {
	const isChanged = chosenPictures().some((picture) => {
		const { element } = picture.drawing;
		return JSON.stringify(change(element, picture)) !== JSON.stringify(element);
	});
	if (!isChanged) return;
	const { pack } = currentDocument();
	changePictures(name, { pack, change }, () => {
		if (!takesNoChange()) adjust(name, change);
	});
}

// Corrections, colours and transparency

/** The number that an argument holds within the range of what it sets, or undefined when it is left out. */
function givenAdjustment(args: Arguments, name: Adjustment): number | undefined {
	const [least, most] = ADJUSTMENT_RANGES[name];
	const field = t(`picture-adjust.${name}`);
	return numberWithin(
		args[name],
		[least, most],
		t("problem.field-between", { field, least, most }),
	);
}

/** The effects that the arguments of a command hold. */
function givenEffects(args: Arguments, names: readonly ImageEffect[]): Partial<ImageEffects> {
	return Object.fromEntries(
		names.flatMap((name) => {
			const value = givenAdjustment(args, name);
			return value === undefined ? [] : [[name, value]];
		}),
	);
}

/** What the first selected picture shows, or a plain picture where none is selected. */
function firstLook() {
	return chosenPictures()[0]?.drawing.look ?? PLAIN_LOOK;
}

/** The command that sets some effects, whose undo step is named by `titleOf`. */
function effectCommand(names: readonly ImageEffect[], titleOf: () => string): Command {
	return {
		run(args) {
			const given = givenEffects(args, names);
			adjust(titleOf(), (own, { drawing }) => effectsChanged(own, given, drawing.look));
		},
		disabled: takesNoChange,
		dialog(typed) {
			const { effects } = firstLook();
			const shown = Object.fromEntries(names.map((name) => [name, effects[name]]));
			return { ...shown, ...givenEffects(typed, names) };
		},
	};
}

const setTransparency: Command = {
	run(args) {
		// Left out, it is no number, which is a problem as any other value is.
		const given = { transparency: args.transparency ?? null };
		const transparency = givenAdjustment(given, "transparency") ?? 0;
		adjust(t("pictures.transparency"), (own) => madeTransparent(own, transparency));
	},
	disabled: takesNoChange,
	dialog: (typed) => ({
		transparency: givenAdjustment(typed, "transparency") ?? firstLook().transparency,
	}),
};

// Recolouring

/** The element that the arguments ask to recolour pictures with, or undefined for none. */
function givenRecolour(args: Arguments): XmlElement | undefined {
	const { theme } = currentDocument().looks;
	const name = requiredText(args, "recolour");
	if (name === VARIATIONS) {
		const colour = requiredText(args, "colour");
		const variation = variationElement(colour, theme);
		if (variation === undefined) throw new Error(t("problem.colour", { colour }));
		return variation;
	}
	if (!RECOLOURS.includes(name)) throw new Error(t("problem.no-recolour", { name }));
	return recolourElement(name, theme);
}

const recolour: Command = {
	run(args) {
		const given = givenRecolour(args);
		adjust(t("picture-adjust.recolour"), (own) => recoloured(own, given));
	},
	disabled: takesNoChange,
	dialog: (typed) => ({ recolour: sharedAdjustments()?.recolour ?? NO_RECOLOUR, ...typed }),
};

// The transparent colour

async function clearColour(args: Arguments): Promise<void> {
	const object = onlyPicture();
	if (object === undefined) return;
	const { vector, image, element } = object.drawing;
	const place = pointInPicture(args, object);
	const bytes = currentDocument().pack.parts.get(vector ?? image ?? "");
	const colour = bytes instanceof Uint8Array ? await colourAt(bytes, place) : undefined;
	if (colour === undefined) throw new Error(t("problem.no-pixels"));
	// Another picture may be selected, or this one changed, by the time that its file is read.
	if (takesNoClick() || onlyPicture()?.drawing.element !== element) return;
	adjust(t("picture-adjust.clear-colour"), (own) => withClearColour(own, colour));
}

export const commands: Commands = {
	[CORRECTIONS]: effectCommand(CORRECTED, () => t("pictures.corrections")),
	[COLOUR]: effectCommand(COLOURED, () => t("pictures.colour")),
	[RECOLOUR]: recolour,
	[CLEAR_COLOUR]: { run: clearColour, disabled: takesNoClick },
	[TRANSPARENCY]: setTransparency,
};

/** Starts a session in which a click does what it always does. */
export function startPictureAdjust(): void {
	endPickingColour();
}

/** Makes the colour under a click on the selected picture transparent, while a click is for that. A press elsewhere ends it, and is undefined here. */
export function pressColour(
	session: HeadlessSession,
	{ button }: MouseEvent,
	point: PagePoint,
): PointerDrag | undefined {
	const object = onlyPicture();
	const isPicking = isPickingColour();
	endPickingColour();
	if (!isPicking || object === undefined || button !== 0) return undefined;
	const { x, y } = pointInFrame(object, point);
	if (!isOnObject(object, point, { x, y })) return undefined;
	void runCommand(session, CLEAR_COLOUR, { x, y });
	return { move() {} };
}

// The pane

/** Sets one value of the selected pictures, as its slider or box in the pane has it. */
export function setAdjustment(session: HeadlessSession, name: Adjustment, value: number): void {
	const isCorrection = CORRECTED.some((each) => each === name);
	const ofEffect = isCorrection ? CORRECTIONS : COLOUR;
	void runCommand(session, name === "transparency" ? TRANSPARENCY : ofEffect, { [name]: value });
}

/** Takes the corrections of the selected pictures back. */
export function resetCorrections(session: HeadlessSession): void {
	const { sharpness, brightness, contrast } = NO_EFFECTS;
	void runCommand(session, CORRECTIONS, { sharpness, brightness, contrast });
}

// The menus

/** A percent with its sign, as the menu names brightness and contrast. */
function signed(percent: number): string {
	return percent > 0 ? `+${percent}` : String(percent);
}

/** The items that set sharpness, and those that set brightness and contrast. */
export function correctionItems(session: HeadlessSession): MenuAction[] {
	const shown = sharedAdjustments();
	const sharpening = SHARPNESSES.map((sharpness): MenuAction => {
		const percent = Math.abs(sharpness);
		return {
			label: t(sharpness < 0 ? "picture-adjust.soften" : "picture-adjust.sharpen", { percent }),
			checked: shown?.sharpness === sharpness,
			isChoice: true,
			run: () => void runCommand(session, CORRECTIONS, { sharpness }),
		};
	});
	const lights = LIGHTS.flatMap((contrast) =>
		LIGHTS.map((brightness): MenuAction => {
			const effects = { ...NO_EFFECTS, brightness, contrast };
			return {
				label: t("picture-adjust.light", {
					brightness: signed(brightness),
					contrast: signed(contrast),
				}),
				checked: shown?.brightness === brightness && shown.contrast === contrast,
				isChoice: true,
				sketch: pictureSample({ ...PLAIN_LOOK, effects }),
				run: () => void runCommand(session, CORRECTIONS, { brightness, contrast }),
			};
		}),
	);
	return [
		{ label: t("picture-adjust.sharpen-soften"), group: sharpening },
		{ label: t("picture-adjust.lights"), drawn: lights, drawnInRow: LIGHTS.length },
	];
}

/** The items that set one value which changes colours, as samples in a row. */
function effectSamples(
	session: HeadlessSession,
	name: (typeof COLOURED)[number],
	values: readonly number[],
): MenuAction[] {
	const shown = sharedAdjustments();
	return values.map((value) => ({
		label: t(`picture-adjust.${name}-of`, { value }),
		checked: shown?.[name] === value,
		isChoice: true,
		sketch: pictureSample({ ...PLAIN_LOOK, effects: { ...NO_EFFECTS, [name]: value } }),
		run: () => void runCommand(session, COLOUR, { [name]: value }),
	}));
}

export function saturationItems(session: HeadlessSession): MenuAction[] {
	const drawn = effectSamples(session, "saturation", SATURATIONS);
	return [{ label: t("picture-adjust.colour-saturation"), drawn, drawnInRow: drawn.length }];
}

export function temperatureItems(session: HeadlessSession): MenuAction[] {
	const drawn = effectSamples(session, "temperature", TEMPERATURES);
	return [{ label: t("picture-adjust.colour-tone"), drawn, drawnInRow: drawn.length }];
}

/** The recolours of the gallery, each with its name in the language of the interface. */
function namedRecolours(): { readonly name: string; readonly label: string }[] {
	return [
		{ name: NO_RECOLOUR, label: t("picture-adjust.No Recolour") },
		...PLAIN_RECOLOURS.map((name) => ({ name, label: t(`picture-adjust.${name}`) })),
		...DARK_COLOURS.map((colour) => ({
			name: `${colour} Dark`,
			label: t("picture-adjust.dark", { colour: t(`colour.${colour}`) }),
		})),
		...LIGHT_COLOURS.map((colour) => ({
			name: `${colour} Light`,
			label: t("picture-adjust.light-shades", { colour: t(`colour.${colour}`) }),
		})),
	];
}

/** The gallery of recolours, and the item that asks for any other colour. */
export function recolourItems(session: HeadlessSession): MenuAction[] {
	const { theme } = currentDocument().looks;
	const shown = sharedAdjustments()?.recolour;
	const drawn = namedRecolours().map(({ name, label }): MenuAction => {
		return {
			label,
			checked: shown === name,
			isChoice: true,
			sketch: pictureSample({
				...PLAIN_LOOK,
				recolour: recolourIn(recolourElement(name, theme), theme),
			}),
			run: () => void runCommand(session, RECOLOUR, { recolour: name }),
		};
	});
	const choose = (colour: string) =>
		void runCommand(session, RECOLOUR, { recolour: VARIATIONS, colour });
	return [
		{ label: t("picture-adjust.recolour"), drawn, drawnInRow: DARK_COLOURS.length },
		{
			label: t("picture-adjust.variations"),
			run: () => askColour({ current: FIRST_VARIATION, choose }),
		},
	];
}

export function transparencyItems(session: HeadlessSession): MenuAction[] {
	const shown = sharedAdjustments()?.transparency;
	const drawn = TRANSPARENCIES.map((transparency): MenuAction => {
		return {
			label: t("picture-adjust.transparency-of", { value: transparency }),
			checked: shown === transparency,
			isChoice: true,
			sketch: pictureSample({ ...PLAIN_LOOK, transparency }),
			run: () => void runCommand(session, TRANSPARENCY, { transparency }),
		};
	});
	return [{ label: t("pictures.transparency"), drawn, drawnInRow: drawn.length }];
}

/** The submenus of the Picture menu that change how pictures look, and the key that ends the choice of a transparent colour. */
export function adjustActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const opening = (command: string, label: string, items: () => MenuAction[]): MenuAction => ({
		label,
		disabled: state.disabled.includes(command),
		get submenu() {
			return items();
		},
	});
	const corrections = opening(CORRECTIONS, t("pictures.corrections"), () => [
		...correctionItems(session),
		{ label: t("picture-adjust.corrections-options"), run: () => openPicturePane("corrections") },
	]);
	const pick: MenuAction = {
		...plain(CLEAR_COLOUR, t("picture-adjust.clear-colour")),
		run: startPickingColour,
	};
	const colour = opening(COLOUR, t("pictures.colour"), () => [
		...[...saturationItems(session), ...temperatureItems(session), ...recolourItems(session)],
		pick,
		{ label: t("picture-adjust.colour-options"), run: () => openPicturePane("colour") },
	]);
	const transparency = opening(TRANSPARENCY, t("pictures.transparency"), () => [
		...transparencyItems(session),
		{ label: t("picture-adjust.transparency-options"), run: () => openPicturePane("transparency") },
	]);
	const end: MenuAction = {
		label: t("picture-adjust.clear-colour"),
		shortcuts: ["Escape"],
		run: endPickingColour,
	};
	return {
		menu: { corrections, colour, transparency },
		keys: isPickingColour() ? { end } : {},
	};
}
