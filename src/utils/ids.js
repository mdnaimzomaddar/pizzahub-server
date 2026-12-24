const { ObjectId } = require("mongodb");

function toDbId(id) {
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id) ? new ObjectId(id) : id;
}

module.exports = { toDbId };