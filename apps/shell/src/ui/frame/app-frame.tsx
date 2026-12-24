import { createEffect, type JSX, on, Show } from "solid-js";
import { router } from "../../router.ts";
import { conversation } from "../../services/assistant/conversation.ts";
import { assistantPanel } from "../../services/assistant/panel.ts";
import { sessionHref, sessions } from "../../services/sessions.ts";
import { sidebar } from "../../services/sidebar.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { watchAssistantKey } from "../assistant/assistant-panel.tsx";
import { Logo } from "../logo.tsx";
import { Sidebar } from "./sidebar.tsx";
import { SidebarToggle, WorkspaceFrame } from "./workspace-frame.tsx";

/** A page of the shell. It starts at its top, and its bar shows only while the sidebar does not. */
function PageView(props: { children: JSX.Element }) {
	let view: HTMLDivElement | undefined;
	createEffect(on(router.path, () => view?.scrollTo(0, 0), { defer: true }));
	return (
		<div ref={view} class="page-view">
			<Show when={!sidebar.open() || sidebar.narrow()}>
				<header class="page-bar">
					<SidebarToggle />
					<span class="page-bar__brand">
						<Logo size={24} />
						Openware
					</span>
				</header>
			</Show>
			<main id="content" class="site-main">
				{props.children}
			</main>
		</div>
	);
}

/**
 * The shell's one frame: the sidebar beside a page or the workspace. The workspace stays mounted
 * while sessions run, also behind the pages, so their apps keep their work.
 */
export function AppFrame(props: { inWorkspace: boolean; children: JSX.Element }) {
	watchAssistantKey(() => props.inWorkspace);
	// The conversation goes with the assistant when it opens a document.
	createEffect(
		on(conversation.moved, (moved) => {
			if (moved) assistantPanel.setOpen(true);
		}),
	);
	const asking = () =>
		conversation.turns
			.at(-1)
			?.parts.some((part) => part.kind === "question" && part.answer === "waiting") === true;
	// Work waits for the person's answer, so the question is shown, or said on another page.
	createEffect(
		on([asking, () => props.inWorkspace], ([waiting, inWorkspace]) => {
			const session = sessions.latest();
			if (!waiting || session === undefined) return;
			if (inWorkspace) assistantPanel.setOpen(true);
			else
				toastState.show(SHELL, "The assistant has a question for you", "info", {
					action: { label: "Show", run: () => router.navigate(sessionHref(session)) },
				});
		}),
	);
	return (
		<div class="workspace" data-sidebar={sidebar.open() ? "open" : "closed"}>
			<Sidebar />
			<Show when={sidebar.narrow() && sidebar.open()}>
				<div class="workspace__scrim" aria-hidden="true" onClick={() => sidebar.setOpen(false)} />
			</Show>
			<div class="workspace__column">
				<Show when={!props.inWorkspace}>
					<PageView>{props.children}</PageView>
				</Show>
				<Show when={props.inWorkspace || sessions.open().length > 0}>
					<WorkspaceFrame visible={props.inWorkspace} />
				</Show>
			</div>
		</div>
	);
}
