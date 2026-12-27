/** Who's counted for the limits. The only place that decides it: a verified assistant and its user could be told apart here one day. */
import { network } from "../worker/address.ts";

/** The internet address, or of an IPv6 one its first half. It's only ever kept in memory */
export const callerOf = (request: Request): string => network(request.headers.get("CF-Connecting-IP") ?? "");
