import type { SlidesHistory } from "@openware/tool-sdk/headless";
import { batch } from "solid-js";
import { numberFrom } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	currentSlide,
	documentPackage,
	notesSelection,
	objectSelection,
	placeNow,
	restoreMoment,
	selectSlide,
} from "../../model/document.ts";
import { bringBack, past, type Step, startStep, takeBack, undone } from "../../model/history.ts";
import { placeIn } from "../../model/keep-place.ts";
import { editedObject, editedText } from "../../model/object-selection.ts";
import type { OfficePackage } from "../../model/package.ts";
import type { Place } from "../../model/place.ts";
import { readPresentation } from "../../model/presentation.ts";
import { plainText } from "../../model/text.ts";
import { isSameRange } from "../../shared/is-same-range.ts";
import { t } from "../../text.ts";

type TextKey = Parameters<typeof t>[0];

/** What the commands that change the presentation are called in the Undo list, by their ids: as their controls are, where they have one. */
const STEP_NAMES: ReadonlyMap<string, TextKey> = new Map<string, TextKey>([
	["edit.cut", "edit.cut"],
	["edit.paste", "edit.paste"],
	["edit.duplicate", "edit.duplicate"],
	["edit.delete", "edit.delete"],
	// What the painter gives to an object clicked or a text selected.
	["object.select", "edit.format-painter"],
	["text.select", "edit.format-painter"],
	["format.paste-formatting", "edit.paste-formatting"],
	["edit.replace", "edit.replace"],
	["edit.replace-all", "find.replace-all"],
	["slide.new", "slide.new"],
	["slide.duplicate", "slide.duplicate"],
	["slide.delete", "slide.delete"],
	["slide.hide", "slide.hide"],
	["slide.layout", "slide.layout"],
	["slide.reset", "slide.reset"],
	["slide.move", "undo.move-slide"],
	["slide.move-up", "undo.move-slide"],
	["slide.move-down", "undo.move-slide"],
	["slide.move-to-start", "undo.move-slide"],
	["slide.move-to-end", "undo.move-slide"],
	["section.add", "section.add"],
	["section.rename", "section.rename"],
	["section.remove", "section.remove"],
	["section.remove-with-slides", "section.remove-with-slides"],
	["section.remove-all", "section.remove-all"],
	["section.move-up", "undo.move-section"],
	["section.move-down", "undo.move-section"],
	["slide.notes", "notes.name"],
	["text.type", "undo.typing"],
	["text.delete", "edit.delete"],
	["text.bold", "font.bold"],
	["text.italic", "font.italic"],
	["text.underline", "font.underline"],
	["text.strikethrough", "font.strikethrough"],
	["text.font", "format.font"],
	["text.font-size", "font.size"],
	["text.increase-size", "font.increase-size"],
	["text.decrease-size", "font.decrease-size"],
	["text.font-colour", "font.colour"],
	["text.change-case", "text-case.change-case"],
	["text.cycle-case", "text-case.change-case"],
	["text.clear-formatting", "text-case.clear-formatting"],
	["text.highlight", "highlight.title"],
	["text.shadow", "highlight.shadow"],
	["text.superscript", "font.superscript"],
	["text.subscript", "font.subscript"],
	["text.character-spacing", "character-spacing.title"],
	["format.font", "format.font"],
	["text.align-text", "paragraph.align-text"],
	["paragraph.align-left", "paragraph.align-left"],
	["paragraph.align-centre", "paragraph.align-centre"],
	["paragraph.align-right", "paragraph.align-right"],
	["paragraph.justify", "paragraph.justify"],
	["paragraph.direction", "undo.text-direction"],
	["paragraph.line-spacing", "paragraph.line-spacing"],
	["text.direction", "text-layout.direction"],
	["text.columns", "text-layout.columns"],
	["format.tabs", "text-layout.tabs"],
	["text.autofit", "text-layout.autofit"],
	["text.margins", "undo.margins"],
	["text.wrap", "text-layout.wrap"],
	["format.paragraph", "format.paragraph"],
	["paragraph.bullets", "format.bullets"],
	["paragraph.numbering", "format.numbering"],
	["paragraph.increase-level", "list.increase-level"],
	["paragraph.decrease-level", "list.decrease-level"],
	["paragraph.outline-promote", "outline-view.promote"],
	["paragraph.outline-demote", "outline-view.demote"],
	["paragraph.outline-move-up", "outline-view.move-up"],
	["paragraph.outline-move-down", "outline-view.move-down"],
	["paragraph.picture-bullet", "format.bullets"],
	["format.bullets-numbering", "list.title"],
	["design.theme", "design.themes"],
	["design.variant", "design.variants"],
	["design.colours", "design.colours"],
	["design.fonts", "design.fonts"],
	["design.effects", "design.effects"],
	["design.create-theme-colours", "theme-schemes.create-colours"],
	["design.create-theme-fonts", "theme-schemes.create-fonts"],
	["design.background-fill", "design.format-background"],
	["design.reset-background", "format-background.reset"],
	["design.slide-size", "design.slide-size"],
	["design.slide-size-standard", "design.slide-size"],
	["design.slide-size-widescreen", "design.slide-size"],
	["view.guides", "view.guides"],
	["view.add-guide", "undo.add-guide"],
	["view.move-guide", "undo.move-guide"],
	["view.delete-guide", "undo.delete-guide"],
	["view.grid-settings", "grid.title"],
	["animation.apply", "undo.animation"],
	["animation.effect-option", "animation.effect-options"],
	["animation.start", "animation.start"],
	["animation.duration", "undo.effect-duration"],
	["animation.delay", "undo.effect-delay"],
	["transition.apply", "undo.transition"],
	["transition.effect-option", "transition.effect-options"],
	["transition.apply-all", "transition.apply-all"],
	["transition.timing", "transition.timing"],
	["shape.draw", "undo.insert-shape"],
	["file.properties", "file.properties"],
	["insert.pictures", "picture.insert"],
	["insert.symbol", "insert.symbol"],
	["insert.header-footer", "insert.header-footer"],
	["insert.header-footer-notes", "insert.header-footer"],
	["insert.slide-number", "insert.slide-number"],
	["insert.date-time", "insert.date-time"],
	["insert.link", "insert.link"],
	["edit.remove-link", "link.remove"],
	["picture.change", "picture.change"],
	["picture.reset", "picture.reset"],
	["picture.reset-size", "picture.reset-size"],
	["picture.crop", "picture.crop"],
	["picture.crop-to-shape", "picture.crop-to-shape"],
	["picture.aspect-ratio", "picture.aspect-ratio"],
	["picture.crop-fill", "picture.crop"],
	["picture.crop-fit", "picture.crop"],
	["picture.crop-position", "picture.crop"],
	["picture.corrections", "picture.corrections"],
	["picture.colour", "picture.colour"],
	["picture.recolour", "picture.recolour"],
	["picture.set-transparent-colour", "picture.set-transparent-colour"],
	["picture.transparency", "picture.transparency"],
	["picture.style", "picture.styles"],
	["picture.border", "picture.border"],
	["picture.effects", "picture.effects"],
	["table.insert", "table.insert"],
	["table.header-row", "table.header-row"],
	["table.total-row", "table.total-row"],
	["table.banded-rows", "table.banded-rows"],
	["table.first-column", "table.first-column"],
	["table.last-column", "table.last-column"],
	["table.banded-columns", "table.banded-columns"],
	["table.next-cell", "undo.insert-row"],
	["table.insert-row-above", "table.insert-row-above"],
	["table.insert-row-below", "table.insert-row-below"],
	["table.insert-column-left", "table.insert-column-left"],
	["table.insert-column-right", "table.insert-column-right"],
	["table.delete-rows", "table.delete-rows"],
	["table.delete-columns", "table.delete-columns"],
	["table.delete", "table.delete"],
	["table.merge-cells", "table.merge-cells"],
	["table.split-cells", "table.split-cells"],
	["table.style", "table.style"],
	["table.clear-style", "table.clear-style"],
	["table.shading", "table.shading"],
	["table.borders", "table.borders"],
	["table.cell-bevel", "table.cell-bevel"],
	["table.shadow", "format-shape.shadow"],
	["table.reflection", "format-shape.reflection"],
	["table.cell-size", "format-table.cell-size"],
	["table.size", "format-table.table-size"],
	["table.distribute-rows", "table.distribute-rows"],
	["table.distribute-columns", "table.distribute-columns"],
	["table.cell-margins", "format-table.cell-margins"],
	["table.align-text", "table.align"],
	["table.align-vertical", "table.align"],
	["table.text-direction", "text-layout.direction"],
	["shape.style", "shape-styles.title"],
	["shape.set-default", "shape.set-default"],
	["shape.set-default-text-box", "shape.set-default-text-box"],
	["shape.fill", "fill.shape"],
	["shape.no-fill", "fill.shape"],
	["shape.fill-eyedropper", "fill.shape"],
	["shape.fill-background", "fill.shape"],
	["shape.fill-gradient", "fill.shape"],
	["shape.gradient", "fill.shape"],
	["shape.fill-picture", "fill.shape"],
	["shape.fill-texture", "fill.shape"],
	["shape.fill-pattern", "fill.shape"],
	["shape.outline", "outline.shape"],
	["shape.no-outline", "outline.shape"],
	["shape.line", "outline.shape"],
	["shape.shadow", "format-shape.shadow"],
	["shape.reflection", "format-shape.reflection"],
	["shape.glow", "format-shape.glow"],
	["shape.soft-edges", "format-shape.soft-edges"],
	["object.drag", "undo.move"],
	["object.nudge", "undo.move"],
	["object.resize", "undo.resize"],
	["object.resize-key", "undo.resize"],
	["object.size", "undo.resize"],
	["object.position", "undo.move"],
	["object.rotate-drag", "arrange.rotate"],
	["object.rotate-step", "arrange.rotate"],
	["arrange.rotate-right", "arrange.rotate-right"],
	["arrange.rotate-left", "arrange.rotate-left"],
	["arrange.flip-vertical", "arrange.flip-vertical"],
	["arrange.flip-horizontal", "arrange.flip-horizontal"],
	["arrange.bring-to-front", "arrange.bring-to-front"],
	["arrange.bring-forward", "arrange.bring-forward"],
	["arrange.send-to-back", "arrange.send-to-back"],
	["arrange.send-backward", "arrange.send-backward"],
	["object.reorder", "undo.reorder"],
	["review.reading-order-up", "undo.reorder"],
	["review.reading-order-down", "undo.reorder"],
	["review.add-slide-title", "accessibility.add-title"],
	["review.add-hidden-slide-title", "accessibility.add-hidden-title"],
	["object.alt-text", "object.alt-text"],
	["object.decorative", "alt-text.decorative"],
	["object.rename", "undo.rename-object"],
	["object.visible", "undo.show-hide-object"],
	["object.show-all", "selection-pane.show-all"],
	["object.hide-all", "selection-pane.hide-all"],
	["arrange.group", "arrange.group"],
	["arrange.ungroup", "arrange.ungroup"],
	["arrange.regroup", "arrange.regroup"],
	["arrange.align-left", "align.left"],
	["arrange.align-centre", "align.centre"],
	["arrange.align-right", "align.right"],
	["arrange.align-top", "align.top"],
	["arrange.align-middle", "align.middle"],
	["arrange.align-bottom", "align.bottom"],
	["arrange.distribute-horizontally", "align.distribute-horizontally"],
	["arrange.distribute-vertically", "align.distribute-vertically"],
]);

/** The commands that a person runs key by key at the text cursor. Those that follow each other in a word are one step. */
const KEYED = new Set(["text.type", "text.delete", "slide.notes"]);

/** How the session runs its commands, for Repeat. */
export interface Runner {
	isDisabled(command: string): boolean;
	run(command: string, args: Arguments): unknown;
}

function stepName({ command }: Step): string {
	return t(STEP_NAMES.get(command) ?? "undo.change");
}

/** Whether the text cursor is where it was at `place`, in the same text. */
function isCursorAt({ slides, objects, notes }: Place): boolean {
	const { names, text, cells } = objectSelection();
	const isSameCell =
		cells?.cursor.row === objects.cells?.cursor.row &&
		cells?.cursor.column === objects.cells?.cursor.column;
	const isSameObject = isSameCell && [...names].every((name) => objects.names.has(name));
	const isSameSlide = slides.current === currentSlide()?.path;
	const isCursor = [text, notesSelection()].some(
		(each) => each !== null && each.start === each.end,
	);
	const isUnmoved =
		isSameRange(text ?? undefined, objects.text) &&
		isSameRange(notesSelection() ?? undefined, notes);
	return isSameSlide && isSameObject && isCursor && isUnmoved;
}

/** Whether the text cursor is at the start of its text, or after a space or a line's end there. */
function isBetweenWords(): boolean {
	const notes = notesSelection();
	const text = notes === null ? plainText(editedObject()?.text ?? null) : currentSlide()?.notes;
	const cursor = (notes ?? editedText())?.start ?? 0;
	return cursor === 0 || /\s/.test(text?.[cursor - 1] ?? "");
}

/** Whether the objects selected at `place` are those selected now. */
function isSelectionAt({ slides, objects }: Place): boolean {
	const { names } = objectSelection();
	const isSame =
		names.size === objects.names.size && [...names].every((name) => objects.names.has(name));
	return isSame && slides.current === currentSlide()?.path;
}

/** Whether a command, about to run, goes on with the word that the last step typed or deleted, or with the description it typed. */
function goesOnWith(last: Step | undefined, command: string): boolean {
	// What others changed since is no part of the step.
	if (last?.command !== command || last.end !== undefined || undone().length > 0) return false;
	if (command === "object.alt-text") return isSelectionAt(last.after);
	return KEYED.has(command) && isCursorAt(last.after) && !isBetweenWords();
}

/** The arguments that repeat a step: for one that goes on with `last`, all that was typed in both. */
function repeatedArguments(args: Arguments | null, last: Step | undefined): Arguments | null {
	const [before, typed] = [last?.repeats?.text, args?.text];
	if (typeof before !== "string" || typeof typed !== "string") return args;
	return { ...args, text: before + typed };
}

/** Runs a command so that what it changes becomes one step of the undo history. */
export function runAsStep(id: string, command: Command, args: Arguments): unknown {
	const last = past().at(-1);
	const goesOn = goesOnWith(last, id);
	const repeats = command.repeats === undefined ? args : command.repeats(args);
	const finish = startStep({
		command: id,
		repeats: repeatedArguments(repeats, goesOn ? last : undefined),
		goesOn,
	});
	const end = (): void => finish(placeNow());
	let result: unknown;
	try {
		result = command.run(args);
	} catch (error) {
		end();
		throw error;
	}
	if (result instanceof Promise) return result.finally(end);
	end();
	return result;
}

/** The position of the first slide that differs between two states of the presentation, or undefined when none does or the current one is among them. */
function changedPosition(before: OfficePackage, after: OfficePackage): number | undefined {
	const others = new Map(readPresentation(before).slides.map((slide) => [slide.path, slide]));
	const changed = readPresentation(after).slides.flatMap(({ path, notes }, index) => {
		const other = others.get(path);
		const isSame = before.parts.get(path) === after.parts.get(path) && other?.notes === notes;
		return other === undefined || isSame ? [] : [{ path, position: index + 1 }];
	});
	const isCurrent = changed.some(({ path }) => path === currentSlide()?.path);
	return isCurrent ? undefined : changed[0]?.position;
}

/** Shows the slide that a step changed, where its command was run on another one. */
function showChange(from: OfficePackage, to: OfficePackage): void {
	const position = changedPosition(from, to);
	if (position !== undefined) selectSlide(position, "single");
}

function undoSteps(count: number): void {
	const now = documentPackage();
	if (now === null) return;
	batch(() => {
		const oldest = takeBack(count, now);
		if (oldest === undefined) return;
		const { step, from, pack } = oldest;
		restoreMoment({ pack, place: placeIn(step.before.place, step.before.pack, pack) });
		showChange(from, pack);
	});
}

function redoStep(): void {
	const now = documentPackage();
	if (now === null) return;
	batch(() => {
		const next = bringBack(now);
		if (next === undefined) return;
		const { step, from, pack } = next;
		restoreMoment({ pack, place: placeIn(step.after, step.end ?? pack, pack) });
		showChange(from, pack);
	});
}

/** The last change, where Repeat can make it again on what is selected now. */
function repeatable({ isDisabled }: Runner): Step | undefined {
	const last = past().at(-1);
	if (last === undefined || last.repeats === null || undone().length > 0) return undefined;
	const waitsForCursor = KEYED.has(last.command) && editedText() === null;
	return waitsForCursor || isDisabled(last.command) ? undefined : last;
}

function redoOrRepeat(runner: Runner): unknown {
	if (undone().length > 0) {
		redoStep();
		return undefined;
	}
	const last = repeatable(runner);
	return last === undefined ? undefined : runner.run(last.command, last.repeats ?? {});
}

/** The commands of the undo history. Repeat runs the last change again through `runner`. */
export function historyCommands(runner: Runner): Commands {
	return {
		"edit.undo": { run: () => undoSteps(1), disabled: () => past().length === 0 },
		"edit.redo": {
			run: () => redoOrRepeat(runner),
			disabled: () => undone().length === 0 && repeatable(runner) === undefined,
		},
		"edit.undo-to": {
			run: (args) => undoSteps(numberFrom(args, "step", { least: 1, most: past().length })),
			disabled: () => past().length === 0,
		},
	};
}

/** What the Edit menu's second item reads. */
function redoItem(runner: Runner): string {
	const [next] = undone();
	if (next !== undefined) return t("undo.redo-action", { action: stepName(next.step) });
	const last = repeatable(runner);
	if (last !== undefined) return t("undo.repeat-action", { action: stepName(last) });
	return t("undo.redo");
}

/** The undo history as the Edit menu, Quick Access and the Undo list show it. */
export function historyState(runner: Runner): SlidesHistory {
	const steps = past().toReversed().map(stepName);
	const [last] = steps;
	return {
		undo: steps,
		undoItem: last === undefined ? t("undo.undo") : t("undo.undo-action", { action: last }),
		redoItem: redoItem(runner),
	};
}
