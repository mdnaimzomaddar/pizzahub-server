const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(verifyToken, requireRole("customer"));

// GET /api/favorites/ids : আমার favorite item এর id তালিকা
router.get("/ids", async (req, res) => {
  try {
    const user = await getDB()
      .collection("users")
      .findOne({ _id: new ObjectId(req.user.id) }, { projection: { favorites: 1 } });
    res.json((user.favorites || []).map((id) => id.toString()));
  } catch (error) {
    res.status(500).json({ message: "Failed to load favorites" });
  }
});

// GET /api/favorites : পূর্ণ তথ্যসহ (শুধু approved item)
router.get("/", async (req, res) => {
  try {
    const user = await getDB()
      .collection("users")
      .findOne({ _id: new ObjectId(req.user.id) }, { projection: { favorites: 1 } });

    const ids = user.favorites || [];
    const items = await getDB()
      .collection("menuItems")
      .aggregate([
        { $match: { _id: { $in: ids }, status: "approved" } },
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
    res.status(500).json({ message: "Failed to load favorites" });
  }
});

// POST /api/favorites/:itemId/toggle : যোগ বা সরানো
router.post("/:itemId/toggle", async (req, res) => {
  try {
    const { itemId } = req.params;
    if (!ObjectId.isValid(itemId)) return res.status(400).json({ message: "Invalid item id" });

    const users = getDB().collection("users");
    const userId = new ObjectId(req.user.id);
    const itemObjectId = new ObjectId(itemId);

    const user = await users.findOne({ _id: userId }, { projection: { favorites: 1 } });
    const already = (user.favorites || []).some((id) => id.toString() === itemId);

    if (already) {
      await users.updateOne({ _id: userId }, { $pull: { favorites: itemObjectId } });
    } else {
      const item = await getDB()
        .collection("menuItems")
        .findOne({ _id: itemObjectId, status: "approved" });
      if (!item) return res.status(404).json({ message: "Item not available" });
      await users.updateOne({ _id: userId }, { $addToSet: { favorites: itemObjectId } });
    }

    res.json({ favorited: !already });
  } catch (error) {
    res.status(500).json({ message: "Failed to update favorites" });
  }
});

module.exports = router;