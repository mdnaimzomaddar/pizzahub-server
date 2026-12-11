const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken } = require("../middleware/auth");

const router = express.Router();

router.use(verifyToken);

// GET /api/profile
router.get("/", async (req, res) => {
  try {
    const user = await getDB()
      .collection("users")
      .findOne(
        { _id: new ObjectId(req.user.id) },
        { projection: { name: 1, email: 1, image: 1, role: 1, businessName: 1, subscriptionPlan: 1 } }
      );
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: "Failed to load profile" });
  }
});

// PUT /api/profile
router.put("/", async (req, res) => {
  try {
    const { name, image, businessName } = req.body;

    if (!name || name.trim().length < 2) {
      return res.status(400).json({ message: "Name must be at least 2 characters" });
    }

    const update = { name: name.trim(), updatedAt: new Date() };
    if (typeof image === "string" && image.startsWith("http")) update.image = image;
    if (req.user.role === "vendor" && typeof businessName === "string") {
      update.businessName = businessName.trim();
    }

    await getDB()
      .collection("users")
      .updateOne({ _id: new ObjectId(req.user.id) }, { $set: update });

    res.json({ message: "Profile updated successfully" });
  } catch (error) {
    res.status(500).json({ message: "Failed to update profile" });
  }
});

module.exports = router;