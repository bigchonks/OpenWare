import { createSignal } from "solid-js";

/** Whether each tap adds to the selection or removes from it, as a finger has no Ctrl or Shift to hold. */
const [isSelectingSeveral, setSelectingSeveral] = createSignal(false);

export { isSelectingSeveral, setSelectingSeveral };
