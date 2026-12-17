import { type JSX, Match, Switch } from "solid-js";
import { releases } from "../releases.ts";
import { LoadError } from "./load-error.tsx";

/** Shows its children once the release manifest has loaded. */
export function ReleaseGate(props: { children: JSX.Element }) {
	return (
		<Switch>
			<Match when={releases.status() === "loading"}>
				<div class="page">
					<p class="loading">
						<span class="spinner" aria-hidden="true" />
						Loading apps...
					</p>
				</div>
			</Match>
			<Match when={releases.status() === "error"}>
				<div class="page page--narrow">
					<LoadError
						message="The app list could not be loaded. Check your connection and try again."
						retryLabel="Reload"
						onRetry={() => location.reload()}
					/>
				</div>
			</Match>
			<Match when={releases.status() === "ready"}>{props.children}</Match>
		</Switch>
	);
}
