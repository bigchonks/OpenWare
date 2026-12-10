import { createSignal } from "solid-js";
import { type Command, command, runCommand } from "../../model/command.ts";
import { preferences } from "../../model/preferences.ts";
import { changePreferences } from "../../model/session-parts.ts";
import { playbackVolume, setPlaybackVolume } from "../../model/transport.ts";

/** How far Increase and Decrease Playback Volume move the Playback volume, out of 1. */
const VOLUME_STEP = 0.1;

const [volumeOpen, setVolumeOpen] = createSignal(false);
const [fullScreen, setFullScreen] = createSignal(false);

/** Shows the Extra menu with `on` true, hides it with false, and flips it without; kept between sessions. */
const extraMenusCommand = command("view.extra-menus", "Extra Menus", undefined, ({ on }) => {
	if (on !== undefined && typeof on !== "boolean") throw new Error("on takes true or false.");
	changePreferences({ showExtraMenus: on ?? !preferences.showExtraMenus });
});
export const commands: Command[] = [extraMenusCommand];

/** View > Extra Menus, checked while the Extra menu shows. */
export const extraMenusItem: Command = {
	name: "Extra Menus",
	checked: () => preferences.showExtraMenus,
	run: () => runCommand(extraMenusCommand),
};
/** Whether the menu bar shows the Extra menu. */
export const extraMenusShown = () => preferences.showExtraMenus;

/** Moves the Playback volume by `by`, kept from 0 to 1. */
const stepVolume = (by: number) => () =>
	setPlaybackVolume(Math.min(1, Math.max(0, Math.round((playbackVolume() + by) * 10) / 10)));
/** Extra > Mixer. */
export const volumeCommands: Command[] = [
	{ name: "Adjust Playback Volume", run: () => setVolumeOpen(true) },
	{ name: "Increase Playback Volume", run: stepVolume(VOLUME_STEP) },
	{ name: "Decrease Playback Volume", run: stepVolume(-VOLUME_STEP) },
];

/** Shows the tool on the whole screen, or ends that; the browser may refuse, which leaves it as it is. */
function toggleFullScreen(): void {
	const shown = document.fullscreenElement !== null;
	const change = shown ? document.exitFullscreen() : document.documentElement.requestFullscreen();
	change.then(() => setFullScreen(!shown)).catch(() => undefined);
}
/** Extra > Enable Full Screen, checked while the tool fills the screen. */
export const fullScreenItem: Command = {
	name: "Enable Full Screen",
	keys: "F11",
	checked: fullScreen,
	run: toggleFullScreen,
};

export { setVolumeOpen, volumeOpen };
