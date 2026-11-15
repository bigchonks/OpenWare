// Types the shell reads from /releases/current.json. The shell imports types only.
export type {
	DownloadSystem,
	Release,
	ToolDownload,
	ToolRelease,
	VersionChanges,
} from "./release.ts";
export type { FeedDownload, ShellManifest, UpdateFeed } from "./site-handler.ts";
