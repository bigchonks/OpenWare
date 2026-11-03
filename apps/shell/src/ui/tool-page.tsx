import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { hostTool, type ToolHost } from "../bridge/host.ts";
import { type RegisteredTool, toolOrigin } from "../registry.ts";
import { record } from "../services/telemetry.ts";
import { themeState } from "../services/theme.ts";

export function ToolPage(props: { tool: RegisteredTool }) {
	const [stopped, setStopped] = createSignal(false);
	let host: ToolHost | undefined;
	let loads = 0;

	function attach(frame: HTMLIFrameElement): void {
		host = hostTool(props.tool, frame, themeState.theme);
	}

	// A tool may only render its own page. frame-src already blocks navigation to other origins;
	// any later load still means the frame tried to leave, so the shell removes it and records it.
	function onLoad(): void {
		loads += 1;
		if (loads === 1) return;
		host?.dispose();
		setStopped(true);
		record("shell", "security.frame_navigated", { tool: props.tool.id });
	}

	createEffect(() => host?.setTheme(themeState.theme()));
	onCleanup(() => host?.dispose());

	return (
		<section class="tool-page" aria-label={props.tool.name}>
			<Show
				when={!stopped()}
				fallback={
					<div role="alert" class="tool-page__stopped">
						{props.tool.name} was stopped because it tried to leave its page.
					</div>
				}
			>
				<iframe
					ref={attach}
					class="tool-page__frame"
					title={props.tool.name}
					src={`${toolOrigin(props.tool.id)}/`}
					sandbox="allow-scripts allow-downloads"
					allow=""
					referrerpolicy="no-referrer"
					data-tool={props.tool.id}
					onLoad={onLoad}
				/>
			</Show>
		</section>
	);
}
