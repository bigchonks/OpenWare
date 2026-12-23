import { Show } from "solid-js";
import "./dialog-problem.css";

/** What is wrong with a dialog's settings, while something is. */
export function DialogProblem(props: { text: string | null }) {
	return (
		<Show when={props.text}>
			{(text) => (
				<p role="alert" class="notice notice--danger dialog-problem">
					{text()}
				</p>
			)}
		</Show>
	);
}
