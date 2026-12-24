const express = require("express");
const { ObjectId } = require("mongodb");
const { connectDB, getDB } = require("../config/db");
const { verifyToken, requireRole } = require("../middleware/auth");

const router = express.Router();

// GET /api/stats/customer
router.get("/customer", verifyToken, requireRole("customer"), async (req, res) => {
  try {
    const orders = getDB().collection("orders");
    const customerId = req.user.dbId;
    const [total, pending, accepted, rejected] = await Promise.all([
      orders.countDocuments({ customerId }),
      orders.countDocuments({ customerId, status: "pending" }),
      orders.countDocuments({ customerId, status: "accepted" }),
      orders.countDocuments({ customerId, status: "rejected" }),
    ]);
    res.json({ total, pending, accepted, rejected });
  } catch (error) {
    res.status(500).json({ message: "Failed to load stats" });
  }
});

// GET /api/stats/vendor
router.get("/vendor", verifyToken, requireRole("vendor"), async (req, res) => {
  try {
    const db = await connectDB();
    const vendorId = req.user.dbId;
    const [totalItems, activeItems, pendingOrders, acceptedOrders, vendor] = await Promise.all([
      db.collection("menuItems").countDocuments({ vendorId }),
      db.collection("menuItems").countDocuments({ vendorId, status: "approved" }),
      db.collection("orders").countDocuments({ vendorId, status: "pending" }),
      db.collection("orders").countDocuments({ vendorId, status: "accepted" }),
      db.collection("users").findOne({ _id: vendorId }),
    ]);
    res.json({
      totalItems,
      activeItems,
      pendingOrders,
      acceptedOrders,
      plan: vendor?.subscriptionPlan || "free",
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to load stats" });
  }
});

// GET /api/stats/admin
router.get("/admin", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const db = await connectDB();
    const [totalUsers, totalVendors, totalCustomers, totalItems, pendingItems, totalTransactions] =
      await Promise.all([
        db.collection("users").countDocuments({}),
        db.collection("users").countDocuments({ role: "vendor" }),
        db.collection("users").countDocuments({ role: "customer" }),
        db.collection("menuItems").countDocuments({}),
        db.collection("menuItems").countDocuments({ status: "pending" }),
        db.collection("transactions").countDocuments({}),
      ]);

    res.json({
      totalUsers,
      totalVendors,
      totalCustomers,
      totalItems,
      pendingItems,
      totalTransactions,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to load stats" });
  }
});

module.exports = router;