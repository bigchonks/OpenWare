import { type JSX, Show } from "solid-js";
import { formatUtc } from "../format.ts";
import { type Polled, REFRESH_MS } from "../polled.ts";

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

/**
 * When everything the page shows was last loaded, and a button that reloads all of it. With several
 * resources the time is that of the one loaded longest ago. Resources that are switched off are
 * left out.
 */
export function Updated(props: { polled: Polled<unknown> | Polled<unknown>[] }) {
	const active = () => [props.polled].flat().filter((polled) => polled.enabled());
	const updated = () => {
		const times = active().flatMap((polled) => polled.updatedAt()?.getTime() ?? []);
		return times.length === 0
			? "Not loaded yet."
			: `Updated ${formatUtc(new Date(Math.min(...times)))}.`;
	};
	const loading = () => active().some((polled) => polled.loading());
	const polling = () => active().some((polled) => polled.polling());
	const refresh = () => {
		for (const polled of active()) void polled.refresh();
	};
	return (
		<Show when={active().length > 0}>
			<p class="updated">
				{updated()}{" "}
				{polling()
					? `Refreshes every ${REFRESH_MS / 1000} seconds.`
					: "It is not expected to change, so it is not refreshed on its own."}{" "}
				<button type="button" disabled={loading()} onClick={refresh}>
					{loading() ? "Refreshing..." : "Refresh now"}
				</button>
			</p>
		</Show>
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
