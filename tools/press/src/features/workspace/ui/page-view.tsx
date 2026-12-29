import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	Index,
	type JSX,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { drawnPart, type Stretch } from "../../../model/drawn-part.ts";
import { isBodyShown } from "../../../model/edited-header.ts";
import { headerPlace } from "../../../model/header-place.ts";
import type { LaidPage, PlacedObject } from "../../../model/layout.ts";
import { pageBorderStrokes } from "../../../model/page-border-strokes.ts";
import { hidesMargins, pageCrop } from "../../../model/page-crop.ts";
import { points } from "../../../shared/points.ts";
import { BorderLines } from "./border-lines.tsx";
import { type EditedHeader, EditedRegion } from "./edited-region.tsx";
import type { LineLayer } from "./line-view.tsx";
import { NoteView } from "./note-view.tsx";
import { ObjectView } from "./object-view.tsx";
import { PageText } from "./page-text.tsx";
import { PageWatermark } from "./page-watermark.tsx";
import "./page-view.css";

/** How far outside the window a page is drawn already, so that scrolling meets no empty ones. */
const DRAWN_AHEAD = 800;

/** How far a page as high as all the text scrolls until another part of it is drawn, in CSS pixels. */
const DRAWN_STEP = 400;

const WHOLE: Stretch = { from: 0, to: Number.POSITIVE_INFINITY };

interface PageProps {
	readonly page: LaidPage;
	/** The place of the page, from 0. */
	readonly number: number;
	/** Whether it is as high as all the text, and so drawn in parts. */
	readonly isEndless: boolean;
	readonly lineLayer: LineLayer;
	/** The header or footer that is edited, or undefined while the body is. */
	readonly edited: EditedHeader | undefined;
}

/** How what is in the body looks: dimmed while a header or footer is edited, or hidden where that is edited without it. */
function bodyLook(isHeaderEdited: boolean) {
	return {
		"page-view__dimmed": isHeaderEdited,
		"page-view__hidden": isHeaderEdited && !isBodyShown(),
	};
}

/** Objects of a page, those of the body dimmed or hidden while a header or footer is edited. */
function PageObjects(props: Pick<PageProps, "lineLayer" | "edited"> & { objects: PlacedObject[] }) {
	const isBeside = ({ anchored }: PlacedObject) =>
		props.edited !== undefined && headerPlace(anchored.paragraph.story.where) === undefined;
	return (
		<Index each={props.objects}>
			{(object) => (
				<div classList={bodyLook(isBeside(object()))}>
					<ObjectView placed={object()} lineLayer={props.lineLayer} />
				</div>
			)}
		</Index>
	);
}

/** The border of a page, if it is over what is on that or behind it, as `isInFront` says. */
function PageBorderLines(props: { page: LaidPage; isInFront: boolean }) {
	const border = () => {
		const own = props.page.border;
		return own?.isInFront === props.isInFront ? own : null;
	};
	const area = () => ({ left: 0, top: 0, width: props.page.width, height: props.page.height });
	return (
		<Show when={border()}>
			{(shown) => <BorderLines area={area()} strokes={pageBorderStrokes(shown())} />}
		</Show>
	);
}

/** A line that parts notes from the text, as wide as told, or two columns, as high as told. */
function PartingLine(props: {
	line: { left: number; top: number; width?: number; height?: number };
}) {
	return (
		<span
			class="page-view__line"
			classList={{ "page-view__line--upright": props.line.height !== undefined }}
			style={{
				left: points(props.line.left),
				top: points(props.line.top),
				width: points(props.line.width ?? 0),
				height: points(props.line.height ?? 0),
			}}
		/>
	);
}

/** The texts and objects of a page, those behind the text first. */
function PageContent(props: PageProps) {
	const isBehind = ({ drawing }: PlacedObject) => drawing.wrapping === "behind";
	const behind = () => props.page.objects.filter(isBehind);
	const others = () => props.page.objects.filter((object) => !isBehind(object));
	const editedOn = (side: EditedHeader["side"]) => {
		const { edited, number } = props;
		return edited?.side === side && edited.page === number ? edited : undefined;
	};
	return (
		<>
			<PageBorderLines page={props.page} isInFront={false} />
			<PageWatermark page={props.page} />
			<PageObjects objects={behind()} lineLayer={props.lineLayer} edited={props.edited} />
			<div classList={bodyLook(props.edited !== undefined)}>
				<div aria-hidden="true">
					<PageText placed={props.page.repeats} lineLayer={props.lineLayer} />
				</div>
				<PageText placed={props.page.body} lineLayer={props.lineLayer} />
				<Index each={props.page.rules}>{(rule) => <PartingLine line={rule()} />}</Index>
				<Index each={props.page.columnLines}>{(line) => <PartingLine line={line()} />}</Index>
				<Index each={props.page.notes}>
					{(note) => <NoteView placed={note()} lineLayer={props.lineLayer} />}
				</Index>
			</div>
			<EditedRegion page={props.page} edited={editedOn("header")}>
				<PageText placed={props.page.header} lineLayer={props.lineLayer} />
			</EditedRegion>
			<EditedRegion page={props.page} edited={editedOn("footer")}>
				<PageText placed={props.page.footer} lineLayer={props.lineLayer} />
			</EditedRegion>
			<PageObjects objects={others()} lineLayer={props.lineLayer} edited={props.edited} />
			<PageBorderLines page={props.page} isInFront={true} />
		</>
	);
}

/** The part of a page in the window that scrolls it and near that, in points, by steps of the scrolling. */
function stretchNear(sheet: HTMLElement, scroller: Element, width: number): Stretch {
	const { top, width: drawnWidth } = sheet.getBoundingClientRect();
	const point = drawnWidth / width;
	const scrolled = scroller.getBoundingClientRect().top - top;
	const from = Math.floor(scrolled / DRAWN_STEP) * DRAWN_STEP - DRAWN_AHEAD;
	const to = from + scroller.clientHeight + DRAWN_STEP + 2 * DRAWN_AHEAD;
	return { from: from / point, to: to / point };
}

/** The part of a page that is drawn: all of it, or of one without an end what the window has scrolled to. */
function drawnStretch(
	props: Pick<PageProps, "page" | "isEndless">,
	sheet: () => HTMLElement | undefined,
): Accessor<Stretch> {
	const [stretch, setStretch] = createSignal(WHOLE, {
		equals: (one, other) => one.from === other.from && one.to === other.to,
	});
	createEffect(() => {
		const element = sheet();
		const scroller = element?.closest("[role='textbox']");
		if (!props.isEndless || element === undefined || !scroller) {
			setStretch(WHOLE);
			return;
		}
		const { width } = props.page;
		const follow = () => setStretch(stretchNear(element, scroller, width));
		const observer = new ResizeObserver(follow);
		observer.observe(scroller);
		scroller.addEventListener("scroll", follow, { passive: true });
		follow();
		onCleanup(() => {
			observer.disconnect();
			scroller.removeEventListener("scroll", follow);
		});
	});
	return stretch;
}

/** What leaves the margins out of a page that shows without them. All of it still takes its place, so that the pointer is measured as on a whole page. */
function cropStyle(page: LaidPage) {
	if (!hidesMargins()) return {};
	const { above, below } = pageCrop(page);
	const [top, bottom] = [points(above), points(below)];
	return {
		"margin-top": `calc(-1 * ${top})`,
		"margin-bottom": `calc(-1 * ${bottom})`,
		"clip-path": `inset(${top} 0 ${bottom})`,
	};
}

/** A page as it prints or as a view lays it out, drawn while it is in the window or near it, with `children` on top. */
export function PageView(props: PageProps & { paper: string | undefined; children?: JSX.Element }) {
	const [isNear, setIsNear] = createSignal(false);
	let sheet: HTMLDivElement | undefined;
	const stretch = drawnStretch(props, () => sheet);
	const drawn = createMemo(() =>
		stretch() === WHOLE ? props.page : drawnPart(props.page, stretch()),
	);
	onMount(() => {
		if (sheet === undefined) return;
		const observer = new IntersectionObserver(
			(entries) => setIsNear(entries.at(-1)?.isIntersecting ?? false),
			{ root: sheet.closest("[role='textbox']"), rootMargin: `${DRAWN_AHEAD}px` },
		);
		observer.observe(sheet);
		onCleanup(() => observer.disconnect());
	});
	return (
		<div
			ref={sheet}
			class="page-view"
			data-page={props.number}
			style={{
				width: points(props.page.width),
				height: points(props.page.height),
				"background-color": props.paper ?? props.page.paper.background,
				color: props.page.paper.text,
				...cropStyle(props.page),
			}}
		>
			<Show when={isNear()}>
				<PageContent
					page={drawn()}
					number={props.number}
					isEndless={props.isEndless}
					lineLayer={props.lineLayer}
					edited={props.edited}
				/>
			</Show>
			{props.children}
			<Show when={hidesMargins()}>
				<div class="page-view__join" style={{ top: points(pageCrop(props.page).above) }} />
			</Show>
		</div>
	);
}
