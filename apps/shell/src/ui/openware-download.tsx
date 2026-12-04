import { Show } from "solid-js";
import { archName, downloadFor, SYSTEM_NAMES, systemList, visitorSystem } from "../downloads.ts";
import { formatBytes } from "../format.ts";
import { OPENWARE_APP_ID, type ShellTool } from "../releases.ts";
import { ArrowRightIcon, DownloadIcon } from "./icons.tsx";
import { Link } from "./link.tsx";

/** The page that presents the Openware app and its downloads. */
export const OPENWARE_PAGE = `/apps/${OPENWARE_APP_ID}`;

/** The Openware app's download for the visitor's system, or where it is available, and its page. */
export function OpenwareDownload(props: { openware: ShellTool }) {
	const own = () => downloadFor(props.openware, visitorSystem());
	return (
		<div class="openware-download">
			<Show
				when={own()}
				fallback={
					<p class="openware-download__availability">Available for {systemList(props.openware)}.</p>
				}
			>
				{(download) => (
					<>
						<a href={download().url} class="button button--primary button--large" download="">
							<DownloadIcon />
							Download for {SYSTEM_NAMES[download().os]}
						</a>
						<span class="muted">
							<Show when={props.openware.version}>{(version) => <>Version {version()}, </>}</Show>
							{archName(download().arch)}, {formatBytes(download().size)}
						</span>
					</>
				)}
			</Show>
			<Link href={OPENWARE_PAGE} class="arrow-link">
				All downloads
				<ArrowRightIcon />
			</Link>
		</div>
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
