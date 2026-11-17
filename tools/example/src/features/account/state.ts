import type { CloudFile, Suite, User } from "@suite/tool-sdk";
import { createSignal, onCleanup } from "solid-js";
import { attempt } from "../../shared/attempt.ts";

const RENDER_FEATURE = "example.render";

export function createAccountState(suite: Suite) {
	const [user, setUser] = createSignal<User | null>(null);
	const [loaded, setLoaded] = createSignal(false);
	const [renderAllowed, setRenderAllowed] = createSignal(false);
	const [files, setFiles] = createSignal<CloudFile[]>([]);
	const [opened, setOpened] = createSignal<string | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [themeMode, setThemeMode] = createSignal(suite.ui.theme().mode);
	onCleanup(suite.ui.onThemeChange((theme) => setThemeMode(theme.mode)));

	async function refreshFiles(): Promise<void> {
		setFiles(await suite.cloud.list({ accept: [".txt"] }));
	}

	return {
		user,
		renderAllowed,
		files,
		opened,
		error,
		themeMode,
		signedOut: () => loaded() && user() === null,
		load: () =>
			attempt(async () => {
				setUser(await suite.user.current());
				// Whether someone is signed in is known from here, whatever fails next.
				setLoaded(true);
				setRenderAllowed(await suite.entitlements.check(RENDER_FEATURE));
				if (user() !== null) await refreshFiles();
			}, setError),
		saveNote: () =>
			attempt(async () => {
				const stamp = new Date().toISOString();
				await suite.cloud.save({
					name: `note-${stamp.slice(0, 10)}.txt`,
					type: "text/plain",
					data: new TextEncoder().encode(`Saved from the example tool at ${stamp}\n`),
				});
				await refreshFiles();
				await suite.ui.toast("Saved to cloud", "success");
			}, setError),
		openNote: () =>
			attempt(async () => {
				const file = await suite.cloud.open();
				setOpened(
					file === null ? null : `${file.name}: ${new TextDecoder().decode(file.data).trim()}`,
				);
			}, setError),
		render: () =>
			attempt(async () => {
				const jobId = await suite.render.submit("example.echo", new Uint8Array([1, 2, 3]));
				await suite.ui.toast(`Render job ${jobId} queued`, "info");
			}, setError),
	};
}
