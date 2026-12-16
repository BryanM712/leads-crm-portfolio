const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");

const clients = new Map();

router.get("/", (req, res) => {
  const token = req.query.token || (req.cookies && req.cookies.token);
  if (!token) return res.status(401).send("Unauthorized");
  
  let user;
  try {
    user = jwt.verify(token, process.env.JWT_SECRET || "secret123");
  } catch (err) {
    return res.status(401).send("Invalid token");
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const clientId = Date.now() + "_" + Math.random();
  const client = { id: clientId, userId: user.id, res };
  clients.set(clientId, client);

  res.write("data: " + JSON.stringify({type: "connected"}) + "\n\n");

  req.on("close", () => {
    clients.delete(clientId);
  });
});

function broadcastEvent(userId, type, payload) {
  for (const [id, client] of clients) {
    if (client.userId === userId) {
      client.res.write("data: " + JSON.stringify({ type, payload }) + "\n\n");
    }
  }
}

module.exports = { router, broadcastEvent };
