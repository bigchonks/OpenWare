import { createUniqueId, For, Show } from "solid-js";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import type { PlaceChoice, placeChoices } from "../state.ts";
import "./place-list.css";

type Choices = ReturnType<typeof placeChoices>;

/** The place that a key goes to from the chosen one, or undefined where the key moves nowhere. */
function placeAfter(places: readonly PlaceChoice[], at: number, key: string) {
	const last = places.length - 1;
	const targets = new Map([
		["ArrowDown", Math.min(last, at + 1)],
		["ArrowUp", Math.max(0, at - 1)],
		["Home", 0],
		["End", last],
	]);
	return places[targets.get(key) ?? -1];
}

/** The places in the document that a link can lead to, as a tree: its top, its headings and its bookmarks. */
export function PlaceList(props: {
	choices: Choices;
	chosen: PlaceChoice | undefined;
	onChoose: (place: PlaceChoice) => void;
}) {
	const id = createUniqueId();
	const places = () => [props.choices.top, ...props.choices.headings, ...props.choices.bookmarks];
	const at = () => (props.chosen === undefined ? -1 : places().indexOf(props.chosen));
	const onKeyDown = (event: KeyboardEvent) => {
		const next = placeAfter(places(), at(), event.key);
		if (next === undefined) return;
		event.preventDefault();
		props.onChoose(next);
	};
	const option = (place: PlaceChoice) => (
		<ListOption
			id={`${id}-${places().indexOf(place)}`}
			class="place-list__option"
			isActive={place === props.chosen}
			style={{ "--place-depth": place.depth }}
			onChoose={() => props.onChoose(place)}
		>
			{place.label}
		</ListOption>
	);
	const group = (label: string, inside: readonly PlaceChoice[]) => (
		<Show when={inside.length > 0}>
			<p class="place-list__heading" aria-hidden="true">
				{label}
			</p>
			<fieldset class="place-list__group" aria-label={label}>
				<For each={inside}>{option}</For>
			</fieldset>
		</Show>
	);
	return (
		<div>
			<p id={`${id}-label`} class="place-list__label">
				{t("links.places")}
			</p>
			<div
				class="place-list__places"
				role="listbox"
				tabIndex={0}
				aria-labelledby={`${id}-label`}
				aria-activedescendant={at() < 0 ? undefined : `${id}-${at()}`}
				onKeyDown={onKeyDown}
			>
				{option(props.choices.top)}
				{group(t("links.headings"), props.choices.headings)}
				{group(t("links.bookmarks"), props.choices.bookmarks)}
			</div>
		</div>
	);
}
