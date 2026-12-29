import {
	type Component,
	type ComponentProps,
	createSignal,
	type JSX,
	Match,
	onCleanup,
	onMount,
	Show,
	Switch,
} from "solid-js";
import { presentation } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import type { LooksOf } from "../../../model/object-looks.ts";
import type { DrawnSlide, SlideDrawing } from "../../../model/presentation.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { watchSize } from "../../../model/watch-size.ts";
import { FrameClock } from "../../../shared/ui/frame-clock.tsx";
import { t } from "../../../text.ts";
import { screenColours } from "../logic/screen-colours.ts";
import {
	isTimed,
	looksOf,
	passTime,
	sceneBefore,
	shownScreen,
	shownSlide,
	transitionShare,
} from "../state.ts";
import { LinkTip } from "./link-tip.tsx";
import { ShowInput } from "./show-input.tsx";
import { SlideGrid } from "./slide-grid.tsx";
import "./slide-show.css";

/** How long the controls stay after the pointer last moved, in milliseconds. */
const CONTROLS_STAY = 3000;

/** Draws a slide: as a picture, or with `isShow` as the one on screen, its objects as `looksOf` tells. */
type SlideView = Component<{
	slide: SlideDrawing;
	scale: number;
	isShow?: boolean;
	looksOf?: LooksOf;
}>;

/** A slide of a transition, its objects as `looksOf` tells. */
interface Scene {
	readonly slide: DrawnSlide;
	readonly looksOf: LooksOf;
}

/** Draws the transition into a slide when `share` of it has played, from what was on screen before or from black. */
type TransitionView = Component<{
	before: Scene | null;
	after: Scene;
	share: number;
	scale: number;
}>;

/** When the controls show: while the pointer moves and a while after, and between two presses of T. */
function controlsTimer(isHeld: () => boolean) {
	const [shown, setShown] = createSignal(false);
	const [isPinned, setIsPinned] = createSignal(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const hideLater = (): void => {
		clearTimeout(timer);
		timer = setTimeout(() => {
			if (isHeld()) hideLater();
			else setShown(false);
		}, CONTROLS_STAY);
	};
	onCleanup(() => clearTimeout(timer));
	return {
		shown: () => shown() || isPinned(),
		noteMove: () => {
			setShown(true);
			hideLater();
		},
		toggle: () => {
			setIsPinned(!(shown() || isPinned()));
			setShown(false);
		},
	};
}

/** The slide, the black or white screen in its place, or the end screen. */
function ShowScreen(props: {
	slideView: SlideView;
	transitionView: TransitionView;
	scale: number;
}) {
	/** The slide that a transition leads to while it plays. */
	const entered = () => (transitionShare() === null ? undefined : shownSlide());
	return (
		<Switch>
			<Match when={shownScreen() === "end"}>
				<p class="slide-show__end">{t("show.end-screen")}</p>
			</Match>
			<Match when={shownScreen() === "slide" && entered()} keyed>
				{(slide) => (
					<props.transitionView
						before={sceneBefore()}
						after={{ slide, looksOf }}
						share={transitionShare() ?? 1}
						scale={props.scale}
					/>
				)}
			</Match>
			<Match when={shownScreen() === "slide" && shownSlide()}>
				{(slide) => (
					<props.slideView slide={slide()} scale={props.scale} isShow looksOf={looksOf} />
				)}
			</Match>
		</Switch>
	);
}

/** Puts the focus back where it was as the component calling this goes. */
function giveBackFocus(): void {
	const before = document.activeElement;
	onCleanup(() => {
		// The rest of the frame takes no focus until the show is gone.
		queueMicrotask(() => {
			if (before instanceof HTMLElement) before.focus({ preventScroll: true });
		});
	});
}

/** The largest scale, in pixels per point, at which a slide fits a room. */
function fittingScale(room: { width: number; height: number }): number {
	const size = presentation()?.size;
	if (size === undefined || size.width === 0 || size.height === 0) return 0;
	return Math.min(room.width / size.width, room.height / size.height);
}

/**
 * The running show, over the whole frame. It takes the focus as it starts and gives it back as it
 * ends. `controls` draws the Slide Show controls, given what opens the grid of all slides.
 */
export function SlideShow(props: {
	session: Session;
	slideView: SlideView;
	transitionView: TransitionView;
	controls: (openGrid: () => void) => JSX.Element;
	onClick: ComponentProps<typeof ShowInput>["onClick"];
	/** Shows the problem that the last command met. */
	alert: JSX.Element;
}) {
	const [region, setRegion] = createSignal<HTMLElement>();
	const [room, setRoom] = createSignal({ width: 0, height: 0 });
	const [isGridOpen, setIsGridOpen] = createSignal(false);
	const focus = () => region()?.focus({ preventScroll: true });
	const controls = controlsTimer(() => {
		const held = ".slide-show__controls:is(:hover, :focus-within)";
		return (region()?.querySelector(held) ?? null) !== null;
	});
	const openGrid = () => setIsGridOpen(true);
	const closeGrid = () => {
		setIsGridOpen(false);
		focus();
	};
	const goTo = (slide: number) => {
		runCommand(props.session, "show.go-to", { slide });
		closeGrid();
	};
	listen(region, "pointermove", controls.noteMove);
	// A finger that taps does not move, and has no other way to the controls.
	listen(region, "pointerdown", ({ pointerType }) => {
		if (pointerType === "touch") controls.noteMove();
	});
	watchSize(region, ({ clientWidth, clientHeight }) =>
		setRoom({ width: clientWidth, height: clientHeight }),
	);
	giveBackFocus();
	onMount(focus);

	return (
		<section
			ref={setRegion}
			class="slide-show"
			style={screenColours(shownScreen() ?? "black")}
			aria-label={t("show.name")}
			tabindex="0"
		>
			<FrameClock isRunning={isTimed() && !isGridOpen()} onPass={passTime} />
			<ShowInput
				session={props.session}
				region={region()}
				isPaused={isGridOpen()}
				onClick={props.onClick}
				actions={{ goTo, openGrid, toggleControls: controls.toggle }}
			/>
			<ShowScreen
				slideView={props.slideView}
				transitionView={props.transitionView}
				scale={fittingScale(room())}
			/>
			<LinkTip region={region()} />
			<div class="slide-show__alert">{props.alert}</div>
			<Show when={controls.shown() && !isGridOpen()}>
				{/* A click on a control leaves the focus with the show, whose keys go on working. */}
				<div
					class="slide-show__controls"
					role="none"
					onMouseDown={(event) => event.preventDefault()}
				>
					{props.controls(openGrid)}
				</div>
			</Show>
			<Show when={isGridOpen()}>
				<SlideGrid slideView={props.slideView} onChoose={goTo} onClose={closeGrid} />
			</Show>
		</section>
	);
}
