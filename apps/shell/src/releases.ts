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

/** The environment's current release, read at runtime and reread when the shell regains focus. */
export const releases = createRoot(() => {
	const [manifest, setManifest] = createSignal<ShellManifest | null>(null);
	const [status, setStatus] = createSignal<"loading" | "ready" | "error">("loading");
	let loadedAt = 0;
	let pending: Promise<void> | undefined;

	async function fetchManifest(): Promise<void> {
		try {
			// The first read takes the copy index.html preloads; later reads skip every cache.
			const response = await fetch(MANIFEST_PATH, loadedAt === 0 ? {} : { cache: "no-store" });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			setManifest((await response.json()) as ShellManifest);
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

export function watchReleases(): void {
	void releases.load();
	window.addEventListener("focus", () => releases.refreshIfStale());
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") releases.refreshIfStale();
	});
}
