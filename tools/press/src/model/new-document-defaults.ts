import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import type { Arguments } from "./command.ts";
import { withAuthor } from "./core-properties.ts";
import { type GridSettings, givenGrid, withGrid } from "./drawing-grid.ts";
import { readKeptFile, type Scratch, writeKeptFile } from "./kept-file.ts";
import { stylesToKeep, withKeptStyles } from "./kept-styles.ts";
import { newDocumentPackage } from "./new-document.ts";
import { withNormalFont, withNormalSettings } from "./normal-style.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { userName } from "./options.ts";
import type { OfficePackage } from "./package.ts";
import { givenLook, withPageLook } from "./page-settings.ts";
import { givenSettings } from "./paragraph-arguments.ts";
import { textSettings } from "./text-settings.ts";

/** One part of what this device keeps for new documents. */
interface KeptLook {
	/** Where its settings are in the tool's scratch storage. */
	readonly path: string;
	/** The settings that a kept file holds. Throws for any that are none. */
	read(kept: Arguments): Arguments;
	/** A document's package with the settings in Normal, or for its pages. */
	give(document: OpenDocument, settings: Arguments): OfficePackage;
}

const PARAGRAPH: KeptLook = {
	path: "new-documents/paragraph.json",
	read: (kept) => ({ ...givenSettings(kept, { lineSpacing: null, mirrorIndents: null }) }),
	give: withNormalSettings,
};

const FONT: KeptLook = {
	path: "new-documents/font.json",
	read(kept) {
		textSettings(kept, openDocument(newDocumentPackage()).looks.theme);
		return kept;
	},
	give: withNormalFont,
};

const PAGE: KeptLook = {
	path: "new-documents/page-setup.json",
	read(kept) {
		const document = openDocument(newDocumentPackage());
		withPageLook(document, document.sections, givenLook(kept));
		return kept;
	},
	give: (document, settings) => withPageLook(document, document.sections, givenLook(settings)),
};

const STYLES: KeptLook = {
	path: "new-documents/styles.json",
	read: (kept) => kept,
	give: withKeptStyles,
};

const GRID: KeptLook = {
	path: "new-documents/grid.json",
	read: (kept) => ({ ...givenGrid(kept) }),
	give: withGrid,
};

/** The styles come first, as the others are set in Normal. */
const LOOKS = [STYLES, PARAGRAPH, FONT, PAGE, GRID];

let scratch: Scratch;
/** The settings that new documents start with, where they are not the usual ones. */
let settings: ReadonlyMap<KeptLook, Arguments> = new Map();

/** The settings that this device keeps for a part of the look: none where they cannot be read. */
async function readKept({ path, read }: KeptLook): Promise<Arguments> {
	const kept = await readKeptFile(scratch, path);
	try {
		return typeof kept === "object" && kept !== null ? read({ ...kept }) : {};
	} catch {
		return {};
	}
}

/** Takes up what this device keeps for new documents, or the usual look where that is nothing or cannot be read. */
export async function loadNewDocumentDefaults(
	platform: HeadlessPlatform | undefined,
): Promise<void> {
	scratch = platform?.scratch;
	const kept = LOOKS.map(async (look) => [look, await readKept(look)] as const);
	settings = new Map(await Promise.all(kept));
}

async function keep(look: KeptLook, chosen: Arguments): Promise<void> {
	settings = new Map([...settings, [look, chosen]]);
	const problem = t("problem.default-not-kept");
	await writeKeptFile(scratch, look.path, { value: chosen, problem });
}

/** Has new documents start with paragraph settings in Normal, on this device from now on. */
export function keepParagraphDefault(chosen: Arguments): Promise<void> {
	return keep(PARAGRAPH, chosen);
}

/** Has new documents start with settings of the Font dialog in Normal, on this device from now on. */
export function keepFontDefault(chosen: Arguments): Promise<void> {
	return keep(FONT, chosen);
}

/** Has new documents start with pages set up as Page Setup has them, on this device from now on. */
export function keepPageDefault(chosen: Arguments): Promise<void> {
	return keep(PAGE, chosen);
}

/** Has new documents start with a grid and guides, on this device from now on. */
export function keepGridDefault(chosen: GridSettings): Promise<void> {
	return keep(GRID, { ...chosen });
}

/** The settings of the grid and the guides that new documents start with, where this device keeps any. */
export function keptGrid(): Partial<GridSettings> {
	return settings.get(GRID) ?? {};
}

/** Has new documents start with a style of a document as it is there, on this device from now on. */
export async function keepStyleDefault(document: OpenDocument, id: string): Promise<void> {
	await keep(STYLES, { ...settings.get(STYLES), ...stylesToKeep(document, id) });
	if (id !== document.looks.styles.paragraphDefault) return;
	// Normal is kept whole, so what was set in it before has no more say.
	await keep(PARAGRAPH, {});
	await keep(FONT, {});
}

/** The package of a new document by its author, with the look that this device keeps for them. */
export function startedPackage(): OfficePackage {
	return LOOKS.reduce(
		(pack, look) => {
			const chosen = settings.get(look) ?? {};
			return Object.keys(chosen).length === 0 ? pack : look.give(openDocument(pack), chosen);
		},
		withAuthor(newDocumentPackage(), userName()),
	);
}
