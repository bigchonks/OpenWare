import { alternativeText, isDecorative } from "./alternative-text.ts";
import { textHolders } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { DrawnSlide } from "./presentation.ts";
import { plainText } from "./text.ts";
import { isHardToRead } from "./text-contrast.ts";

/** The kinds of issue that the check finds, in the order it tells of them: the worst first. */
export const ISSUE_KINDS = [
	"no-alt-text",
	"no-title",
	"no-table-header",
	"faint-text",
	"same-title",
	"reading-order",
] as const;

export type IssueKind = (typeof ISSUE_KINDS)[number];

/** Something that makes a presentation hard to use for some people. */
export interface Issue {
	readonly kind: IssueKind;
	/** The position of its slide, from 1. */
	readonly position: number;
	/** The object it is about, or null for an issue of the slide itself. */
	readonly object: string | null;
}

/** An issue on a slide, wherever that slide is. */
type Finding = Pick<Issue, "kind" | "object">;

/** The kinds of object that only a description tells of. */
const NEED_DESCRIPTION: ReadonlySet<DrawnObject["kind"]> = new Set([
	"picture",
	"chart",
	"smartart",
	"group",
	"audio",
	"video",
]);

/** The kinds of object that need a description where they hold no text. */
const MAY_HOLD_TEXT: ReadonlySet<DrawnObject["kind"]> = new Set(["shape", "connector"]);

const foundOnSlides = new WeakMap<DrawnSlide, readonly Finding[]>();
const foundInAll = new WeakMap<readonly DrawnSlide[], readonly Issue[]>();

/** The objects that assistive technologies tell of: neither hidden nor decorative. */
function readObjects(objects: readonly DrawnObject[]): DrawnObject[] {
	return objects.filter(({ hidden, source }) => !hidden && !isDecorative(source));
}

/** The objects read, each group followed by what is read of what it holds. */
function everyRead(objects: readonly DrawnObject[]): DrawnObject[] {
	return readObjects(objects).flatMap((object) => [object, ...everyRead(object.children)]);
}

function needsDescription({ kind, placeholder, text }: DrawnObject): boolean {
	if (NEED_DESCRIPTION.has(kind)) return true;
	return MAY_HOLD_TEXT.has(kind) && placeholder === null && plainText(text).trim() === "";
}

function isUndescribed(object: DrawnObject): boolean {
	return needsDescription(object) && alternativeText(object.source).trim() === "";
}

function hasNoHeader({ table }: DrawnObject): boolean {
	return table !== null && !table.options.headerRow;
}

/** Whether objects are read in another order than they lie in: from the top down, then from the left. */
function isOutOfOrder(objects: readonly DrawnObject[]): boolean {
	const placed = objects.toSorted((one, other) => one.top - other.top || one.left - other.left);
	return placed.some((object, index) => object !== objects[index]);
}

/** Checks a slide by itself. */
function checkSlide({ title, objects, background }: DrawnSlide): Finding[] {
	const [outermost, all] = [readObjects(objects), everyRead(objects)];
	const about = (kind: IssueKind, found: readonly DrawnObject[]): Finding[] =>
		found.map(({ name }) => ({ kind, object: name }));
	const isFaint = (object: DrawnObject) =>
		textHolders(object).some((holder) => isHardToRead(holder, background));
	return [
		...about("no-alt-text", outermost.filter(isUndescribed)),
		...(title === "" ? [{ kind: "no-title" as const, object: null }] : []),
		...about("no-table-header", all.filter(hasNoHeader)),
		...about("faint-text", all.filter(isFaint)),
		...(isOutOfOrder(outermost) ? [{ kind: "reading-order" as const, object: null }] : []),
	];
}

/** What a slide was found to have, checked once for as long as it stays as it is. */
function findingsOn(slide: DrawnSlide): readonly Finding[] {
	const known = foundOnSlides.get(slide);
	if (known !== undefined) return known;
	const found = checkSlide(slide);
	foundOnSlides.set(slide, found);
	return found;
}

/** The slides whose title another slide has too, in small or capital letters. */
function sameTitles(slides: readonly DrawnSlide[]): Issue[] {
	const titles = slides.map(({ title }) => title.toLowerCase());
	const counts = new Map<string, number>();
	for (const title of titles) counts.set(title, (counts.get(title) ?? 0) + 1);
	return titles.flatMap((title, index) => {
		const isShared = title !== "" && (counts.get(title) ?? 0) > 1;
		return isShared ? [{ kind: "same-title", position: index + 1, object: null }] : [];
	});
}

/** The issues that slides have, those of a kind together and in the order of the slides. */
export function checkSlides(slides: readonly DrawnSlide[]): readonly Issue[] {
	const known = foundInAll.get(slides);
	if (known !== undefined) return known;
	const own = slides.flatMap((slide, index) =>
		findingsOn(slide).map((finding) => ({ ...finding, position: index + 1 })),
	);
	const all = [...own, ...sameTitles(slides)];
	const issues = ISSUE_KINDS.flatMap((kind) => all.filter((issue) => issue.kind === kind));
	foundInAll.set(slides, issues);
	return issues;
}
