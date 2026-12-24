import { createRoot, createSignal } from "solid-js";

/** Whether the assistant shows beside the app on screen. */
export const assistantPanel = createRoot(() => {
	const [open, setOpen] = createSignal(false);
	return { open, setOpen, toggle: () => setOpen(!open()) };
});
