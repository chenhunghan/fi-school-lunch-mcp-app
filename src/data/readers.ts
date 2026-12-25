/** All the kitchens, in the order that they're named in. */
import { aromi } from "./aromi.ts";
import type { Gate } from "./gate.ts";
import { mealdoo } from "./mealdoo.ts";
import { palmia } from "./palmia.ts";
import type { Source } from "./source.ts";

export const sourcesOver = (gate: Gate): Source[] => [...aromi(gate), palmia(gate), mealdoo(gate)];
