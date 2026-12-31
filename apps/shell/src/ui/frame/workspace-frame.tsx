import { createEffect, For, type JSX, Show } from "solid-js";
import type { SessionLink } from "../../bridge/session-link.ts";
import { assistantPanel } from "../../services/assistant/panel.ts";
import { recordingApps } from "../../services/microphone.ts";
import { modalState } from "../../services/modal.ts";
import { keepsWork, type OpenSession, type SaveStatus, sessions } from "../../services/sessions.ts";
import { sidebar } from "../../services/sidebar.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { program } from "../../services/window-program.ts";
import { AgentSign } from "../agents/agent-sign.tsx";
import { AppTile } from "../app-tile.tsx";
import {
	AssistantPanel,
	AssistantToggle,
	watchAssistantKey,
} from "../assistant/assistant-panel.tsx";
import { MicrophoneIcon, SidebarIcon } from "../icons.tsx";
import { ReleaseGate } from "../release-gate.tsx";
import { ToolPage } from "../tool-page.tsx";
import { People, Refused, SharingButton } from "./sharing-bar.tsx";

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
		const { viewed } = props.session;
		if (viewed !== undefined && !props.session.canEdit())
			return {
				text: "View only",
				hint: `${viewed.owner.name} shares this document with you. What you change here is not saved`,
				status: "view",
			};
		if (!keepsWork(props.session.tool)) return NOT_KEPT;
		const status = props.session.status();
		if (status === "failed") return { text: "Not saved", hint: props.session.problem(), status };
		const { sending, problem } = props.session.files();
		if (status === "saved" && sending !== undefined)
			return {
				text: `Saving ${sending}...`,
				hint: `Saving ${sending} to your account`,
				status: "saving",
			};
		if (status === "saved" && problem !== undefined)
			return { text: "Partly saved", hint: problem, status: "partly" };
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

/** That an app records, also one whose session is not on screen. */
function RecordingSign() {
	const names = () => recordingApps().join(", ");
	return (
		<Show when={recordingApps().length > 0}>
			<span
				class="workspace-bar__recording"
				role="img"
				aria-label={`Microphone on: ${names()}`}
				title={`${names()} records from your microphone`}
			>
				<MicrophoneIcon size={16} />
			</span>
		</Show>
	);
}

/** One session's app. Sessions not on screen keep running out of sight. */
function SessionStage(props: { session: OpenSession; shown: boolean }) {
	const link: SessionLink = {
		load: async () => {
			const state = props.session.current();
			props.session.loaded();
			return state;
		},
		save: (state, title, version) => props.session.save(state, title, version),
		follows: (tell) => props.session.follows(tell),
		showPlace: (place) => props.session.showPlace(place),
		file: (path) => props.session.file(path),
		shown: () => props.shown && props.session.viewed === undefined,
		connected: (ask) => props.session.connected(ask),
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

/** Opens the sidebar; shown while the sidebar is closed, or always when it opens over the page. */
export function SidebarToggle() {
	return (
		<Show when={!sidebar.open() || sidebar.narrow()}>
			<button
				type="button"
				class="button button--quiet button--icon workspace-bar__toggle"
				aria-label="Open sidebar"
				title="Open sidebar"
				aria-controls="sidebar"
				aria-expanded={sidebar.open()}
				onClick={() => sidebar.setOpen(!sidebar.open())}
			>
				<SidebarIcon />
			</button>
		</Show>
	);
}

/**
 * The app workspace: a bar that names the session on screen, every session open in this tab, and
 * the assistant beside them. It stays mounted, out of sight, while the site's pages show, so the
 * sessions keep running.
 */
export function WorkspaceFrame(props: { visible: boolean }) {
	const current = () => {
		const id = sessions.active();
		return id === undefined ? undefined : sessions.find(id);
	};

	return (
		<div
			class="workspace-view"
			data-hidden={props.visible ? undefined : ""}
			inert={props.visible ? undefined : true}
		>
			<header class="workspace-bar">
				<SidebarToggle />
				<Show when={current()}>{(session) => <SessionTitle session={session()} />}</Show>
				<Show when={current()} keyed>
					{(session) => (
						<>
							<SharingButton session={session} />
							<People people={session.people()} />
						</>
					)}
				</Show>
				<RecordingSign />
				<AgentSign />
				<AssistantToggle class="workspace-bar__assistant" />
			</header>
			<div class="workspace-view__body">
				<main id={props.visible ? "content" : undefined} class="workspace__main">
					<ReleaseGate>
						<For each={sessions.open()}>
							{(session) => (
								<SessionStage
									session={session}
									shown={props.visible && sessions.active() === session.id}
								/>
							)}
						</For>
						<Show when={props.visible && current() === undefined}>
							<Show
								when={sessions.refused()}
								keyed
								fallback={
									<div class="page">
										<p class="loading">
											<span class="spinner" aria-hidden="true" />
											Opening session...
										</p>
									</div>
								}
							>
								{(document) => <Refused document={document} />}
							</Show>
						</Show>
					</ReleaseGate>
				</main>
				<Show when={props.visible}>
					<AssistantPanel />
				</Show>
			</div>
		</div>
	);
}

/**
 * Says once that a desktop window found a newer version of its app, with the way to the dialog
 * that installs it. The notice stays until it is dismissed: the window has no other way there. A
 * program that installs the version by itself says nothing.
 */
export function UpdateNotice() {
	let told: string | undefined;
	createEffect(() => {
		const updates = program.state()?.updates;
		const update = updates?.available ?? null;
		const name = program.state()?.name ?? "";
		if (update === null || update.version === told) return;
		if (updates?.automatic && update.installable) return;
		told = update.version;
		toastState.show(SHELL, `Version ${update.version} of ${name} is available`, "info", {
			action: { label: "Show update", run: () => void modalState.open({ kind: "window-about" }) },
			sticky: true,
		});
	});
	return null;
}

/**
 * A desktop window shows its app and no bar: a tab at its edge brings the assistant. The account
 * shows when the app uses cloud files, a newer version as a notice, and the language is the
 * system's.
 */
export function WindowFrame(props: { name: string | undefined; children: JSX.Element }) {
	watchAssistantKey(() => true);
	return (
		<div class="workspace" data-window="">
			<h1 class="visually-hidden">{props.name}</h1>
			<UpdateNotice />
			<AgentSign />
			<div class="workspace-view__body">
				<main id="content" class="workspace__main">
					{props.children}
				</main>
				<Show when={!assistantPanel.open()}>
					<AssistantToggle class="assistant-tab" />
				</Show>
				<AssistantPanel />
			</div>
		</div>
	);
}
