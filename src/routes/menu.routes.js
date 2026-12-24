const express = require("express");
const { ObjectId } = require("mongodb");
const { connectDB, getDB } = require("../config/db");

const router = express.Router();

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// GET /api/menu?search=&category=&location=&sort=
// publlic menu list - শুধু approved আইটেম দেখাবে
router.get("/", async (req, res) => {
  try {
    const { search, category, location, sort } = req.query;

    const filter = { status: "approved" };

    if (search) {
      filter.itemName = { $regex: escapeRegex(search), $options: "i" };
    }
    if (category) {
      filter.category = category;
    }
    if (location) {
      filter.location = { $regex: escapeRegex(location), $options: "i" };
    }

    let sortOption = { createdAt: -1 }; // newest first
    if (sort === "price_asc") sortOption = { price: 1 };
    else if (sort === "price_desc") sortOption = { price: -1 };

        const items = await getDB()
      .collection("menuItems")
      .aggregate([
        { $match: filter },
        { $sort: sortOption },
        { $lookup: { from: "users", localField: "vendorId", foreignField: "_id", as: "vendor" } },
        { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            vendorName: { $ifNull: ["$vendor.businessName", "$vendor.name"] },
            vendorPlan: "$vendor.subscriptionPlan",
          },
        },
        { $project: { vendor: 0 } },
      ])
      .toArray();

    res.json(items);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load menu items" });
  }
});

// GET /api/menu/featured : Premium vendor এর item আগে, মোট ৬টা
router.get("/featured", async (req, res) => {
  try {
    const items = await getDB()
      .collection("menuItems")
      .aggregate([
        { $match: { status: "approved" } },
        { $lookup: { from: "users", localField: "vendorId", foreignField: "_id", as: "vendor" } },
        { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            vendorName: { $ifNull: ["$vendor.businessName", "$vendor.name"] },
            vendorPlan: "$vendor.subscriptionPlan",
            isPremium: { $cond: [{ $eq: ["$vendor.subscriptionPlan", "premium"] }, 1, 0] },
          },
        },
        { $sort: { isPremium: -1, createdAt: -1 } },
        { $limit: 6 },
        { $project: { vendor: 0 } },
      ])
      .toArray();

    res.json(items);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load featured items" });
  }
});

// GET /api/menu/:id - একই আইটেমের বিস্তারিত (শুধু approved)
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid item id" });
    }

    const items = await getDB()
      .collection("menuItems")
      .aggregate([
        { $match: { _id: new ObjectId(id), status: "approved" } },
        {
          $lookup: {
            from: "users",
            localField: "vendorId",
            foreignField: "_id",
            as: "vendor",
          },
        },
        { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            vendorName: { $ifNull: ["$vendor.businessName", "$vendor.name"] },
            vendorPlan: "$vendor.subscriptionPlan",
          },
        },
        { $project: { vendor: 0 } },
      ])
      .toArray();

    if (items.length === 0) {
      return res.status(404).json({ message: "Item not found" });
    }

    res.json(items[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load item" });
  }
});

module.exports = router;
