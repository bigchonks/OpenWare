import { createSignal } from "solid-js";

/** Whether Press shows on a phone, whose panes cover the tool and whose menus are sheets. A session without a window is on none. */
const [isPhone, setIsPhone] = createSignal(false);

/** Whether the pages were pressed with a finger last, which hits nothing as thin as a line. */
const [usesFinger, setUsesFinger] = createSignal(false);

/** Whether each tap on an object adds it to the selection or takes it out, as Shift and a click do. */
const [selectsSeveral, setSelectsSeveral] = createSignal(false);

export { isPhone, selectsSeveral, setIsPhone, setSelectsSeveral, setUsesFinger, usesFinger };
