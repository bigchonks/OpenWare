import { type Component, createSignal, For } from "solid-js";
import { presentation } from "../../../model/document.ts";
import { keepInView } from "../../../model/keep-in-view.ts";
import { drawnPattern, type SlideDrawing } from "../../../model/presentation.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { watchSize } from "../../../model/watch-size.ts";
import { SlideList } from "../../../shared/ui/slide-list.tsx";
import { t } from "../../../text.ts";
import {
	masterPosition,
	type Pattern,
	patternName,
	patterns,
	patternUse,
	selectedPattern,
} from "../state.ts";
import "./master-pane.css";

/** What a picture leaves free of the pane's width, in pixels: a master's, and a layout's, which is set in below it. */
const AROUND_MASTER = 32;
const AROUND_LAYOUT = 56;

/** Draws a slide, layout or master as a picture. */
type SlidePicture = Component<{ slide: SlideDrawing; scale: number }>;

/** The place from 0 that a key moves to from `place` among `count`, or undefined for a key that moves nowhere. */
function keyTarget(key: string, place: number, count: number): number | undefined {
	const targets: Readonly<Record<string, number>> = {
		ArrowUp: Math.max(0, place - 1),
		ArrowDown: Math.min(count - 1, place + 1),
		Home: 0,
		End: count - 1,
	};
	return targets[key];
}

/** Whether a slide master or layout is the selected one. */
function isSelected({ master, layout }: Pattern): boolean {
	const selected = selectedPattern();
	return selected?.master === master && selected.layout === layout;
}

/** A slide master's or layout's picture, which a click selects. */
function PatternOption(props: {
	pattern: Pattern;
	paneWidth: number;
	slideView: SlidePicture;
	onSelect: () => void;
	onKeyDown: (event: KeyboardEvent) => void;
}) {
	const isLayout = () => props.pattern.layout !== undefined;
	const scale = () => {
		const width = props.paneWidth - (isLayout() ? AROUND_LAYOUT : AROUND_MASTER);
		return Math.max(0, width) / (presentation()?.size.width || 1);
	};
	// The picture lies over its option, not in it, as the texts it draws are no part of the option's name.
	return (
		<div
			class="master-pane__pattern"
			classList={{ "master-pane__pattern--layout": isLayout() }}
			role="none"
		>
			<div
				class="master-pane__option"
				role="option"
				aria-label={patternName(props.pattern)}
				aria-selected={isSelected(props.pattern)}
				title={patternUse(props.pattern)}
				tabIndex={isSelected(props.pattern) ? 0 : -1}
				onClick={() => props.onSelect()}
				onKeyDown={(event) => props.onKeyDown(event)}
			/>
			<props.slideView
				slide={drawnPattern(props.pattern.master, props.pattern.layout)}
				scale={scale()}
			/>
		</div>
	);
}

/** The pictures of each slide master and, below it, its layouts. A click selects one, and the arrow keys, Home and End move between them. */
export function MasterPane(props: { session: Session; slideView: SlidePicture }) {
	const [width, setWidth] = createSignal(0);
	let list: HTMLDivElement | undefined;
	const select = (pattern: Pattern | undefined) => {
		if (pattern === undefined) return;
		const layout = pattern.layout === undefined ? {} : { layout: pattern.layout.name };
		runCommand(props.session, "master.select", { master: masterPosition(pattern), ...layout });
	};
	const move = (event: KeyboardEvent) => {
		const all = patterns();
		const target = keyTarget(event.key, all.findIndex(isSelected), all.length);
		if (target === undefined || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		select(all[target]);
	};
	watchSize(
		() => list,
		(element) => setWidth(element.clientWidth),
	);
	keepInView(() => list, "[aria-selected='true']", [selectedPattern, width]);
	return (
		<SlideList ref={list} aria-label={t("slides.name")}>
			<For each={patterns()}>
				{(pattern) => (
					<PatternOption
						pattern={pattern}
						paneWidth={width()}
						slideView={props.slideView}
						onSelect={() => select(pattern)}
						onKeyDown={move}
					/>
				)}
			</For>
		</SlideList>
	);
}
