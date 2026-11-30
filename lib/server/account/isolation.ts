/**
 * What the account locks need (AC3, AC6). Each statement must see what others committed
 * while it waited for the lock. Under REPEATABLE READ or SERIALIZABLE the snapshot is taken
 * before the lock is granted, so a limit would count too few, and a waiting password change
 * would fail with a database error. A database or role can change the default, so the
 * transactions that rely on a lock say so.
 */
export const READ_COMMITTED = { isolationLevel: "read committed" } as const;
