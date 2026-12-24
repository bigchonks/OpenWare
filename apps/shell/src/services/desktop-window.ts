/**
 * A window of a desktop program that carries this page in its own file: the desktop version of a
 * browser app (apps/window), which shows that app alone, or the Openware app (apps/desktop),
 * which shows the whole site and installs apps. The program marks the page before any script
 * runs. The page reaches the program through /window on its own origin, and the website's
 * accounts through /api, which the program passes on.
 */
export interface DesktopWindow {
	/** The id of the one app the window shows, or `openware`. */
	app: string;
	/** The version of the program. */
	version: string;
	/** What every request to the program carries, so no other page can make one. Empty without. */
	token: string;
}

/** What a control that leaves a desktop window says about itself. */
export const OPENS_IN_BROWSER = "Opens in your browser";

/** The header that carries the window's token to the program. */
export const WINDOW_HEADER = "X-Openware-Window";

/** An app's id, as the platform gives it. */
export const TOOL_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const LONGEST_ID = 40;
const TOKEN = /^[A-Za-z0-9_-]{1,200}$/;

export const isToolId = (value: unknown): value is string =>
	typeof value === "string" && value.length <= LONGEST_ID && TOOL_ID.test(value);

/** What the program left on the page, when it is what the program leaves. */
export function readDesktopWindow(mark: unknown): DesktopWindow | null {
	if (typeof mark !== "object" || mark === null) return null;
	const { app, version, token } = mark as { app?: unknown; version?: unknown; token?: unknown };
	if (!isToolId(app)) return null;
	return {
		app,
		version: typeof version === "string" ? version : "",
		token: typeof token === "string" && TOKEN.test(token) ? token : "",
	};
}

const OPENWARE = "openware";

/** The program's window this page is shown in, whichever program it is, or null in a browser. */
export function programWindow(): DesktopWindow | null {
	return readDesktopWindow((globalThis as { openwareWindow?: unknown }).openwareWindow);
}

/** The window of one browser app's desktop version, or null in a browser and the Openware app. */
export function desktopWindow(): DesktopWindow | null {
	const shown = programWindow();
	return shown?.app === OPENWARE ? null : shown;
}

/** Whether this page is the Openware app, which installs apps on the computer. */
export const inOpenwareApp = (): boolean => programWindow()?.app === OPENWARE;

/** The headers a request to /api or /window carries: the window's token, or none in a browser. */
export function windowHeaders(): Record<string, string> {
	const token = programWindow()?.token ?? "";
	return token === "" ? {} : { [WINDOW_HEADER]: token };
}

/** The one address a desktop window shows. */
export const windowPath = (shown: DesktopWindow): string => `/t/${shown.app}`;

/** Whether `pathname` is the window's app, which is all the window shows. */
export function staysInWindow(shown: DesktopWindow, pathname: string): boolean {
	const own = windowPath(shown);
	return pathname === own || pathname === `${own}/`;
}
