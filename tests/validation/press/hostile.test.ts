import { hostileTests } from "../../harness/hostile.ts";

// One test per command of the spec: bad arguments get an answer, never a tool that stops working.
hostileTests();
