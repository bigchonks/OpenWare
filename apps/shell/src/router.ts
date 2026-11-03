import { createRoot, createSignal } from "solid-js";

export type Route = { name: "home" } | { name: "tool"; id: string } | { name: "not-found" };

export function parseRoute(pathname: string): Route {
	if (pathname === "/") return { name: "home" };
	const match = /^\/t\/([a-z][a-z0-9-]*)\/?$/.exec(pathname);
	return match?.[1] === undefined ? { name: "not-found" } : { name: "tool", id: match[1] };
}

export const router = createRoot(() => {
	const [path, setPath] = createSignal(location.pathname);
	window.addEventListener("popstate", () => setPath(location.pathname));
	return {
		route: () => parseRoute(path()),
		navigate(to: string): void {
			if (to === location.pathname) return;
			history.pushState(null, "", to);
			setPath(to);
		},
	};
});
