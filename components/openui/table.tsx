"use client";

import { intelligentComponents } from "@openuidev/intelligent-ui-library";
import { defineComponent, tagSchemaId } from "@openuidev/react-lang";
import type { ReactNode } from "react";
import { z } from "zod/v4";

const openuiTable = intelligentComponents.find((c) => c.name === "Table");
if (!openuiTable) throw new Error("OpenUI's intelligent UI library no longer has a Table component");
type View = React.ComponentType<{ props: Record<string, unknown>; renderNode: (node: unknown) => ReactNode }>;
const OpenUITableView = openuiTable.component as unknown as View;

type Element = { type: "element"; typeName: string; props: { children?: unknown } };
const isRow = (v: unknown): v is Element =>
  typeof v === "object" && v !== null && (v as Element).type === "element" && (v as Element).typeName === "Row";

/**
 * A row's cells. The model sometimes writes a table row as Row([...]), the
 * layout component, instead of a plain list: read its children as the cells.
 */
export function rowCells(row: unknown): unknown[] | null {
  if (Array.isArray(row)) return row;
  if (isRow(row) && Array.isArray(row.props.children)) return row.props.children;
  return null;
}

/**
 * OpenUI's Table settings, with each row a list of cells or a Row. Without
 * this, Table(cols, [Row(...), …]) is a parse error for every row, and the
 * whole table drops out of the answer.
 */
const row = z.any();
// Still printed to the model as a list of cells, so the prompt keeps steering it to plain lists.
tagSchemaId(row, "any[]");
export const TableSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(row),
});

export function TableView({ props, renderNode }: { props: { columns?: unknown; rows?: unknown }; renderNode: (node: unknown) => ReactNode }) {
  const rows = (Array.isArray(props.rows) ? props.rows : []).map(rowCells).filter((r) => r !== null);
  return <OpenUITableView props={{ ...props, rows }} renderNode={renderNode} />;
}

export const Table = defineComponent({
  name: "Table",
  props: TableSchema,
  description: `${openuiTable.description ?? ""} Write each row as a plain list, e.g. ["São Paulo", "R$ 1,200"], not Row(...).`.trim(),
  component: ({ props, renderNode }) => <TableView props={props} renderNode={renderNode as (node: unknown) => ReactNode} />,
});
