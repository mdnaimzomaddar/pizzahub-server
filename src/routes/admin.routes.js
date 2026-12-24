const express = require("express");
const { ObjectId } = require("mongodb");
const { connectDB, getDB } = require("../config/db");
const { verifyToken, requireRole } = require("../middleware/auth");
const { toDbId } = require("../utils/ids");

const router = express.Router();

// সব admin route এ আগে login, তারপর admin role যাচাই
router.use(verifyToken, requireRole("admin"));

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const allowedStatuses = ["pending", "approved", "rejected", "inactive"];

// GET /api/admin/items?search=pizza&status=pending
router.get("/items", async (req, res) => {
  try {
    const { search, status } = req.query;
    const filter = {};

    if (search) filter.itemName = { $regex: escapeRegex(search), $options: "i" };
    if (status && allowedStatuses.includes(status)) filter.status = status;

    const items = await getDB()
      .collection("menuItems")
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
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
          $project: {
            itemName: 1,
            category: 1,
            price: 1,
            location: 1,
            images: 1,
            status: 1,
            createdAt: 1,
            vendorName: "$vendor.name",
            vendorEmail: "$vendor.email",
          },
        },
      ])
      .toArray();

    res.json(items);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load items" });
  }
});

// PATCH /api/admin/items/:id/status  body: { status: "approved" }
router.patch("/items/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid item id" });
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const result = await getDB()
      .collection("menuItems")
      .updateOne({ _id: new ObjectId(id) }, { $set: { status } });

    if (result.matchedCount === 0) {
      return res.status(404).json({ message: "Item not found" });
    }
    res.json({ message: `Item marked as ${status}` });
  } catch (error) {
    res.status(500).json({ message: "Failed to update status" });
  }
});

// DELETE /api/admin/items/:id
router.delete("/items/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid item id" });

    const result = await getDB()
      .collection("menuItems")
      .deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return res.status(404).json({ message: "Item not found" });
    }
    res.json({ message: "Item deleted" });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete item" });
  }
});

// GET /api/admin/users?search=naim&role=vendor
router.get("/users", async (req, res) => {
  try {
    const { search, role } = req.query;
    const filter = {};

    if (search) {
      const regex = { $regex: escapeRegex(search), $options: "i" };
      filter.$or = [{ name: regex }, { email: regex }];
    }
    if (role && ["admin", "vendor", "customer"].includes(role)) {
      filter.role = role;
    }

    const users = await getDB()
      .collection("users")
      .find(filter)
      .project({
        name: 1,
        email: 1,
        image: 1,
        role: 1,
        isBlocked: 1,
        businessName: 1,
        subscriptionPlan: 1,
        createdAt: 1,
      })
      .sort({ createdAt: -1 })
      .toArray();

    res.json(users);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load users" });
  }
});

// PATCH /api/admin/users/:id/block  body: { isBlocked: true | false }
router.patch("/users/:id/block", async (req, res) => {
  try {
    const { id } = req.params;
    const { isBlocked } = req.body;

    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid user id" });
    if (typeof isBlocked !== "boolean") {
      return res.status(400).json({ message: "isBlocked must be true or false" });
    }

    const users = getDB().collection("users");
    const user = await users.findOne({ _id: toDbId(id) });
    if (!user) return res.status(404).json({ message: "User not found" });

    // admin কে block করা যাবে না (নিজেকেও না)
    if (user.role === "admin") {
      return res.status(400).json({ message: "Admin accounts cannot be blocked" });
    }

    await users.updateOne({ _id: user._id }, { $set: { isBlocked } });
    res.json({ message: isBlocked ? "User blocked" : "User unblocked" });
  } catch (error) {
    res.status(500).json({ message: "Failed to update user" });
  }
});

// GET /api/admin/transactions  (শুধু পড়া যায়, কোনো edit route নেই)
router.get("/transactions", async (req, res) => {
  try {
    const transactions = await getDB()
      .collection("transactions")
      .aggregate([
        { $sort: { createdAt: -1 } },
        {
          $lookup: { from: "users", localField: "vendorId", foreignField: "_id", as: "vendor" },
        },
        { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            plan: 1,
            amount: 1,
            currency: 1,
            status: 1,
            createdAt: 1,
            vendorName: "$vendor.name",
            vendorEmail: "$vendor.email",
          },
        },
      ])
      .toArray();

    res.json(transactions);
  } catch (error) {
    res.status(500).json({ message: "Failed to load transactions" });
  }
});

module.exports = router;