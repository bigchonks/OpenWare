import postgres from "postgres";

const UNIQUE_VIOLATION = "23505";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isUniqueViolation = (error: unknown) =>
	error instanceof postgres.PostgresError && error.code === UNIQUE_VIOLATION;
