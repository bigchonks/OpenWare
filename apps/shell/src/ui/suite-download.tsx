import { Show } from "solid-js";
import { archName, downloadFor, SYSTEM_NAMES, systemList, visitorSystem } from "../downloads.ts";
import { formatBytes } from "../format.ts";
import { type ShellTool, SUITE_APP_ID } from "../releases.ts";
import { ArrowRightIcon, DownloadIcon } from "./icons.tsx";
import { Link } from "./link.tsx";

const SUITE_PAGE = `/apps/${SUITE_APP_ID}`;

/** The Suite app's download for the visitor's system, or where it is available, and its page. */
export function SuiteDownload(props: { suite: ShellTool }) {
	const own = () => downloadFor(props.suite, visitorSystem());
	return (
		<div class="suite-download">
			<Show
				when={own()}
				fallback={
					<p class="suite-download__availability">Available for {systemList(props.suite)}.</p>
				}
			>
				{(download) => (
					<>
						<a href={download().url} class="button button--primary button--large" download="">
							<DownloadIcon />
							Download for {SYSTEM_NAMES[download().os]}
						</a>
						<span class="muted">
							<Show when={props.suite.version}>{(version) => <>Version {version()}, </>}</Show>
							{archName(download().arch)}, {formatBytes(download().size)}
						</span>
					</>
				)}
			</Show>
			<Link href={SUITE_PAGE} class="arrow-link">
				All downloads
				<ArrowRightIcon />
			</Link>
		</div>
	);
}

/** A line on a desktop app's page: the Suite app installs it and keeps it up to date. */
export function SuiteHint() {
	return (
		<p class="muted suite-hint">
			The <Link href={SUITE_PAGE}>Suite app</Link> installs desktop apps and keeps them up to date.
		</p>
	);
}
