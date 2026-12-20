/**
 * The OpenUI component library, shared by the server prompt and the browser
 * renderer. `pnpm generate` runs the OpenUI CLI on this file and writes
 * lib/ai/generated/spec.json, which the server reads (it can't import the
 * React components themselves).
 *
 * It is OpenUI's intelligent UI library with three swaps: our Chart, drawn with
 * Recharts and able to show money; our Text, which also takes the bigger
 * sizes the model writes for a KPI number; and our Table, which also reads a
 * row the model wrote as Row(...).
 */
import { componentGroups, intelligentComponents, library as openuiLibrary } from "@openuidev/intelligent-ui-library";
import { createLibrary } from "@openuidev/react-lang";
import { Chart } from "@/components/charts/chart";
import { Table } from "@/components/openui/table";
import { Text } from "@/components/openui/text";

export { promptOptions } from "@openuidev/intelligent-ui-library";

const ours = new Map([Chart, Table, Text].map((c) => [c.name, c]));

export const library = createLibrary({
  root: openuiLibrary.root,
  components: intelligentComponents.map((c) => ours.get(c.name) ?? c),
  functions: Object.values(openuiLibrary.functions),
  componentGroups,
});
