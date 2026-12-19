"use client";

import { intelligentComponents } from "@openuidev/intelligent-ui-library";
import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";

const find = (name: string) => {
  const c = intelligentComponents.find((x) => x.name === name);
  if (!c) throw new Error(`OpenUI's intelligent UI library no longer has a ${name} component`);
  return c;
};
const openuiText = find("Text");
const OpenUITextView = openuiText.component as React.ComponentType<{ props: Record<string, unknown> }>;
const OpenUITitleView = find("Title").component as React.ComponentType<{ props: Record<string, unknown> }>;

/** Sizes OpenUI's Text doesn't have. The model writes them for a big number, such as a KPI. */
const BIG_SIZES = ["xl", "2xl", "3xl"] as const;
type BigSize = (typeof BIG_SIZES)[number];
const isBig = (size: unknown): size is BigSize => BIG_SIZES.includes(size as BigSize);

/**
 * OpenUI's Text settings, in the same order, with three bigger sizes. Without
 * them, Text("R$ 13.5M", "2xl") is a parse error and the number drops to the
 * default size.
 */
export const TextSchema = (openuiText.props as unknown as z.ZodObject<z.ZodRawShape>).extend({
  size: z.enum(["xs", "sm", "md", "lg", ...BIG_SIZES]).optional(),
});

export type TextProps = { text: unknown; size?: string } & Record<string, unknown>;

/** A big size draws as OpenUI's Title of that size; anything else is OpenUI's Text. */
export function TextView({ props }: { props: TextProps }) {
  if (!isBig(props.size)) return <OpenUITextView props={props} />;
  // Title takes plain text only; mixed text (inline icons, badges) stays Text at its largest size.
  if (typeof props.text !== "string") return <OpenUITextView props={{ ...props, size: "lg" }} />;
  return <OpenUITitleView props={{ text: props.text, size: props.size, color: props.color }} />;
}

export const Text = defineComponent({
  name: "Text",
  props: TextSchema,
  description: `${openuiText.description ?? ""} size xl, 2xl or 3xl draws it as large as a Title.`.trim(),
  component: ({ props }) => <TextView props={props as unknown as TextProps} />,
});
