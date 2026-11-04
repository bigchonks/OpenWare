import { Show } from "solid-js";
import { formatUtc } from "../format.ts";

interface StatusBarProps {
	baseUrl: string;
	updatedAt: Date | null;
	loading: boolean;
	error: string | null;
	onRefresh: () => void;
}

export function StatusBar(props: StatusBarProps) {
	return (
		<section class="status-bar" aria-label="Connection status">
			<p>
				<span>
					Coordinator <code>{props.baseUrl}</code>.{" "}
				</span>
				<span>
					{props.updatedAt === null
						? "Not loaded yet."
						: `Last updated ${formatUtc(props.updatedAt)}.`}{" "}
					Refreshes every 10 seconds.
				</span>
			</p>
			<button type="button" disabled={props.loading} onClick={() => props.onRefresh()}>
				{props.loading ? "Refreshing..." : "Refresh now"}
			</button>
			<Show when={props.error}>
				<p class="message message--error status-bar__error" role="alert">
					{props.error}
				</p>
			</Show>
		</section>
	);
}
