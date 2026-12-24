import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { optionalText } from "./arguments.ts";
import type { Command } from "./command.ts";
import { currentDocument } from "./document.ts";
import { applyListFormat, removeLists } from "./format-lists.ts";
import { hasNoParagraph } from "./format-paragraphs.ts";
import { areAllListed, commonKey, findLevel, type KeyOf } from "./list-levels.ts";
import type { ListFormat } from "./new-list.ts";
import type { ListLevel } from "./numbering.ts";

/** The style that takes the bullets or numbers away. */
export const NO_LIST = "None";

/** A kind of label that a command gives paragraphs: bullets or numbers. */
interface LabelKind {
	/** What Undo and the toggle button call it. */
	name(): string;
	/** The formats of its library by their names, the button's first one leading. */
	readonly library: ReadonlyMap<string, ListFormat>;
	/** Whether a level's label is of this kind. */
	isKind(level: ListLevel): boolean;
	/** What tells a level's label from others of its kind. */
	readonly keyOf: KeyOf;
	/** Another name that commands take for the label of a level in the document. */
	readonly nameOf: KeyOf;
	/** The format that gives paragraphs the label of a level in the document. */
	readonly formatOf: (level: ListLevel) => ListFormat;
}

/** The labels of a kind that a command gives paragraphs or takes away, and the choice that its button remembers. */
export class ListChoices {
	private readonly kind: LabelKind;
	/** The first style of the library. */
	private readonly first: string;
	/** The style chosen last, as a signal. */
	private readonly lastStyle = createSignal("");

	constructor(kind: LabelKind) {
		this.kind = kind;
		[this.first = NO_LIST] = kind.library.keys();
	}

	/** Forgets the choice, as a session starts. */
	start(): void {
		this.remember(this.first);
	}

	/** Notes the label that the selected paragraphs have as the last one chosen. */
	noteChosen(): void {
		this.remember(commonKey(this.kind.keyOf) ?? this.first);
	}

	/** The command that gives a style of the kind, or the button's where it names none. */
	command(): Command {
		return {
			run: (args) => this.choose(optionalText(args, "style") ?? this.buttonStyle()),
			disabled: hasNoParagraph,
			pressed: () => (this.areAllLabelled() ? this.kind.name() : undefined),
		};
	}

	private remember(style: string): void {
		const [, setLastStyle] = this.lastStyle;
		setLastStyle(style);
	}

	private choose(style: string): void {
		const isKnown = style === NO_LIST || this.formatNamed(style) !== undefined;
		if (!isKnown) {
			const choices = [NO_LIST, ...this.kind.library.keys()].join(", ");
			throw new Error(t("problem.choice", { name: "style", choices }));
		}
		this.give(style);
		if (style !== NO_LIST) this.remember(style);
	}

	private give(style: string): void {
		const command = { name: this.kind.name(), repeat: () => this.give(style) };
		if (style === NO_LIST) {
			removeLists(command);
			return;
		}
		const format = this.formatNamed(style);
		if (format !== undefined) applyListFormat(command, currentDocument().pack, format);
	}

	/** The style the button gives: the last one chosen, unless that was one of another document. */
	private buttonStyle(): string {
		if (this.areAllLabelled()) return NO_LIST;
		const [lastStyle] = this.lastStyle;
		return this.formatNamed(lastStyle()) === undefined ? this.first : lastStyle();
	}

	private areAllLabelled(): boolean {
		return areAllListed((level) => this.kind.isKind(level));
	}

	/** The format a style stands for, or undefined when neither the library nor the document has it. */
	private formatNamed(style: string): ListFormat | undefined {
		const { library, keyOf, nameOf, formatOf } = this.kind;
		const listed = library.get(style);
		if (listed !== undefined) return listed;
		const level = findLevel(keyOf, (each) => [keyOf(each), nameOf(each)].includes(style));
		return level && formatOf(level);
	}
}
