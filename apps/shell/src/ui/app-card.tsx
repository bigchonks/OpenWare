import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { appHref, isDesktop } from "../downloads.ts";
import type { ShellTool } from "../releases.ts";
import { AppTile } from "./app-tile.tsx";
import { CloudIcon, DeviceIcon, ShieldIcon } from "./icons.tsx";
import { Link } from "./link.tsx";

/** The one privacy fact worth showing on a card: offline, or cloud storage. */
export function PrivacyBadge(props: { tool: ShellTool }) {
	const usesCloud = () => props.tool.capabilities.some((name) => name.startsWith("cloud."));
	const sendsJobs = () => props.tool.capabilities.includes("render.submit");
	return (
		<Show
			when={usesCloud()}
			fallback={
				<Show when={!sendsJobs()}>
					<span class="badge badge--success">
						<ShieldIcon />
						Works offline
					</span>
				</Show>
			}
		>
			<span class="badge badge--info">
				<CloudIcon />
				Uses cloud storage
			</span>
		</Show>
	);
}

/** Marks an app that is downloaded and run on the computer. */
export function DesktopBadge() {
	return (
		<span class="badge badge--info">
			<DeviceIcon />
			Desktop app
		</span>
	);
}

/** An app in a grid: its tile, a link that opens it, its description and a link to its details. */
export function AppCard(props: { tool: ShellTool; headingLevel?: 2 | 3 }) {
	return (
		<article class="card app-card">
			<div class="app-card__head">
				<AppTile name={props.tool.name} project={props.tool.project} />
				<Dynamic component={`h${props.headingLevel ?? 2}`} class="app-card__name">
					<Link href={appHref(props.tool)}>{props.tool.name}</Link>
				</Dynamic>
			</div>
			<Show
				when={props.tool.description !== ""}
				fallback={
					<p class="app-card__description app-card__description--empty">No description yet.</p>
				}
			>
				<p class="app-card__description">{props.tool.description}</p>
			</Show>
			<div class="app-card__footer">
				<div class="app-card__badges">
					<Show when={isDesktop(props.tool)} fallback={<PrivacyBadge tool={props.tool} />}>
						<DesktopBadge />
					</Show>
				</div>
				<Link href={`/apps/${props.tool.id}`} class="quiet-link app-card__details">
					Details<span class="visually-hidden"> about {props.tool.name}</span>
				</Link>
			</div>
		</article>
	);
}
