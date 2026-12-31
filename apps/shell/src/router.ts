import { batch, createMemo, createRoot, createSignal } from "solid-js";
import type { AppSignInOutcome } from "./services/app-sign-in.ts";
import { desktopWindow, staysInWindow, windowPath } from "./services/desktop-window.ts";
import { openOutside } from "./services/window-program.ts";

export type Route =
	| { name: "home" }
	| { name: "catalog" }
	| { name: "app"; id: string }
	| { name: "workspace"; id: string }
	| { name: "files" }
	| { name: "about" }
	| { name: "privacy" }
	| { name: "settings" }
	| { name: "account" }
	| { name: "auth-complete" }
	| { name: "app-sign-in" }
	| { name: "connect" }
	| { name: "connect-consent" }
	| { name: "app-sign-in-end"; outcome: AppSignInOutcome }
	| { name: "not-found" };

const FIXED = new Map<string, Route>([
	["/", { name: "home" }],
	["/apps", { name: "catalog" }],
	["/files", { name: "files" }],
	["/about", { name: "about" }],
	["/privacy", { name: "privacy" }],
	["/settings", { name: "settings" }],
	["/account", { name: "account" }],
	["/auth/complete", { name: "auth-complete" }],
	["/connect", { name: "connect" }],
	["/account/connect", { name: "connect-consent" }],
	["/account/app", { name: "app-sign-in" }],
	["/account/app/done", { name: "app-sign-in-end", outcome: "done" }],
	["/account/app/cancelled", { name: "app-sign-in-end", outcome: "cancelled" }],
	["/account/app/failed", { name: "app-sign-in-end", outcome: "failed" }],
	["/account/app/return", { name: "app-sign-in-end", outcome: "return" }],
]);
const WITH_ID = /^\/(t|apps|tools)\/([a-z][a-z0-9-]*)$/;
const LEGACY_APP = /^\/tools\/([a-z][a-z0-9-]*)\/?$/;

const trimSlash = (path: string) =>
	path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

export function parseRoute(pathname: string): Route {
	const path = trimSlash(pathname);
	const fixed = FIXED.get(path);
	if (fixed !== undefined) return fixed;
	const match = WITH_ID.exec(path);
	if (match?.[2] === undefined) return { name: "not-found" };
	return { name: match[1] === "t" ? "workspace" : "app", id: match[2] };
}

/** Where an old address now lives: `/tools/<id>` became `/apps/<id>`. */
export function redirectFor(pathname: string): string | undefined {
	const match = LEGACY_APP.exec(pathname);
	return match === null ? undefined : `/apps/${match[1]}`;
}

/** The document title for a route; `appName` is the app the route names, if it exists. */
export function titleFor(route: Route, appName?: string): string {
	const page = (name: string) => `${name} · Openware`;
	switch (route.name) {
		case "home":
			return "Openware";
		case "catalog":
			return page("Apps");
		case "app":
			return page(appName ?? "Page not found");
		case "workspace":
			return appName ?? page("Page not found");
		case "files":
			return page("Files");
		case "about":
			return page("About");
		case "privacy":
			return page("Privacy");
		case "settings":
			return page("Settings");
		case "account":
			return page("Account");
		case "connect":
		case "connect-consent":
			return page("Connect your AI");
		case "auth-complete":
			return page("Signing in");
		case "app-sign-in":
			return page(`Sign in to ${appName ?? "the Openware app"}`);
		case "app-sign-in-end":
			// Only a desktop window sends the browser to the return page, and may not say which app.
			return page(
				route.outcome === "return" && appName === undefined
					? "Sign in"
					: `Sign in to ${appName ?? "the Openware app"}`,
			);
		default:
			return page("Page not found");
	}
}

export const router = createRoot(() => {
	const [path, setPath] = createSignal(location.pathname);
	const [search, setSearch] = createSignal(location.search);

	function sync(): void {
		const moved = redirectFor(location.pathname);
		if (moved !== undefined) {
			history.replaceState(history.state, "", `${moved}${location.search}${location.hash}`);
		}
		// A desktop window shows its one app, whatever address it was given.
		const shown = desktopWindow();
		if (shown !== null && !staysInWindow(shown, location.pathname)) {
			history.replaceState(null, "", windowPath(shown));
		}
		// One update, so nothing sees the new path with the old query.
		batch(() => {
			setPath(location.pathname);
			setSearch(location.search);
		});
	}

	sync();
	window.addEventListener("popstate", sync);

	return {
		/** The current pathname, without the query string. */
		path,
		/** The current query string, including the leading "?" when there is one. */
		search,
		route: createMemo(() => parseRoute(path())),
		param: (name: string) => new URLSearchParams(search()).get(name),
		/** Moves to another page. In a desktop window, a page that is not its app opens in the browser. */
		navigate(to: string): void {
			const url = new URL(to, location.href);
			const shown = desktopWindow();
			const here = url.protocol === location.protocol && url.host === location.host;
			if (shown !== null && !(here && staysInWindow(shown, url.pathname))) {
				openOutside(here ? `${url.pathname}${url.search}${url.hash}` : url.href);
				return;
			}
			if (url.pathname === location.pathname && url.search === location.search) return;
			history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
			sync();
		},
		/** Moves to another page in place, without a new history entry. */
		replace(to: string): void {
			history.replaceState(null, "", to);
			sync();
		},
		/** Changes one query parameter in place, without a new history entry. */
		setParam(name: string, value: string | null): void {
			const params = new URLSearchParams(location.search);
			if (value === null || value === "") params.delete(name);
			else params.set(name, value);
			const query = params.toString();
			const next = `${location.pathname}${query === "" ? "" : `?${query}`}${location.hash}`;
			history.replaceState(history.state, "", next);
			setSearch(location.search);
		},
	};
});
