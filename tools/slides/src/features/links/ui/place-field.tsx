import { For } from "solid-js";
import { t } from "../../../text.ts";
import { type LinkSettings, linkPlaces } from "../state.ts";

type Slide = LinkSettings["slide"];
type Choice = ReturnType<typeof linkPlaces>["jumps"][number];

/** How many places show at a time. */
const VISIBLE_PLACES = 10;

/** The list of places in the presentation: those told from where the link is, then every slide by its title. */
export function PlaceField(props: { slide: Slide; onChoose: (slide: Slide) => void }) {
	const { jumps, titles } = linkPlaces();
	const places = [...jumps, ...titles];
	const Options = (given: { places: readonly Choice[] }) => (
		<For each={given.places}>
			{({ slide, label }) => (
				<option value={String(slide)} selected={slide === props.slide}>
					{label}
				</option>
			)}
		</For>
	);
	const choose = (value: string) =>
		props.onChoose(places.find(({ slide }) => String(slide) === value)?.slide ?? null);
	return (
		<label class="field">
			{t("link.places")}
			<select
				class="insert-link-dialog__places"
				size={VISIBLE_PLACES}
				onChange={(event) => choose(event.currentTarget.value)}
			>
				<Options places={jumps} />
				<optgroup label={t("link.slide-titles")}>
					<Options places={titles} />
				</optgroup>
			</select>
		</label>
	);
}
