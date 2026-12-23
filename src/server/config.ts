import "server-only";
import { settings } from "./environment";
import { checkDeployment } from "./deployment";
checkDeployment(process.env);
export const { browserAuth, privileged, showSamples } = settings(process.env);
