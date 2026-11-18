import { z } from "zod";

/**
 * Zod 4 probes `Function("")` to decide whether it may compile fast parsers.
 * Under the site's Content Security Policy (no `unsafe-eval`) the probe is
 * blocked, which logs a CSP issue on every page even though Zod falls back.
 * Turning the compiler off up front skips the probe. The schemas here parse a
 * few small objects, so nothing measurable is lost.
 */
z.config({ jitless: true });
