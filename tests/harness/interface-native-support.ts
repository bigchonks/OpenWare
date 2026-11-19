import { input, type NativeApp, type NativeLocator, type Role } from "@suite/e2e/native";
import { soon } from "./interface-support.ts";

// How the owner's interface check finds and uses a native tool's control. The check of a tool
// (interface-native.spec.ts) and the check of the suite's own controls (native-controls.spec.ts) both
// use it, so a tool built from those controls is used exactly as the controls were proven.

export interface Target {
	role: string;
	name: string;
	menu: string[];
	dialog?: string | null;
}

/** Opens the menus on the way to a control and returns it. */
export async function reach(app: NativeApp, target: Target): Promise<NativeLocator> {
	const [first, ...submenus] = target.menu;
	if (first !== undefined) {
		await app.getByRole("button", { name: first }).click();
		for (const name of submenus) await app.getByRole("menuitem", { name }).click();
	}
	const scope = target.dialog ? app.getByRole("dialog", { name: target.dialog }) : app;
	return scope.getByRole(target.role as Role, { name: target.name });
}

/**
 * Uses a control as a person would: types into a text box, steps a slider with the Right arrow and
 * a number field with the Up arrow, picks from a list. A number field that Up does not change gets
 * the Right arrow as well, which tools built before this check used Up answer to.
 */
export async function activate(
	control: NativeLocator,
	role: string,
	ran: () => Promise<boolean>,
): Promise<void> {
	if (role === "textbox") {
		await control.fill("Interface check");
	} else if (role === "slider") {
		await control.press("Right");
	} else if (role === "spinbutton") {
		await control.press("Up");
		if (!(await soon(ran))) await control.press("Right");
	} else if (role === "combobox") {
		await control.click();
		await input.press("Down");
		await input.press("Return");
	} else {
		await control.click();
	}
}
