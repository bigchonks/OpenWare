import { Show } from "solid-js";
import { problem } from "../../../model/document.ts";
import "./problem-alert.css";

/** The problem the last command met, such as a file that could not be opened, until the next command. */
export function ProblemAlert() {
	return (
		<Show when={problem()}>
			{(message) => (
				<p role="alert" class="notice notice--danger problem-alert">
					{message()}
				</p>
			)}
		</Show>
	);
}
