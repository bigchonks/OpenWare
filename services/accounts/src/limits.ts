export const STORAGE_LIMIT = 1024 ** 3;
/** Files of any size count here, so empty files cannot fill an account without end. */
export const FILE_LIMIT = 10_000;
/** Work sessions one account keeps, whatever their size. */
export const WORK_SESSION_LIMIT = 1_000;

type Limit = "storage" | "files" | "work-sessions";

const QUOTA_MESSAGES: Record<Limit, string> = {
	storage: "Cloud storage is full",
	files: "The account holds too many files",
	"work-sessions": "The account holds too many work sessions",
};

/** A save that would pass the account's storage limit, its file limit or its work session limit. */
export class QuotaError extends Error {
	readonly limit: Limit;

	constructor(limit: Limit) {
		super(QUOTA_MESSAGES[limit]);
		this.limit = limit;
	}
}
