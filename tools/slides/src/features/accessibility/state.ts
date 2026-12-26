import type { SlidesAccessibilityReport } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import {
	checkSlides,
	ISSUE_KINDS,
	type Issue,
	type IssueKind,
} from "../../model/accessibility-check.ts";
import { freeNumber, highestId, withBehind } from "../../model/add-object.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { changeSlides, currentSlide, documentPackage, slides } from "../../model/document.ts";
import { emptyPlaceholder } from "../../model/empty-placeholder.ts";
import { moveObjects } from "../../model/move-objects.ts";
import { onlySelected, selectText } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { readPart, withPart } from "../../model/package.ts";
import { type DrawnSlide, titleObject } from "../../model/presentation.ts";
import { openTaskPane, switchTaskPane, taskPane } from "../../model/task-pane.ts";
import { findChild, replaceElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** How much an issue matters, the worst first. */
export const SEVERITIES = ["Error", "Warning", "Tip"] as const;

export type Severity = (typeof SEVERITIES)[number];

const SEVERITY_OF: Readonly<Record<IssueKind, Severity>> = {
	"no-alt-text": "Error",
	"no-title": "Error",
	"no-table-header": "Error",
	"faint-text": "Warning",
	"same-title": "Warning",
	"reading-order": "Tip",
};

/** A way to fix an issue: a command, run on the slide and object of the issue. */
export interface Fix {
	readonly name:
		| "add-alt-text"
		| "mark-decorative"
		| "add-title"
		| "add-hidden-title"
		| "use-header"
		| "verify-order";
	readonly command: string;
	readonly args: Arguments;
}

const FIXES: Readonly<Record<IssueKind, readonly Fix[]>> = {
	"no-alt-text": [
		{ name: "add-alt-text", command: "review.alt-text-pane", args: { on: true } },
		{ name: "mark-decorative", command: "object.decorative", args: { on: true } },
	],
	"no-title": [
		{ name: "add-title", command: "review.add-slide-title", args: {} },
		{ name: "add-hidden-title", command: "review.add-hidden-slide-title", args: {} },
	],
	"no-table-header": [{ name: "use-header", command: "table.header-row", args: { on: true } }],
	"faint-text": [],
	"same-title": [],
	"reading-order": [
		{ name: "verify-order", command: "review.reading-order-pane", args: { on: true } },
	],
};

/** The issues of a kind, under its name in the pane. */
export interface KindGroup {
	readonly kind: IssueKind;
	readonly severity: Severity;
	readonly issues: readonly Issue[];
}

/** How far above the slide's top edge a hidden title ends, in points. */
const CLEARANCE = 6;

/** What tells an issue from any other, also once its slide is moved. */
export function issueKey({ kind, position, object }: Issue): string {
	return [kind, slides()[position - 1]?.path, object].join("|");
}

/** The issue that is chosen in the pane, by `issueKey`. */
const [chosenKey, setChosenKey] = createSignal("");

export { setChosenKey as chooseIssue };

/** The issue chosen in the pane, or undefined once it is no more. */
export function chosenIssue(): Issue | undefined {
	return checkSlides(slides()).find((issue) => issueKey(issue) === chosenKey());
}

export function fixesOf({ kind }: Issue): readonly Fix[] {
	return FIXES[kind];
}

/** The issues of each kind that there are, the worst kind first. */
export function issueGroups(): KindGroup[] {
	const issues = checkSlides(slides());
	return ISSUE_KINDS.map((kind) => ({
		kind,
		severity: SEVERITY_OF[kind],
		issues: issues.filter((issue) => issue.kind === kind),
	})).filter((group) => group.issues.length > 0);
}

/** What the check found, as its commands tell it. */
function report(): SlidesAccessibilityReport {
	const issues = checkSlides(slides()).map(({ kind, position, object }) => ({
		kind: t(`accessibility.${kind}`),
		severity: SEVERITY_OF[kind],
		slide: position,
		object,
	}));
	return { issues };
}

/** What the status bar's button reads. */
export function accessibilityStatus(): string {
	const isBad = checkSlides(slides()).some(({ kind }) => SEVERITY_OF[kind] !== "Tip");
	return t(isBad ? "accessibility.investigate" : "accessibility.good");
}

function openReport(): SlidesAccessibilityReport {
	openTaskPane("accessibility");
	return report();
}

/** The place that a slide's title has on its layout, or else on its master. Throws when neither has one. */
function titlePlace({ layout, master }: DrawnSlide): DrawnObject {
	const place = titleObject(layout.objects) ?? titleObject(master.objects);
	if (place === undefined) throw new Error(t("problem.no-title-place"));
	return place;
}

/** Adds an empty title behind the current slide's other objects, so that it is read first. */
function addTitle(slide: DrawnSlide, place: DrawnObject): void {
	const pack = documentPackage();
	const root = pack === null ? undefined : readPart(pack, slide.path);
	const tree = findChild(root, "p:cSld/p:spTree");
	if (pack === null || root === undefined || tree === undefined) return;
	const identity = { id: highestId(tree) + 1, number: freeNumber(slide.objects) };
	const changed = withBehind(tree, emptyPlaceholder(place.source, identity));
	changeSlides(withPart(pack, slide.path, replaceElement(root, tree, changed)));
}

/** Whether an object is wholly above the slide, where neither the show nor an export draws it. */
function isAbove({ top, height }: DrawnObject): boolean {
	return top + height <= 0;
}

/** Moves an empty title above the slide, or back to its place where it was above. */
function placeTitle(title: DrawnObject, place: DrawnObject, isHidden: boolean): void {
	if (isAbove(title) === isHidden) return;
	const top = isHidden ? -title.height - CLEARANCE : place.top;
	const left = isHidden ? title.left : place.left;
	moveObjects([title], () => ({ x: left - title.left, y: top - title.top }));
}

/** Gives the current slide an empty title, on it or above it, and puts the text cursor there. */
function giveTitle(isHidden: boolean): void {
	const slide = currentSlide();
	if (slide === undefined) return;
	const place = titlePlace(slide);
	if (titleObject(slide.objects) === undefined) addTitle(slide, place);
	const title = titleObject(currentSlide()?.objects ?? []);
	if (title === undefined) return;
	placeTitle(title, place, isHidden);
	selectText(title.name, { start: 0, end: 0 });
}

function givingTitle(isHidden: boolean): Command {
	return { run: () => giveTitle(isHidden), disabled: () => currentSlide()?.title !== "" };
}

/** The objects of the current slide in the order they are read: from the back to the front. */
export function readingOrder(): readonly DrawnObject[] {
	return currentSlide()?.objects ?? [];
}

/** The place of the selected object in the reading order, or -1 unless one object of the slide is selected alone. */
export function readingPlace(): number {
	const selected = onlySelected();
	return selected === undefined ? -1 : readingOrder().indexOf(selected);
}

/** The commands of the drawing order that move the selected object one place in the reading order. */
interface OrderCommands {
	readonly earlier: Command | undefined;
	readonly later: Command | undefined;
}

/** A command that moves the selected object in the reading order as `move` does, disabled where `isAtEnd` tells of its place. */
function movingInOrder(move: Command | undefined, isAtEnd: (place: number) => boolean): Command {
	return {
		run: (args) => move?.run(args),
		disabled: () => readingPlace() === -1 || isAtEnd(readingPlace()),
	};
}

export function accessibilityCommands({ earlier, later }: OrderCommands): Commands {
	return {
		"review.check-accessibility": { run: openReport },
		"review.recheck": { run: report, disabled: () => taskPane() !== "accessibility" },
		"review.add-slide-title": givingTitle(false),
		"review.add-hidden-slide-title": givingTitle(true),
		"review.reading-order-pane": { run: (args) => switchTaskPane("reading-order", args) },
		"review.reading-order-up": movingInOrder(earlier, (place) => place === 0),
		"review.reading-order-down": movingInOrder(
			later,
			(place) => place === readingOrder().length - 1,
		),
	};
}
