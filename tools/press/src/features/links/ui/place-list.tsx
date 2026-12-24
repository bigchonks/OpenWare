import { For, type JSX, Show } from "solid-js";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import type { PlaceChoice, placeChoices } from "../state.ts";
import "./place-list.css";

type Choices = ReturnType<typeof placeChoices>;

/** The options of one kind under their heading, or nothing where there are none. */
function PlaceGroup(props: {
	label: string;
	places: readonly PlaceChoice[];
	option: (place: PlaceChoice) => JSX.Element;
}) {
	return (
		<Show when={props.places.length > 0}>
			<p class="place-list__heading" aria-hidden="true">
				{props.label}
			</p>
			<fieldset class="place-list__group" aria-label={props.label}>
				<For each={props.places}>{props.option}</For>
			</fieldset>
		</Show>
	);
}

/** The places in the document that a link can lead to, as a tree: its top, its headings and its bookmarks. */
export function PlaceList(props: {
	choices: Choices;
	chosen: PlaceChoice | undefined;
	onChoose: (place: PlaceChoice) => void;
}) {
	const places = () => [props.choices.top, ...props.choices.headings, ...props.choices.bookmarks];
	const at = () => (props.chosen === undefined ? -1 : places().indexOf(props.chosen));
	const choose = (index: number) => {
		const place = places()[index];
		if (place !== undefined) props.onChoose(place);
	};
	const options = (optionId: (index: number) => string) => {
		const option = (place: PlaceChoice) => (
			<ListOption
				id={optionId(places().indexOf(place))}
				class="place-list__option"
				isActive={place === props.chosen}
				style={{ "--place-depth": place.depth }}
				onChoose={() => props.onChoose(place)}
			>
				{place.label}
			</ListOption>
		);
		return (
			<>
				{option(props.choices.top)}
				<PlaceGroup label={t("links.headings")} places={props.choices.headings} option={option} />
				<PlaceGroup label={t("links.bookmarks")} places={props.choices.bookmarks} option={option} />
			</>
		);
	};
	return (
		<LabelledList
			label={t("links.places")}
			labelClass="place-list__label"
			class="place-list__places"
			count={places().length}
			at={at()}
			onMove={choose}
		>
			{options}
		</LabelledList>
	);
}
