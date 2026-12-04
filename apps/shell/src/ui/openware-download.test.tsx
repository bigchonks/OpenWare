import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vitest";
import type { ShellDownload, ShellTool } from "../releases.ts";
import { OpenwareDownload, OpenwareHint } from "./openware-download.tsx";

const download = (os: ShellDownload["os"]): ShellDownload => ({
	os,
	arch: "x86_64",
	url: `https://openware.tools.example/build/openware-${os}`,
	size: 12_582_912,
	sha256: "f".repeat(64),
});

const openware = (downloads: ShellDownload[], version: string | null = "0.1.3"): ShellTool => ({
	id: "openware",
	name: "Openware",
	description: "",
	project: "openware",
	capabilities: [],
	telemetryEvents: [],
	build: "a".repeat(32),
	commit: "b".repeat(40),
	frameSrc: "",
	browser: downloads.length === 0,
	downloads,
	version,
	changes: [],
	opens: [],
});

describe("the Openware app's download", () => {
	let dispose = () => {};
	afterEach(() => {
		dispose();
		document.body.replaceChildren();
	});

	function mount(shown: ShellTool, platform: string): HTMLElement {
		Object.defineProperty(navigator, "platform", { value: platform, configurable: true });
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <OpenwareDownload openware={shown} />, root);
		return root;
	}

	it("offers the download for the visitor's system, with its version and size", () => {
		const root = mount(openware([download("windows"), download("linux")]), "Win32");
		const button = root.querySelector<HTMLAnchorElement>("a.button--primary");
		expect(button?.textContent).toBe("Download for Windows");
		expect(button?.getAttribute("href")).toBe(
			"https://openware.tools.example/build/openware-windows",
		);
		expect(button?.hasAttribute("download")).toBe(true);
		expect(root.querySelector(".muted")?.textContent).toBe("Version 0.1.3, 64-bit, 12 MB");
		expect(root.querySelector("a.arrow-link")?.getAttribute("href")).toBe("/apps/openware");
	});

	it("says where it is available when the visitor's system has no download", () => {
		const root = mount(openware([download("windows")], null), "MacIntel");
		expect(root.querySelector("a.button--primary")).toBeNull();
		expect(root.querySelector(".openware-download__availability")?.textContent).toBe(
			"Available for Windows.",
		);
		expect(root.querySelector("a.arrow-link")?.textContent).toBe("All downloads");
	});

	it("is named on a desktop app's page with a link to its own", () => {
		const root = document.createElement("div");
		document.body.append(root);
		dispose = render(() => <OpenwareHint />, root);
		expect(root.textContent).toBe(
			"The Openware app installs desktop apps and keeps them up to date.",
		);
		expect(root.querySelector("a")?.getAttribute("href")).toBe("/apps/openware");
	});
});
