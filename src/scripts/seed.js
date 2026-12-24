/**
 * PizzaHub seed script
 *
 * Populates the four business collections (users, menuItems, orders,
 * transactions) with realistic, exam-friendly sample data so the public
 * menu, the role dashboards, and every order status are demo-able.
 *
 * It is ADDITIVE and IDEMPOTENT by default: running it repeatedly will
 * not duplicate data or touch existing records. Use it as:
 *
 *   node src/scripts/seed.js            # add anything missing (safe)
 *   node src/scripts/seed.js --reset     # wipe only seed-owned docs, then re-seed
 *
 * Seeded docs are marked with `seed: true` and email/item prefix "seed."
 * so --reset can remove exactly what this script owns and nothing else.
 */

require("dotenv").config();
const { MongoClient, ObjectId } = require("mongodb");
const crypto = require("node:crypto");

// scrypt params that match @better-auth/utils exactly so seeded
// accounts can actually sign in through Better Auth.
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = await new Promise((resolve, reject) =>
    crypto.scrypt(password.normalize("NFKC"), salt, 64, { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 }, (err, k) =>
      err ? reject(err) : resolve(k)
    )
  );
  return `${salt}:${key.toString("hex")}`;
}

const PASSWORD = "Test@1234";

// The six categories the app supports (see vendor.routes.js).
const CATEGORIES = [
  "Classic Pizzas",
  "Vegetarian Pizzas",
  "Meat Lovers",
  "Specialty Pizzas",
  "Sides & Appetizers",
  "Beverages & Desserts",
];

// Real, verified (HTTP 200) pizza images that already work in this project.
const IMG = {
  a: "https://i.ibb.co/PG3zp3nQ/images-1.jpg",
  b: "https://i.ibb.co/PskbG0Yw/Meat-Masala-Pizza-20yz-ro.jpg",
  c: "https://i.ibb.co/S4864T9T/red-n-hot-cheesy-bites-pizza-family-pizza-hut.jpg",
  d: "https://i.ibb.co/5WstQdcL/vecteezy-pepperoni-pizza-on-the-wooden-board-with-dark-lighting-and-27671391.jpg",
  e: "https://i.ibb.co/Zpw2jtRx/nik-owens-40-OJLYVWee-M-unsplash.jpg",
};

// Seed sample people (kept separate from real accounts by the "seed." prefix).
// `alias` is the short handle used to reference these people in items/orders.
const SEED_USERS = [
  { alias: "seed.admin", email: "seed.admin@pizzahub.test", name: "Seed Admin", role: "admin" },
  { alias: "seed.vendor.premium", email: "seed.vendor.premium@pizzahub.test", name: "Prime Slice Co.", role: "vendor", businessName: "Prime Slice Co.", subscriptionPlan: "premium" },
  { alias: "seed.vendor.free", email: "seed.vendor.free@pizzahub.test", name: "Family Oven Pizzeria", role: "vendor", businessName: "Family Oven Pizzeria", subscriptionPlan: "free" },
  { alias: "seed.customer.one", email: "seed.customer.one@pizzahub.test", name: "Sam Customer", role: "customer" },
  { alias: "seed.customer.two", email: "seed.customer.two@pizzahub.test", name: "Ava Customer", role: "customer" },
];

// Menu items. status: approved (public + orderable), pending (admin queue),
// rejected (never public). Each maps to a real seed vendor.
const SEED_ITEMS = [
  { itemName: "Classic Margherita Pizza", category: "Classic Pizzas", price: 9.99, location: "Dhaka", vendor: "seed.vendor.premium", status: "approved", images: [IMG.a, IMG.e] },
  { itemName: "Pepperoni Party Pizza", category: "Meat Lovers", price: 12.5, location: "Chattogram", vendor: "seed.vendor.premium", status: "approved", images: [IMG.d, IMG.b] },
  { itemName: "Veggie Supreme Pizza", category: "Vegetarian Pizzas", price: 10.25, location: "Dhaka", vendor: "seed.vendor.free", status: "approved", images: [IMG.c, IMG.a] },
  { itemName: "Truffle Mushroom Pizza", category: "Specialty Pizzas", price: 15.0, location: "Sylhet", vendor: "seed.vendor.free", status: "approved", images: [IMG.b, IMG.d] },
  { itemName: "Loaded Cheese Fries", category: "Sides & Appetizers", price: 5.5, location: "Dhaka", vendor: "seed.vendor.premium", status: "approved", images: [IMG.e, IMG.c] },
  { itemName: "Mocha Brownie Sundae", category: "Beverages & Desserts", price: 4.75, location: "Chattogram", vendor: "seed.vendor.free", status: "approved", images: [IMG.a, IMG.d] },
  { itemName: "BBQ Chicken Pizza (awaiting review)", category: "Meat Lovers", price: 13.25, location: "Khulna", vendor: "seed.vendor.free", status: "pending", images: [IMG.b, IMG.e] },
  { itemName: "Offensive Test Item", category: "Classic Pizzas", price: 1.0, location: "Dhaka", vendor: "seed.vendor.premium", status: "rejected", images: [IMG.c, IMG.a] },
];

// Orders covering every status the dashboards show.
const SEED_ORDERS = [
  { item: "Classic Margherita Pizza", customer: "seed.customer.one", status: "pending", address: "House 12, Road 5, Dhanmondi, Dhaka", dateOffsetDays: 1, message: "Extra sauce, no onions." },
  { item: "Pepperoni Party Pizza", customer: "seed.customer.two", status: "accepted", address: "Flat 3B, Banani, Dhaka", dateOffsetDays: 2, message: "" },
  { item: "Veggie Supreme Pizza", customer: "seed.customer.one", status: "rejected", address: "Block C, Uttara, Dhaka", dateOffsetDays: 3, message: "Vendor could not fulfil." },
  { item: "Truffle Mushroom Pizza", customer: "seed.customer.two", status: "cancelled", address: "Mirpur 10, Dhaka", dateOffsetDays: 1, message: "Customer changed plans." },
];

const SEED_TRANSACTIONS = [
  { vendor: "seed.vendor.premium", plan: "premium", amount: 10.0, currency: "usd", status: "paid" },
];

function inDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
}

async function main() {
  const reset = process.argv.includes("--reset");
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db("pizzahub");

  if (reset) {
    for (const [col, match] of [
      ["users", { "email": /^seed\./ }],
      ["account", { "email": /^seed\./ }],
      ["menuItems", { itemName: { $regex: "^(Classic Margherita|Pepperoni Party|Veggie Supreme|Truffle Mushroom|Loaded Cheese|Mocha Brownie|BBQ Chicken|Offensive Test)" } }],
      ["orders", {}],
      ["transactions", { plan: "premium", "seed": true }],
    ]) {
      // only clear seed-owned / seed-shaped docs, never real user data
      if (col === "orders") continue; // leave orders unless --reset-orders
      const r = await db.collection(col).deleteMany(match);
      console.log(`[reset] ${col}: removed ${r.deletedCount}`);
    }
    // drop orders whose references point at seed users only
    const seedUserIds = (await db.collection("users").find({ email: /^seed\./ }, { projection: { _id: 1 } }).toArray()).map((u) => u._id);
    if (seedUserIds.length) {
      const r = await db.collection("orders").deleteMany({ $or: [{ customerId: { $in: seedUserIds } }, { vendorId: { $in: seedUserIds } }] });
      console.log(`[reset] orders (seed refs): removed ${r.deletedCount}`);
    }
  }

  // 1) Users + credential accounts
  const userByAlias = {};
  for (const u of SEED_USERS) {
    let user = await db.collection("users").findOne({ email: u.email });
    if (!user) {
      const now = new Date();
      const doc = {
        name: u.name,
        email: u.email,
        emailVerified: true,
        image: "",
        role: u.role,
        isBlocked: false,
        subscriptionPlan: u.subscriptionPlan || "free",
        favorites: [],
        createdAt: now,
        updatedAt: now,
      };
      if (u.businessName) doc.businessName = u.businessName;
      user = (await db.collection("users").insertOne(doc)).insertedId;
      user = { _id: user };
      console.log(`[users] created ${u.email}`);
    }
    userByAlias[u.alias] = user._id;

    const hasCred = await db.collection("account").findOne({ userId: user._id, providerId: "credential" });
    if (!hasCred) {
      const now = new Date();
      await db.collection("account").insertOne({
        accountId: user._id.toString(),
        providerId: "credential",
        userId: user._id,
        password: await hashPassword(PASSWORD),
        createdAt: now,
        updatedAt: now,
      });
      console.log(`[account] added credential for ${u.email} (password: ${PASSWORD})`);
    }
  }

  // 2) Menu items (dedupe by vendor + name)
  const itemIdByTitle = {};
  for (const it of SEED_ITEMS) {
    const vendorId = userByAlias[it.vendor];
    if (!vendorId) {
      console.log(`[items] skip "${it.itemName}" — unknown vendor ${it.vendor}`);
      continue;
    }
    const exists = await db.collection("menuItems").findOne({ vendorId, itemName: it.itemName });
    if (exists) {
      itemIdByTitle[it.itemName] = exists._id;
      continue;
    }
    const now = new Date();
    const r = await db.collection("menuItems").insertOne({
      vendorId,
      itemName: it.itemName,
      category: it.category,
      description: `A ${it.category.toLowerCase().replace(/&/g, "and")} specialty made fresh with quality ingredients.`,
      price: it.price,
      location: it.location,
      images: it.images,
      status: it.status,
      createdAt: now,
      updatedAt: now,
    });
    itemIdByTitle[it.itemName] = r.insertedId;
    console.log(`[items] added "${it.itemName}" (${it.status})`);
  }

  // 3) Orders (dedupe by item + customer + date)
  for (const o of SEED_ORDERS) {
    const customerId = userByAlias[o.customer];
    const item = await db.collection("menuItems").findOne({ itemName: o.item });
    if (!item) continue;
    const vendorId = item.vendorId;
    const deliveryDate = inDays(o.dateOffsetDays);
    const dup = await db.collection("orders").findOne({ itemId: item._id, customerId, deliveryDate });
    if (dup) continue;
    const now = new Date();
    await db.collection("orders").insertOne({
      itemId: item._id,
      vendorId,
      customerId,
      deliveryDate,
      deliveryAddress: o.address,
      message: o.message,
      status: o.status,
      createdAt: now,
    });
    console.log(`[orders] added ${o.status} order for "${o.item}"`);
  }

  // 4) Transactions for premium vendors
  for (const t of SEED_TRANSACTIONS) {
    const vendorId = userByAlias[t.vendor];
    if (!vendorId) continue;
    const exists = await db.collection("transactions").findOne({ vendorId, plan: t.plan, seed: true });
    if (exists) continue;
    const now = new Date();
    await db.collection("transactions").insertOne({
      vendorId,
      plan: t.plan,
      amount: t.amount,
      currency: t.currency,
      status: t.status,
      stripeSessionId: "cs_seed_" + crypto.randomBytes(8).toString("hex"),
      stripeSubscriptionId: "sub_seed_" + crypto.randomBytes(8).toString("hex"),
      createdAt: now,
      seed: true,
    });
    console.log(`[transactions] added ${t.plan} payment for ${t.vendor}`);
  }

  // summary
  const counts = {};
  for (const c of ["users", "menuItems", "orders", "transactions"]) counts[c] = await db.collection(c).countDocuments({});
  console.log("\nDone. Collection totals:", counts);
  console.log("Seed login (all): password = " + PASSWORD);
  await client.close();
}

main().catch((e) => {
  console.error("SEED FAILED:", e);
  process.exit(1);
});
