import { batch, createSignal } from "solid-js";
import { optionalFlag } from "./arguments.ts";
import type { Arguments } from "./command.ts";

/** The task panes the side panel can hold. */
type TaskPane =
	| "format-shape"
	| "format-table"
	| "format-background"
	| "selection-pane"
	| "alt-text"
	| "accessibility"
	| "reading-order"
	| "animation-pane";

/** The sections that the Format Shape pane can be opened at. */
export const PANE_SECTIONS = [
	"fill",
	"line",
	"shadow",
	"reflection",
	"glow",
	"soft-edges",
	"3-d-format",
	"3-d-rotation",
	"size",
	"position",
	"text-box",
	"alt-text",
] as const;

/** The sections of the Format Table pane, which has no pages. */
const TABLE_SECTIONS = ["cell-size", "table-size", "cell-margins"] as const;

/** The section of the Format Background pane, which has no pages either. */
const BACKGROUND_SECTION = "background-fill";

/** The sections that the Format Shape pane has for pictures alone. */
const PICTURE_SECTIONS = [
	"picture-corrections",
	"picture-colour",
	"picture-transparency",
	"crop",
] as const;

/** The sections of the Format Shape pane, with those that it has for pictures alone. */
type ShapeSectionName = (typeof PANE_SECTIONS)[number] | (typeof PICTURE_SECTIONS)[number];

export type PaneSectionName =
	| ShapeSectionName
	| (typeof TABLE_SECTIONS)[number]
	| typeof BACKGROUND_SECTION;

/** The pages of sections that the Format Shape pane has, each with an icon tab, by the tab that holds them. */
export const PANE_PAGES = {
	"shape-options": ["fill-line", "effects", "size-properties"],
	"text-options": ["text-fill-outline", "text-effects", "text-box"],
} as const;

export type PaneTab = keyof typeof PANE_PAGES;
/** The page that the pane has for pictures alone, after those of Shape Options. */
export const PICTURE_PAGE = "picture";

export type PanePage = (typeof PANE_PAGES)[PaneTab][number] | typeof PICTURE_PAGE;

/** The page where the Format Shape pane opens at each of its sections. */
const PAGE_OF: Readonly<Record<ShapeSectionName, PanePage>> = {
	fill: "fill-line",
	line: "fill-line",
	shadow: "effects",
	reflection: "effects",
	glow: "effects",
	"soft-edges": "effects",
	"3-d-format": "effects",
	"3-d-rotation": "effects",
	size: "size-properties",
	position: "size-properties",
	"alt-text": "size-properties",
	"text-box": "text-box",
	"picture-corrections": PICTURE_PAGE,
	"picture-colour": PICTURE_PAGE,
	"picture-transparency": PICTURE_PAGE,
	crop: PICTURE_PAGE,
};

/** The first section of each page of the Format Shape pane. */
const FIRST_SECTIONS: readonly ShapeSectionName[] = [
	"fill",
	"size",
	"text-box",
	"picture-corrections",
];

/** The sections that are open until a person closes them. */
const FIRST_OPEN: readonly PaneSectionName[] = [
	...FIRST_SECTIONS,
	...PICTURE_SECTIONS,
	...TABLE_SECTIONS,
	BACKGROUND_SECTION,
];

/** The task pane open in the side panel, or null while none is. */
const [taskPane, setTaskPane] = createSignal<TaskPane | null>(null);
/** The section of the Format Shape pane opened last, where it opens when no other is asked for. */
const [paneSection, setPaneSection] = createSignal<ShapeSectionName>("fill");
/** The section the pane was opened at, which then takes the focus, or null once a person chose a page. It tells of each opening, also at the same section. */
const [askedSection, setAskedSection] = createSignal<PaneSectionName | null>(null, {
	equals: false,
});
const [panePage, setPanePage] = createSignal<PanePage>("fill-line");
const [openSections, setOpenSections] = createSignal<ReadonlySet<PaneSectionName>>(
	new Set(FIRST_OPEN),
);

export { askedSection, panePage, paneSection, taskPane };

/** The tab of the Format Shape pane that holds a page. */
export function tabOfPage(page: PanePage): PaneTab {
	const pages: readonly PanePage[] = PANE_PAGES["text-options"];
	return pages.includes(page) ? "text-options" : "shape-options";
}

function isShapeSection(section: PaneSectionName): section is ShapeSectionName {
	return section in PAGE_OF;
}

export function isSectionOpen(section: PaneSectionName): boolean {
	return openSections().has(section);
}

/** Opens a section of a task pane that is closed, or closes it. */
export function toggleSection(section: PaneSectionName): void {
	const open = new Set(openSections());
	if (!open.delete(section)) {
		open.add(section);
		if (isShapeSection(section)) setPaneSection(section);
	}
	setOpenSections(open);
}

/** Shows a page of the Format Shape pane, as a click on its tab does. */
export function choosePage(page: PanePage): void {
	batch(() => {
		setAskedSection(null);
		setPanePage(page);
		const first = FIRST_SECTIONS.find((section) => PAGE_OF[section] === page);
		if (first !== undefined) setPaneSection(first);
	});
}

/** Opens a task pane in the side panel, in place of the pane open there. One with sections opens at `section`. */
export function openTaskPane(pane: TaskPane, section?: PaneSectionName): void {
	batch(() => {
		if (section !== undefined) {
			if (isShapeSection(section)) {
				setPaneSection(section);
				setPanePage(PAGE_OF[section]);
			}
			setOpenSections((open) => new Set([...open, section]));
			setAskedSection(section);
		}
		setTaskPane(pane);
	});
}

export function closeTaskPane(): void {
	setTaskPane(null);
}

/** Shows a task pane, or closes it where it is open, as the argument `on` tells or else in turn. */
export function switchTaskPane(pane: TaskPane, args: Arguments): void {
	const isOpen = taskPane() === pane;
	const opens = optionalFlag(args, "on") ?? !isOpen;
	if (opens) openTaskPane(pane);
	else if (isOpen) closeTaskPane();
}

/** Closes the task pane, and has the Format Shape pane open as it does at first. */
export function resetTaskPane(): void {
	batch(() => {
		closeTaskPane();
		setAskedSection(null);
		setPaneSection("fill");
		setPanePage("fill-line");
		setOpenSections(new Set(FIRST_OPEN));
	});
}
