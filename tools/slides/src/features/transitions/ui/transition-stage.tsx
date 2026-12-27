import { type Component, createMemo, Index, onMount, Show } from "solid-js";
import { presentation } from "../../../model/document.ts";
import type { DrawnObject } from "../../../model/objects.ts";
import type { DrawnSlide, SlideDrawing } from "../../../model/presentation.ts";
import { TRANSITION_NAMES, usualChoice } from "../../../model/transition-gallery.ts";
import { drawingOf } from "../logic/drawing-of.ts";
import { momentOf } from "../logic/moment-of.ts";
import { morphPieces } from "../logic/morph-pieces.ts";
import { type Piece, piece, type SheetPart } from "../logic/piece.ts";
import { pieceStyle } from "../logic/piece-style.ts";
import { type TransitionLook, transitionLook } from "../logic/transition-look.ts";
import { playSound } from "../state.ts";
import "./transition-stage.css";

/** Tells how opaque an object is drawn, and each paragraph of its text. */
type OpacitiesOf = (object: DrawnObject) => { object: number; paragraphs: readonly number[] };

/** Draws a slide, or with `isBare` what lies on its background. */
export type StagedSlideView = Component<{
	slide: SlideDrawing;
	scale: number;
	isShow?: boolean;
	isBare?: boolean;
	opacitiesOf?: OpacitiesOf | undefined;
}>;

/** A slide of a transition as it is drawn. */
interface StagedSlide {
	readonly slide: DrawnSlide;
	readonly opacitiesOf?: OpacitiesOf;
}

/** Any transition of the menu but a morph, whose slides share no objects as a rule, and Random itself. */
function randomLook(): TransitionLook {
	const names = TRANSITION_NAMES.filter((name) => name !== "Random" && name !== "Morph");
	return usualChoice(names[Math.floor(Math.random() * names.length)] ?? "Fade");
}

/** How the transition into a slide looks here: a fade for a person who asked for less motion. */
function lookOf({ transition }: DrawnSlide): TransitionLook {
	const isStill = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
	const look = transitionLook(transition.choice, transition.effect?.element.name ?? "");
	if (isStill) return { name: "Fade", options: [] };
	return look.name === "Random" ? randomLook() : look;
}

/** The part of a slide that a piece shows. */
function partOf(slide: DrawnSlide, part: SheetPart): SlideDrawing {
	if (part === "slide") return slide;
	if (part === "background") return { ...slide, objects: [] };
	const objects = part === "content" ? slide.objects : slide.objects.slice(part, part + 1);
	return { ...slide, objects, behind: [] };
}

function PieceView(props: {
	piece: Piece;
	before: StagedSlide | null;
	after: StagedSlide;
	scale: number;
	slideView: StagedSlideView;
}) {
	// Apart from the look, which changes at every moment, so that the slide is drawn once.
	const sheet = createMemo(() => props.piece.sheet);
	const part = createMemo(() => props.piece.part);
	const staged = () => {
		if (sheet() === "after") return props.after;
		return sheet() === "before" ? props.before : null;
	};
	const drawing = createMemo(() => {
		const slide = staged()?.slide;
		return slide === undefined ? undefined : partOf(slide, part());
	});
	return (
		<div class="transition-stage__piece" style={pieceStyle(props.piece)}>
			<Show when={drawing()}>
				{(slide) => (
					<props.slideView
						slide={slide()}
						scale={props.scale}
						isBare={part() !== "slide" && part() !== "background"}
						opacitiesOf={staged()?.opacitiesOf}
					/>
				)}
			</Show>
		</div>
	);
}

/**
 * The transition into a slide when `share` of it has played, over black where the slide before is
 * null or gone. Its sound starts with it. Made anew for each transition that plays.
 */
export function TransitionStage(props: {
	before: StagedSlide | null;
	after: StagedSlide;
	share: number;
	scale: number;
	slideView: StagedSlideView;
}) {
	const look = lookOf(props.after.slide);
	const draw = drawingOf(look.name);
	const size = () => {
		const { width, height } = presentation()?.size ?? { width: 0, height: 0 };
		return { width: width * props.scale, height: height * props.scale };
	};
	const pieces = createMemo((): Piece[] => {
		const moment = momentOf(props.share, look.options, size());
		const drawn =
			draw?.(moment) ??
			morphPieces(
				moment,
				props.before?.slide.objects ?? [],
				props.after.slide.objects,
				props.scale,
			);
		return [piece("black"), ...drawn];
	});
	onMount(() => playSound(props.after.slide));
	return (
		<div
			class="transition-stage"
			aria-hidden="true"
			style={{ width: `${size().width}px`, height: `${size().height}px` }}
		>
			<Index each={pieces()}>
				{(each) => (
					<PieceView
						piece={each()}
						before={props.before}
						after={props.after}
						scale={props.scale}
						slideView={props.slideView}
					/>
				)}
			</Index>
		</div>
	);
}
