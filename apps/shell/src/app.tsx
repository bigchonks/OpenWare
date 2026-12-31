import {
	createEffect,
	createMemo,
	Match,
	on,
	onCleanup,
	onMount,
	Show,
	Switch,
	untrack,
} from "solid-js";
import { isDesktop } from "./downloads.ts";
import { releases } from "./releases.ts";
import { type Route, router, titleFor } from "./router.ts";
import { account } from "./services/account.ts";
import { agents } from "./services/agents/agents.ts";
import { watchCalls } from "./services/app-link.ts";
import { signInTarget } from "./services/app-sign-in.ts";
import {
	desktopWindow,
	inOpenwareApp,
	isToolId,
	programWindow,
} from "./services/desktop-window.ts";
import { openApp } from "./services/open-app.ts";
import { sessionHref, sessions } from "./services/sessions.ts";
import { watchWaitingFiles } from "./services/window-handoff.ts";
import { windowSession } from "./services/window-session.ts";
import { watchConnection } from "./services/window-sign-in.ts";
import { AppFrame } from "./ui/frame/app-frame.tsx";
import { WindowFrame } from "./ui/frame/workspace-frame.tsx";
import { Launcher } from "./ui/launcher/launcher.tsx";
import { ModalHost } from "./ui/modal-host.tsx";
import { AboutPage } from "./ui/pages/about-page.tsx";
import { AccountPage } from "./ui/pages/account-page.tsx";
import { AppDetailsPage } from "./ui/pages/app-details-page.tsx";
import { AppSignInEndPage, AppSignInPage } from "./ui/pages/app-sign-in-page.tsx";
import { AuthCompletePage } from "./ui/pages/auth-complete-page.tsx";
import { CatalogPage } from "./ui/pages/catalog-page.tsx";
import { ConnectConsentPage } from "./ui/pages/connect-consent-page.tsx";
import { ConnectPage } from "./ui/pages/connect-page.tsx";
import { FilesPage } from "./ui/pages/files-page.tsx";
import { HomePage } from "./ui/pages/home-page.tsx";
import { NotFoundPage } from "./ui/pages/not-found-page.tsx";
import { PrivacyPage } from "./ui/pages/privacy-page.tsx";
import { SettingsPage } from "./ui/pages/settings-page.tsx";
import { QuickSearch } from "./ui/quick-search.tsx";
import { ReleaseGate } from "./ui/release-gate.tsx";
import { ToastRegion } from "./ui/toast-region.tsx";
import { ToolPage } from "./ui/tool-page.tsx";

/**
 * A desktop window's app, as released when it was opened; ToolPage follows later releases from
 * there. Its session's state stays on the computer.
 */
function WindowApp(props: { id: string }) {
	const opened = untrack(() => openApp(props.id));
	if (opened === undefined) return <NotFoundPage />;
	return <ToolPage tool={opened} link={windowSession(opened.id)} />;
}

function SitePages() {
	const route = router.route;
	const appTool = () => {
		const current = route();
		return current.name === "app" ? releases.find(current.id) : undefined;
	};
	const appSignInEnd = () => {
		const current = route();
		return current.name === "app-sign-in-end" ? current.outcome : undefined;
	};
	return (
		<Switch fallback={<NotFoundPage />}>
			<Match when={route().name === "home"}>
				<HomePage />
			</Match>
			<Match when={route().name === "catalog"}>
				<CatalogPage />
			</Match>
			<Match when={appTool()}>{(tool) => <AppDetailsPage tool={tool()} />}</Match>
			<Match when={route().name === "files"}>
				<FilesPage />
			</Match>
			<Match when={route().name === "about"}>
				<AboutPage />
			</Match>
			<Match when={route().name === "privacy"}>
				<PrivacyPage />
			</Match>
			<Match when={route().name === "settings"}>
				<SettingsPage />
			</Match>
			<Match when={route().name === "account"}>
				<AccountPage />
			</Match>
			<Match when={route().name === "auth-complete"}>
				<AuthCompletePage />
			</Match>
			<Match when={route().name === "connect"}>
				<ConnectPage />
			</Match>
			<Match when={route().name === "connect-consent"}>
				<ConnectConsentPage />
			</Match>
			<Match when={route().name === "app-sign-in"}>
				<AppSignInPage />
			</Match>
			<Match when={appSignInEnd()}>{(outcome) => <AppSignInEndPage outcome={outcome()} />}</Match>
		</Switch>
	);
}

/** The workspace's title: the session's name, and its app's when the app named the session. */
function sessionTitle(id: string): string | undefined {
	const session = sessions.find(sessions.active() ?? "");
	if (session === undefined || session.tool.id !== id)
		return untrack(() => releases.find(id))?.name;
	const title = session.title();
	return title === session.tool.name ? title : `${title} · ${session.tool.name}`;
}

/** The app a route names. The workspace keeps the app as it was opened, even if a refresh removes it. */
function routeAppName(current: Route): string | undefined {
	if (current.name === "workspace") return sessionTitle(current.id);
	if (current.name === "app-sign-in" || current.name === "app-sign-in-end") {
		const app = router.param("app");
		return isToolId(app) ? signInTarget(app).inText : undefined;
	}
	return "id" in current ? releases.find(current.id)?.name : undefined;
}

/** Moves focus to the new page's heading so screen readers announce the navigation. */
function focusPage(): void {
	requestAnimationFrame(() => {
		const target =
			document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("main");
		if (target === null) return;
		if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
		target.focus({ preventScroll: true });
	});
}

export function App() {
	const route = router.route;
	// Keyed by id, not by the tool entry, so a release refresh never reloads an open app.
	const workspaceId = createMemo(() => {
		const current = route();
		return current.name === "workspace" ? current.id : undefined;
	});
	// An unknown app id gets a page instead of the workspace.
	const inWorkspace = createMemo(() => {
		const id = workspaceId();
		if (id === undefined) return false;
		// A desktop window has no site around its app, also when the release no longer has the app.
		if (releases.status() !== "ready" || desktopWindow() !== null) return true;
		const tool = untrack(() => releases.find(id));
		return tool !== undefined && !isDesktop(tool);
	});

	// The address names a session, so a reload opens it again from the account.
	createEffect(
		on([router.path, router.search, () => releases.status() === "ready"], () => {
			const id = workspaceId();
			if (id === undefined || releases.status() !== "ready" || desktopWindow() !== null) return;
			const tool = untrack(() => openApp(id));
			if (tool === undefined || isDesktop(tool)) return;
			const wanted = router.param("session");
			const path = router.path();
			const shared = router.param("shared");
			const opened =
				shared === null || wanted === null
					? sessions.show(tool, wanted)
					: sessions.view(tool, wanted, shared);
			void opened.then((shown) => {
				const still = router.path() === path && router.param("session") === wanted;
				const session = shown === null ? undefined : sessions.find(shown);
				if (session === undefined || !still) return;
				// One's own document needs no more than its id, also when its link led here.
				const own = shared !== null && session.viewed === undefined;
				if (shown !== wanted || own) router.replace(sessionHref(session));
			});
		}),
	);

	// A desktop app has no workspace: its address there leads to its downloads.
	createEffect(() => {
		const id = workspaceId();
		if (id === undefined || releases.status() !== "ready") return;
		const tool = untrack(() => releases.find(id));
		if (tool !== undefined && isDesktop(tool)) router.replace(`/apps/${id}`);
	});
	createEffect(on(router.path, () => releases.refreshIfStale(), { defer: true }));
	createEffect(on(router.path, focusPage, { defer: true }));
	createEffect(() => {
		const current = route();
		document.title =
			releases.status() === "ready" ? titleFor(current, routeAppName(current)) : "Openware";
	});
	onMount(() => {
		void account.sync();
		onCleanup(watchConnection());
		onCleanup(watchWaitingFiles());
		onCleanup(watchCalls());
		onCleanup(agents.watch());
	});

	return (
		<>
			<a class="skip-link" href="#content">
				Skip to content
			</a>
			<Show
				when={desktopWindow() === null}
				fallback={
					<Show when={workspaceId()} keyed>
						{(id) => (
							<WindowFrame name={untrack(() => releases.find(id))?.name}>
								<ReleaseGate>
									<WindowApp id={id} />
								</ReleaseGate>
							</WindowFrame>
						)}
					</Show>
				}
			>
				<Show when={!inOpenwareApp()} fallback={<Launcher />}>
					<AppFrame inWorkspace={inWorkspace()}>
						<ReleaseGate>
							<SitePages />
						</ReleaseGate>
					</AppFrame>
				</Show>
			</Show>
			{/* Quick search leads to the site's pages, which a program's window does not show. */}
			<Show when={programWindow() === null}>
				<QuickSearch />
			</Show>
			<ToastRegion />
			<ModalHost />
		</>
	);
}
