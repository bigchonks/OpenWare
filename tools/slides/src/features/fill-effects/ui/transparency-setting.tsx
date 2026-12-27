import { createSignal } from "solid-js";
import { TransparencyField } from "../../../shared/ui/transparency-field.tsx";

/** A transparency that shows as it is dragged, and is set once a person settles on it. */
export function TransparencySetting(props: { value: number; onCommit: (value: number) => void }) {
	const [draft, setDraft] = createSignal<number | null>(null);
	const commit = (value: number) => {
		props.onCommit(value);
		setDraft(null);
	};
	return <TransparencyField value={draft() ?? props.value} onInput={setDraft} onCommit={commit} />;
}
