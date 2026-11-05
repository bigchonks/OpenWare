import { createRoot, createSignal } from "solid-js";

export type Route =
	| { name: "home" }
	| { name: "tool"; id: string }
	| { name: "about"; id: string }
	| { name: "files" }
	| { name: "settings" }
	| { name: "not-found" };

const TOOL_PATH = /^\/(t|tools)\/([a-z][a-z0-9-]*)\/?$/;

export function parseRoute(pathname: string): Route {
	if (pathname === "/") return { name: "home" };
	if (pathname === "/files") return { name: "files" };
	if (pathname === "/settings") return { name: "settings" };
	const match = TOOL_PATH.exec(pathname);
	if (match?.[2] === undefined) return { name: "not-found" };
	return { name: match[1] === "t" ? "tool" : "about", id: match[2] };
}

export const router = createRoot(() => {
	const [path, setPath] = createSignal(location.pathname);
	window.addEventListener("popstate", () => setPath(location.pathname));
	return {
		path,
		route: () => parseRoute(path()),
		navigate(to: string): void {
			if (to === location.pathname) return;
			history.pushState(null, "", to);
			setPath(to);
			window.scrollTo(0, 0);
		},
	};
});
