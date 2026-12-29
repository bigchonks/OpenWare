import { describe, expect, it } from "vitest";
import {
	appHref,
	archName,
	detectSystem,
	downloadFor,
	hasDesktopVersion,
	isDesktop,
	isHandheld,
	systemList,
} from "./downloads.ts";
import type { ShellDownload, ShellTool } from "./releases.ts";

const download = (os: ShellDownload["os"]): ShellDownload => ({
	os,
	arch: "x86_64",
	url: `https://editor.tools.example/${"a".repeat(32)}/editor-${os}`,
	size: 12_000_000,
	sha256: "f".repeat(64),
});

const tool = (downloads: ShellDownload[]): ShellTool => ({
	id: "editor",
	name: "Editor",
	description: "",
	project: "editor",
	capabilities: [],
	telemetryEvents: [],
	build: "a".repeat(32),
	commit: "b".repeat(40),
	frameSrc: "",
	browser: downloads.length === 0,
	downloads,
	version: null,
	changes: [],
	opens: [],
});

describe("desktop apps", () => {
	it("are the apps with downloads, and their name leads to the details page", () => {
		const desktop = tool([download("windows")]);
		expect(isDesktop(desktop)).toBe(true);
		expect(appHref(desktop)).toBe("/apps/editor");
		expect(isDesktop(tool([]))).toBe(false);
		expect(appHref(tool([]))).toBe("/t/editor");
	});

	it("are not the browser apps that can also be installed, whose name still opens them", () => {
		const both = { ...tool([download("windows")]), browser: true };
		expect(isDesktop(both)).toBe(false);
		expect(hasDesktopVersion(both)).toBe(true);
		expect(appHref(both)).toBe("/t/editor");
		expect(hasDesktopVersion(tool([download("windows")]))).toBe(false);
		expect(hasDesktopVersion(tool([]))).toBe(false);
	});

	it("offer the download for the visitor's system", () => {
		const both = tool([download("windows"), download("linux")]);
		expect(downloadFor(both, "linux")?.os).toBe("linux");
		expect(downloadFor(tool([download("linux")]), "windows")).toBeUndefined();
		expect(downloadFor(both, undefined)).toBeUndefined();
	});

	it("name their systems", () => {
		expect(systemList(tool([download("windows"), download("linux")]))).toBe("Windows and Linux");
		expect(systemList(tool([download("linux")]))).toBe("Linux");
		expect(archName("x86_64")).toBe("64-bit");
		expect(archName("riscv64")).toBe("riscv64");
	});
});

describe("a phone or tablet", () => {
	it.each([
		["Linux armv81", "Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari/537.36", 5, true],
		["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5, true],
		["MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5, true],
		["MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0, false],
		["Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10, false],
		["Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64)", 0, false],
	])("%s, %s with %d touch points: %s", (platform, userAgent, touchPoints, expected) => {
		expect(isHandheld(platform, userAgent, touchPoints)).toBe(expected);
	});
});

describe("the visitor's system", () => {
	it.each([
		["Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "windows"],
		["Windows", "", "windows"],
		["Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64)", "linux"],
		["", "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:140.0)", "linux"],
		["Linux armv81", "Mozilla/5.0 (Linux; Android 15; Pixel 9)", undefined],
		["MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", undefined],
		["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", undefined],
	])("reads %s as %s", (platform, userAgent, expected) => {
		expect(detectSystem(platform, userAgent)).toBe(expected);
	});
});
