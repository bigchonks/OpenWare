import { createMemo, createRoot, createSignal } from "solid-js";

export type Route =
	| { name: "landing" }
	| { name: "catalog" }
	| { name: "app"; id: string }
	| { name: "workspace"; id: string }
	| { name: "files" }
	| { name: "settings" }
	| { name: "account" }
	| { name: "not-found" };

const FIXED = new Map<string, Route>([
	["/", { name: "landing" }],
	["/apps", { name: "catalog" }],
	["/files", { name: "files" }],
	["/settings", { name: "settings" }],
	["/account", { name: "account" }],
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
	const page = (name: string) => `${name} · Suite`;
	switch (route.name) {
		case "landing":
			return "Suite";
		case "catalog":
			return page("Apps");
		case "app":
			return page(appName ?? "Page not found");
		case "workspace":
			return appName ?? page("Page not found");
		case "files":
			return page("Files");
		case "settings":
			return page("Settings");
		case "account":
			return page("Account");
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
		setPath(location.pathname);
		setSearch(location.search);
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
		navigate(to: string): void {
			const url = new URL(to, location.href);
			if (url.pathname === location.pathname && url.search === location.search) return;
			history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
			sync();
			window.scrollTo(0, 0);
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
