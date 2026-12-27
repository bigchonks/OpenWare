import { createSignal, Show } from "solid-js";
import { tileStyle } from "../app-tile.ts";
import { featureName } from "../names.ts";
import type { FeatureProgress } from "../progress.ts";
import { appHref } from "../router.ts";
import { Keyed } from "./keyed.tsx";

function cellAttributes(item: FeatureProgress, index = 0) {
	return {
		class: `cell cell--${item.state}`,
		style: { "--fill": `${(item.met / item.total) * 100}%`, "--index": index },
	};
}

/** One feature as a square that fills as its criteria are met. */
export function Cell(props: { item: FeatureProgress }) {
	return <span {...cellAttributes(props.item)} aria-hidden="true" />;
}

/** Every feature of an app as a square. Decorative: the counts are written out next to it. */
export function Board(props: { app: string; features: FeatureProgress[] }) {
	return (
		<div class="board" style={tileStyle(props.app)} aria-hidden="true">
			<Keyed each={props.features} key={(item) => item.feature.id}>
				{(item, index) => <span {...cellAttributes(item(), index())} />}
			</Keyed>
		</div>
	);
}

/**
 * The board as a map for the mouse: pointing at a square names its feature, a click opens it.
 * Hidden from the keyboard and screen readers, which have the feature list under it.
 */
export function BoardMap(props: {
	app: string;
	features: FeatureProgress[];
	current: string | null;
}) {
	const [pointed, setPointed] = createSignal<string | null>(null);
	const named = () => props.features.find((item) => item.feature.id === pointed());
	return (
		<div aria-hidden="true" class="board-map">
			<div
				class="board board--map"
				style={tileStyle(props.app)}
				onPointerLeave={() => setPointed(null)}
			>
				<Keyed each={props.features} key={(item) => item.feature.id}>
					{(item, index) => (
						<a
							{...cellAttributes(item(), index())}
							classList={{ "cell--current": item().feature.id === props.current }}
							href={appHref(props.app, item().feature.id)}
							tabindex="-1"
							onPointerEnter={() => setPointed(item().feature.id)}
						/>
					)}
				</Keyed>
			</div>
			<p class="board-map__caption">
				<Show
					when={named()}
					fallback="Each square is a feature: filled as its criteria are met, tinted when it is ready to build."
				>
					{(item) => (
						<>
							<strong>{featureName(item().feature.id)}</strong> {item().met} of {item().total}{" "}
							criteria met
						</>
					)}
				</Show>
			</p>
		</div>
	);
}
