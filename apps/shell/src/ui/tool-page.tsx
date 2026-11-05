import { createEffect, createSignal, onCleanup, Show, untrack } from "solid-js";
import { hostTool, type ToolHost } from "../bridge/host.ts";
import { releases, type ShellTool } from "../releases.ts";
import { record } from "../services/telemetry.ts";
import { themeState } from "../services/theme.ts";

function ToolFrame(props: { tool: ShellTool }) {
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
				src={props.tool.frameSrc}
				sandbox="allow-scripts allow-downloads"
				allow=""
				referrerpolicy="no-referrer"
				data-tool={props.tool.id}
				data-build={props.tool.build}
				onLoad={onLoad}
			/>
		</Show>
	);
}

/**
 * Runs the build that was current when the tool was opened. A newer release does not replace an
 * open session; the next open loads it, or the user loads it now from the notice.
 */
export function ToolPage(props: { tool: ShellTool }) {
	const [opened, setOpened] = createSignal(untrack(() => props.tool));
	const latest = () => releases.find(opened().id);
	const updated = () => {
		const current = latest();
		return current !== undefined && current.build !== opened().build ? current : undefined;
	};

	return (
		<section class="tool-page" aria-label={opened().name}>
			<Show
				when={latest() !== undefined}
				fallback={
					<div role="alert" class="tool-page__stopped">
						{opened().name} has been turned off.
					</div>
				}
			>
				<Show when={updated()}>
					{(next) => (
						<div class="tool-page__update" role="status">
							<span>A new version of {opened().name} is available.</span>
							<button type="button" onClick={() => setOpened(next())}>
								Load new version
							</button>
						</div>
					)}
				</Show>
				<Show when={opened()} keyed>
					{(tool) => <ToolFrame tool={tool} />}
				</Show>
			</Show>
		</section>
	);
}
