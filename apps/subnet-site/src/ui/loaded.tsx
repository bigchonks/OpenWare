import { type JSX, Show } from "solid-js";
import { formatUtc } from "../format.ts";
import type { Polled } from "../polled.ts";

/** Renders `children` once `polled` has a value; until then, its error or a loading message. */
export function Loaded<T>(props: {
	polled: Polled<T>;
	empty?: string;
	children: (value: () => T) => JSX.Element;
}) {
	return (
		<>
			<Show when={props.polled.error()}>
				<p class="message message--error" role="alert">
					{props.polled.error()}
				</p>
			</Show>
			<Show
				when={props.polled.value()}
				fallback={
					<Show when={props.polled.error() === null}>
						<p class="message">{props.empty ?? "Loading..."}</p>
					</Show>
				}
			>
				{(value) => props.children(value)}
			</Show>
		</>
	);
}

export function Updated(props: { polled: Polled<unknown> }) {
	const at = () => props.polled.updatedAt();
	return (
		<p class="updated">
			{at() === null ? "Not loaded yet." : `Updated ${formatUtc(at() as Date)}.`} Refreshes every 10
			seconds.{" "}
			<button
				type="button"
				disabled={props.polled.loading()}
				onClick={() => void props.polled.refresh()}
			>
				{props.polled.loading() ? "Refreshing..." : "Refresh now"}
			</button>
		</p>
	);
}

export function Section(props: { id: string; title: string; children: JSX.Element }) {
	return (
		<section class="section" aria-labelledby={`${props.id}-heading`}>
			<h2 id={`${props.id}-heading`}>{props.title}</h2>
			{props.children}
		</section>
	);
}
