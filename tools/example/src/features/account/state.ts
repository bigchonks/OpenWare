import type { CloudFile, Openware, User } from "@openware/tool-sdk";
import { createSignal, onCleanup } from "solid-js";
import { attempt } from "../../shared/attempt.ts";

const RENDER_FEATURE = "example.render";

export function createAccountState(openware: Openware) {
	const [user, setUser] = createSignal<User | null>(null);
	const [renderAllowed, setRenderAllowed] = createSignal(false);
	const [files, setFiles] = createSignal<CloudFile[]>([]);
	const [opened, setOpened] = createSignal<string | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [themeMode, setThemeMode] = createSignal(openware.ui.theme().mode);
	onCleanup(openware.ui.onThemeChange((theme) => setThemeMode(theme.mode)));

	async function refreshFiles(): Promise<void> {
		setFiles(await openware.cloud.list({ accept: [".txt"] }));
	}

	/** Who is signed in now: Openware offers sign-in when a cloud button is pressed. */
	async function refreshUser(): Promise<void> {
		setUser(await openware.user.current());
	}

	return {
		user,
		renderAllowed,
		files,
		opened,
		error,
		themeMode,
		load: () =>
			attempt(async () => {
				await refreshUser();
				setRenderAllowed(await openware.entitlements.check(RENDER_FEATURE));
				if (user() !== null) await refreshFiles();
			}, setError),
		saveNote: () =>
			attempt(async () => {
				const stamp = new Date().toISOString();
				await openware.cloud.save({
					name: `note-${stamp.slice(0, 10)}.txt`,
					type: "text/plain",
					data: new TextEncoder().encode(`Saved from the example tool at ${stamp}\n`),
				});
				await refreshUser();
				await refreshFiles();
				await openware.ui.toast("Saved to cloud", "success");
			}, setError),
		openNote: () =>
			attempt(async () => {
				const file = await openware.cloud.open();
				await refreshUser();
				setOpened(
					file === null ? null : `${file.name}: ${new TextDecoder().decode(file.data).trim()}`,
				);
			}, setError),
		render: () =>
			attempt(async () => {
				const jobId = await openware.render.submit("example.echo", new Uint8Array([1, 2, 3]));
				await openware.ui.toast(`Render job ${jobId} queued`, "info");
			}, setError),
	};
}
