import type { CloudFile, Suite, User } from "@suite/tool-sdk";
import { createSignal } from "solid-js";

const CLOUD_FEATURE = "example.cloud";

export function createAccountState(suite: Suite) {
	const [user, setUser] = createSignal<User | null>(null);
	const [cloudAllowed, setCloudAllowed] = createSignal(false);
	const [files, setFiles] = createSignal<CloudFile[]>([]);
	const [opened, setOpened] = createSignal<string | null>(null);
	const [themeMode, setThemeMode] = createSignal(suite.ui.theme().mode);
	suite.ui.onThemeChange((theme) => setThemeMode(theme.mode));

	async function refreshFiles(): Promise<void> {
		setFiles(await suite.cloud.list({ accept: [".txt"] }));
	}

	return {
		user,
		cloudAllowed,
		files,
		opened,
		themeMode,
		async load(): Promise<void> {
			setUser(await suite.user.current());
			setCloudAllowed(await suite.entitlements.check(CLOUD_FEATURE));
			await refreshFiles();
		},
		async saveNote(): Promise<void> {
			const stamp = new Date().toISOString();
			await suite.cloud.save({
				name: `note-${stamp.slice(0, 10)}.txt`,
				type: "text/plain",
				data: new TextEncoder().encode(`Saved from the example tool at ${stamp}\n`),
			});
			await refreshFiles();
			await suite.ui.toast("Saved to cloud", "success");
		},
		async openNote(): Promise<void> {
			const file = await suite.cloud.open();
			setOpened(
				file === null ? null : `${file.name}: ${new TextDecoder().decode(file.data).trim()}`,
			);
		},
		async render(): Promise<void> {
			const jobId = await suite.render.submit("example.echo", new Uint8Array([1, 2, 3]));
			await suite.ui.toast(`Render job ${jobId} queued`, "info");
		},
	};
}
