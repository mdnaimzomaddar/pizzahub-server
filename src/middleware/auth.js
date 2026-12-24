const { ObjectId } = require("mongodb");
const { connectDB } = require("../config/db");

let jwks;

// Better Auth-এর পাবলিক কি তালিকা ক্যাশ করার ফাংশন
async function getJwks() {
  const { createRemoteJWKSet } = await import("jose");
  
  // Better Auth ডিফল্টভাবে BETTER_AUTH_URL ব্যবহার করে, CLIENT_URL নয়
  const authUrl = process.env.BETTER_AUTH_URL || process.env.CLIENT_URL;
  const jwksUrl = new URL(`${authUrl}/api/auth/jwks`);
  
  if (!jwks) {
    jwks = createRemoteJWKSet(jwksUrl);
  }
  return jwks;
}

// টোকেন যাচাই করার মিডলওয়্যার (যোজন: রি-ট্রাই সহ)
async function verifyToken(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Unauthorized: token missing" });
    }
    const token = header.split(" ")[1];

    const { jwtVerify } = await import("jose");

    // কোল্ড স্টার্ট বা নেটওয়ার্ক ডিলে হ্যান্ডেল করার জন্য ট্রাই-ক্যাচ
    let jwksKeySet;
    try {
      jwksKeySet = await getJwks();
    } catch (jwksError) {
      // ক্যাশ রিসেট করে আবার চেষ্টা করবে (Rertry)
      jwks = null;
      jwksKeySet = await getJwks();
    }

    const authUrl = process.env.BETTER_AUTH_URL || process.env.CLIENT_URL;
    const { payload } = await jwtVerify(token, jwksKeySet, {
      issuer: authUrl,
      audience: authUrl,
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

    if (user.isBlocked) {
      return res.status(403).json({ message: "Your account is blocked" });
    }

req.user = {
  id: user._id.toString(),
  dbId: user._id,               
  name: user.name,
  email: user.email,
  role: user.role,
};
    next();
  } catch (error) {
    // সার্ভার কনসোলে আসল এরর দেখাবে যাতে ডিবাগ করা সহজ হয়
    console.error("JWT Verification Error:", error.message);
    
    if (error.code === 'ERR_JWT_EXPIRED') {
      return res.status(401).json({ message: "Token expired, please login again" });
    }
    
    return res.status(401).json({ message: "Unauthorized: invalid or expired token" });
  }
}

// রোল ভিত্তিক অ্যাক্সেস কন্ট্রোল
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden: you do not have access" });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole };