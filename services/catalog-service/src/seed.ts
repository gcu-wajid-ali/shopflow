import type pg from "pg";

const SEED_PRODUCTS = [
  {
    name: "Heritage Wool Jumper",
    description: "British-spun wool jumper in navy.",
    pricePence: 8999,
    stock: 25,
    sku: "SF-WOOL-001",
  },
  {
    name: "Ceramic Teapot",
    description: "Hand-glazed stoneware teapot, 1.2L.",
    pricePence: 4500,
    stock: 40,
    sku: "SF-TEA-002",
  },
  {
    name: "Leather Messenger Bag",
    description: "Vegetable-tanned leather with brass fittings.",
    pricePence: 12500,
    stock: 12,
    sku: "SF-BAG-003",
  },
  {
    name: "Organic Breakfast Hamper",
    description: "Muesli, honey, and artisan marmalade.",
    pricePence: 3200,
    stock: 50,
    sku: "SF-HAM-004",
  },
  {
    name: "Wireless Earbuds",
    description: "Noise-cancelling earbuds with charging case.",
    pricePence: 15999,
    stock: 80,
    sku: "SF-AUD-005",
  },
] as const;

export async function seedProductsIfEmpty(pool: pg.Pool): Promise<void> {
  const count = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM catalog.products`
  );
  if (Number.parseInt(count.rows[0].count, 10) > 0) {
    return;
  }
  for (const product of SEED_PRODUCTS) {
    await pool.query(
      `INSERT INTO catalog.products (name, description, price_pence, stock, sku)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (sku) DO NOTHING`,
      [product.name, product.description, product.pricePence, product.stock, product.sku]
    );
  }
  console.log("[catalog-service] Seeded 5 demo products.");
}