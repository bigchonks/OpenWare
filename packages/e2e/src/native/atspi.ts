import dbus, { type MessageBus } from "@particle/dbus-next";

/** One accessible object on the AT-SPI bus: the connection that owns it and its object path. */
export interface NodeRef {
	bus: string;
	path: string;
}

export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

// AT-SPI's state numbering, from atspi-constants.h.
const STATES = [
	"invalid", "active", "armed", "busy", "checked", "collapsed", "defunct", "editable", "enabled",
	"expandable", "expanded", "focusable", "focused", "has-tooltip", "horizontal", "iconified", "modal",
	"multi-line", "multiselectable", "opaque", "pressed", "resizable", "selectable", "selected",
	"sensitive", "showing", "single-line", "stale", "transient", "vertical", "visible",
	"manages-descendants", "indeterminate", "required", "truncated", "animated", "invalid-entry",
	"supports-autocompletion", "selectable-text", "is-default", "visited", "checkable", "has-popup",
	"read-only",
] as const; // biome-ignore format: one list

export type State = (typeof STATES)[number];

// AT-SPI's role numbering, from atspi-constants.h. GetRole answers with these numbers; not every
// toolkit implements GetRoleName.
const ROLES = [
	"invalid",
	"accelerator label",
	"alert",
	"animation",
	"arrow",
	"calendar",
	"canvas",
	"check box",
	"check menu item",
	"color chooser",
	"column header",
	"combo box",
	"date editor",
	"desktop icon",
	"desktop frame",
	"dial",
	"dialog",
	"directory pane",
	"drawing area",
	"file chooser",
	"filler",
	"focus traversable",
	"font chooser",
	"frame",
	"glass pane",
	"html container",
	"icon",
	"image",
	"internal frame",
	"label",
	"layered pane",
	"list",
	"list item",
	"menu",
	"menu bar",
	"menu item",
	"option pane",
	"page tab",
	"page tab list",
	"panel",
	"password text",
	"popup menu",
	"progress bar",
	"push button",
	"radio button",
	"radio menu item",
	"root pane",
	"row header",
	"scroll bar",
	"scroll pane",
	"separator",
	"slider",
	"spin button",
	"split pane",
	"status bar",
	"table",
	"table cell",
	"table column header",
	"table row header",
	"tearoff menu item",
	"terminal",
	"text",
	"toggle button",
	"tool bar",
	"tool tip",
	"tree",
	"tree table",
	"unknown",
	"viewport",
	"window",
	"extended",
	"header",
	"footer",
	"paragraph",
	"ruler",
	"application",
	"autocomplete",
	"editbar",
	"embedded",
	"entry",
	"chart",
	"caption",
	"document frame",
	"heading",
	"page",
	"section",
	"redundant object",
	"form",
	"link",
	"input method window",
	"table row",
	"tree item",
	"document spreadsheet",
	"document presentation",
	"document text",
	"document web",
	"document email",
	"comment",
	"list box",
	"grouping",
	"image map",
	"notification",
	"info bar",
	"level bar",
	"title bar",
	"block quote",
	"audio",
	"video",
	"definition",
	"article",
	"landmark",
	"log",
	"marquee",
	"math",
	"rating",
	"timer",
	"static",
	"math fraction",
	"math root",
	"subscript",
	"superscript",
	"description list",
	"description term",
	"description value",
	"footnote",
	"content deletion",
	"content insertion",
	"mark",
	"suggestion",
	"push button menu",
] as const;

const ACCESSIBLE = "org.a11y.atspi.Accessible";
export const ROOT: NodeRef = {
	bus: "org.a11y.atspi.Registry",
	path: "/org/a11y/atspi/accessible/root",
};

/** A client for the accessibility bus that the session's AT-SPI bus launcher runs. */
export class Atspi {
	private readonly bus: MessageBus;
	/** Roles by object, as an object keeps its role for its whole life. */
	private readonly roles = new Map<string, string>();

	private constructor(bus: MessageBus) {
		this.bus = bus;
	}

	/** Connects to the accessibility bus whose address the session bus's org.a11y.Bus gives. */
	static async connect(): Promise<Atspi> {
		const session = dbus.sessionBus();
		try {
			const reply = await session.call(
				new dbus.Message({
					destination: "org.a11y.Bus",
					path: "/org/a11y/bus",
					interface: "org.a11y.Bus",
					member: "GetAddress",
				}),
			);
			const address = reply?.body[0];
			if (typeof address !== "string") throw new Error("the session has no accessibility bus");
			return new Atspi(dbus.sessionBus({ busAddress: address }));
		} finally {
			session.disconnect();
		}
	}

	disconnect(): void {
		// A bus closed while it is still connecting reports a failed handshake, which no call waits for.
		this.bus.on("error", () => undefined);
		this.bus.disconnect();
	}

	async call(
		ref: NodeRef,
		iface: string,
		member: string,
		call: { signature?: string; body?: unknown[] } = {},
	): Promise<unknown[]> {
		const reply = await this.bus.call(
			new dbus.Message({
				destination: ref.bus,
				path: ref.path,
				interface: iface,
				member,
				...(call.signature === undefined
					? {}
					: { signature: call.signature, body: call.body ?? [] }),
			}),
		);
		return reply?.body ?? [];
	}

	async property(ref: NodeRef, iface: string, name: string): Promise<unknown> {
		const [variant] = await this.call(ref, "org.freedesktop.DBus.Properties", "Get", {
			signature: "ss",
			body: [iface, name],
		});
		return (variant as { value: unknown } | undefined)?.value;
	}

	async children(ref: NodeRef): Promise<NodeRef[]> {
		const [children] = await this.call(ref, ACCESSIBLE, "GetChildren");
		return ((children ?? []) as [string, string][]).map(([bus, path]) => ({ bus, path }));
	}

	/** The AT-SPI role name, such as push button. */
	async role(ref: NodeRef): Promise<string> {
		const key = `${ref.bus}${ref.path}`;
		const known = this.roles.get(key);
		if (known !== undefined) return known;
		const [number] = await this.call(ref, ACCESSIBLE, "GetRole");
		const role = ROLES[Number(number)] ?? "unknown";
		this.roles.set(key, role);
		return role;
	}

	async name(ref: NodeRef): Promise<string> {
		return String((await this.property(ref, ACCESSIBLE, "Name")) ?? "");
	}

	async description(ref: NodeRef): Promise<string> {
		return String((await this.property(ref, ACCESSIBLE, "Description")) ?? "");
	}

	async states(ref: NodeRef): Promise<Set<State>> {
		const [words] = (await this.call(ref, ACCESSIBLE, "GetState")) as [number[]];
		const states = new Set<State>();
		STATES.forEach((state, bit) => {
			if (((words?.[bit >> 5] ?? 0) >>> (bit & 31)) & 1) states.add(state);
		});
		return states;
	}

	async interfaces(ref: NodeRef): Promise<string[]> {
		return ((await this.call(ref, ACCESSIBLE, "GetInterfaces"))[0] ?? []) as string[];
	}

	/** The object's box on the screen, in pixels. */
	async extents(ref: NodeRef): Promise<Box> {
		const [box] = (await this.call(ref, "org.a11y.atspi.Component", "GetExtents", {
			signature: "u",
			body: [0],
		})) as [[number, number, number, number]];
		const [x, y, width, height] = box;
		return { x, y, width, height };
	}

	async text(ref: NodeRef): Promise<string> {
		return String(
			(
				await this.call(ref, "org.a11y.atspi.Text", "GetText", { signature: "ii", body: [0, -1] })
			)[0] ?? "",
		);
	}

	async setText(ref: NodeRef, value: string): Promise<void> {
		await this.call(ref, "org.a11y.atspi.EditableText", "SetTextContents", {
			signature: "s",
			body: [value],
		});
	}

	async value(ref: NodeRef): Promise<number> {
		return Number(await this.property(ref, "org.a11y.atspi.Value", "CurrentValue"));
	}

	/** Runs the object's action named `name`, such as click, or its first action. */
	async doAction(ref: NodeRef, name?: string): Promise<void> {
		const [actions] = (await this.call(ref, "org.a11y.atspi.Action", "GetActions")) as [
			[string, string, string][],
		];
		const index = name === undefined ? 0 : (actions ?? []).findIndex(([action]) => action === name);
		if (index < 0) throw new Error(`no action named ${name}`);
		await this.call(ref, "org.a11y.atspi.Action", "DoAction", { signature: "i", body: [index] });
	}
}
