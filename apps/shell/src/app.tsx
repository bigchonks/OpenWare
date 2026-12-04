import {
	createEffect,
	createMemo,
	type JSX,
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
import { signInTarget } from "./services/app-sign-in.ts";
import { desktopWindow, isToolId } from "./services/desktop-window.ts";
import { openApp } from "./services/open-app.ts";
import { watchWaitingFiles } from "./services/window-handoff.ts";
import { watchConnection } from "./services/window-sign-in.ts";
import { SiteFooter } from "./ui/frame/site-footer.tsx";
import { SiteHeader } from "./ui/frame/site-header.tsx";
import { WorkspaceFrame } from "./ui/frame/workspace-frame.tsx";
import { LoadError } from "./ui/load-error.tsx";
import { ModalHost } from "./ui/modal-host.tsx";
import { AccountPage } from "./ui/pages/account-page.tsx";
import { AppDetailsPage } from "./ui/pages/app-details-page.tsx";
import { AppSignInEndPage, AppSignInPage } from "./ui/pages/app-sign-in-page.tsx";
import { AuthCompletePage } from "./ui/pages/auth-complete-page.tsx";
import { CatalogPage } from "./ui/pages/catalog-page.tsx";
import { FilesPage } from "./ui/pages/files-page.tsx";
import { LandingPage } from "./ui/pages/landing-page.tsx";
import { NotFoundPage } from "./ui/pages/not-found-page.tsx";
import { SettingsPage } from "./ui/pages/settings-page.tsx";
import { QuickSearch } from "./ui/quick-search.tsx";
import { ToastRegion } from "./ui/toast-region.tsx";
import { ToolPage } from "./ui/tool-page.tsx";

/** Shows its children once the release manifest has loaded. */
function ReleaseGate(props: { children: JSX.Element }) {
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

/** The app as released when it was opened; ToolPage follows later releases from there. */
function ToolRoute(props: { id: string }) {
	const opened = untrack(() => openApp(props.id));
	if (opened === undefined) return <NotFoundPage />;
	return <ToolPage tool={opened} />;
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
			<Match when={route().name === "landing"}>
				<LandingPage />
			</Match>
			<Match when={route().name === "catalog"}>
				<CatalogPage />
			</Match>
			<Match when={appTool()}>{(tool) => <AppDetailsPage tool={tool()} />}</Match>
			<Match when={route().name === "files"}>
				<FilesPage />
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
			<Match when={route().name === "app-sign-in"}>
				<AppSignInPage />
			</Match>
			<Match when={appSignInEnd()}>{(outcome) => <AppSignInEndPage outcome={outcome()} />}</Match>
		</Switch>
	);
}

/** The app a route names. The workspace keeps the app as it was opened, even if a refresh removes it. */
function routeAppName(current: Route): string | undefined {
	if (current.name === "workspace") return untrack(() => releases.find(current.id))?.name;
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
	// The workspace has no site header or footer. An unknown app id gets the site frame instead.
	const inWorkspace = createMemo(() => {
		const id = workspaceId();
		if (id === undefined) return false;
		// A desktop window has no site around its app, also when the release no longer has the app.
		if (releases.status() !== "ready" || desktopWindow() !== null) return true;
		const tool = untrack(() => releases.find(id));
		return tool !== undefined && !isDesktop(tool);
	});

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
	});

	return (
		<>
			<a class="skip-link" href="#content">
				Skip to content
			</a>
			<Show
				when={inWorkspace()}
				fallback={
					<>
						<SiteHeader />
						<main id="content" class="site-main">
							<ReleaseGate>
								<SitePages />
							</ReleaseGate>
						</main>
						{/* Added with the page, so the page arriving never pushes it down. */}
						<Show when={releases.status() !== "loading"}>
							<SiteFooter />
						</Show>
					</>
				}
			>
				<Show when={workspaceId()} keyed>
					{(id) => (
						<WorkspaceFrame id={id}>
							<ReleaseGate>
								<ToolRoute id={id} />
							</ReleaseGate>
						</WorkspaceFrame>
					)}
				</Show>
			</Show>
			{/* Quick search leads to other apps, which a desktop window does not show. */}
			<Show when={desktopWindow() === null}>
				<QuickSearch />
			</Show>
			<ToastRegion />
			<ModalHost />
		</>
	);
}
