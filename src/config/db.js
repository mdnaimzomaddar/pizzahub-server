const { MongoClient } = require("mongodb");

const client = new MongoClient(process.env.MONGODB_URI);
let db;
let connecting;

async function connectDB() {
  if (db) return db;                       

  if (!connecting) {
    connecting = client
      .connect()
      .then(() => {
        db = client.db("pizzahub");
        console.log("MongoDB connected");
        return db;
      })
      .catch((err) => {
        connecting = null;                 
        throw err;
      });
  }
  return connecting;
}

function getDB() {
  if (!db) throw new Error("Database not connected");
  return db;
}

module.exports = { connectDB, getDB };