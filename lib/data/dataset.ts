/**
 * Everything specific to the dataset. The DuckDB loader, the prompt, the side
 * panel, the header and the starter questions read from here, so switching
 * datasets means changing this file and the Parquet files it names.
 * Plain data only: the browser imports it too.
 */
export const DATASET = {
  title: "Brazilian E-Commerce Public Dataset by Olist",
  url: "https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce",
  label: "Olist · 99,441 orders · 2016–2018",
  /** One line for the model's role. */
  about: "the Olist dataset of real, anonymised orders from Brazilian online marketplaces (2016–2018)",
  /** Parquet files are data/<dir>/<table>.parquet. */
  dir: "olist",
  tables: [
    {
      name: "orders",
      description:
        "One row per order. delivery_days is purchase to delivery in days; delivered_late is true when it arrived after the estimated date. Both are NULL if the order was never delivered.",
    },
    {
      name: "order_items",
      description:
        "One row per unit sold, so COUNT(*) is units. Sales means SUM(price); freight_value is shipping, charged on top. Some cancelled or unavailable orders have no items.",
    },
    { name: "products", description: "Products are anonymous: there are no names, only a category. 'unknown' means the category is missing." },
    {
      name: "customers",
      description:
        "One row per ORDER, not per person: customer_id is new for each order. To count people or find repeat customers, use customer_unique_id.",
    },
    { name: "sellers", description: "The marketplace sellers who shipped the items." },
    {
      name: "payments",
      description: "One or more rows per order (an order can mix methods). payment_value covers items plus freight. 'boleto' is a Brazilian bank slip.",
    },
    { name: "reviews", description: "Customer review scores from 1 (worst) to 5 (best). A few orders have more than one review." },
  ],
  /** How the tables connect, and the traps in this data. */
  notes: [
    "Joins: order_items, payments and reviews → orders on order_id; orders → customers on customer_id; order_items → products on product_id; order_items → sellers on seller_id.",
    "order_items, payments and reviews can each have several rows per order, so joining two of them multiplies rows and inflates totals.",
    "For overall totals from two of those tables, sum each table in its own subquery and never join them for a total: 775 orders were paid for but have no items, so a join loses their payments.",
    "To compare those tables order by order, or by month, state or year, aggregate each to one row per order_id in its own CTE, then LEFT JOIN each one to orders.",
    "For payment methods, group the payments table itself by payment_type and count DISTINCT order_id. An order can mix methods, so never pick one method per order (such as MAX(payment_type)).",
    "Only January 2017 to August 2018 are complete months. For trends over time, filter to 2017-01-01 <= purchased_at < 2018-09-01 and mention it; the few orders outside would look like a collapse.",
    "All money is in Brazilian reais (R$). There is no cost, profit, margin or discount data.",
    "States are two-letter Brazilian codes (SP = São Paulo, RJ = Rio de Janeiro, MG = Minas Gerais). City names are lowercase without accents.",
  ],
  starters: [
    { text: "How did monthly sales grow from 2017 to 2018?", label: "Monthly sales trend" },
    { text: "What are the top 10 product categories by sales?", label: "Top 10 categories" },
    { text: "Do late deliveries hurt review scores?", label: "Do late deliveries hurt reviews?" },
    { text: "How do customers pay for their orders?", label: "How do customers pay?" },
  ],
};
