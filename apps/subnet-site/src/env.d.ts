/// <reference types="vite/client" />

interface ImportMetaEnv {
	readonly VITE_COORDINATOR_URL?: string;
	readonly VITE_RELEASE_URL?: string;
	readonly VITE_REPOSITORY_URL?: string;
}

declare module "virtual:guide/*" {
	const page: import("./guide-list.ts").GuidePage;
	export default page;
}
