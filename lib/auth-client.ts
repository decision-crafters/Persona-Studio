"use client";
import { createAuthClient } from "better-auth/react";

/** Browser auth client; talks to app/api/auth/[...all]. Holds no secrets. */
export const authClient = createAuthClient();
