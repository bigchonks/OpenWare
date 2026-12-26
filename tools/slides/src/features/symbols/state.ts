import { batch, createSignal } from "solid-js";
import { choice, givenText, optionalText } from "../../model/arguments.ts";
import { changeNotesBody } from "../../model/change-notes.ts";
import { characterCode, textCharacter } from "../../model/character-code.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	changeSlides,
	currentNumber,
	currentSlide,
	documentPackage,
	notesSelection,
	selectInNotes,
	type TextSelection,
} from "../../model/document.ts";
import { fontArgument, namedFont } from "../../model/fonts.ts";
import { formatText } from "../../model/format-text.ts";
import { notesBody } from "../../model/notes-page.ts";
import { editedObject, editedText, selectText } from "../../model/object-selection.ts";
import { withFont } from "../../model/run-properties.ts";
import { textBody } from "../../model/text-body.ts";
import { replaceText, typedFormat } from "../../model/text-edit.ts";
import { faceOf } from "../../model/text-faces.ts";
import { typeText } from "../../model/type-text.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";

export const UNICODE = "Unicode (hex)";
const ASCII_DECIMAL = "ASCII (decimal)";
const ASCII_HEX = "ASCII (hex)";

/** How Character code reads a code, in the order that the dialog lists them. */
export const CODE_SYSTEMS = [UNICODE, ASCII_DECIMAL, ASCII_HEX] as const;

export type CodeSystem = (typeof CODE_SYSTEMS)[number];

/** The names that the systems show, and a code of each for the problem that a wrong one is. */
const SYSTEMS = {
	[UNICODE]: { label: "symbol.from-unicode", example: "20AC" },
	[ASCII_DECIMAL]: { label: "symbol.from-ascii-decimal", example: "177" },
	[ASCII_HEX]: { label: "symbol.from-ascii-hex", example: "B1" },
} as const;

/** What the command takes, and the dialog calls, the text's own font. */
export const NORMAL_TEXT = "(normal text)";

/** How many symbols the dialog remembers. */
const MOST_RECENT = 20;

const FIRST_SYMBOL = "!";

/** The characters of the ASCII codes from 0 to 255, those past 127 as Windows has them. */
const ASCII = [...new TextDecoder("windows-1252").decode(Uint8Array.from(Array(256).keys()))];

/** The symbols inserted, the latest first. */
const [recentSymbols, setRecentSymbols] = createSignal<readonly string[]>([]);
/** The symbol that was chosen last in the dialog, where it opens again. */
const [lastSymbol, setLastSymbol] = createSignal(FIRST_SYMBOL);

export { lastSymbol, recentSymbols, setLastSymbol };

/** The name that a system shows. */
export function systemName(system: CodeSystem): string {
	return t(SYSTEMS[system].label);
}

export const symbolDialog = commandDialog();

/** Forgets the symbols, as a new session has none. */
export function resetSymbols(): void {
	setRecentSymbols([]);
	setLastSymbol(FIRST_SYMBOL);
}

/** The place in ASCII that a code gives, or undefined for a text that is no such code. */
function asciiPlace(code: string, system: CodeSystem): number | undefined {
	if (system === ASCII_DECIMAL) return /^\d{1,3}$/.test(code) ? Number(code) : undefined;
	return /^[0-9a-f]{1,2}$/i.test(code) ? Number.parseInt(code, 16) : undefined;
}

/** The character that a code stands for in a system, or undefined when it stands for none that text can hold. */
export function symbolOf(code: string, system: CodeSystem): string | undefined {
	const typed = code.trim();
	if (system === UNICODE) return textCharacter(typed);
	const character = ASCII[asciiPlace(typed, system) ?? ASCII.length];
	return character === undefined ? undefined : textCharacter(characterCode(character));
}

/** A character's code in a system, or undefined where the system has none for it. */
export function codeOf(character: string, system: CodeSystem): string | undefined {
	if (system === UNICODE) return characterCode(character);
	const place = ASCII.indexOf(character);
	if (place === -1) return undefined;
	return system === ASCII_DECIMAL ? String(place) : place.toString(16).toUpperCase();
}

/** The characters that a font holds, in the order of their codes. */
export async function fontCharacters(font: string): Promise<string[]> {
	const { font: face } = await faceOf({ font, bold: false, italic: false });
	return face.characterSet
		.toSorted((one, other) => one - other)
		.flatMap((code) => textCharacter(code.toString(16)) ?? []);
}

function systemArgument(args: Arguments): CodeSystem {
	return choice(args, "from", { choices: CODE_SYSTEMS, usual: UNICODE });
}

/** The name of the font that an argument holds, or that of the text's own when it is left out. */
function symbolFont(args: Arguments): string {
	return args.font === undefined ? NORMAL_TEXT : fontArgument(args);
}

/** Types over what is selected of the current slide's notes. */
function typeInNotes(typed: string, selection: TextSelection): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const { start, end, typing } = selection;
	const edit = { start, end, typed, format: typing, slideNumber: currentNumber() };
	changeSlides(changeNotesBody(pack, slide.path, (body) => replaceText(body, edit).body));
	const cursor = start + typed.length;
	selectInNotes({ start: cursor, end: cursor });
}

/** Selects characters of the text or the notes being edited. */
function select(selection: TextSelection): void {
	const edited = editedObject();
	if (notesSelection() !== null) selectInNotes(selection);
	else if (edited !== undefined) selectText(edited.name, selection);
}

/** Sets the characters just typed before the text cursor in a font. What is typed next keeps the font that it had. */
function setTypedFont(length: number, font: string): void {
	const notes = notesSelection();
	const cursor = (notes ?? editedText())?.end;
	const holder = notes === null ? editedObject() : notesBody(currentSlide()?.notesPage);
	if (cursor === undefined || holder === undefined) return;
	const place = { start: cursor, slideNumber: currentNumber() };
	const typing = typedFormat(textBody(holder.source), place) ?? element("a:rPr");
	select({ start: cursor - length, end: cursor });
	formatText((properties) => withFont(properties, namedFont(font)));
	select({ start: cursor, end: cursor, typing });
}

function insertSymbol(args: Arguments): void {
	const system = systemArgument(args);
	const font = symbolFont(args);
	const symbol = symbolOf(givenText(args, "character"), system);
	if (symbol === undefined) {
		const { example } = SYSTEMS[system];
		throw new Error(t("problem.symbol-code", { system: systemName(system), example }));
	}
	const notes = notesSelection();
	batch(() => {
		if (notes === null) typeText(symbol);
		else typeInNotes(symbol, notes);
		if (font !== NORMAL_TEXT) setTypedFont(symbol.length, font);
		setRecentSymbols((symbols) =>
			[symbol, ...symbols.filter((each) => each !== symbol)].slice(0, MOST_RECENT),
		);
	});
}

/** What the dialog shows as it opens, then what is `typed`. */
function dialogSettings(typed: Arguments): Arguments {
	const from = systemArgument(typed);
	return {
		character: optionalText(typed, "character") ?? codeOf(lastSymbol(), from) ?? "",
		from,
		font: symbolFont(typed),
	};
}

export const commands: Commands = {
	"insert.symbol": {
		run: insertSymbol,
		disabled: () => editedText() === null && notesSelection() === null,
		dialog: dialogSettings,
	},
};
