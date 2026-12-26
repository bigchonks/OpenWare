import { t } from "../text.ts";
import { availableStyles } from "./apply-style.ts";
import { builtInName } from "./built-in-name.ts";
import { currentDocument } from "./document.ts";
import { listedStyles } from "./listed-styles.ts";
import { isBlank, type OpenDocument } from "./open-document.ts";
import { paragraphsWithin } from "./stories.ts";
import { baseName, loadSampleFonts, styleLook, styleSample } from "./style-look.ts";
import { styleOptions } from "./style-options.ts";
import type { StyleEntry } from "./styles.ts";

const known = new WeakMap<OpenDocument, ReadonlySet<string>>();

/** The name of the paragraph style that a linked style's character style goes with, or undefined for any other style. */
function twinOf({ looks: { styles } }: OpenDocument, name: string): string | undefined {
	const id = styles.idNamed(name);
	const style = styles.entries.find((each) => each.id === id);
	return style?.type === "character" ? styles.nameOf(style.link) : undefined;
}

function readUsedStyles(document: OpenDocument): ReadonlySet<string> {
	const { stories, looks } = document;
	const filled = stories.filter((story) => !isBlank(story));
	const names = new Set<string>();
	for (const block of filled.flatMap(paragraphsWithin)) {
		const { style, pieces } = looks.paragraph(block);
		names.add(style);
		for (const piece of pieces) if (piece.style !== null) names.add(piece.style);
	}
	const twins = [...names].flatMap((name) => twinOf(document, name) ?? []);
	return new Set([...names, ...twins]);
}

/** The names of the styles that the document's paragraphs and text are in, both of a linked one's among them. */
function usedStyles(): ReadonlySet<string> {
	const document = currentDocument();
	const used = known.get(document) ?? readUsedStyles(document);
	known.set(document, used);
	return used;
}

/** The styles that the Styles pane, the Style box and the Styles menu list, as the options of the pane have them. */
export function currentStyles(): StyleEntry[] {
	const document = currentDocument();
	const source = {
		used: usedStyles(),
		held: new Set(document.looks.styles.entries.map(({ name }) => name)),
		fontOf: (style: StyleEntry) => styleLook(style).font,
		baseOf: baseName,
	};
	return listedStyles(availableStyles(document), source, styleOptions());
}

/** A style's name in the language of the interface, the user's own as it is. */
export function styleLabel(name: string): string {
	const builtIn = builtInName(name);
	if (builtIn === undefined) return name;
	const label = t(`style.${builtIn.base}`);
	const { number } = builtIn;
	return number === undefined ? label : t("styles.numbered", { name: label, number });
}

/** What lists show for a style: its name and its other names, or those alone while built-in names are hidden. */
export function listedLabel({ name, aliases }: StyleEntry): string {
	const isHidden = styleOptions().hideBuiltInName && aliases.length > 0;
	return [...(isHidden ? [] : [styleLabel(name)]), ...aliases].join(",");
}

/** A choice of a box of styles: the style's name, what the box shows for it, and how it is drawn. */
interface StyleChoice {
	readonly value: string;
	readonly label: string;
	readonly sample: Readonly<Record<string, string>>;
}

/** The choices of a box of styles. How each is drawn is read only once the box shows it. */
export function styleChoices(): StyleChoice[] {
	return currentStyles().map((style) => ({
		value: style.name,
		label: listedLabel(style),
		get sample() {
			return styleSample(style);
		},
	}));
}

/** Loads the fonts that the names in a box of styles are drawn in. */
export function showStyleSamples(): Promise<void> {
	return loadSampleFonts(currentStyles());
}
