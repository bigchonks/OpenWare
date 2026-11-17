import type {
	DownloadSystem,
	ShellManifest,
	ToolRelease,
	VersionChanges,
} from "@suite/platform/manifest";
import type { Capability } from "@suite/tool-sdk";
import { createMemo, createRoot, createSignal } from "solid-js";

const MANIFEST_PATH = "/releases/current.json";
const STALE_AFTER_MS = 10_000;
/** How often a visible tab rereads the release when nothing else prompts it to. */
export const POLL_MS = 60_000;

/** A desktop app's file for one system, at its address on the tool's origin. */
export interface ShellDownload {
	os: DownloadSystem;
	arch: string;
	url: string;
	size: number;
	sha256: string;
}

/** A tool as the shell hosts it: its manifest entry and the build to load. */
export interface ShellTool {
	id: string;
	name: string;
	description: string;
	project: string;
	capabilities: Capability[];
	telemetryEvents: string[];
	build: string;
	commit: string;
	frameSrc: string;
	/** A desktop app's downloads; empty for an app that runs in the browser. */
	downloads: ShellDownload[];
	version: string | null;
	/** The latest versions with listed changes, newest first; empty when the release lists none. */
	changes: VersionChanges[];
}

function toShellTool(entry: ToolRelease, toolsOrigin: string): ShellTool {
	const base = `${toolsOrigin.replace("{tool}", entry.id)}/${entry.build}/`;
	return {
		id: entry.id,
		name: entry.name,
		description: entry.description,
		project: entry.project,
		capabilities: entry.capabilities,
		telemetryEvents: entry.telemetry_events,
		build: entry.build,
		commit: entry.commit,
		frameSrc: base,
		downloads: (entry.downloads ?? []).map((download) => ({
			os: download.os,
			arch: download.arch,
			url: `${base}${download.file}`,
			size: download.size,
			sha256: download.sha256,
		})),
		version: entry.version ?? null,
		changes: entry.changes ?? [],
	};
}

/**
 * The environment's current release, read at runtime and reread when the shell regains focus. A
 * reread that finds the same release keeps every tool object, so the lists drawn from them keep
 * their rows, and with them keyboard focus and open sections.
 */
export const releases = createRoot(() => {
	const [manifest, setManifest] = createSignal<ShellManifest | null>(null);
	const [status, setStatus] = createSignal<"loading" | "ready" | "error">("loading");
	let loadedAt = 0;
	let loadedText: string | undefined;
	let pending: Promise<void> | undefined;

	async function fetchManifest(): Promise<void> {
		try {
			// The first read takes the copy index.html preloads; later reads skip every cache.
			const response = await fetch(MANIFEST_PATH, loadedAt === 0 ? {} : { cache: "no-store" });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const text = await response.text();
			if (text !== loadedText) {
				setManifest(JSON.parse(text) as ShellManifest);
				loadedText = text;
			}
			setStatus("ready");
		} catch {
			if (manifest() === null) setStatus("error");
		} finally {
			loadedAt = Date.now();
			pending = undefined;
		}
	}

	const tools = createMemo(() => {
		const current = manifest();
		return (current?.release?.tools ?? []).map((entry) =>
			toShellTool(entry, current?.tools_origin ?? ""),
		);
	});

	return {
		status,
		tools,
		environment: () => manifest()?.environment ?? null,
		release: () => manifest()?.release ?? null,
		find: (id: string) => tools().find((tool) => tool.id === id),
		load(): Promise<void> {
			pending ??= fetchManifest();
			return pending;
		},
		refreshIfStale(): void {
			if (Date.now() - loadedAt > STALE_AFTER_MS) void this.load();
		},
	};
});

/**
 * Loads the release and keeps it current. Working inside an app's frame gives the shell no focus
 * or navigation to react to, so a visible tab also rereads on a timer: a tool that is turned off
 * then leaves the tabs that have it open, and a new version is offered there. Returns a function
 * that stops watching.
 */
export function watchReleases(): () => void {
	const refresh = () => releases.refreshIfStale();
	const refreshIfVisible = () => {
		if (document.visibilityState === "visible") refresh();
	};
	void releases.load();
	window.addEventListener("focus", refresh);
	document.addEventListener("visibilitychange", refreshIfVisible);
	const timer = setInterval(refreshIfVisible, POLL_MS);
	return () => {
		window.removeEventListener("focus", refresh);
		document.removeEventListener("visibilitychange", refreshIfVisible);
		clearInterval(timer);
	};
}
