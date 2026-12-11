const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

const router = express.Router();

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// GET /api/menu?search=margherita&category=Classic Pizzas&location=Dhaka&sort=price_asc
router.get("/", async (req, res) => {
  try {
    const { search, category, location, sort } = req.query;

    // শুধু approved item গুলো public এ দেখানো হবে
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

    let sortOption = { createdAt: -1 }; // ডিফল্ট: নতুন আগে
    if (sort === "price_asc") sortOption = { price: 1 };
    if (sort === "price_desc") sortOption = { price: -1 };

    const items = await getDB()
      .collection("menuItems")
      .find(filter)
      .sort(sortOption)
      .toArray();

    res.json(items);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load menu items" });
  }
});

// GET /api/menu/:id
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid item id" });
    }

    const item = await getDB()
      .collection("menuItems")
      .findOne({ _id: new ObjectId(id), status: "approved" });

    if (!item) {
      return res.status(404).json({ message: "Item not found" });
    }

    res.json(item);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load item" });
  }
});

module.exports = router;