const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken, requireRole } = require("../middleware/auth");

const router = express.Router();

const categories = [
  "Classic Pizzas",
  "Vegetarian Pizzas",
  "Meat Lovers",
  "Specialty Pizzas",
  "Sides & Appetizers",
  "Beverages & Desserts",
];

// সব route এ আগে login, তারপর vendor role যাচাই
router.use(verifyToken, requireRole("vendor"));

// ফর্মের ডেটা ঠিক আছে কিনা দেখে
function validateItem(body) {
  const { itemName, category, description, price, location, images } = body;

  if (!itemName || itemName.trim().length < 2) return "Item name is required";
  if (!categories.includes(category)) return "Invalid category";
  if (!description || description.trim().length < 10) return "Description must be at least 10 characters";
  if (!(Number(price) > 0)) return "Price must be a positive number";
  if (!location || !location.trim()) return "Location is required";
  if (!Array.isArray(images) || images.length === 0) return "At least one image is required";
  return null;
}

// কতগুলো item "active" ধরা হয় (pending + approved)
const ACTIVE_STATUSES = ["pending", "approved"];

async function isLimitReached(vendorId) {
  const db = getDB();
  const vendor = await db.collection("users").findOne({ _id: new ObjectId(vendorId) });

  const isPremium =
    vendor.subscriptionPlan === "premium" &&
    (!vendor.subscriptionExpiresAt || new Date(vendor.subscriptionExpiresAt) > new Date());
  if (isPremium) return false;

  const count = await db.collection("menuItems").countDocuments({
    vendorId: new ObjectId(vendorId),
    status: { $in: ACTIVE_STATUSES },
  });
  return count >= 3;
}

// GET /api/vendor/items : শুধু নিজের item
router.get("/items", async (req, res) => {
  try {
    const items = await getDB()
      .collection("menuItems")
      .find({ vendorId: new ObjectId(req.user.id) })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: "Failed to load items" });
  }
});

// GET /api/vendor/items/:id : নিজের একটা item
router.get("/items/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid item id" });

    const item = await getDB().collection("menuItems").findOne({ _id: new ObjectId(id) });
    if (!item) return res.status(404).json({ message: "Item not found" });
    if (item.vendorId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only view your own items" });
    }
    res.json(item);
  } catch (error) {
    res.status(500).json({ message: "Failed to load item" });
  }
});

// POST /api/vendor/items : নতুন item (status সবসময় pending)
router.post("/items", async (req, res) => {
  try {
    const error = validateItem(req.body);
    if (error) return res.status(400).json({ message: error });

    if (await isLimitReached(req.user.id)) {
      return res.status(403).json({
        message: "Free plan allows only 3 active items. Upgrade to Premium for unlimited items.",
      });
    }

    const { itemName, category, description, price, location, images } = req.body;

    const newItem = {
      vendorId: new ObjectId(req.user.id), // client থেকে নয়, token থেকে
      itemName: itemName.trim(),
      category,
      description: description.trim(),
      price: Number(price),
      location: location.trim(),
      images,
      status: "pending",
      createdAt: new Date(),
    };

    const result = await getDB().collection("menuItems").insertOne(newItem);
    res.status(201).json({ message: "Item submitted for approval", id: result.insertedId });
  } catch (error) {
    res.status(500).json({ message: "Failed to add item" });
  }
});

// PUT /api/vendor/items/:id : নিজের item update
router.put("/items/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid item id" });

    const error = validateItem(req.body);
    if (error) return res.status(400).json({ message: error });

    const items = getDB().collection("menuItems");
    const item = await items.findOne({ _id: new ObjectId(id) });
    if (!item) return res.status(404).json({ message: "Item not found" });

    // মালিকানা যাচাই
    if (item.vendorId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only edit your own items" });
    }

    const { itemName, category, description, price, location, images } = req.body;

    // edit করলে আবার admin এর approval লাগবে (rejected item ও আবার pending)
    await items.updateOne(
      { _id: item._id },
      {
        $set: {
          itemName: itemName.trim(),
          category,
          description: description.trim(),
          price: Number(price),
          location: location.trim(),
          images,
          status: "pending",
        },
      }
    );
    res.json({ message: "Item updated and sent for re-approval" });
  } catch (error) {
    res.status(500).json({ message: "Failed to update item" });
  }
});

// PATCH /api/vendor/items/:id/availability : চালু/বন্ধ (approved <-> inactive)
router.patch("/items/:id/availability", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid item id" });

    const items = getDB().collection("menuItems");
    const item = await items.findOne({ _id: new ObjectId(id) });
    if (!item) return res.status(404).json({ message: "Item not found" });
    if (item.vendorId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only manage your own items" });
    }

    // শুধু approved <-> inactive বদলানো যাবে (pending/rejected এ নয়)
    if (!["approved", "inactive"].includes(item.status)) {
      return res.status(400).json({ message: "Only approved items can be switched on or off" });
    }

    const newStatus = item.status === "approved" ? "inactive" : "approved";
    await items.updateOne({ _id: item._id }, { $set: { status: newStatus } });
    res.json({ message: `Item is now ${newStatus}`, status: newStatus });
  } catch (error) {
    res.status(500).json({ message: "Failed to update availability" });
  }
});

// DELETE /api/vendor/items/:id
router.delete("/items/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid item id" });

    const items = getDB().collection("menuItems");
    const item = await items.findOne({ _id: new ObjectId(id) });
    if (!item) return res.status(404).json({ message: "Item not found" });
    if (item.vendorId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only delete your own items" });
    }

    await items.deleteOne({ _id: item._id });
    res.json({ message: "Item deleted" });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete item" });
  }
});

module.exports = router;