import { createEffect, For, type JSX, Show } from "solid-js";
import type { SessionLink } from "../../bridge/session-link.ts";
import { modalState } from "../../services/modal.ts";
import { keepsWork, type OpenSession, type SaveStatus, sessions } from "../../services/sessions.ts";
import { sidebar } from "../../services/sidebar.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { program } from "../../services/window-program.ts";
import { AppTile } from "../app-tile.tsx";
import { SidebarIcon } from "../icons.tsx";
import { ReleaseGate } from "../release-gate.tsx";
import { ToolPage } from "../tool-page.tsx";
import { SessionsSidebar } from "./sessions-sidebar.tsx";

const SAVE_TEXT: Partial<Record<SaveStatus, { text: string; hint: string }>> = {
	unsaved: {
		text: "Not saved",
		hint: "Sign in to save this session to your account",
	},
	saving: { text: "Saving...", hint: "Saving this session to your account" },
	saved: { text: "Saved", hint: "This session is saved to your account" },
};

const NOT_KEPT = {
	text: "Not saved",
	hint: "This app does not save its work to sessions yet, so its work is lost when the page reloads or the session closes",
	status: "unsaved",
};

/** Where the session's state is, or that the app cannot keep its work in a session at all. */
function SaveState(props: { session: OpenSession }) {
	const shown = () => {
		if (!keepsWork(props.session.tool)) return NOT_KEPT;
		const status = props.session.status();
		if (status === "failed") return { text: "Not saved", hint: props.session.problem(), status };
		const known = SAVE_TEXT[status];
		return known === undefined ? undefined : { ...known, status };
	};
	return (
		<Show when={shown()}>
			{(state) => (
				<span class="workspace-bar__save" data-status={state().status} title={state().hint}>
					{state().text}
				</span>
			)}
		</Show>
	);
}

function SessionTitle(props: { session: OpenSession }) {
	const named = () => props.session.title() !== props.session.tool.name;
	return (
		<div class="workspace-bar__title">
			<h1 class="workspace-bar__heading">
				<AppTile name={props.session.tool.name} project={props.session.tool.project} size="small" />
				<span class="workspace-bar__name">{props.session.title()}</span>
			</h1>
			<Show when={named()}>
				<span class="workspace-bar__app">{props.session.tool.name}</span>
			</Show>
			<SaveState session={props.session} />
		</div>
	);
}

/** One session's app. Sessions not on screen keep running out of sight. */
function SessionStage(props: { session: OpenSession; shown: boolean }) {
	const link: SessionLink = {
		load: async () => props.session.current(),
		save: (state, title) => props.session.save(state, title),
		shown: () => props.shown,
	};
	return (
		<div
			class="workspace__session"
			data-shown={props.shown ? "" : undefined}
			inert={props.shown ? undefined : true}
		>
			<ToolPage tool={props.session.tool} link={link} />
		</div>
	);
}

/** Opens the sidebar; shown while the sidebar is closed, or always when it opens over the app. */
function SidebarToggle() {
	return (
		<Show when={!sidebar.open() || sidebar.narrow()}>
			<button
				type="button"
				class="button button--quiet button--icon workspace-bar__toggle"
				aria-label="Open sidebar"
				title="Open sidebar"
				aria-controls="sessions-sidebar"
				aria-expanded={sidebar.open()}
				onClick={() => sidebar.setOpen(!sidebar.open())}
			>
				<SidebarIcon />
			</button>
		</Show>
	);
}

/**
 * The app workspace: the sessions sidebar beside a bar that names the session on screen, and every
 * session open in this tab. The workspace stays mounted, out of sight, while the site's pages show,
 * so the sessions keep running.
 */
export function WorkspaceFrame(props: { visible: boolean }) {
	const current = () => {
		const id = sessions.active();
		return id === undefined ? undefined : sessions.find(id);
	};

	return (
		<div
			class="workspace"
			data-hidden={props.visible ? undefined : ""}
			data-sidebar={sidebar.open() ? "open" : "closed"}
			inert={props.visible ? undefined : true}
		>
			<SessionsSidebar />
			<Show when={sidebar.narrow() && sidebar.open()}>
				<div class="workspace__scrim" aria-hidden="true" onClick={() => sidebar.setOpen(false)} />
			</Show>
			<div class="workspace__column">
				<header class="workspace-bar">
					<SidebarToggle />
					<Show when={current()}>{(session) => <SessionTitle session={session()} />}</Show>
				</header>
				<main id={props.visible ? "content" : undefined} class="workspace__main">
					<ReleaseGate>
						<For each={sessions.open()}>
							{(session) => (
								<SessionStage session={session} shown={sessions.active() === session.id} />
							)}
						</For>
						<Show when={props.visible && current() === undefined}>
							<div class="page">
								<p class="loading">
									<span class="spinner" aria-hidden="true" />
									Opening session...
								</p>
							</div>
						</Show>
					</ReleaseGate>
				</main>
			</div>
		</div>
	);
}

/**
 * Says once that a desktop window found a newer version of its app, with the way to the dialog
 * that installs it. The notice stays until it is dismissed: the window has no other way there.
 */
function UpdateNotice() {
	let told: string | undefined;
	createEffect(() => {
		const update = program.state()?.updates.available ?? null;
		const name = program.state()?.name ?? "";
		if (update === null || update.version === told) return;
		told = update.version;
		toastState.show(SHELL, `Version ${update.version} of ${name} is available`, "info", {
			action: { label: "Show update", run: () => void modalState.open({ kind: "window-about" }) },
			sticky: true,
		});
	});
	return null;
}

/**
 * A desktop window shows its app and nothing else: no bar. The account shows when the app uses
 * cloud files, a newer version as a notice, and the language is the system's.
 */
export function WindowFrame(props: { name: string | undefined; children: JSX.Element }) {
	return (
		<div class="workspace" data-window="">
			<h1 class="visually-hidden">{props.name}</h1>
			<UpdateNotice />
			<main id="content" class="workspace__main">
				{props.children}
			</main>
		</div>
	);
}
