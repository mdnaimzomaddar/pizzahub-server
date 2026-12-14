const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

let jwks;

// Better Auth এর public key এর তালিকা (token আসল কিনা মেলানোর জন্য)
async function getJwks() {
  const { createRemoteJWKSet } = await import("jose");
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${process.env.CLIENT_URL}/api/auth/jwks`));
  }
  return jwks;
}

// ধাপ ১: token যাচাই করো + ইউজারকে ডাটাবেজ থেকে আনো
async function verifyToken(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Unauthorized: token missing" });
    }
    const token = header.split(" ")[1];

    const { jwtVerify } = await import("jose");
    const { payload } = await jwtVerify(token, await getJwks(), {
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
    console.error("verifyToken failed:", error.code, error.message);
    return res.status(401).json({ message: "Unauthorized: invalid or expired token" });
  }
}

// ধাপ ২: role মেলাও। ব্যবহার: requireRole("admin") বা requireRole("vendor", "admin")
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden: you do not have access" });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole };