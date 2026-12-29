import { type DefaultLook, USUAL_DEFAULTS } from "./built-in-styles.ts";
import { isSameSpacing, notedName, setSpacing, withSetNoted } from "./chosen-style-set.ts";
import { ensurePart } from "./ensure-part.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { defaultsLike, readDefaults, withDefaults, withThoseOf } from "./style-defaults.ts";
import { stylesRoot } from "./style-set-format.ts";
import type { XmlElement } from "./xml.ts";

/** The space after paragraphs in points, and between lines in lines, of the choices that are no style set's own. */
const SPACINGS = {
	"no-paragraph-space": { after: 0, lines: 1 },
	compact: { after: 4, lines: 1 },
	tight: { after: 6, lines: 1.15 },
	open: { after: 10, lines: 1.15 },
	relaxed: { after: 6, lines: 1.5 },
	double: { after: 8, lines: 2 },
} as const satisfies Readonly<Record<string, Omit<DefaultLook, "size">>>;

export type SpacingPreset = "default" | keyof typeof SPACINGS;

/** The choices of paragraph spacing for a document, in the order of their menu. */
export const SPACING_PRESETS: readonly SpacingPreset[] = [
	"default",
	...(Object.keys(SPACINGS) as (keyof typeof SPACINGS)[]),
];

/** The w:pPr with the spacing of a choice in a document. */
function spacingFor(document: OpenDocument, preset: SpacingPreset): XmlElement {
	if (preset === "default") return setSpacing(document);
	return defaultsLike({ ...USUAL_DEFAULTS, ...SPACINGS[preset] }).paragraph;
}

/** The choice that a document's defaults are, that of its style set first, or undefined where they are none. */
export function chosenSpacing(document: OpenDocument): SpacingPreset | undefined {
	const { paragraph } = readDefaults(stylesRoot(document));
	return SPACING_PRESETS.find((preset) => isSameSpacing(spacingFor(document, preset), paragraph));
}

/** The document's package with the spacing of a choice in its defaults, which no paragraph or style that sets its own follows. */
export function withDefaultSpacing(document: OpenDocument, preset: SpacingPreset): OfficePackage {
	const { main } = document;
	const spacing = spacingFor(document, preset);
	const { pack, path } = ensurePart(document.pack, main, "styles");
	const root = readPart(pack, path);
	const own = readDefaults(root);
	const paragraph = withThoseOf(own.paragraph, spacing, ["w:spacing"]);
	const changed = withPart(pack, path, withDefaults(root, { ...own, paragraph }));
	return withSetNoted({ pack: changed, main }, notedName(document), setSpacing(document));
}
