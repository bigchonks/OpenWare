import { createEffect, createMemo, createSignal, For, on, Show } from "solid-js";
import type { SpecText } from "../api.ts";
import { featureName } from "../names.ts";
import type { FeatureProgress, FeatureState } from "../progress.ts";
import { appHref } from "../router.ts";
import { Cell } from "./board.tsx";
import { Keyed } from "./keyed.tsx";

type Filter = "all" | FeatureState;

const FILTERS: { id: Filter; label: string }[] = [
	{ id: "all", label: "All" },
	{ id: "ready", label: "Ready" },
	{ id: "waiting", label: "Waiting" },
	{ id: "complete", label: "Complete" },
];

/** Everything written about each feature, in lower case, for the search field. */
function searchable(features: FeatureProgress[], text: SpecText | null) {
	return new Map(
		features.map(({ feature }) => {
			const words = text?.features[feature.id];
			const parts = [
				featureName(feature.id),
				feature.id,
				feature.summary,
				...(words?.criteria ?? []).flatMap((c) => [c.given, c.when, c.then]),
				...(words?.controls ?? []).map((control) => control.name),
				...(words?.commands ?? []).map((command) => command.id),
			];
			return [feature.id, parts.join("\n").toLowerCase()];
		}),
	);
}

function byPriority(features: FeatureProgress[]) {
	const groups = new Map<number, FeatureProgress[]>();
	for (const item of features) {
		const group = groups.get(item.feature.priority) ?? [];
		group.push(item);
		groups.set(item.feature.priority, group);
	}
	return [...groups].map(([priority, items]) => ({ priority, items }));
}

function Filters(props: {
	features: FeatureProgress[];
	filter: Filter;
	onFilter: (filter: Filter) => void;
	onSearch: (query: string) => void;
}) {
	const count = (filter: Filter) =>
		filter === "all"
			? props.features.length
			: props.features.filter((item) => item.state === filter).length;
	return (
		<div class="feature-list__tools">
			<input
				type="search"
				aria-label="Search features"
				placeholder="Search features"
				onInput={(event) => props.onSearch(event.currentTarget.value)}
			/>
			<fieldset class="filters">
				<legend class="visually-hidden">Show features</legend>
				<For each={FILTERS}>
					{(option) => (
						<button
							type="button"
							aria-pressed={props.filter === option.id}
							onClick={() => props.onFilter(option.id)}
						>
							{option.label} <span class="filters__count">{count(option.id)}</span>
						</button>
					)}
				</For>
			</fieldset>
		</div>
	);
}

function FeatureLink(props: { app: string; item: FeatureProgress; current: boolean }) {
	return (
		<li>
			<a
				class="feature-link"
				href={appHref(props.app, props.item.feature.id)}
				aria-current={props.current ? "true" : undefined}
			>
				<Cell item={props.item} />
				<span>{featureName(props.item.feature.id)}</span>
				<span class="feature-link__count">
					{props.item.met}/{props.item.total}
					<span class="visually-hidden"> criteria met</span>
				</span>
			</a>
		</li>
	);
}

export function FeatureList(props: {
	app: string;
	features: FeatureProgress[];
	text: SpecText | null;
	current: string | null;
}) {
	const [filter, setFilter] = createSignal<Filter>("all");
	const [query, setQuery] = createSignal("");
	const words = createMemo(() => searchable(props.features, props.text));
	const shown = createMemo(() => {
		const terms = query().toLowerCase().split(/\s+/).filter(Boolean);
		return props.features.filter(
			(item) =>
				(filter() === "all" || item.state === filter()) &&
				terms.every((term) => words().get(item.feature.id)?.includes(term)),
		);
	});
	let list: HTMLDivElement | undefined;
	// Brings the open feature into the list's own scroll area, without moving the page.
	createEffect(
		on(
			() => props.current,
			() => {
				const link = list?.querySelector<HTMLElement>('[aria-current="true"]');
				if (list === undefined || !link) return;
				const offset = link.getBoundingClientRect().top - list.getBoundingClientRect().top;
				if (offset < 0 || offset > list.clientHeight - link.offsetHeight)
					list.scrollTop += offset - list.clientHeight / 3;
			},
		),
	);
	return (
		<nav class="feature-list" aria-label="Features">
			<Filters
				features={props.features}
				filter={filter()}
				onFilter={setFilter}
				onSearch={setQuery}
			/>
			<div class="feature-list__scroll" ref={list}>
				<Keyed each={byPriority(shown())} key={(group) => group.priority}>
					{(group) => (
						<section aria-labelledby={`priority-${group().priority}`}>
							<h2 id={`priority-${group().priority}`}>Priority {group().priority}</h2>
							<ul class="plain-list">
								<Keyed each={group().items} key={(item) => item.feature.id}>
									{(item) => (
										<FeatureLink
											app={props.app}
											item={item()}
											current={item().feature.id === props.current}
										/>
									)}
								</Keyed>
							</ul>
						</section>
					)}
				</Keyed>
			</div>
			<p class="feature-list__empty" role="status">
				<Show when={shown().length === 0}>No feature matches.</Show>
			</p>
		</nav>
	);
}
