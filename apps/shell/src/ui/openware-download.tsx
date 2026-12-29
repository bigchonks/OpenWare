import { Show } from "solid-js";
import {
	archName,
	downloadFor,
	onHandheld,
	SYSTEM_NAMES,
	systemList,
	visitorSystem,
} from "../downloads.ts";
import { formatBytes } from "../format.ts";
import { OPENWARE_APP_ID, type ShellTool } from "../releases.ts";
import { ArrowRightIcon, DeviceIcon, DownloadIcon } from "./icons.tsx";
import { Link } from "./link.tsx";

/** The page that presents the Openware app and its downloads. */
export const OPENWARE_PAGE = `/apps/${OPENWARE_APP_ID}`;

/** "Version 0.4.20, 64-bit, 6.7 MB": the facts of the download for the visitor's system. */
export function downloadFacts(openware: ShellTool): string | undefined {
	const own = downloadFor(openware, visitorSystem());
	if (own === undefined) return undefined;
	const version = openware.version === null ? "" : `Version ${openware.version}, `;
	return `${version}${archName(own.arch)}, ${formatBytes(own.size)}`;
}

/** The Openware app's download for the visitor's system, or the page with every download. */
export function DownloadButton(props: { openware: ShellTool; class: string }) {
	const own = () => downloadFor(props.openware, visitorSystem());
	return (
		<Show
			when={own()}
			fallback={
				<Link href={OPENWARE_PAGE} class={props.class}>
					<DownloadIcon />
					Get the desktop app
				</Link>
			}
		>
			{(download) => (
				<a href={download().url} class={props.class} download="">
					<DownloadIcon />
					Download for {SYSTEM_NAMES[download().os]}
				</a>
			)}
		</Show>
	);
}

/** A line on a desktop app's page: the Openware app installs it and keeps it up to date. */
export function OpenwareHint() {
	return (
		<p class="muted openware-hint">
			The <Link href={OPENWARE_PAGE}>Openware app</Link> installs desktop apps and keeps them up to
			date.
		</p>
	);
}

/**
 * One line above the apps on Home and at the top of the Apps page: the Openware app and its
 * download for the visitor's system. A phone or tablet cannot run it and shows nothing.
 */
export function DesktopStrip(props: { openware: ShellTool }) {
	const own = () => downloadFor(props.openware, visitorSystem());
	return (
		<Show when={!onHandheld()}>
			<aside class="desktop-strip" aria-label="Openware for desktop">
				<DeviceIcon size={22} />
				<p class="desktop-strip__text">
					<strong>Openware for desktop</strong>
					<span>Installs every app and keeps them up to date.</span>
				</p>
				<div class="desktop-strip__actions">
					<Show
						when={own()}
						fallback={
							<span class="desktop-strip__availability">
								Available for {systemList(props.openware)}
							</span>
						}
					>
						<DownloadButton
							openware={props.openware}
							class="button button--primary button--small desktop-strip__download"
						/>
					</Show>
					<Link href={OPENWARE_PAGE} class="arrow-link desktop-strip__all">
						All downloads
						<ArrowRightIcon />
					</Link>
				</div>
			</aside>
		</Show>
	);
}
