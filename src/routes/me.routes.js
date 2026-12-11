const express = require("express");
const { verifyToken } = require("../middleware/auth");

const router = express.Router();

// GET /api/me : লগইন করা ইউজার কে, server সেটা বলে দেবে
router.get("/", verifyToken, (req, res) => {
  res.json({ message: "Token verified", user: req.user });
});

module.exports = router;