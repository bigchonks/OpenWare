import type { JSX } from "solid-js";

/** Icons are decorative; the control or text next to them carries the name. */
export interface IconProps {
	/** Rendered size in pixels; the drawing grid is always 20. */
	size?: number;
	class?: string;
}

function icon(shape: () => JSX.Element) {
	return (props: IconProps) => (
		<svg
			class={props.class === undefined ? "icon" : `icon ${props.class}`}
			width={props.size ?? 20}
			height={props.size ?? 20}
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			{shape()}
		</svg>
	);
}

export const AppsIcon = icon(() => (
	<>
		<rect x="3" y="3" width="5.5" height="5.5" rx="1.5" />
		<rect x="11.5" y="3" width="5.5" height="5.5" rx="1.5" />
		<rect x="3" y="11.5" width="5.5" height="5.5" rx="1.5" />
		<rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.5" />
	</>
));

export const FileIcon = icon(() => (
	<>
		<path d="M11.25 2.75H5.5a1 1 0 0 0-1 1v12.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V7z" />
		<path d="M11.25 2.75V7h4.25" />
	</>
));

export const FolderIcon = icon(() => (
	<path d="M2.75 5.25a1 1 0 0 1 1-1h3.9l1.85 2h6.75a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1H3.75a1 1 0 0 1-1-1z" />
));

export const UploadIcon = icon(() => (
	<path d="M10 12.75v-9.5M6.25 7 10 3.25 13.75 7M3.75 12.75v3a1 1 0 0 0 1 1h10.5a1 1 0 0 0 1-1v-3" />
));

export const EditIcon = icon(() => (
	<path d="m4 16 .75-3.25 8.5-8.5a1.4 1.4 0 0 1 2 0l.5.5a1.4 1.4 0 0 1 0 2l-8.5 8.5zM11.75 5.75l2.5 2.5" />
));

export const CloudIcon = icon(() => (
	<path d="M5.75 15.75h8.5a3.5 3.5 0 0 0 .55-6.96 4.75 4.75 0 0 0-9.17-.79A3.9 3.9 0 0 0 5.75 15.75z" />
));

export const UserIcon = icon(() => (
	<>
		<circle cx="10" cy="6.75" r="3.25" />
		<path d="M3.75 16.75c.75-3 3.2-4.75 6.25-4.75s5.5 1.75 6.25 4.75" />
	</>
));

export const SearchIcon = icon(() => (
	<>
		<circle cx="8.75" cy="8.75" r="5.25" />
		<path d="m12.75 12.75 3.75 3.75" />
	</>
));

export const ArrowRightIcon = icon(() => <path d="M3.75 10h12.5M11.5 5.25 16.25 10l-4.75 4.75" />);

export const CheckIcon = icon(() => <path d="m4.25 10.5 3.75 3.75 7.75-8.5" />);

export const AlertIcon = icon(() => (
	<>
		<path d="M8.7 3.5a1.5 1.5 0 0 1 2.6 0l6.1 10.75a1.5 1.5 0 0 1-1.3 2.25H3.9a1.5 1.5 0 0 1-1.3-2.25z" />
		<path d="M10 8v3.25M10 13.9v.1" />
	</>
));

export const InfoIcon = icon(() => (
	<>
		<circle cx="10" cy="10" r="7.25" />
		<path d="M10 9.25v4.5M10 6.4v.1" />
	</>
));

export const CloseIcon = icon(() => <path d="m5.25 5.25 9.5 9.5M14.75 5.25l-9.5 9.5" />);

export const ShieldIcon = icon(() => (
	<>
		<path d="M10 2.75 16 5v4.75c0 3.6-2.5 6.4-6 7.5-3.5-1.1-6-3.9-6-7.5V5z" />
		<path d="m7.25 10 2 2 3.5-3.75" />
	</>
));

export const BoltIcon = icon(() => <path d="M11 2.75 4.75 11h5l-1 6.25L15.25 9h-5z" />);

export const ShareIcon = icon(() => (
	<>
		<circle cx="14.5" cy="5" r="2.25" />
		<circle cx="5.5" cy="10" r="2.25" />
		<circle cx="14.5" cy="15" r="2.25" />
		<path d="m7.5 8.9 5-2.8M7.5 11.1l5 2.8" />
	</>
));

export const CopyIcon = icon(() => (
	<>
		<rect x="7" y="7" width="9.75" height="9.75" rx="1.5" />
		<path d="M13 7V4.75a1.5 1.5 0 0 0-1.5-1.5H4.75a1.5 1.5 0 0 0-1.5 1.5v6.75a1.5 1.5 0 0 0 1.5 1.5H7" />
	</>
));

export const DownloadIcon = icon(() => (
	<path d="M10 3.75v8.75M6.25 8.75 10 12.5l3.75-3.75M3.75 12.75v2.5a1 1 0 0 0 1 1h10.5a1 1 0 0 0 1-1v-2.5" />
));

export const TrashIcon = icon(() => (
	<path d="M3.75 5.5h12.5M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.25 5.5l.7 10.1a1 1 0 0 0 1 .9h6.1a1 1 0 0 0 1-.9l.7-10.1M8.5 8.75v4.5M11.5 8.75v4.5" />
));

export const RefreshIcon = icon(() => (
	<path d="M16.25 10a6.25 6.25 0 1 1-1.83-4.42M16.25 3.5v3.75H12.5" />
));

export const ChevronDownIcon = icon(() => <path d="m5.5 7.75 4.5 4.5 4.5-4.5" />);

export const ChevronRightIcon = icon(() => <path d="m7.75 5.5 4.5 4.5-4.5 4.5" />);

export const PlusIcon = icon(() => <path d="M10 4.25v11.5M4.25 10h11.5" />);

export const SidebarIcon = icon(() => (
	<>
		<rect x="3" y="3.75" width="14" height="12.5" rx="2" />
		<path d="M8 3.75v12.5M5.25 7h0.5M5.25 9.5h0.5" />
	</>
));

export const DeviceIcon = icon(() => (
	<>
		<rect x="3.75" y="4.25" width="12.5" height="8.75" rx="1" />
		<path d="M2.25 16h15.5" />
	</>
));

export const PaletteIcon = icon(() => (
	<>
		<path d="M10 2.75a7.25 7.25 0 0 0 0 14.5c1.1 0 1.75-.75 1.75-1.6 0-1.25-.9-1.4-.9-2.4 0-.8.65-1.5 1.6-1.5h1.8a3 3 0 0 0 3-3c0-3.4-3.25-6-7.25-6z" />
		<path d="M6.5 10.5v.1M7.75 6.9V7M11.5 5.75v.1" />
	</>
));

export const MicrophoneIcon = icon(() => (
	<>
		<rect x="7.25" y="2.75" width="5.5" height="9" rx="2.75" />
		<path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.25" />
	</>
));

/** An outlet's plug: something of the person's own that connects here. */
export const ConnectIcon = icon(() => (
	<>
		<path d="M7.25 2.75v3.5M12.75 2.75v3.5M5 6.25h10v3a5 5 0 0 1-10 0z" />
		<path d="M10 14.25v3" />
	</>
));

export const PrinterIcon = icon(() => (
	<>
		<path d="M6 7V3.25h8V7M6 14H4.25a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h11.5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H14" />
		<path d="M6 11.5h8v5.25H6z" />
	</>
));

export const HomeIcon = icon(() => (
	<path d="M3.25 9.25 10 3.25l6.75 6M5 8v7.75a1 1 0 0 0 1 1h2.25V12.5h3.5v4.25H14a1 1 0 0 0 1-1V8" />
));

export const SettingsIcon = icon(() => (
	<>
		<path d="M3.25 6h6.5M13.75 6h3M3.25 14h3M10.25 14h6.5" />
		<circle cx="11.75" cy="6" r="2" />
		<circle cx="8.25" cy="14" r="2" />
	</>
));

export const MoreIcon = icon(() => <path d="M5 10h.01M10 10h.01M15 10h.01" stroke-width="2.25" />);

export const LanguageIcon = icon(() => (
	<>
		<circle cx="10" cy="10" r="6.75" />
		<path d="M3.25 10h13.5M10 3.25c2.2 2 2.2 11.5 0 13.5M10 3.25c-2.2 2-2.2 11.5 0 13.5" />
	</>
));

export const BrowserIcon = icon(() => (
	<>
		<rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.5" />
		<path d="M2.75 7.25h14.5M5.5 5.5h.1M7.5 5.5h.1" />
	</>
));

export const CodeIcon = icon(() => (
	<path d="M7 5.75 2.75 10 7 14.25M13 5.75 17.25 10 13 14.25M11.25 3.75l-2.5 12.5" />
));

export const HandoffIcon = icon(() => (
	<path d="M3.75 7h11.5M12 3.75 15.25 7 12 10.25M16.25 13H4.75M8 9.75 4.75 13 8 16.25" />
));

export const SignOutIcon = icon(() => (
	<>
		<path d="M8 3.25H5a1.25 1.25 0 0 0-1.25 1.25v11A1.25 1.25 0 0 0 5 16.75h3" />
		<path d="M13 6.5 16.5 10 13 13.5M16.25 10H8" />
	</>
));

export const MailIcon = icon(() => (
	<>
		<rect x="2.75" y="4.25" width="14.5" height="11.5" rx="1.5" />
		<path d="m3.25 5.5 6.75 5.25 6.75-5.25" />
	</>
));

export const LockIcon = icon(() => (
	<>
		<rect x="4.25" y="8.75" width="11.5" height="8.5" rx="1.5" />
		<path d="M6.75 8.75V6.5a3.25 3.25 0 0 1 6.5 0v2.25" />
	</>
));

/** Marks a link that leaves for the browser. */
export const ExternalIcon = icon(() => (
	<>
		<path d="M8.5 4.5h-3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3" />
		<path d="M11.5 4.5h4v4" />
		<path d="m15.5 4.5-6 6" />
	</>
));

export const SendIcon = icon(() => <path d="M10 16.25V4M5 9l5-5 5 5" />);

export const StopIcon = icon(() => <rect x="5.5" y="5.5" width="9" height="9" rx="1.5" />);

export const AttachIcon = icon(() => (
	<path d="m15.75 9.25-5.9 5.9a3.6 3.6 0 0 1-5.1-5.1l6.4-6.4a2.4 2.4 0 0 1 3.4 3.4l-6.3 6.3a1.2 1.2 0 0 1-1.7-1.7l5.4-5.4" />
));

export const AssistantIcon = icon(() => (
	<>
		<path d="M9 3.25c.55 3.9 2 5.35 5.9 5.9-3.9.55-5.35 2-5.9 5.9-.55-3.9-2-5.35-5.9-5.9 3.9-.55 5.35-2 5.9-5.9z" />
		<path d="M15.5 12.75c.25 1.6.85 2.2 2.25 2.4-1.4.2-2 .8-2.25 2.35-.25-1.55-.85-2.15-2.25-2.35 1.4-.2 2-.8 2.25-2.4z" />
	</>
));
