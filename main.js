// app.js
require("dotenv").config();
const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");
const os = require("os");

const app = express();
app.use(express.json());

// --- Config ---
const PORT = process.env.PORT || 3000;
const MONGO_DB_SERVER = process.env.MONGO_DB_SERVER || null;

// --- Seed data ---
const seedProducts = [
  { name: "iPhone 14", price: 999, color: "Black", desc: "Latest Apple iPhone 14" },
  { name: "iPhone 14 Pro", price: 1199, color: "Silver", desc: "Apple iPhone 14 Pro with A16 Bionic" },
  { name: "iPhone 13", price: 799, color: "Red", desc: "Previous generation iPhone 13" },
  { name: "MacBook Pro", price: 1999, color: "Space Gray", desc: "Apple MacBook Pro 14-inch M1 Pro" },
  { name: "iPad Air", price: 599, color: "Blue", desc: "Apple iPad Air with M1 chip" }
];

// --- State ---
let dbClient = null;
let dbError = null;
let collection = null;
let inMemoryProducts = seedProducts.map((p, idx) => ({
  id: String(idx + 1),
  ...p
}));

// --- DB Setup ---
async function initDB() {
  if (!MONGO_DB_SERVER) {
    console.log("MONGO_DB_SERVER not set -> using in-memory data.");
    return;
  }
  try {
    dbClient = new MongoClient(`mongodb://${MONGO_DB_SERVER}:27017`, {
      serverSelectionTimeoutMS: 2000
    });
    await dbClient.connect();
    const db = dbClient.db("productsdb");
    collection = db.collection("products");

    // Check if collection is empty, then seed
    const count = await collection.countDocuments();
    if (count === 0) {
      await collection.insertMany(seedProducts);
      console.log("Seeded products into MongoDB.");
    }
    console.log("Connected to MongoDB server:", MONGO_DB_SERVER);
  } catch (err) {
    dbError = err.message;
    console.error("Failed to connect to DB:", dbError);
  }
}

// --- Middleware for DB error handling ---
app.use((req, res, next) => {
  if (MONGO_DB_SERVER && dbError) {
    return res.status(500).json({ error: `Can't connect to db server: ${MONGO_DB_SERVER}` });
  }
  next();
});

// --- Routes ---
app.get("/", (req, res) => {
  res.json({
    message: "Welcome to the Products API",
    hostname: os.hostname(),
    products_link: "/products"
  });
});

// Validation helper
function validateProduct(data, partial = false) {
  const { name, price, color, desc } = data;
  if (!partial) {
    if (!name || !price || !color || !desc) return false;
  }
  if (price && typeof price !== "number") return false;
  return true;
}

// CRUD: GET all
app.get("/products", async (req, res) => {
  if (!MONGO_DB_SERVER) {
    return res.json(inMemoryProducts);
  }
  const products = await collection.find().toArray();
  res.json(products);
});

// CRUD: GET one
app.get("/products/:id", async (req, res) => {
  const id = req.params.id;
  if (!MONGO_DB_SERVER) {
    const product = inMemoryProducts.find(p => p.id === id);
    return product ? res.json(product) : res.status(404).json({ error: "Not found" });
  }
  try {
    const product = await collection.findOne({ _id: new ObjectId(id) });
    if (!product) return res.status(404).json({ error: "Not found" });
    res.json(product);
  } catch {
    res.status(400).json({ error: "Invalid ID format" });
  }
});

// CRUD: POST
app.post("/products", async (req, res) => {
  if (!validateProduct(req.body)) return res.status(400).json({ error: "Invalid product" });

  if (!MONGO_DB_SERVER) {
    const newProduct = { id: String(inMemoryProducts.length + 1), ...req.body };
    inMemoryProducts.push(newProduct);
    return res.status(201).json(newProduct);
  }
  const result = await collection.insertOne(req.body);
  res.status(201).json({ _id: result.insertedId, ...req.body });
});

// CRUD: PUT (replace)
app.put("/products/:id", async (req, res) => {
  if (!validateProduct(req.body)) return res.status(400).json({ error: "Invalid product" });
  const id = req.params.id;

  if (!MONGO_DB_SERVER) {
    const index = inMemoryProducts.findIndex(p => p.id === id);
    if (index === -1) return res.status(404).json({ error: "Not found" });
    inMemoryProducts[index] = { id, ...req.body };
    return res.json(inMemoryProducts[index]);
  }
  try {
    const result = await collection.findOneAndReplace({ _id: new ObjectId(id) }, req.body, { returnDocument: "after" });
    if (!result.value) return res.status(404).json({ error: "Not found" });
    res.json(result.value);
  } catch {
    res.status(400).json({ error: "Invalid ID format" });
  }
});

// CRUD: PATCH (partial update)
app.patch("/products/:id", async (req, res) => {
  if (!validateProduct(req.body, true)) return res.status(400).json({ error: "Invalid product" });
  const id = req.params.id;

  if (!MONGO_DB_SERVER) {
    const product = inMemoryProducts.find(p => p.id === id);
    if (!product) return res.status(404).json({ error: "Not found" });
    Object.assign(product, req.body);
    return res.json(product);
  }
  try {
    const result = await collection.findOneAndUpdate({ _id: new ObjectId(id) }, { $set: req.body }, { returnDocument: "after" });
    if (!result.value) return res.status(404).json({ error: "Not found" });
    res.json(result.value);
  } catch {
    res.status(400).json({ error: "Invalid ID format" });
  }
});

// CRUD: DELETE
app.delete("/products/:id", async (req, res) => {
  const id = req.params.id;
  if (!MONGO_DB_SERVER) {
    const index = inMemoryProducts.findIndex(p => p.id === id);
    if (index === -1) return res.status(404).json({ error: "Not found" });
    const deleted = inMemoryProducts.splice(index, 1);
    return res.json(deleted[0]);
  }
  try {
    const result = await collection.findOneAndDelete({ _id: new ObjectId(id) });
    if (!result.value) return res.status(404).json({ error: "Not found" });
    res.json(result.value);
  } catch {
    res.status(400).json({ error: "Invalid ID format" });
  }
});

// --- Start server ---
app.listen(PORT, async () => {
  await initDB();
  console.log(`Server running on port ${PORT}`);
});