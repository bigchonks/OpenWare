import { createSignal } from "solid-js";
import type { Command } from "../../model/command.ts";

const [mixerOpen, setMixerOpen] = createSignal(false);
/** View > Mixer, which opens the Mixer beside the tracks. */
export const mixerCommands: Command[] = [{ name: "Mixer", run: () => setMixerOpen(true) }];
export { mixerOpen, setMixerOpen };
