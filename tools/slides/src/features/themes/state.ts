import { choice, givenChoice, numberFrom } from "../../model/arguments.ts";
import { BUILT_IN_THEMES, type BuiltInTheme } from "../../model/built-in-themes.ts";
import {
	copyMaster,
	type NewMaster,
	withoutUnusedMasters,
	withVariant,
} from "../../model/change-masters.ts";
import { themeColour } from "../../model/colour.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import {
	changeSlides,
	currentMaster,
	documentPackage,
	isSelected,
	presentation,
	slides,
} from "../../model/document.ts";
import { moveToMaster } from "../../model/move-to-master.ts";
import { addMaster } from "../../model/new-master.ts";
import { type OfficePackage, readPart, relatedPart } from "../../model/package.ts";
import type { DrawnSlide, Master } from "../../model/presentation.ts";
import { readTheme } from "../../model/theme.ts";
import { inVariant, VARIANTS, type Variant, variantMap } from "../../model/theme-variant.ts";
import { findChild } from "../../model/xml.ts";

/** The slides that a theme or variant is for: all of them, or the selected ones. */
function scopeOf(args: Arguments): "all" | "selected" {
	return choice(args, "slides", { choices: ["all", "selected"], usual: "all" });
}

/** Moves the selected slides to a new slide master. The masters that this leaves without slides go. */
function moveSelected(pack: OfficePackage, selected: readonly DrawnSlide[], master: NewMaster) {
	const left = new Set(selected.map((slide) => slide.master.path));
	changeSlides(withoutUnusedMasters(moveToMaster(pack, selected, master), left));
}

/** Gives all or the selected slides a slide master in a built-in theme. */
function applyTheme(args: Arguments): void {
	const names = BUILT_IN_THEMES.map(({ name }) => name);
	const name = givenChoice(args, "theme", names);
	const scope = scopeOf(args);
	const [pack, open] = [documentPackage(), presentation()];
	const theme = BUILT_IN_THEMES.find((each) => each.name === name);
	if (pack === null || open === null || theme === undefined) return;
	const selected = slides().filter(isSelected);
	if (scope === "selected" && selected.length === 0) return;
	const added = addMaster(pack, theme);
	const master: NewMaster = { path: added.path, layouts: new Map() };
	if (scope === "selected") {
		moveSelected(added.pack, selected, master);
		return;
	}
	const before = new Set(open.masters.map(({ path }) => path));
	changeSlides(withoutUnusedMasters(moveToMaster(added.pack, slides(), master), before));
}

/** Gives the current slide's master, or a copy of it for the selected slides, a variant of its theme. */
function applyVariant(args: Arguments): void {
	const number = numberFrom(args, "variant", { least: 1, most: VARIANTS.length });
	const scope = scopeOf(args);
	const variant = VARIANTS.find((each) => each === number);
	const [pack, master] = [documentPackage(), currentMaster()];
	if (pack === null || master === undefined || variant === undefined) return;
	if (scope === "all") {
		const changed = withVariant(pack, master.path, variant);
		if (changed !== pack) changeSlides(changed);
		return;
	}
	const selected = slides().filter(isSelected);
	const isInVariant = (slide: DrawnSlide) =>
		slide.master === master && master.theme.variant === variant;
	if (selected.every(isInVariant)) return;
	const copied = copyMaster(pack, master.path);
	moveSelected(withVariant(copied.pack, copied.path, variant), selected, copied);
}

const isClosed = () => presentation() === null;

export const commands: Commands = {
	"design.theme": { run: applyTheme, disabled: isClosed },
	"design.variant": { run: applyVariant, disabled: isClosed },
};

/** What a picture of a theme shows of it. Its colours are #RRGGBB. */
export interface ThemeLook {
	readonly background: string;
	readonly text: string;
	readonly accents: readonly string[];
	/** The font of its headings. */
	readonly heading: string;
}

function builtInLook({ dark, light, accents, fonts, isDark = false }: BuiltInTheme): ThemeLook {
	const [background, text] = isDark ? [dark[0], light[0]] : [light[0], dark[0]];
	return {
		background: `#${background}`,
		text: `#${text}`,
		accents: accents.map((hex) => `#${hex}`),
		heading: fonts.heading,
	};
}

/** The built-in themes, each with whether the current slide has it. */
export function themeChoices() {
	const current = currentMaster()?.theme.name;
	return BUILT_IN_THEMES.map((theme) => ({
		name: theme.name,
		isCurrent: theme.name === current,
		look: builtInLook(theme),
	}));
}

/** The current slide's theme in one of its variants. */
function variantLook(pack: OfficePackage, master: Master, variant: Variant): ThemeLook {
	const root = readPart(pack, relatedPart(pack, master.path, "theme") ?? "");
	const theme = readTheme(inVariant(root, variant));
	const own = findChild(master.root, "p:clrMap")?.attributes ?? {};
	const map = variantMap(own, master.theme.variant, variant);
	const colour = (name: string) => themeColour(name, { theme, map, images: new Map() }).hex;
	return {
		background: colour("bg1"),
		text: colour("tx1"),
		accents: [1, 2, 3, 4, 5, 6].map((number) => colour(`accent${number}`)),
		heading: theme.fonts.heading,
	};
}

/** The variants of the current slide's theme, each with whether the slide has it. */
export function variantChoices() {
	const [pack, master] = [documentPackage(), currentMaster()];
	if (pack === null || master === undefined) return [];
	return VARIANTS.map((variant) => ({
		variant,
		isCurrent: variant === master.theme.variant,
		look: variantLook(pack, master, variant),
	}));
}
