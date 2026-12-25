import { Image, Link, MessageSquarePlus, Table } from "lucide-solid";
import type { MenuAction } from "../model/menu-action.ts";
import { IconButton } from "../shared/ui/icon-button.tsx";
import { MenuButton } from "../shared/ui/menu-button.tsx";
import { t } from "../text.ts";
import "./insert-toolbar.css";

/** The Insert toolbar: a table from the grid under its button, pictures, a link and a comment. */
export function InsertToolbar(props: {
	table: MenuAction;
	picture: MenuAction;
	link: MenuAction;
	comment: MenuAction;
}) {
	return (
		<div role="toolbar" aria-label={t("menu.insert")} class="insert-toolbar">
			<MenuButton
				label={t("tables.insert")}
				icon={Table}
				actions={props.table.submenu ?? []}
				disabled={props.table.disabled}
			/>
			<IconButton name={t("pictures.insert")} action={props.picture} icon={Image} />
			<IconButton
				name={t("links.insert")}
				action={{ ...props.link, label: t("links.insert") }}
				icon={Link}
			/>
			<IconButton name={t("comments.new")} action={props.comment} icon={MessageSquarePlus} />
		</div>
	);
}
