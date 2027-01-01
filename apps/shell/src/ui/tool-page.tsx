import {
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	onCleanup,
	Show,
	untrack,
} from "solid-js";
import { hostTool, type ToolHost } from "../bridge/host.ts";
import { NO_SESSION, type SessionLink } from "../bridge/session-link.ts";
import { releases, type ShellTool } from "../releases.ts";
import { bannerText, handoffState } from "../services/handoff.ts";
import { languageState } from "../services/language.ts";
import { record } from "../services/telemetry.ts";
import { SHELL_THEME } from "../services/theme.ts";
import { createStartWatch } from "../services/tool-start.ts";
import { AppTile } from "./app-tile.tsx";
import { focusContent, focusLost } from "./focus.ts";
import { AlertIcon, HandoffIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { StartOverlay } from "./start-overlay.tsx";

/** Replaces the frame when the app can no longer run. The alert holds only its message. */
function Stopped(props: { tool: ShellTool; children: JSX.Element }) {
	return (
		<div class="tool-page__stopped">
			<span class="tool-page__stopped-tile">
				<AppTile name={props.tool.name} project={props.tool.project} size="large" plain />
				<AlertIcon size={16} class="tool-page__stopped-badge" />
			</span>
			<div role="alert" class="tool-page__alert">
				{props.children}
			</div>
			<Link href="/apps" class="button button--secondary">
				Browse apps
			</Link>
		</div>
	);
}

/** The app's frame. Tests, the harness and the security checks rely on these exact attributes. */
function AppFrame(props: {
	tool: ShellTool;
	attach: (frame: HTMLIFrameElement) => void;
	onLoad: () => void;
}) {
	return (
		<iframe
			ref={props.attach}
			class="tool-page__frame"
			title={props.tool.name}
			src={props.tool.frameSrc}
			sandbox="allow-scripts allow-downloads"
			allow=""
			referrerpolicy="no-referrer"
			data-tool={props.tool.id}
			data-build={props.tool.build}
			onLoad={() => props.onLoad()}
		/>
	);
}

/**
 * A file waiting for this app. Deliberately not a status: it is announced politely when it
 * changes, and the shell keeps a single status element for app notifications.
 */
function HandoffBanner(props: { tool: ShellTool }) {
	const waiting = () => handoffState.waitingFor(props.tool.id);
	// The button removes itself, so focus moves on instead of falling back to the page.
	const discard = () => {
		handoffState.discard();
		focusContent();
	};
	return (
		<Show when={waiting()}>
			{(handoff) => (
				<div
					class="handoff-banner"
					data-rejected={handoff().rejected ? "" : undefined}
					aria-live="polite"
				>
					<HandoffIcon size={16} class="handoff-banner__icon" />
					<p class="handoff-banner__text">{bannerText(props.tool.name, handoff())}</p>
					<button type="button" class="button button--small button--secondary" onClick={discard}>
						Discard
					</button>
				</div>
			)}
		</Show>
	);
}

interface Session {
	tool: ShellTool;
	attempt: number;
	/** True when this frame replaces an earlier one, after Reload or Load new version. */
	restarted: boolean;
}

function ToolFrame(props: { session: Session; link: SessionLink; onReload: () => void }) {
	const tool = props.session.tool;
	const [stopped, setStopped] = createSignal(false);
	const start = createStartWatch();
	let host: ToolHost | undefined;
	let frame: HTMLIFrameElement | undefined;
	let loads = 0;

	// The start counts once the bridge connects; the overlay lifts two frames later, once the app
	// has applied its theme. Background tabs pause animation frames, so the timer stops first.
	const reveal = () => {
		start.stop();
		requestAnimationFrame(() => requestAnimationFrame(start.connected));
	};

	// A tool may only render its own page. frame-src still lets the frame load other released apps,
	// so a second load, or a second connection before it, means the frame left: the shell removes
	// it and records it.
	function stop(): void {
		if (stopped()) return;
		host?.dispose();
		setStopped(true);
		record("shell", "security.frame_navigated", { tool: tool.id });
	}

	function attach(element: HTMLIFrameElement): void {
		frame = element;
		const shown = { theme: SHELL_THEME, language: languageState.language };
		host = hostTool(tool, element, shown, {
			connected: reveal,
			navigated: stop,
			session: props.link,
		});
	}

	function onLoad(): void {
		loads += 1;
		if (loads > 1) stop();
	}

	createEffect(() => host?.setLanguage(languageState.language()));
	// After a restart, focus left with the overlay; it moves into the app unless the user moved on.
	createEffect(() => {
		if (start.state() !== "ready" || !props.session.restarted) return;
		if (focusLost()) frame?.focus();
	});
	onCleanup(() => host?.dispose());

	return (
		<Show
			when={!stopped()}
			fallback={
				<Stopped tool={tool}>{tool.name} was stopped because it tried to leave its page.</Stopped>
			}
		>
			<div class="tool-page__stage">
				{/* Inert until the bridge connects, so Tab cannot reach the app under the overlay. */}
				<div class="tool-page__viewport" inert={start.state() !== "ready" ? true : undefined}>
					<AppFrame tool={tool} attach={attach} onLoad={onLoad} />
				</div>
				<Show when={start.state() !== "ready"}>
					<StartOverlay
						tool={tool}
						failed={start.state() === "failed"}
						restarted={props.session.restarted}
						onReload={props.onReload}
					/>
				</Show>
			</div>
		</Show>
	);
}

/**
 * Runs the build that was current when the tool was opened. A newer release does not replace an
 * open session; the next open loads it, or the user loads it now from the notice. `link` is the
 * session the app keeps its state in.
 */
export function ToolPage(props: { tool: ShellTool; link?: SessionLink }) {
	const [opened, setOpened] = createSignal(untrack(() => props.tool));
	const [attempt, setAttempt] = createSignal(0);
	// A new session object remounts the frame: a newer build, or a reload after a failed start.
	const session = createMemo<Session | undefined>((previous) => ({
		tool: opened(),
		attempt: attempt(),
		restarted: previous !== undefined,
	}));
	const latest = () => releases.find(opened().id);
	const updated = () => {
		const current = latest();
		return current !== undefined && current.build !== opened().build ? current : undefined;
	};

	return (
		<div class="tool-page">
			<Show
				when={latest() !== undefined}
				fallback={<Stopped tool={opened()}>{opened().name} has been turned off.</Stopped>}
			>
				<Show when={updated()}>
					{(next) => (
						<div class="tool-page__update" role="status">
							<span>A new version of {opened().name} is available.</span>
							<button
								type="button"
								class="button button--small button--primary"
								onClick={() => setOpened(next())}
							>
								Load new version
							</button>
						</div>
					)}
				</Show>
				<HandoffBanner tool={opened()} />
				<Show when={session()} keyed>
					{(current) => (
						<ToolFrame
							session={current}
							link={props.link ?? NO_SESSION}
							onReload={() => setAttempt(current.attempt + 1)}
						/>
					)}
				</Show>
			</Show>
		</div>
	);
}
