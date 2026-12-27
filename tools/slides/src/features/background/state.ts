import { addReadyPicture } from "../../model/add-ready-picture.ts";
import { choice, givenText, transparencyOf } from "../../model/arguments.ts";
import {
	backgroundOrigin,
	backgroundTransparency,
	hasOwnBackground,
	withBackground,
	withoutBackground,
} from "../../model/background.ts";
import type { DrawingContext } from "../../model/colour.ts";
import { colourContext } from "../../model/colour-context.ts";
import type { ChosenColour } from "../../model/colour-request.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { copyRelated } from "../../model/copy-related.ts";
import {
	changeSlides,
	currentSlide,
	documentPackage,
	isSelected,
	slides,
} from "../../model/document.ts";
import { type DrawnFill, NO_FILL } from "../../model/fill.ts";
import { fillColour } from "../../model/fill-colour.ts";
import { fillEditor } from "../../model/fill-editor.ts";
import { givenColour } from "../../model/given-colour.ts";
import { type FillPicture, givenPicture, givenTexture } from "../../model/given-fill.ts";
import { givenGradient } from "../../model/given-gradient.ts";
import { changedLayout, givenLayout, isNoChange } from "../../model/given-layout.ts";
import { givenPattern } from "../../model/given-pattern.ts";
import { readImageLayout, withImageLayout } from "../../model/image-layout.ts";
import { isMasterView, type Pattern, selectedPattern } from "../../model/master-view.ts";
import { nameOfColour, withTransparency } from "../../model/named-colour.ts";
import { type OfficePackage, readPart } from "../../model/package.ts";
import { PATTERNS } from "../../model/pattern-fill.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { runCommand, type Session } from "../../model/session.ts";
import { withSlideRoot } from "../../model/slide-root.ts";
import { element, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

const FILL_COMMAND = "design.background-fill";

/** The kinds of background, by the names that commands take. */
const TYPES = ["solid", "gradient", "picture", "texture", "pattern"] as const;
type BackgroundType = (typeof TYPES)[number];

/** A slide, or in Slide Master view a layout or master, whose background the commands change. */
interface Target {
	readonly path: string;
	/** The background that it shows, its own or not. */
	readonly fill: DrawnFill;
	readonly colours: DrawingContext;
	/** The path of the slide, layout or master that the background comes from. */
	readonly origin: string;
	/** Whether it has a background of its own that it can do without. */
	readonly canReset: boolean;
}

function slideTarget({ path, layout, master, background, colours }: DrawnSlide): Target {
	const pack = documentPackage();
	const slide = { path, root: pack === null ? layout.root : readPart(pack, path) };
	return {
		path,
		fill: background,
		colours,
		origin: backgroundOrigin([slide, layout, master]),
		canReset: hasOwnBackground(slide.root),
	};
}

/** A slide master or layout as a target. A master has no other background to go back to. */
function patternTarget({ master, layout }: Pattern): Target {
	return {
		path: (layout ?? master).path,
		fill: layout?.background ?? master.background ?? NO_FILL,
		colours: colourContext(master),
		origin: backgroundOrigin(layout === undefined ? [master] : [layout, master]),
		canReset: layout !== undefined && hasOwnBackground(layout.root),
	};
}

/** What the commands change: the selected slides, or in Slide Master view the selected master or layout. */
function targets(): Target[] {
	if (!isMasterView()) return slides().filter(isSelected).map(slideTarget);
	const pattern = selectedPattern();
	return pattern === undefined ? [] : [patternTarget(pattern)];
}

/** The one of them whose background the pane shows: the current slide. */
function shownTarget(): Target | undefined {
	const slide = currentSlide();
	if (isMasterView()) return targets()[0];
	return slide === undefined ? undefined : slideTarget(slide);
}

// Changing backgrounds

/** Gives each target the fill that `fillOf` makes for it, in one change. What the fill uses, such as a picture, comes from the part at `origin`, or else from where the target's background came from. */
function changeBackgrounds(
	fillOf: (target: Target) => XmlElement,
	{ from = documentPackage(), origin }: { from?: OfficePackage | null; origin?: string } = {},
): void {
	if (from === null) return;
	const changed = targets().reduce((pack, target) => {
		const source = { pack, isSame: true, path: origin ?? target.origin };
		const copied = copyRelated(pack, target.path, source, [fillOf(target)]);
		const [fill] = copied.elements;
		if (fill === undefined) return pack;
		const root = withBackground(readPart(copied.pack, target.path), fill);
		return withSlideRoot(copied.pack, target.path, root);
	}, from);
	changeSlides(changed);
}

function fillWithColour(args: Arguments): void {
	const transparency = args.transparency === undefined ? undefined : transparencyOf(args);
	const colour = args.colour === undefined ? undefined : givenColour(givenText(args, "colour"), 0);
	changeBackgrounds(({ fill }) => {
		const kept = fill.kind === "solid" ? backgroundTransparency(fill) : 0;
		const solid = withTransparency(colour ?? fillColour(fill), transparency ?? kept);
		return element("a:solidFill", {}, [solid]);
	});
}

function fillWithGradient({ gradient = {} }: Arguments): void {
	if (typeof gradient !== "object" || gradient === null || Array.isArray(gradient)) {
		throw new Error(t("problem.settings"));
	}
	const { kind, ...settings }: Arguments = { ...gradient };
	const fillOf = givenGradient({ ...settings, type: kind });
	changeBackgrounds(({ fill }) => fillOf(fill));
}

/** The a:blipFill that a background is, or undefined for another one, or one of the theme, whose pictures no slide has. */
function imageFill({ image, source }: DrawnFill): XmlElement | undefined {
	return image === null || source?.name !== "a:blipFill" ? undefined : source;
}

/** Changes how the pictures that the backgrounds show lie. Throws where nothing is to change, or a background is no picture. */
function changeLayouts(args: Arguments): void {
	const change = givenLayout(args);
	const fills = new Map(targets().map(({ path, fill }) => [path, imageFill(fill)]));
	if (isNoChange(change) || [...fills.values()].includes(undefined)) {
		throw new Error(t("problem.no-picture"));
	}
	changeBackgrounds(({ path }) => {
		const fill = fills.get(path) ?? element("a:blipFill");
		return withImageLayout(fill, changedLayout(readImageLayout(fill), change));
	});
}

/** Shows a picture that the presentation is given on every target, which share its file. */
function fillWithImage({ picture, layout }: FillPicture): void {
	const [pack, first] = [documentPackage(), targets()[0]];
	if (pack === null || first === undefined) return;
	const added = addReadyPicture(pack, first.path, picture);
	const fill = withImageLayout(element("a:blipFill", { dpi: 0 }, [added.blip]), layout);
	changeBackgrounds(() => fill, { from: added.pack, origin: first.path });
}

async function fillWithPicture(args: Arguments): Promise<void> {
	if (args.files === undefined) changeLayouts(args);
	else fillWithImage(await givenPicture(args));
}

async function fillWithTexture(args: Arguments): Promise<void> {
	if (args.texture === undefined) {
		changeLayouts(args);
		return;
	}
	const change = givenLayout(args);
	const { picture, layout } = await givenTexture(args);
	fillWithImage({ picture, layout: changedLayout(layout, change) });
}

function fillWithPattern(args: Arguments): void {
	const fillOf = givenPattern(args);
	changeBackgrounds(({ fill }) => fillOf(fill));
}

const FILLING: Readonly<Record<BackgroundType, (args: Arguments) => void | Promise<void>>> = {
	solid: fillWithColour,
	gradient: fillWithGradient,
	picture: fillWithPicture,
	texture: fillWithTexture,
	pattern: fillWithPattern,
};

/** The type that a fill is of, with its colour for one that commands cannot give. */
function typeOf({ kind, layout }: DrawnFill): BackgroundType {
	if (kind === "picture") return layout?.tile ? "texture" : "picture";
	return TYPES.find((type) => type === kind) ?? "solid";
}

/** The fill that the pane shows. */
function fillNow(): DrawnFill {
	return shownTarget()?.fill ?? NO_FILL;
}

function givenType(args: Arguments): BackgroundType {
	return choice(args, "type", { choices: TYPES, usual: typeOf(fillNow()) });
}

function resetBackgrounds(): void {
	const pack = documentPackage();
	if (pack === null) return;
	const changed = targets()
		.filter(({ canReset }) => canReset)
		.reduce(
			(left, { path }) => withSlideRoot(left, path, withoutBackground(readPart(left, path))),
			pack,
		);
	changeSlides(changed);
}

// What the pane shows

/** The settings of a gradient background, as its command takes them. */
function gradientShown(): Arguments | undefined {
	const settings = backgroundFill.currentGradient();
	if (settings === null) return undefined;
	const { type: kind, angle, stops } = settings;
	return { kind, ...(angle === null ? {} : { angle }), stops };
}

/** The settings that the pane shows, with those typed into it. Another type starts opaque. */
function paneSettings(typed: Arguments): Arguments {
	const fill = fillNow();
	const type = givenType(typed);
	const { colour, pattern } = fill;
	return {
		type,
		colour: colour === null ? undefined : nameOfColour(colour),
		transparency: type === typeOf(fill) ? backgroundTransparency(fill) : 0,
		gradient: gradientShown(),
		tile: type === "texture",
		pattern: pattern === null ? undefined : PATTERNS[pattern.preset].name,
		foreground: pattern === null ? undefined : nameOfColour(pattern.foreground),
		background: pattern === null ? undefined : nameOfColour(pattern.background),
		...typed,
	};
}

/** A command that waits for a target that `isFit` accepts. */
function onTargets(run: Command["run"], isFit: (target: Target) => boolean): Command {
	return { run, disabled: () => !targets().some(isFit) };
}

export const commands: Commands = {
	[FILL_COMMAND]: {
		...onTargets(
			(args) => FILLING[givenType(args)](args),
			() => true,
		),
		dialog: paneSettings,
	},
	"design.reset-background": onTargets(resetBackgrounds, ({ canReset }) => canReset),
};

/** The settings of the current slide's background, as the Format Background pane shows and changes them. */
export const backgroundFill = fillEditor({
	fill: () => shownTarget()?.fill,
	colours: () => shownTarget()?.colours,
	canTurn: false,
	setGradient: (session, { type: kind, ...settings }) =>
		runCommand(session, FILL_COMMAND, { type: "gradient", gradient: { kind, ...settings } }),
	setPicture: (session, settings) =>
		runCommand(session, FILL_COMMAND, { type: "picture", ...settings }),
	setPattern: (session, settings) =>
		runCommand(session, FILL_COMMAND, { type: "pattern", ...settings }),
});

/** The colour of a solid background, which the Colours dialog starts with. */
export function backgroundColour(): ChosenColour {
	const { hex, transparency } = backgroundFill.fill()?.colour ?? {
		hex: "#FFFFFF",
		transparency: 0,
	};
	return { colour: hex, transparency };
}

/** Fills the backgrounds with a colour that a person chose. */
export function setBackgroundColour(session: Session, chosen: Partial<ChosenColour>): void {
	runCommand(session, FILL_COMMAND, { type: "solid", ...chosen });
}

/** Fills the backgrounds with the texture of a name. */
export function setBackgroundTexture(session: Session, texture: string): void {
	runCommand(session, FILL_COMMAND, { type: "texture", texture });
}
