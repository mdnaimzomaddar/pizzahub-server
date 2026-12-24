const express = require("express");
const { ObjectId } = require("mongodb");
const { connectDB, getDB } = require("../config/db");
const stripe = require("../config/stripe");
const { verifyToken, requireRole } = require("../middleware/auth");

const router = express.Router();

// শুধু login করা vendor
router.use(verifyToken, requireRole("vendor"));

function isPremium(user) {
  return (
    user.subscriptionPlan === "premium" &&
    (!user.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date())
  );
}

// GET /api/payment/status : আমার বর্তমান plan
router.get("/status", async (req, res) => {
  try {
    const user = await getDB().collection("users").findOne({ _id: req.user.dbId });
    res.json({
      plan: isPremium(user) ? "premium" : "free",
      expiresAt: user.subscriptionExpiresAt || null,
    });
  } catch (error) {
    console.error("payment status error:", error);
    res.status(500).json({ message: "Failed to load subscription" });
  }
});

// POST /api/payment/create-checkout-session
router.post("/create-checkout-session", async (req, res) => {
  try {
    const user = await getDB().collection("users").findOne({ _id: req.user.dbId });

    if (isPremium(user)) {
      return res.status(400).json({ message: "You are already a Premium vendor" });
    }

    // vendorId আসে token থেকে, client থেকে না। তাই অন্যের জন্য session বানানো যায় না
    const vendorId = req.user.id;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: user.email,
      client_reference_id: vendorId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: 1000, // $10.00
            recurring: { interval: "month" },
            product_data: { name: "PizzaHub Premium (Monthly)" },
          },
        },
      ],
      metadata: { vendorId },
      subscription_data: { metadata: { vendorId } },
      success_url: `${process.env.CLIENT_URL}/payment/success`,
      cancel_url: `${process.env.CLIENT_URL}/payment/cancel`,
    });

    res.json({ url: session.url });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Could not start payment" });
  }
});

// POST /api/payment/cancel-subscription
router.post("/cancel-subscription", async (req, res) => {
  try {
    const transaction = await getDB()
      .collection("transactions")
      .findOne(
        { vendorId: req.user.dbId, status: "paid" },
        { sort: { createdAt: -1 } }
      );

    if (!transaction || !transaction.stripeSubscriptionId) {
      return res.status(400).json({ message: "No active subscription found" });
    }

    // Stripe বাতিল করলে webhook (customer.subscription.deleted) এসে plan free করবে
    await stripe.subscriptions.cancel(transaction.stripeSubscriptionId);
    res.json({ message: "Subscription cancelled. Your plan will switch to Free shortly." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to cancel subscription" });
  }
});

// GET /api/payment/latest : আমার সবচেয়ে সাম্প্রতিক সফল পেমেন্ট
router.get("/latest", async (req, res) => {
  try {
    const t = await getDB()
      .collection("transactions")
      .findOne(
        { vendorId: req.user.dbId, status: "paid" },
        { sort: { createdAt: -1 } }
      );
    res.json(
      t
        ? {
            amount: t.amount,
            currency: t.currency,
            plan: t.plan,
            transactionId: t.stripeSessionId,
            createdAt: t.createdAt,
          }
        : null
    );
  } catch (error) {
    res.status(500).json({ message: "Failed to load payment" });
  }
});

module.exports = router;