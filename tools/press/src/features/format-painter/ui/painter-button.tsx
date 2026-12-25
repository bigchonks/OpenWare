import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Paintbrush } from "lucide-solid";
import { createMemo } from "solid-js";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { type PainterState, painterActions } from "../state.ts";

/** Format Painter, which a double-click keeps on for several texts or objects. */
export function PainterButton(props: { session: HeadlessSession; state: PainterState }) {
	const actions = createMemo(() => painterActions(props.session, props.state));
	return (
		<IconButton
			name={t("format-painter.painter")}
			action={actions().once}
			icon={Paintbrush}
			onDoubleClick={() => actions().locked.run?.()}
		/>
	);
}
