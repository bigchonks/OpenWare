import { createSignal } from "solid-js";
import { choice, givenChoice, optionalNumberFrom } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { problem, setProblem } from "../../model/document.ts";
import { formatParagraphs, paragraphsNow } from "../../model/format-paragraphs.ts";
import { textObjects } from "../../model/object-selection.ts";
import { withSpacing } from "../../model/paragraph-properties.ts";
import type { Session } from "../../model/session.ts";
import type { Spacing } from "../../model/text.ts";
import { changeBodies, withBodyProperties } from "../../model/text-body.ts";
import { emuOf } from "../../model/units.ts";
import { withAttribute, type XmlElement } from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";
import {
	type Alignment,
	type LineSpacing,
	type ParagraphSettings,
	paragraphSettings,
	type Special,
	type TypedSettings,
} from "./logic/paragraph-settings.ts";

/** What a:pPr calls the alignments of the Paragraph dialog. */
const ALIGNMENTS: Readonly<Record<Alignment, string>> = {
	Left: "l",
	Centred: "ctr",
	Right: "r",
	Justified: "just",
	Distributed: "dist",
};

/** The dialog's choices, in the order it lists them. */
export const ALIGNMENT_NAMES = Object.keys(ALIGNMENTS) as Alignment[];
export const SPECIALS: readonly Special[] = ["(none)", "First line", "Hanging"];
export const LINE_SPACINGS: readonly LineSpacing[] = [
	"Single",
	"1.5 lines",
	"Double",
	"Exactly",
	"Multiple",
];

/** The multiples of single spacing that Format > Line Spacing offers. */
export const LINES: readonly number[] = [1, 1.5, 2, 2.5, 3];

/** The largest indentation, spacing in points and spacing in lines that files hold. */
export const MOST_INDENT = 4032;
export const MOST_SPACE = 1584;
export const MOST_LINES = 9.99;

const DIRECTIONS = ["left-to-right", "right-to-left"] as const;

/** The alignment that a paragraph takes as its direction turns round. */
const MIRRORED: Readonly<Record<string, string>> = { l: "r", r: "l" };

/** Where text sits in its object: what a:bodyPr calls the place, and whether the text is centred across the object too. */
const POSITIONS = {
	top: { anchor: "t", isCentred: false },
	middle: { anchor: "ctr", isCentred: false },
	bottom: { anchor: "b", isCentred: false },
	"top-centred": { anchor: "t", isCentred: true },
	"middle-centred": { anchor: "ctr", isCentred: true },
	"bottom-centred": { anchor: "b", isCentred: true },
} as const;

type Position = keyof typeof POSITIONS;

const POSITION_NAMES = Object.keys(POSITIONS) as Position[];

/** The multiples of single spacing that the line spacings with a name of their own are. */
const NAMED_LINES: Partial<Readonly<Record<LineSpacing, number>>> = {
	Single: 1,
	"1.5 lines": 1.5,
	Double: 2,
};

/** A command that formats paragraphs or the text holding them, and so is disabled while there are none. */
function onParagraphs(run: Command["run"]): Command {
	return { run, disabled: () => textObjects().length === 0 };
}

function alignCommand(alignment: Alignment): Command {
	return onParagraphs(() =>
		formatParagraphs((properties) => withAttribute(properties, "algn", ALIGNMENTS[alignment])),
	);
}

/** Turns the paragraphs' direction, and mirrors the alignment of those that ran the other way. */
function setDirection(args: Arguments): void {
	const isRightToLeft = givenChoice(args, "direction", DIRECTIONS) === "right-to-left";
	formatParagraphs((properties, paragraph) => {
		const turned = withAttribute(properties, "rtl", isRightToLeft ? "1" : "0");
		const mirrored = MIRRORED[paragraph.align];
		return paragraph.isRightToLeft === isRightToLeft || mirrored === undefined
			? turned
			: withAttribute(turned, "algn", mirrored);
	});
}

function alignText(args: Arguments): void {
	const { anchor, isCentred } = POSITIONS[givenChoice(args, "position", POSITION_NAMES)];
	const objects = textObjects().map((object) => ({ object }));
	changeBodies(objects, (body) =>
		withBodyProperties(body, (properties) =>
			withAttribute(
				withAttribute(properties, "anchor", anchor),
				"anchorCtr",
				isCentred ? "1" : "0",
			),
		),
	);
}

function setLines({ lines }: Arguments): void {
	if (typeof lines !== "number" || !LINES.includes(lines)) {
		const choices = LINES.map((each) => each.toFixed(1)).join(", ");
		throw new Error(t("problem.choice", { name: "lines", choices }));
	}
	formatParagraphs((properties) =>
		withSpacing(properties, "a:lnSpc", { unit: "lines", value: lines }),
	);
}

/** The most that At takes for the line spacing the paragraphs have once `typed` is given. */
function mostAt(
	typed: TypedSettings,
): Pick<Parameters<typeof optionalNumberFrom>[2], "most" | "problem"> {
	const isInLines = paragraphsNow().some(
		(paragraph) => paragraphSettings(paragraph, typed).lineSpacing === "Multiple",
	);
	return isInLines
		? { most: MOST_LINES, problem: "problem.range" }
		: { most: MOST_SPACE, problem: "problem.range-points" };
}

/** The dialog's settings that a command's arguments hold. Throws when one is outside its range. */
function typedSettings(args: Arguments): TypedSettings {
	const points = (name: string, label: string, most: number) =>
		optionalNumberFrom(args, name, { label, least: 0, most, problem: "problem.range-points" });
	const typed: TypedSettings = {
		alignment: choice(args, "alignment", { choices: ALIGNMENT_NAMES, usual: undefined }),
		beforeText: points("beforeText", t("paragraph.before-text"), MOST_INDENT),
		special: choice(args, "special", { choices: SPECIALS, usual: undefined }),
		by: points("by", t("paragraph.by"), MOST_INDENT),
		before: points("before", t("paragraph.before"), MOST_SPACE),
		after: points("after", t("paragraph.after"), MOST_SPACE),
		lineSpacing: choice(args, "lineSpacing", { choices: LINE_SPACINGS, usual: undefined }),
	};
	const at = { label: t("paragraph.at"), least: 0, ...mostAt(typed) };
	return { ...typed, at: optionalNumberFrom(args, "at", at) };
}

/** The dialog's settings with those that differ between paragraphs blank: empty for a choice and null for a number. */
export type ShownSettings = {
	readonly [Name in keyof ParagraphSettings]: ParagraphSettings[Name] extends string
		? ParagraphSettings[Name] | ""
		: number | null;
};

/** What the Paragraph dialog shows once `typed` is typed into it. */
export function shownSettings(typed: TypedSettings = {}): ShownSettings {
	const each = paragraphsNow().map((paragraph) => paragraphSettings(paragraph, typed));
	return {
		alignment: commonValue(each.map((settings) => settings.alignment)) ?? "",
		beforeText: commonValue(each.map((settings) => settings.beforeText)) ?? null,
		special: commonValue(each.map((settings) => settings.special)) ?? "",
		by: commonValue(each.map((settings) => settings.by)) ?? null,
		before: commonValue(each.map((settings) => settings.before)) ?? null,
		after: commonValue(each.map((settings) => settings.after)) ?? null,
		lineSpacing: commonValue(each.map((settings) => settings.lineSpacing)) ?? "",
		at: commonValue(each.map((settings) => settings.at)) ?? null,
	};
}

/** The a:pPr indent for a first line that is indented, or hung out of the paragraph, by some points. */
function indentOf({ special, by }: ParagraphSettings): number {
	return emuOf(special === "Hanging" ? -(by ?? 0) : (by ?? 0));
}

function lineSpacingOf({ lineSpacing, at }: ParagraphSettings): Spacing {
	const unit = lineSpacing === "Exactly" ? "points" : "lines";
	return { unit, value: NAMED_LINES[lineSpacing] ?? at ?? 1 };
}

/** Paragraph properties with the alignment and indentation that `typed` gives; the rest stay. */
function withIndents(
	properties: XmlElement,
	typed: TypedSettings,
	settings: ParagraphSettings,
): XmlElement {
	const { alignment, beforeText, special, by } = typed;
	const isIndented = special !== undefined || by !== undefined;
	const given = {
		algn: alignment && ALIGNMENTS[alignment],
		marL: beforeText === undefined ? undefined : String(emuOf(beforeText)),
		indent: isIndented ? String(indentOf(settings)) : undefined,
	};
	return Object.entries(given).reduce(
		(current, [name, value]) =>
			value === undefined ? current : withAttribute(current, name, value),
		properties,
	);
}

/** Paragraph properties with the spacing that `typed` gives; the rest stay. */
function withSpaces(
	properties: XmlElement,
	typed: TypedSettings,
	settings: ParagraphSettings,
): XmlElement {
	const { before, after, lineSpacing, at } = typed;
	const isSpaced = lineSpacing !== undefined || at !== undefined;
	const given = {
		"a:lnSpc": isSpaced ? lineSpacingOf(settings) : undefined,
		"a:spcBef": before === undefined ? undefined : ({ unit: "points", value: before } as const),
		"a:spcAft": after === undefined ? undefined : ({ unit: "points", value: after } as const),
	};
	const names = ["a:lnSpc", "a:spcBef", "a:spcAft"] as const;
	return names.reduce((current, name) => {
		const spacing = given[name];
		return spacing === undefined ? current : withSpacing(current, name, spacing);
	}, properties);
}

function applySettings(args: Arguments): void {
	const typed = typedSettings(args);
	formatParagraphs((properties, paragraph) => {
		const settings = paragraphSettings(paragraph, typed);
		return withSpaces(withIndents(properties, typed, settings), typed, settings);
	});
}

/** The buttons of the Paragraph toolbar that read as pressed: the alignment that all the paragraphs have. */
export function pressedAlignments(): string[] {
	const labels: Partial<Record<ShownSettings["alignment"], string>> = {
		Left: t("paragraph.align-left"),
		Centred: t("paragraph.align-centre"),
		Right: t("paragraph.align-right"),
		Justified: t("paragraph.justify"),
	};
	const label = labels[shownSettings().alignment];
	return label === undefined ? [] : [label];
}

/** What the Format menu checks of the direction, line spacing and place of the text; undefined where the text differs. */
export function layoutShown() {
	const paragraphs = paragraphsNow();
	const spacings = paragraphs.map(({ lineSpacing }) =>
		lineSpacing.unit === "lines" ? lineSpacing.value : undefined,
	);
	const positions = textObjects().map(({ text }) =>
		POSITION_NAMES.find(
			(name) =>
				POSITIONS[name].anchor === text?.anchor && POSITIONS[name].isCentred === text.isCentred,
		),
	);
	return {
		isRightToLeft: commonValue(paragraphs.map((paragraph) => paragraph.isRightToLeft)),
		lines: commonValue(spacings),
		position: commonValue(positions),
	};
}

/** Whether the Paragraph dialog is open, and the problem it shows. */
const [isParagraphAsked, setParagraphAsked] = createSignal(false);
const [paragraphProblem, setParagraphProblem] = createSignal<string | null>(null);

export { isParagraphAsked, paragraphProblem };

/** Opens the Paragraph dialog. */
export function requestParagraph(): void {
	setParagraphProblem(null);
	setParagraphAsked(true);
}

export function closeParagraph(): void {
	setParagraphAsked(false);
}

/** Does what the Paragraph dialog's OK does. The dialog shows a problem itself, and stays open while there is one. */
export async function submitParagraph(session: Session, typed: TypedSettings): Promise<void> {
	try {
		await session.run("format.paragraph", { ...typed });
		closeParagraph();
	} catch {
		setParagraphProblem(problem());
		setProblem(null);
	}
}

export const commands: Commands = {
	"paragraph.align-left": alignCommand("Left"),
	"paragraph.align-centre": alignCommand("Centred"),
	"paragraph.align-right": alignCommand("Right"),
	"paragraph.justify": alignCommand("Justified"),
	"paragraph.direction": onParagraphs(setDirection),
	"text.align-text": onParagraphs(alignText),
	"paragraph.line-spacing": onParagraphs(setLines),
	"format.paragraph": {
		...onParagraphs(applySettings),
		dialog: (typed) => ({ ...shownSettings(typedSettings(typed)) }),
	},
};
