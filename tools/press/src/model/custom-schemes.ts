import type { HeadlessPlatform, PressThemeColours } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { isName, namedEntries } from "./custom-names.ts";
import { readKeptFile, type Scratch, writeKeptFile } from "./kept-file.ts";
import { SCHEME_COLOURS, type Theme } from "./theme.ts";

/** Where the schemes are in the tool's scratch storage. */
const PATH = "theme-schemes.json";

const HEX = /^#[0-9A-F]{6}$/;

/** The colour and font schemes that the user made, by their names. */
interface CustomSchemes {
	readonly colours: ReadonlyMap<string, PressThemeColours>;
	readonly fonts: ReadonlyMap<string, Theme["fonts"]>;
}

export type SchemeKind = keyof CustomSchemes;

let scratch: Scratch;

const [customSchemes, setCustomSchemes] = createSignal<CustomSchemes>({
	colours: new Map(),
	fonts: new Map(),
});

export { customSchemes };

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === "object" && value !== null;
}

function isColours(value: unknown): value is PressThemeColours {
	if (!isRecord(value)) return false;
	return Object.values(SCHEME_COLOURS).every((key) => HEX.test(String(value[key])));
}

function isFonts(value: unknown): value is Theme["fonts"] {
	return isRecord(value) && isName(value.heading) && isName(value.body);
}

/** Takes up the schemes that this device keeps. */
export async function loadCustomSchemes(platform: HeadlessPlatform | undefined): Promise<void> {
	scratch = platform?.scratch;
	const kept = await readKeptFile(scratch, PATH);
	const { colours, fonts } = isRecord(kept) ? kept : {};
	setCustomSchemes({
		colours: namedEntries(colours, isColours),
		fonts: namedEntries(fonts, isFonts),
	});
}

/** Has Press list these schemes from now on, on this device in later sessions too. */
async function keepSchemes(schemes: CustomSchemes): Promise<void> {
	setCustomSchemes(schemes);
	const value = { colours: [...schemes.colours], fonts: [...schemes.fonts] };
	await writeKeptFile(scratch, PATH, { value, problem: t("problem.schemes-not-kept") });
}

/** Keeps a colour scheme, in place of the user's one with that name if there is one. */
export function keepColours(name: string, colours: PressThemeColours): Promise<void> {
	const schemes = customSchemes();
	return keepSchemes({ ...schemes, colours: new Map([...schemes.colours, [name, colours]]) });
}

/** Keeps a font scheme, in place of the user's one with that name if there is one. */
export function keepFonts(name: string, fonts: Theme["fonts"]): Promise<void> {
	const schemes = customSchemes();
	return keepSchemes({ ...schemes, fonts: new Map([...schemes.fonts, [name, fonts]]) });
}

/** Takes a scheme off the user's own ones. Throws a problem where there is none with that name. */
export async function dropScheme(kind: SchemeKind, name: string): Promise<void> {
	const schemes = customSchemes();
	if (!schemes[kind].has(name)) throw new Error(t("problem.no-custom-scheme", { name }));
	const left = new Map<string, unknown>(schemes[kind]);
	left.delete(name);
	await keepSchemes({ ...schemes, [kind]: left });
}
