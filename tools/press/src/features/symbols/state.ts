import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { choice, optionalText, requiredChoice } from "../../model/arguments.ts";
import {
	CODE_KINDS,
	type CodeKind,
	characterOfCode,
	unicodeOf,
} from "../../model/character-codes.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, runCommand } from "../../model/command-actions.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	selection,
	setTypingFormat,
	typingFormat,
} from "../../model/document.ts";
import { replaceRange } from "../../model/edit-text.ts";
import { typingAt } from "../../model/format-text.ts";
import { fontName } from "../../model/label-format.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { placeholderAt } from "../../model/placeholders.ts";
import { rangeOf } from "../../model/selection.ts";
import { characterName } from "../../model/symbol-subsets.ts";
import { withFont } from "../../model/text-properties.ts";
import { element } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { specialCharacters } from "./logic/special-characters.ts";

const INSERT = "insert.symbol";
const INSERT_SPECIAL = "insert.special-character";

/** The font argument that keeps the font of the text. */
const NORMAL_TEXT = "(normal text)";

/** The symbols that the menu lists before others are used. */
const FIRST_SYMBOLS: readonly string[] = [..."€£¥©®™±≠≤≥÷×∞µαβπΩ∑☺"];
/** The most symbols that count as recently used. */
const MOST_RECENT = 20;

const [recentSymbols, setRecentSymbols] = createSignal(FIRST_SYMBOLS);

export { recentSymbols };

/** Starts a session with the symbols used before it forgotten. */
export function startSymbols(): void {
	setRecentSymbols(FIRST_SYMBOLS);
}

/** Whether a symbol has no text to go into: with cells or an object selected, and while nothing may change. */
function takesNoSymbol(): boolean {
	return isReadOnly() || selection().kind !== "text";
}

/** Types a character in place of the selected text, in a font of its own or in that of the text, which typing then goes on in. */
function insertCharacter(character: string, font: string | undefined): void {
	const document = currentDocument();
	const selected = selection();
	if (selected.kind !== "text") return;
	const range = placeholderAt(document, selected) ?? rangeOf(selected);
	const own = typingAt(document, selected).own ?? element("w:rPr");
	const look = font === undefined ? typingFormat() : withFont({ own }, font);
	applyEdit({
		...replaceRange(document, range, character, look),
		name: t("symbols.insert"),
		repeat: () => {
			if (!takesNoSymbol()) insertCharacter(character, font);
		},
	});
	if (font !== undefined) setTypingFormat(own);
}

/** The character that the arguments' code stands for. Throws the problem with a code of none. */
function characterArgument(args: Arguments): string {
	const code = optionalText(args, "character");
	if (code === undefined) throw new Error(t("problem.text", { name: "character" }));
	const kind = choice(args, "from", { choices: CODE_KINDS, usual: "Unicode (hex)" });
	const character = characterOfCode(code, kind);
	if (character === undefined) throw new Error(t("problem.no-character", { character: code }));
	return character;
}

function insertSymbol(args: Arguments): void {
	const character = characterArgument(args);
	const font = args.font === NORMAL_TEXT ? undefined : fontName(args);
	insertCharacter(character, font);
	const others = recentSymbols().filter((each) => each !== character);
	setRecentSymbols([character, ...others].slice(0, MOST_RECENT));
}

function insertSpecial(args: Arguments): void {
	const special = specialCharacters();
	const name = requiredChoice(
		args,
		"name",
		special.map((each) => each.name),
	);
	const character = special.find((each) => each.name === name)?.character;
	if (character !== undefined) insertCharacter(character, undefined);
}

const symbol: Command = { run: insertSymbol, disabled: takesNoSymbol };
const specialCharacter: Command = { run: insertSpecial, disabled: takesNoSymbol };

export const commands: Commands = { [INSERT]: symbol, [INSERT_SPECIAL]: specialCharacter };

type SymbolTab = "symbols" | "special";

/** The tab that the Symbol dialog shows, or null while it is closed. */
const [symbolTab, setSymbolTab] = createSignal<SymbolTab | null>(null);
/** How often the Symbol dialog was asked for. */
const [dialogCalls, setDialogCalls] = createSignal(0);

export { dialogCalls, setSymbolTab, symbolTab };

function openSymbolDialog(): void {
	batch(() => {
		setSymbolTab("symbols");
		setDialogCalls(dialogCalls() + 1);
	});
}

/** What a character is called: its Unicode name, or its code where it is in none of the blocks to choose from. */
export function symbolName(character: string): string {
	return characterName(character) ?? `U+${unicodeOf(character)}`;
}

/** What the Symbols tab has chosen: a code as it was typed, how it is read, and a font, "" for that of the text. */
export interface SymbolEntry {
	readonly code: string;
	readonly from: CodeKind;
	readonly font: string;
}

/** What the Insert button inserts: the symbol of an entry, or a special character by its name. */
export type Insertion = SymbolEntry | { readonly name: string };

/** Inserts what the dialog has chosen. Resolves with whether it was, as the dialog shows the problem met. */
export async function insertChosen(session: HeadlessSession, chosen: Insertion): Promise<boolean> {
	try {
		if ("name" in chosen) {
			await session.run(INSERT_SPECIAL, { name: chosen.name });
			return true;
		}
		const { code, from, font } = chosen;
		await session.run(INSERT, { character: code, from, font: font || NORMAL_TEXT });
		return true;
	} catch {
		return false;
	}
}

/** The items of the Symbol submenu: the symbols used last, then the dialog. */
function symbolItems(session: HeadlessSession): MenuAction[] {
	const recent = recentSymbols().map((character) => ({
		label: symbolName(character),
		sample: { text: character },
		run: () => void runCommand(session, INSERT, { character: unicodeOf(character) }),
	}));
	return [...recent, { label: t("symbols.more"), run: openSymbolDialog }];
}

/** The Symbol submenu of the Insert menu, and the keys of special characters, as the session's state has them now. */
export function symbolActions(session: HeadlessSession, state: CommandState) {
	const disabled = state.disabled.includes(INSERT);
	const menu: MenuAction = {
		label: t("symbols.symbol"),
		disabled,
		get submenu() {
			return symbolItems(session);
		},
	};
	const keys = specialCharacters().flatMap(({ name, shortcut }): MenuAction[] => {
		if (shortcut === undefined) return [];
		const run = () => void runCommand(session, INSERT_SPECIAL, { name });
		return [{ label: t(`symbols.special-${name}`), shortcuts: [shortcut], disabled, run }];
	});
	return { menu, keys };
}
