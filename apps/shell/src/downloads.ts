import type { DownloadSystem } from "@openware/platform/manifest";
import type { ShellDownload, ShellTool } from "./releases.ts";

export const SYSTEM_NAMES: Record<DownloadSystem, string> = { windows: "Windows", linux: "Linux" };
const ARCH_NAMES: Record<string, string> = { x86_64: "64-bit" };

/** A desktop app is downloaded and run on the computer; every other app opens in the browser. */
export const isDesktop = (tool: ShellTool): boolean => !tool.browser;

/** A browser app that can also be installed: its downloads work without a connection. */
export const hasDesktopVersion = (tool: ShellTool): boolean =>
	tool.browser && tool.downloads.length > 0;

/** Where an app's name leads: a browser app opens, a desktop app shows its downloads. */
export const appHref = (tool: ShellTool): string =>
	isDesktop(tool) ? `/apps/${tool.id}` : `/t/${tool.id}`;

export const archName = (arch: string): string => ARCH_NAMES[arch] ?? arch;

/** The visitor's system when a desktop app can be built for it, from what the browser reports. */
export function detectSystem(platform: string, userAgent: string): DownloadSystem | undefined {
	const text = `${platform} ${userAgent}`.toLowerCase();
	if (text.includes("android")) return undefined;
	if (text.includes("win")) return "windows";
	if (text.includes("linux") || text.includes("x11")) return "linux";
	return undefined;
}

/** Whether the visitor holds a phone or a tablet. An iPad calls itself a Mac, which has no touch. */
export function isHandheld(platform: string, userAgent: string, touchPoints: number): boolean {
	if (/android|iphone|ipad|ipod|mobile/i.test(`${platform} ${userAgent}`)) return true;
	return platform === "MacIntel" && touchPoints > 1;
}

export const onHandheld = (): boolean =>
	isHandheld(navigator.platform, navigator.userAgent, navigator.maxTouchPoints);

export function visitorSystem(): DownloadSystem | undefined {
	const hinted = (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform;
	return detectSystem(hinted ?? navigator.platform, navigator.userAgent);
}

/** The download for the visitor's system, if the app has one. */
export const downloadFor = (
	tool: ShellTool,
	system: DownloadSystem | undefined,
): ShellDownload | undefined => tool.downloads.find((download) => download.os === system);

/** The systems an app can be downloaded for, in words: "Windows and Linux". */
export function systemList(tool: ShellTool): string {
	const names = tool.downloads.map((download) => SYSTEM_NAMES[download.os]);
	return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
