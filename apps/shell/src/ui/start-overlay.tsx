import { onMount, Show } from "solid-js";
import type { ShellTool } from "../releases.ts";
import { AppTile } from "./app-tile.tsx";
import { RefreshIcon } from "./icons.tsx";

/**
 * Covers an app's frame until its bridge connects, and offers a reload if it never does. After a
 * restart it takes focus from the control that started it, so keyboard users keep their place.
 */
export function StartOverlay(props: {
	tool: ShellTool;
	failed: boolean;
	restarted: boolean;
	onReload: () => void;
}) {
	let message: HTMLParagraphElement | undefined;
	onMount(() => {
		if (props.restarted) message?.focus();
	});
	return (
		<div class="start-overlay" data-state={props.failed ? "failed" : "starting"}>
			<div class="start-overlay__content">
				<AppTile name={props.tool.name} project={props.tool.project} size="large" />
				<p ref={message} class="start-overlay__message" tabindex="-1" aria-live="polite">
					{props.failed ? `${props.tool.name} did not start` : `Opening ${props.tool.name}`}
				</p>
				<Show
					when={props.failed}
					fallback={<progress class="start-overlay__progress" aria-hidden="true" />}
				>
					<p class="start-overlay__hint">Check your connection, then reload the app.</p>
					<button type="button" class="button button--primary" onClick={() => props.onReload()}>
						<RefreshIcon size={16} />
						Reload
					</button>
				</Show>
			</div>
		</div>
	);
}
