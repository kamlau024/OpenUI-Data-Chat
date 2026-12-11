/**
 * The OpenUI component library, shared by the server prompt and the browser
 * renderer. `pnpm generate` runs the OpenUI CLI on this file and writes
 * lib/ai/generated/spec.json, which the server reads (it can't import the
 * React components themselves).
 */
export { library, promptOptions } from "@openuidev/intelligent-ui-library";
