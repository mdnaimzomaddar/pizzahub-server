const { ObjectId } = require("mongodb");
const { connectDB } = require("../config/db");
const stripe = require("../config/stripe");
const { toDbId } = require("../utils/ids");

// subscription এর মেয়াদ শেষের তারিখ বের করা
async function getPeriodEnd(subscriptionId) {
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const seconds = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
  return new Date(seconds * 1000);
}

async function webhookHandler(req, res) {
  let event;

  // ধাপ ১: সত্যিই Stripe পাঠিয়েছে কিনা যাচাই (signature)
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    console.error("Webhook signature failed:", error.message);
    return res.status(400).send("Webhook signature verification failed");
  }

  const db = await connectDB();

  try {
    // ধাপ ২: পেমেন্ট সফল হলে Premium চালু
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;

      if (session.payment_status === "paid") {
        // একই event দুইবার এলে দুইবার সেভ হবে না
        const exists = await db
          .collection("transactions")
          .findOne({ stripeSessionId: session.id });

        if (!exists) {
          toDbId(session.metadata.vendorId)
          // const vendorId = new ObjectId(session.metadata.vendorId);
          const expiresAt = await getPeriodEnd(session.subscription);

          await db.collection("users").updateOne(
            { _id: vendorId },
            { $set: { subscriptionPlan: "premium", subscriptionExpiresAt: expiresAt } }
          );

          await db.collection("transactions").insertOne({
            vendorId,
            plan: "premium",
            amount: session.amount_total / 100,
            currency: session.currency,
            stripeSessionId: session.id,
            stripeSubscriptionId: session.subscription,
            status: "paid",
            createdAt: new Date(),
          });
        }
      }
    }

    // ধাপ ৩: প্রতি মাসের নবায়ন সফল হলে মেয়াদ বাড়ানো
    if (event.type === "invoice.paid") {
      const invoice = event.data.object;
      if (invoice.billing_reason === "subscription_cycle") {
        const subId =
          invoice.subscription || invoice.parent?.subscription_details?.subscription;
        const sub = await stripe.subscriptions.retrieve(subId);
        const vendorId = sub.metadata?.vendorId;
        if (vendorId) {
          await db.collection("users").updateOne(
            { _id: toDbId(vendorId) },
            {
              $set: {
                subscriptionPlan: "premium",
                subscriptionExpiresAt: await getPeriodEnd(subId),
              },
            }
          );
        }
      }
    }

    // ধাপ ৪: subscription বাতিল বা মেয়াদ শেষ হলে Free এ নামানো
    if (event.type === "customer.subscription.deleted") {
      const vendorId = event.data.object.metadata?.vendorId;
      if (vendorId) {
        await db.collection("users").updateOne(
          { _id: toDbId(vendorId) },
          { $set: { subscriptionPlan: "free", subscriptionExpiresAt: null } }
        );
      }
    }

    res.json({ received: true });
  } catch (error) {
    console.error("Webhook handling error:", error);
    res.status(500).send("Webhook handler failed");
  }
}

module.exports = webhookHandler;