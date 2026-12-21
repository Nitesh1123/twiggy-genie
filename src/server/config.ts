import "server-only";
import { settings } from "./environment";
export const { browserAuth, privileged, showSamples } = settings(process.env);
