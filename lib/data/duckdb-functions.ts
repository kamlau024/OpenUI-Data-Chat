/**
 * The only functions model-written SQL may call (DuckDB names, as the parser
 * reports them: EXTRACT becomes date_part, LIKE becomes ~~).
 *
 * An allowlist, not a denylist: DuckDB has hundreds of functions, and some turn
 * a tiny input into gigabytes (repeat, printf, range as a list, list_resize)
 * or run past the query timeout. Everything here works on the orders table's
 * own values, so its output stays proportional to the data.
 * Add a function here if the eval shows the model needs it.
 */
export const ALLOWED_FUNCTIONS = new Set([
  // Aggregates
  "sum", "avg", "mean", "min", "max", "count", "count_star", "count_if", "countif",
  "median", "mode", "quantile", "quantile_cont", "quantile_disc",
  "stddev", "stddev_samp", "stddev_pop", "variance", "var_samp", "var_pop",
  "corr", "covar_pop", "covar_samp", "regr_slope", "regr_intercept", "regr_r2",
  "first", "last", "any_value", "arg_max", "arg_min", "max_by", "min_by",
  "bool_and", "bool_or", "approx_count_distinct", "string_agg", "group_concat",
  // Window functions
  "row_number", "rank", "dense_rank", "percent_rank", "cume_dist", "ntile",
  "lag", "lead", "first_value", "last_value", "nth_value",
  // Numbers
  "round", "abs", "ceil", "ceiling", "floor", "trunc", "sign", "sqrt", "power", "pow",
  "exp", "ln", "log", "log10", "log2", "greatest", "least", "nullif", "coalesce", "ifnull",
  // Dates
  "date_part", "datepart", "date_trunc", "datetrunc", "date_diff", "datediff", "date_sub",
  "date_add", "year", "quarter", "month", "week", "weekofyear", "day", "dayofweek",
  "dayofyear", "isoyear", "dayname", "monthname", "strftime", "last_day", "make_date", "age",
  // Text (all bounded by their inputs)
  "lower", "upper", "lcase", "ucase", "length", "len", "char_length", "concat", "concat_ws",
  "substring", "substr", "left", "right", "trim", "ltrim", "rtrim", "replace",
  "contains", "starts_with", "ends_with", "prefix", "suffix", "strpos", "instr", "position",
  "split_part", "regexp_matches", "regexp_extract",
  // Operators the parser reports as functions
  "+", "-", "*", "/", "//", "%", "**", "^", "||", "~~", "!~~", "~~*", "!~~*",
]);

/** Every function name in a json_serialize_sql tree: scalar, aggregate, window and table functions. */
export function functionNames(tree: unknown): string[] {
  const names = new Set<string>();
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== "object" || node === null) return;
    const name = (node as { function_name?: unknown }).function_name;
    if (typeof name === "string") names.add(name.toLowerCase());
    Object.values(node).forEach(walk);
  };
  walk(tree);
  return [...names];
}
