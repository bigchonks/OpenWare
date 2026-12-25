import { For, Show } from "solid-js";
import { releases } from "../../releases.ts";
import { sendRequest, whyOff } from "./composer.tsx";

/** Requests to start with, each for an app the release has. */
const IDEAS: { app?: string; text: string }[] = [
	{ app: "press", text: "Write a one-page document about snakes" },
	{ app: "slides", text: "Make five slides on how bees make honey" },
	{ text: "What is the difference between a WAV and an MP3?" },
];

/** Requests to press instead of writing one. */
export function Ideas() {
	const offered = () =>
		IDEAS.filter((idea) => idea.app === undefined || releases.find(idea.app) !== undefined);
	return (
		<Show when={whyOff() === undefined}>
			<ul class="home-ideas" aria-label="Ideas">
				<For each={offered()}>
					{(idea) => (
						<li>
							<button type="button" class="chip" onClick={() => void sendRequest(idea.text)}>
								{idea.text}
							</button>
						</li>
					)}
				</For>
			</ul>
		</Show>
	);
}
