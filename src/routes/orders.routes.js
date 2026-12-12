const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken, requireRole } = require("../middleware/auth");

const router = express.Router();

// শুধু customer এই route গুলো ব্যবহার করতে পারবে
router.use(verifyToken, requireRole("customer"));

// POST /api/orders : নতুন order
router.post("/", async (req, res) => {
  try {
    const { itemId, deliveryDate, deliveryAddress, message } = req.body;

    if (!ObjectId.isValid(itemId)) {
      return res.status(400).json({ message: "Invalid item id" });
    }
    if (!deliveryAddress || deliveryAddress.trim().length < 5) {
      return res.status(400).json({ message: "Please enter a valid delivery address" });
    }

    const date = new Date(deliveryDate);
    if (!deliveryDate || isNaN(date.getTime())) {
      return res.status(400).json({ message: "Please select a valid delivery date" });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (date < today) {
      return res.status(400).json({ message: "Delivery date cannot be in the past" });
    }

    const db = getDB();

    // শুধু approved item এ order করা যাবে
    const item = await db
      .collection("menuItems")
      .findOne({ _id: new ObjectId(itemId), status: "approved" });
    if (!item) {
      return res.status(404).json({ message: "This item is not available for order" });
    }

    // নিজের item এ order নয়
    if (item.vendorId.toString() === req.user.id) {
      return res.status(403).json({ message: "You cannot order your own item" });
    }

    // একই item + একই তারিখে active order আছে কিনা (pending বা accepted)
    const duplicate = await db.collection("orders").findOne({
      itemId: item._id,
      customerId: new ObjectId(req.user.id),
      deliveryDate: date,
      status: { $in: ["pending", "accepted"] },
    });
    if (duplicate) {
      return res.status(409).json({
        message: "You already have an active order for this item on this date",
      });
    }

    await db.collection("orders").insertOne({
      itemId: item._id,
      vendorId: item.vendorId, // item থেকে, client থেকে না
      customerId: new ObjectId(req.user.id), // token থেকে
      deliveryDate: date,
      deliveryAddress: deliveryAddress.trim(),
      message: (message || "").trim(),
      status: "pending",
      createdAt: new Date(),
    });

    res.status(201).json({ message: "Order placed successfully!" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to place order" });
  }
});

// GET /api/orders/my : নিজের সব order (item আর vendor তথ্যসহ)
router.get("/my", async (req, res) => {
  try {
    const orders = await getDB()
      .collection("orders")
      .aggregate([
        { $match: { customerId: new ObjectId(req.user.id) } },
        { $sort: { createdAt: -1 } },
        {
          $lookup: { from: "menuItems", localField: "itemId", foreignField: "_id", as: "item" },
        },
        { $unwind: { path: "$item", preserveNullAndEmptyArrays: true } },
        {
          $lookup: { from: "users", localField: "vendorId", foreignField: "_id", as: "vendor" },
        },
        { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            deliveryDate: 1,
            deliveryAddress: 1,
            message: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
            itemName: "$item.itemName",
            itemImage: { $arrayElemAt: ["$item.images", 0] },
            itemPrice: "$item.price",
            vendorName: { $ifNull: ["$vendor.businessName", "$vendor.name"] },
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

// PATCH /api/orders/:id/cancel : শুধু নিজের pending order cancel
router.patch("/:id/cancel", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid order id" });

    const orders = getDB().collection("orders");
    const order = await orders.findOne({ _id: new ObjectId(id) });
    if (!order) return res.status(404).json({ message: "Order not found" });

    if (order.customerId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only cancel your own orders" });
    }
    if (order.status !== "pending") {
      return res.status(400).json({ message: `Cannot cancel an order that is already ${order.status}` });
    }

    await orders.updateOne({ _id: order._id }, { $set: { status: "cancelled" } });
    res.json({ message: "Order cancelled" });
  } catch (error) {
    res.status(500).json({ message: "Failed to cancel order" });
  }
});

// PATCH /api/orders/:id/pay : ডামি পেমেন্ট (শুধু accepted order, শুধু একবার)
router.patch("/:id/pay", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) return res.status(400).json({ message: "Invalid order id" });

    const orders = getDB().collection("orders");
    const order = await orders.findOne({ _id: new ObjectId(id) });
    if (!order) return res.status(404).json({ message: "Order not found" });

    if (order.customerId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You can only pay for your own orders" });
    }
    if (order.status !== "accepted") {
      return res.status(400).json({ message: "Only accepted orders can be paid" });
    }
    if (order.paymentStatus === "paid") {
      return res.status(400).json({ message: "This order is already paid" });
    }

    await orders.updateOne(
      { _id: order._id, paymentStatus: { $ne: "paid" } },
      { $set: { paymentStatus: "paid", paidAt: new Date() } }
    );
    res.json({ message: "Payment successful!" });
  } catch (error) {
    res.status(500).json({ message: "Payment failed" });
  }
});

module.exports = router;