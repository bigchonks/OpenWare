import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import {
	formatParagraphs,
	hasNoParagraph,
	isEveryParagraph,
} from "../../model/format-paragraphs.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { withProperty } from "../../model/properties.ts";
import { twipsOf } from "../../model/units.ts";
import { element, findChild, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** A line spacing of the Spacing menu, in multiples of single spacing. */
interface LineSpacing {
	readonly lines: number;
	/** What its item reads. */
	readonly name: string;
	readonly shortcuts: readonly string[];
}

const LINE_SPACINGS: readonly LineSpacing[] = [
	{ lines: 1, name: "1.0", shortcuts: ["Ctrl+1"] },
	{ lines: 1.15, name: "1.15", shortcuts: [] },
	{ lines: 1.5, name: "1.5", shortcuts: ["Ctrl+5"] },
	{ lines: 2, name: "2.0", shortcuts: ["Ctrl+2"] },
	{ lines: 2.5, name: "2.5", shortcuts: [] },
	{ lines: 3, name: "3.0", shortcuts: [] },
];

/** A side of a paragraph that has space beside it, and the points of space that its item adds there. */
interface Side {
	readonly side: "before" | "after";
	readonly added: number;
}

const BEFORE: Side = { side: "before", added: 12 };
const AFTER: Side = { side: "after", added: 10 };

/** The value that w:line has for a multiple of single spacing. */
function writtenLines(lines: number): number {
	return Math.round(lines * 240);
}

/** A paragraph's own properties with some attributes of its w:spacing set and the others kept. */
function withSpacing(own: XmlElement, set: Readonly<Record<string, string | number>>): XmlElement {
	const { attributes = {} } = findChild(own, "w:spacing") ?? {};
	return withProperty(own, element("w:spacing", { ...attributes, ...set }));
}

/** The line spacing that the command's `lines` asks for. Throws for one that the menu does not have. */
function chosenLines({ lines }: Arguments): number {
	const chosen = LINE_SPACINGS.find((each) => each.lines === lines);
	if (chosen !== undefined) return chosen.lines;
	const choices = LINE_SPACINGS.map(({ name }) => name).join(", ");
	throw new Error(t("problem.choice", { name: "lines", choices }));
}

const lineSpacing: Command = {
	run(args) {
		const line = writtenLines(chosenLines(args));
		formatParagraphs(t("spacing.lines"), (own) =>
			withSpacing(own, { "w:line": line, "w:lineRule": "auto" }),
		);
	},
	disabled: hasNoParagraph,
};

/** Whether every selected paragraph has the line spacing of an item. */
function hasLines(lines: number): boolean {
	return isEveryParagraph(({ spacing: { line } }) => {
		return line.rule === "multiple" && writtenLines(line.value) === writtenLines(lines);
	});
}

/** Whether every selected paragraph has space on a side, so that the side's item removes it. */
function hasSpace({ side }: Side): boolean {
	return isEveryParagraph(({ spacing }) => spacing[side] > 0);
}

/** What the item of a side reads when it adds the space there, or when it removes it. */
function spaceLabel({ side }: Side, adds: boolean): string {
	return t(adds ? `spacing.add-${side}` : `spacing.remove-${side}`);
}

/**
 * The command that adds the space on a side or removes it. Space counted in lines and automatic
 * space, which a style may set too, would be used in place of the points, so both are switched off.
 */
function spaceCommand(beside: Side): Command {
	const { side, added } = beside;
	return {
		run(args) {
			const adds = optionalFlag(args, "on") ?? !hasSpace(beside);
			const space = {
				[`w:${side}`]: adds ? twipsOf(added) : 0,
				[`w:${side}Lines`]: 0,
				[`w:${side}Autospacing`]: 0,
			};
			formatParagraphs(spaceLabel(beside, adds), (own) => withSpacing(own, space));
		},
		disabled: hasNoParagraph,
	};
}

export const commands: Commands = {
	"paragraph.line-spacing": lineSpacing,
	"paragraph.space-before": spaceCommand(BEFORE),
	"paragraph.space-after": spaceCommand(AFTER),
};

/** The items of the Spacing menu, which the toolbar's button and the keys run too, as the session's state has them now. */
export function spacingActions(session: HeadlessSession, state: CommandState): MenuAction[] {
	const { plain } = commandActions(session, state);
	const lineChoices = LINE_SPACINGS.map(({ lines, name, shortcuts }) => ({
		...plain("paragraph.line-spacing", name, ...shortcuts),
		checked: hasLines(lines),
		isChoice: true,
		run: () => void runCommand(session, "paragraph.line-spacing", { lines }),
	}));
	return [
		...lineChoices,
		plain("paragraph.space-before", spaceLabel(BEFORE, !hasSpace(BEFORE))),
		plain("paragraph.space-after", spaceLabel(AFTER, !hasSpace(AFTER))),
	];
}
