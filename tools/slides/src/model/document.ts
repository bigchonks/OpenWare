import { batch, createSignal } from "solid-js";
import { t } from "../text.ts";
import type { OfficePackage } from "./package.ts";
import { type DrawnSlide, type Presentation, readPresentation } from "./presentation.ts";

/** How a click on a thumbnail changes the selection. */
export type SelectMode = "single" | "toggle" | "range";

/** The slides selected in the thumbnail pane, by the paths of their parts, which stay as slides move. */
interface SlideSelection {
	readonly selected: ReadonlySet<string>;
	/** The slide the slide editor shows. */
	readonly current: string | null;
	/** The slide clicked last, where a range starts. */
	readonly anchor: string | null;
}

const NO_SLIDES: SlideSelection = { selected: new Set(), current: null, anchor: null };

const [documentName, setDocumentName] = createSignal("");
const [documentPackage, setDocumentPackage] = createSignal<OfficePackage | null>(null);
const [savedPackage, setSavedPackage] = createSignal<OfficePackage | null>(null);
const [slideSelection, setSlideSelection] = createSignal(NO_SLIDES);
const [problem, setProblem] = createSignal<string | null>(null);

export { documentName, documentPackage, problem, setProblem };

/** The open presentation, or null while none is open. */
export function presentation(): Presentation | null {
	const pack = documentPackage();
	return pack === null ? null : readPresentation(pack);
}

export function slides(): readonly DrawnSlide[] {
	return presentation()?.slides ?? [];
}

/** The position of the current slide, from 1, or null when there are no slides. */
export function currentPosition(): number | null {
	const { current } = slideSelection();
	const index = slides().findIndex((slide) => slide.path === current);
	return index === -1 ? null : index + 1;
}

/** The slide the slide editor shows, or undefined when there are no slides. */
export function currentSlide(): DrawnSlide | undefined {
	const { current } = slideSelection();
	return slides().find((slide) => slide.path === current);
}

export function isSelected(slide: DrawnSlide): boolean {
	return slideSelection().selected.has(slide.path);
}

/** A slide's name in the thumbnail pane: its title, or Slide and its position when it has none. */
export function slideName(slide: DrawnSlide, position: number): string {
	return slide.title === "" ? t("slide.untitled", { number: position }) : slide.title;
}

/** Selects one slide alone and makes it the current one. */
function selectOnly(path: string | null): void {
	const selected = new Set(path === null ? [] : [path]);
	setSlideSelection({ selected, current: path, anchor: path });
}

function selectRange(path: string): void {
	const paths = slides().map((slide) => slide.path);
	const { anchor } = slideSelection();
	const from = anchor === null ? -1 : paths.indexOf(anchor);
	const ends = [from === -1 ? paths.indexOf(path) : from, paths.indexOf(path)];
	const selected = new Set(paths.slice(Math.min(...ends), Math.max(...ends) + 1));
	setSlideSelection({ selected, current: path, anchor });
}

/** Adds a slide to the selection or removes it; the only selected slide stays. */
function toggleSlide(path: string): void {
	const { selected } = slideSelection();
	if (!selected.has(path)) {
		setSlideSelection({ selected: new Set([...selected, path]), current: path, anchor: path });
		return;
	}
	const left = slides()
		.map((slide) => slide.path)
		.filter((each) => each !== path && selected.has(each));
	const last = left.at(-1);
	if (last !== undefined) {
		setSlideSelection({ selected: new Set(left), current: last, anchor: path });
	}
}

/** Selects the slide at `position`, from 1, as a click on its thumbnail does. Throws when there is none. */
export function selectSlide(position: number, mode: SelectMode): void {
	const slide = slides()[position - 1];
	if (slide === undefined) throw new Error(t("problem.no-slide", { number: position }));
	if (mode === "range") selectRange(slide.path);
	else if (mode === "toggle") toggleSlide(slide.path);
	else selectOnly(slide.path);
}

/** Whether the presentation has changes that no save has written. */
export function hasUnsavedChanges(): boolean {
	return documentPackage() !== savedPackage();
}

/** Makes `pack` the open presentation, without unsaved changes and with its first slide current. Throws, leaving the open one as it was, when `pack` holds no presentation. */
export function openPresentation(name: string, pack: OfficePackage): void {
	const [first] = readPresentation(pack).slides;
	batch(() => {
		setDocumentName(name);
		setDocumentPackage(pack);
		setSavedPackage(pack);
		selectOnly(first?.path ?? null);
	});
}

/** Closes the presentation, leaving nothing open and no problem showing. */
export function closePresentation(): void {
	batch(() => {
		setDocumentName("");
		setDocumentPackage(null);
		setSavedPackage(null);
		setSlideSelection(NO_SLIDES);
		setProblem(null);
	});
}

/** Changes the open presentation to `pack`, with the slide at `path` current and selected alone. */
export function changePresentation(pack: OfficePackage, path: string): void {
	readPresentation(pack);
	batch(() => {
		setDocumentPackage(pack);
		selectOnly(path);
	});
}

/** Notes that `pack` was saved as `name`: the presentation goes on as that file, without unsaved changes. */
export function markSaved(name: string, pack: OfficePackage): void {
	batch(() => {
		setDocumentName(name);
		setDocumentPackage(pack);
		setSavedPackage(pack);
	});
}
