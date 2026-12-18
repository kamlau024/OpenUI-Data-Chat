/**
 * The OpenUI component library, shared by the server prompt and the browser
 * renderer. `pnpm generate` runs the OpenUI CLI on this file and writes
 * lib/ai/generated/spec.json, which the server reads (it can't import the
 * React components themselves).
 *
 * It is OpenUI's intelligent UI library with one swap: our Chart, drawn with
 * Recharts and able to show money, replaces OpenUI's.
 */
import { componentGroups, intelligentComponents, library as openuiLibrary } from "@openuidev/intelligent-ui-library";
import { createLibrary } from "@openuidev/react-lang";
import { Chart } from "@/components/charts/chart";

export { promptOptions } from "@openuidev/intelligent-ui-library";

export const library = createLibrary({
  root: openuiLibrary.root,
  components: intelligentComponents.map((c) => (c.name === Chart.name ? Chart : c)),
  functions: Object.values(openuiLibrary.functions),
  componentGroups,
});
