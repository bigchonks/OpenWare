import { createSignal } from "solid-js";
import { hexColour } from "./named-colour.ts";
import { COLOUR_NAMES, type ColourScheme, type FontScheme } from "./theme-schemes.ts";

/** The schemes that a person made, in the order they were saved. */
type CustomSchemes = {
	readonly colours: readonly ColourScheme[];
	readonly fonts: readonly FontScheme[];
};

type Fields = Readonly<Record<string, unknown>>;

const NONE: CustomSchemes = { colours: [], fonts: [] };

const [customSchemes, setCustomSchemes] = createSignal(NONE);

export { customSchemes };

/** Forgets the schemes, as a new session has none. */
export function resetCustomSchemes(): void {
	setCustomSchemes(NONE);
}

/** A list of schemes with `scheme` in place of the one of its name, or last. */
function withSaved<Scheme extends { readonly name: string }>(
	schemes: readonly Scheme[],
	scheme: Scheme,
): readonly Scheme[] {
	const place = schemes.findIndex(({ name }) => name === scheme.name);
	return place === -1 ? [...schemes, scheme] : schemes.with(place, scheme);
}

export function saveColourScheme(scheme: ColourScheme): void {
	setCustomSchemes((before) => ({ ...before, colours: withSaved(before.colours, scheme) }));
}

export function saveFontScheme(scheme: FontScheme): void {
	setCustomSchemes((before) => ({ ...before, fonts: withSaved(before.fonts, scheme) }));
}

// Bringing back those that a session kept

function isFields(value: unknown): value is Fields {
	return typeof value === "object" && value !== null;
}

function isColourScheme(value: unknown): value is ColourScheme {
	if (!isFields(value) || typeof value.name !== "string") return false;
	const { colours } = value;
	if (!isFields(colours)) return false;
	return COLOUR_NAMES.every((name) => {
		const colour = colours[name];
		return typeof colour === "string" && hexColour(colour) === colour;
	});
}

function isFontScheme(value: unknown): value is FontScheme {
	return isFields(value) && [value.name, value.heading, value.body].every(isText);
}

function isText(value: unknown): value is string {
	return typeof value === "string";
}

function listOf<Scheme>(value: unknown, isScheme: (each: unknown) => each is Scheme): Scheme[] {
	return Array.isArray(value) ? value.filter(isScheme) : [];
}

/** Brings back the schemes that a session's state holds, without anything in it that is none. */
export function restoreCustomSchemes(kept: unknown): void {
	if (!isFields(kept)) return;
	setCustomSchemes({
		colours: listOf(kept.colours, isColourScheme),
		fonts: listOf(kept.fonts, isFontScheme),
	});
}
