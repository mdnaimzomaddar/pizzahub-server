require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { connectDB } = require("./config/db");

const menuRoutes = require("./routes/menu.routes");
const meRoutes = require("./routes/me.routes");
const vendorRoutes = require("./routes/vendor.routes");
const adminRoutes = require("./routes/admin.routes");
const orderRoutes = require("./routes/orders.routes");
const vendorOrderRoutes = require("./routes/vendorOrders.routes");
const statsRoutes = require("./routes/stats.routes");
const paymentRoutes = require("./routes/payment.routes");
const webhookHandler = require("./routes/webhook");
const profileRoutes = require("./routes/profile.routes");
const favoritesRoutes = require("./routes/favorites.routes");

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));

app.post("/api/webhook", express.raw({ type: "application/json" }), webhookHandler);

app.use(express.json());
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error("Database connection failed:", err);
    res.status(500).json({ message: "Database connection failed" });
  }
});

app.get("/", (req, res) => {
  res.json({ message: "PizzaHub server is running" });
});

app.use("/api/menu", menuRoutes);
app.use("/api/me", meRoutes);
app.use("/api/vendor", vendorRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/vendor-orders", vendorOrderRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/favorites", favoritesRoutes);

const PORT = process.env.PORT || 5000;

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

module.exports = app;