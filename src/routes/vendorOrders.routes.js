const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(verifyToken, requireRole("vendor"));

// GET /api/vendor-orders : আমার item এর সব order
router.get("/", async (req, res) => {
  try {
    const orders = await getDB()
      .collection("orders")
      .aggregate([
        { $match: { vendorId: new ObjectId(req.user.id) } },
        { $sort: { createdAt: -1 } },
        {
          $lookup: { from: "menuItems", localField: "itemId", foreignField: "_id", as: "item" },
        },
        { $unwind: { path: "$item", preserveNullAndEmptyArrays: true } },
        {
          $lookup: { from: "users", localField: "customerId", foreignField: "_id", as: "customer" },
        },
        { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            deliveryDate: 1,
            deliveryAddress: 1,
            message: 1,
            status: 1,
            createdAt: 1,
            itemName: "$item.itemName",
            itemImage: { $arrayElemAt: ["$item.images", 0] },
            customerName: "$customer.name",
            customerEmail: "$customer.email",
          },
        },
      ])
      .toArray();

    res.json(orders);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load orders" });
  }
});

// PATCH /api/vendor-orders/:id  body: { status: "accepted" | "rejected" }
router.patch("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid order id" });
    if (!["accepted", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Status must be accepted or rejected" });
    }

    const orders = getDB().collection("orders");
    const order = await orders.findOne({ _id: new ObjectId(id) });
    if (!order) return res.status(404).json({ message: "Order not found" });

    // অন্য vendor এর order ছোঁয়া যাবে না
    if (order.vendorId.toString() !== req.user.id) {
      return res.status(403).json({ message: "This order does not belong to you" });
    }

    // শুধু pending, আর শুধু একবার
    if (order.status !== "pending") {
      return res.status(400).json({ message: `Order is already ${order.status}` });
    }

    // একসাথে দুইবার চাপলেও যেন একবারই হয়
    const result = await orders.updateOne(
      { _id: order._id, status: "pending" },
      { $set: { status } }
    );
    if (result.modifiedCount === 0) {
      return res.status(400).json({ message: "Order was already updated" });
    }

    res.json({ message: `Order ${status}` });
  } catch (error) {
    res.status(500).json({ message: "Failed to update order" });
  }
});

module.exports = router;