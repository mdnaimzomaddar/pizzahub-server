require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { connectDB } = require("./config/db");

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json());
const menuRoutes = require("./routes/menu.routes");
app.use("/api/menu", menuRoutes);

const meRoutes = require("./routes/me.routes");
app.use("/api/me", meRoutes);

const vendorRoutes = require("./routes/vendor.routes");
app.use("/api/vendor", vendorRoutes);

app.get("/", (req, res) => {
  res.json({ message: "PizzaHub server is running" });
});

const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error("Database connection failed:", err);
    process.exit(1);
  });