import { For, Show } from "solid-js";
import type { Tag } from "../search.ts";

/** The tags of the apps as buttons that filter them, one at a time. Null shows every app. */
export function TagFilter(props: {
	tags: Tag[];
	selected: string | undefined;
	choose: (id: string | null) => void;
}) {
	const chip = (label: string, id: string | null) => (
		<button
			type="button"
			class="chip"
			aria-pressed={(props.selected ?? null) === id}
			onClick={() => props.choose(id)}
		>
			{label}
		</button>
	);
	return (
		<Show when={props.tags.length > 1}>
			<fieldset class="chip-list tag-filter">
				<legend class="visually-hidden">Tags</legend>
				{chip("All", null)}
				<For each={props.tags}>{(tag) => chip(tag.label, tag.id)}</For>
			</fieldset>
		</Show>
	);
}
