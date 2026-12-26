import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { requiredChoice } from "../../model/arguments.ts";
import { changeParagraphs } from "../../model/change-paragraphs.ts";
import type { Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, selection } from "../../model/document.ts";
import { hasNoTextToFormat } from "../../model/format-text.ts";
import { type Piece, readInline } from "../../model/inline.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { paragraphIn, storyAt } from "../../model/places.ts";
import { type Retyping, retypeParagraph } from "../../model/retype-text.ts";
import type { Selection, Spot } from "../../model/selection.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { selectedParts, type TextPart } from "../../model/text-parts.ts";
import { currentStamp, type Stamp } from "../../model/tracking.ts";
import { childElements } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { changeLetters, type LetterCase } from "./logic/change-letters.ts";
import { changedWords } from "./logic/changed-words.ts";
import { nextCase } from "./logic/next-case.ts";

const CHANGE = "text.change-case";
const CYCLE = "text.cycle-case";

/** The cases in the order of the menu. */
const CASES: readonly LetterCase[] = ["sentence", "lower", "upper", "capitalise", "toggle"];

/** The text of a piece that a command changes, and where that starts in its paragraph. */
interface LivePiece {
	readonly piece: Piece;
	readonly from: number;
	readonly text: string;
}

/** The text of a part piece by piece, without what is deleted while changes are tracked. */
function livePieces({ paragraph, from, to }: TextPart): LivePiece[] {
	return readInline(paragraph.element).pieces.flatMap((piece) => {
		const start = Math.max(from, piece.start);
		const text = piece.text.slice(start - piece.start, Math.max(0, to - piece.start));
		return piece.change === "deleted" || text === "" ? [] : [{ piece, from: start, text }];
	});
}

/** The words of a piece that `after`, its text in another case, changes. */
function retypings({ piece, from, text }: LivePiece, after: string): Retyping[] {
	const { run, element } = piece;
	const isWritten = element.name === "w:t" && childElements(run).includes(element);
	if (run === undefined || !isWritten) return [];
	return changedWords(text, after).map((word) => ({
		run,
		from: from + word.from,
		to: from + word.to,
		text: after.slice(word.from, word.to),
	}));
}

type CaseChanges = ReadonlyMap<ParagraphBlock, readonly Retyping[]>;

/** What a change of case makes of parts of the text. It reads them as one text, a paragraph a line, so that it knows where sentences and words start. */
function caseChanges(
	parts: readonly TextPart[],
	chooseCase: (text: string) => LetterCase,
): CaseChanges {
	const live = parts.map((part) => ({ paragraph: part.paragraph, pieces: livePieces(part) }));
	const text = live.map(({ pieces }) => pieces.map((each) => each.text).join("")).join("\n");
	const after = changeLetters(text, chooseCase(text));
	const changes = new Map<ParagraphBlock, readonly Retyping[]>();
	let offset = 0;
	for (const { paragraph, pieces } of live) {
		const words = pieces.flatMap((each) => {
			const start = offset;
			offset += each.text.length;
			return retypings(each, after.slice(start, offset));
		});
		if (words.length > 0) changes.set(paragraph, [...(changes.get(paragraph) ?? []), ...words]);
		offset += "\n".length;
	}
	return changes;
}

/** The selection once the case is changed: the same text, with what a tracked change put into it. */
function movedSelection(
	document: OpenDocument,
	changes: CaseChanges,
	stamp: Stamp | undefined,
): Selection {
	const selected = selection();
	if (selected.kind !== "text" || stamp === undefined) return selected;
	const story = storyAt(document, selected.in);
	const moved = ({ paragraph, offset }: Spot): Spot => {
		const block = paragraphIn(story, paragraph);
		const before = (changes.get(block) ?? []).filter(({ from }) => from < offset);
		const changed = retypeParagraph(block.element, before, stamp);
		const added = readInline(changed).text.length - readInline(block.element).text.length;
		return { paragraph, offset: offset + added };
	};
	return { ...selected, anchor: moved(selected.anchor), head: moved(selected.head), others: [] };
}

/** Changes the letters of the selected text, or of the word the cursor is in, to the case that `chooseCase` gives for them. */
function changeCase(chooseCase: (text: string) => LetterCase): void {
	const document = currentDocument();
	const changes = caseChanges(selectedParts(document, selection()), chooseCase);
	if (changes.size === 0) return;
	const stamp = currentStamp();
	const retyped = [...changes].map(
		([block, words]) =>
			[
				block,
				(paragraph: ParagraphBlock["element"]) => retypeParagraph(paragraph, words, stamp),
			] as const,
	);
	applyEdit({
		name: t("text-case.change"),
		pack: changeParagraphs(document, new Map(retyped)),
		selection: movedSelection(document, changes, stamp),
		repeat: () => {
			if (!hasNoTextToFormat()) changeCase(chooseCase);
		},
	});
}

const changeTo: Command = {
	run(args) {
		const chosen = requiredChoice(args, "case", CASES);
		changeCase(() => chosen);
	},
	disabled: hasNoTextToFormat,
};

const cycle: Command = {
	run: () => changeCase(nextCase),
	disabled: hasNoTextToFormat,
};

export const commands: Commands = { [CHANGE]: changeTo, [CYCLE]: cycle };

/** The Change Case submenu of the Format menu, and the key that goes through the cases, as the session's state has them now. */
export function textCaseActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const next = plain(CYCLE, t("text-case.change"), "Shift+F3");
	const items = CASES.map(
		(each): MenuAction => ({
			label: t(`text-case.${each}`),
			disabled: state.disabled.includes(CHANGE),
			run: () => void runCommand(session, CHANGE, { case: each }),
		}),
	);
	const menu: MenuAction = {
		label: next.label,
		shortcuts: next.shortcuts ?? [],
		disabled: next.disabled,
		submenu: items,
	};
	return { menu, keys: { next } };
}
