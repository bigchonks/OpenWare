import { createSignal } from "solid-js";
import { givenText, numberFrom, optionalFlag, optionalText } from "../../model/arguments.ts";
import { collapsedSections, setCollapsedSections } from "../../model/collapsed-sections.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	changeSlides,
	currentPosition,
	documentPackage,
	isSelected,
	sections,
	slides,
} from "../../model/document.ts";
import { readPresentation } from "../../model/presentation.ts";
import { removeSlides } from "../../model/remove-slides.ts";
import type { Section } from "../../model/sections.ts";
import { changeWithout } from "../../model/selected-slides.ts";
import type { Session } from "../../model/session.ts";
import { onSlide } from "../../model/slide-command.ts";
import { arrangeSections } from "../../model/slide-list.ts";
import { oneLine } from "../../shared/one-line.ts";
import { t } from "../../text.ts";
import { withoutSection } from "./logic/without-section.ts";

/** The place, from 0, of the section that arguments name by its position, or else of the current slide's. Throws when there is no such section. */
function givenPlace(args: Arguments): number {
	if (args.section !== undefined) {
		return numberFrom(args, "section", { least: 1, most: sections().length }) - 1;
	}
	return Math.max(0, currentPlace());
}

/** The place, from 0, of the section that the current slide is in, or -1 while there is none. */
function currentPlace(): number {
	const current = currentPosition();
	return sections().findIndex(({ slides: held }) => current !== null && held.includes(current));
}

/** A name as a section can have it, on one line. Throws when nothing is left of it. */
function sectionName(typed: string): string {
	const name = oneLine(typed);
	if (name === "") throw new Error(t("problem.section-name"));
	return name;
}

/** Gives the presentation `changed` as its sections, and its slides the order they hold them in. */
function changeSections(changed: readonly Section[]): void {
	const pack = documentPackage();
	if (pack !== null) changeSlides(arrangeSections(pack, changed));
}

function newSection(name: string, held: readonly number[]): Section {
	return { id: `{${crypto.randomUUID().toUpperCase()}}`, name, slides: held, others: [] };
}

/** The sections there are, or without any the one that holds the slides before a first section. */
function sectionsToSplit(): readonly Section[] {
	const all = slides().map((_, index) => index + 1);
	return sections().length > 0 ? sections() : [newSection(t("section.default"), all)];
}

/** Starts a section at the first selected slide. Gives its position, from 1. */
function addSection(args: Arguments): number {
	const name = sectionName(optionalText(args, "name") ?? t("section.untitled"));
	const start = slides().findIndex(isSelected) + 1;
	const added = newSection(name, []);
	const changed = sectionsToSplit().flatMap((section) => {
		if (!section.slides.includes(start)) return [section];
		const before = section.slides.filter((position) => position < start);
		const after = section.slides.filter((position) => position >= start);
		const isLeftOut = sections().length === 0 && before.length === 0;
		return [...(isLeftOut ? [] : [{ ...section, slides: before }]), { ...added, slides: after }];
	});
	changeSections(changed);
	return changed.findIndex(({ id }) => id === added.id) + 1;
}

function renameSection(args: Arguments): void {
	const place = givenPlace(args);
	const name = sectionName(givenText(args, "name"));
	if (sections()[place]?.name === name) return;
	changeSections(sections().map((each, index) => (index === place ? { ...each, name } : each)));
}

function removeWithSlides(args: Arguments): void {
	const [place, pack] = [givenPlace(args), documentPackage()];
	const held = sections()[place]?.slides ?? [];
	if (held.length === 0) {
		changeSections(sections().toSpliced(place, 1));
		return;
	}
	if (pack === null) return;
	const gone = new Set(held.flatMap((position) => slides()[position - 1]?.path ?? []));
	const left = removeSlides(pack, gone);
	const others = readPresentation(left).sections.toSpliced(place, 1);
	changeWithout(arrangeSections(left, others), gone);
}

/** Moves a section down among the others, or up where `direction` is -1, by one place or as many as `places` tells. At the end it stays. */
function moveSection(args: Arguments, direction: 1 | -1): void {
	const place = givenPlace(args);
	const all = sections();
	const most = Math.max(1, all.length - 1);
	const places = args.places === undefined ? 1 : numberFrom(args, "places", { least: 1, most });
	const target = Math.min(Math.max(place + direction * places, 0), all.length - 1);
	const moved = all[place];
	if (moved === undefined || target === place) return;
	changeSections(all.toSpliced(place, 1).toSpliced(target, 0, moved));
}

/** Whether the thumbnail pane shows a section without its slides. */
export function isCollapsed(section: Section): boolean {
	return collapsedSections().has(section.id);
}

function collapseSection(args: Arguments): void {
	const section = sections()[givenPlace(args)];
	const flag = optionalFlag(args, "on");
	if (section === undefined) return;
	const others = [...collapsedSections()].filter((id) => id !== section.id);
	setCollapsedSections(new Set((flag ?? !isCollapsed(section)) ? [...others, section.id] : others));
}

/** A command on sections, and so disabled while there are none. A position it is given is one among the sections as they were, so that it is not repeated. */
function onSection(run: Command["run"]): Command {
	return { run, disabled: () => sections().length === 0, repeats: () => null };
}

export const commands: Commands = {
	"section.add": onSlide(addSection),
	"section.rename": onSection(renameSection),
	"section.remove": onSection((args) =>
		changeSections(withoutSection(sections(), givenPlace(args))),
	),
	"section.remove-with-slides": onSection(removeWithSlides),
	"section.remove-all": onSection(() => changeSections([])),
	// Dragging a header moves its section by more than one of the `places` at once.
	"section.move-up": onSection((args) => moveSection(args, -1)),
	"section.move-down": onSection((args) => moveSection(args, 1)),
	"section.collapse": onSection(collapseSection),
	"section.collapse-all": onSection(() =>
		setCollapsedSections(new Set(sections().map(({ id }) => id))),
	),
	"section.expand-all": onSection(() => setCollapsedSections(new Set<string>())),
};

/** The Rename Section dialog, which runs section.rename. */
export const renameDialog = commandDialog();

/** The position, from 1, of the section that Rename Section is open on. */
const [renamedPosition, setRenamedPosition] = createSignal(1);

export { renamedPosition };

/** Opens Rename Section on the section at `position`, or on the current slide's. */
export function openRename(position = currentPlace() + 1): void {
	setRenamedPosition(position);
	renameDialog.open();
}

/** Starts a section at the first selected slide, and opens Rename Section on it. */
export async function addAndRename(session: Session): Promise<void> {
	// The alert shows any problem that it meets.
	const position = await session.run("section.add").catch(() => undefined);
	if (typeof position === "number") openRename(position);
}
