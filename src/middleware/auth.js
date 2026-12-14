const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

let jwks;

// Better Auth এর public key এর তালিকা ক্যাশ করার ফাংশন
async function getJwks() {
  const { createRemoteJWKSet } = await import("jose");
  if (!jwks) {
    const jwksUrl = new URL(`${process.env.CLIENT_URL}/api/auth/jwks`);
    jwks = createRemoteJWKSet(jwksUrl);
  }
  return jwks;
}

// ভেরিফাই টোকেন উইথ বেটার এরর হ্যান্ডলিং এবং কোল্ড স্টার্ট সাপোর্ট
async function verifyToken(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Unauthorized: token missing" });
    }
    const token = header.split(" ")[1];

    const { jwtVerify } = await import("jose");
    
    // কোল্ড স্টার্ট বা নেটওয়ার্ক ডিলে হ্যান্ডেল করার জন্য ট্রাই-ক্যাচ
    let jwksKeySet;
    try {
      jwksKeySet = await getJwks();
    } catch (jwksError) {
      // যদি প্রথমবার ফেচ করতে গিয়ে ফেইল করে, ক্যাশ রিসেট করে আবার চেষ্টা করবে (Retry)
      jwks = null;
      const { createRemoteJWKSet } = await import("jose");
      jwksKeySet = createRemoteJWKSet(new URL(`${process.env.CLIENT_URL}/api/auth/jwks`));
    }

    const { payload } = await jwtVerify(token, jwksKeySet, {
      issuer: process.env.CLIENT_URL,
      audience: process.env.CLIENT_URL,
    });

    const userId = payload.sub || payload.id;
    const users = getDB().collection("users");

    let user = null;
    if (ObjectId.isValid(userId)) {
      user = await users.findOne({ _id: new ObjectId(userId) });
    }
    if (!user) {
      user = await users.findOne({ _id: userId });
    }
    if (!user) {
      return res.status(401).json({ message: "Unauthorized: user not found" });
    }

    // blocked ইউজার কোনো protected কাজ করতে পারবে না
    if (user.isBlocked) {
      return res.status(403).json({ message: "Your account is blocked" });
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };
    next();
  } catch (error) {
    // ডিবাগ করার জন্য সার্ভার কনসোলে আসল এরর প্রিন্ট হবে
    console.error("JWT Verification Error:", error.message);
    
    if (error.code === 'ERR_JWT_EXPIRED') {
      return res.status(401).json({ message: "Token expired, please login again" });
    }
    
    return res.status(401).json({ message: "Unauthorized: invalid or expired token" });
  }
}

// রোল চেকার ফাংশন
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden: you do not have access" });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole };