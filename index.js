const express = require("express");
const { Client, middleware } = require("@line/bot-sdk");
const cron = require("node-cron");
require("dotenv").config();

const app = express();

const config = {
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
  channelSecret: process.env.LINE_CHANNEL_SECRET,
};

const client = new Client(config);

// ─── Menus ────────────────────────────────────────────────────────────────────
const RESTAURANTS = {
  1: {
    name: "Balance Express",
    emoji: "🥑",
    url: "https://food.bolt.eu/en/15/p/152823-balance-express",
    menu: [
      { item: "Double Espresso", price: 7.5 },
      { item: "Double Americano", price: 8.0 },
      { item: "Cappuccino", price: 7.0 },
      { item: "Double Cappuccino", price: 9.0 },
      { item: "Latte", price: 9.0 },
      { item: "Flat White", price: 9.0 },
      { item: "Iced Latte", price: 9.5 },
      { item: "Iced Americano", price: 8.0 },
      { item: "Matcha Tea", price: 14.0 },
      { item: "Warm Matcha Latte", price: 15.8 },
      { item: "Cold Matcha Latte", price: 15.2 },
      { item: "Cold Raspberry Matcha Latte", price: 18.0 },
      { item: "Ice Cream Matcha Latte", price: 22.0 },
      { item: "Chocolate Milkshake", price: 14.0 },
      { item: "Strawberry Milkshake", price: 14.0 },
      { item: "Vanilla Milkshake", price: 14.0 },
      { item: "Ice Cream Coffee", price: 13.95 },
      { item: "Orange Juice", price: 11.95 },
      { item: "Hibiscus Raspberry Tea", price: 8.5 },
      { item: "Mint Lemon Water", price: 5.95 },
      { item: "Tea", price: 5.5 },
    ],
  },
  2: {
    name: "Meama Collect Bukia",
    emoji: "☕",
    url: "https://food.bolt.eu/en/15/p/55165-meama-collect-bukia",
    menu: [
      { item: "Americano", price: 5.45 },
      { item: "American (Filter)", price: 3.95 },
      { item: "Lungo", price: 2.95 },
      { item: "Latte", price: 6.95 },
      { item: "Cappuccino", price: 6.95 },
      { item: "Hot Caramel Macchiato", price: 7.95 },
      { item: "Strawberry Warm Latte", price: 8.95 },
      { item: "Mocha Macchiato", price: 9.95 },
      { item: "Hot Chocolate", price: 6.95 },
      { item: "Matcha Latte", price: 8.95 },
      { item: "Salted Pistachio Hot Latte", price: 7.95 },
      { item: "Hot Berry Tea", price: 5.95 },
      { item: "Tea", price: 3.95 },
      { item: "Iced Americano", price: 6.95 },
      { item: "Iced Latte", price: 7.95 },
      { item: "Iced Caramel Macchiato", price: 9.95 },
      { item: "Iced Mocha", price: 9.95 },
      { item: "Salted Pistachio Iced Latte", price: 7.95 },
      { item: "Biscolato", price: 9.95 },
      { item: "Espresso & Tonic", price: 8.95 },
      { item: "Caramel Banana Frappe", price: 9.95 },
      { item: "Chocolate Banana Frappe", price: 9.95 },
      { item: "Protein Shake", price: 9.5 },
      { item: "Hibiscus Smoothie", price: 8.95 },
      { item: "Tiramisu Latte", price: 7.95 },
      { item: "Irish Coffee", price: 7.95 },
    ],
  },
  3: {
    name: "DRO Marjanishvili",
    emoji: "🥦",
    url: "https://food.bolt.eu/en/15/p/108426-dro-marjanishvili",
    menu: [
      { item: "Espresso", price: 5.88 },
      { item: "Double Espresso", price: 9.88 },
      { item: "Americano", price: 6.88 },
      { item: "Double Americano", price: 9.88 },
      { item: "Cappuccino", price: 7.88 },
      { item: "Double Cappuccino", price: 9.88 },
      { item: "Latte", price: 8.88 },
      { item: "Double Latte", price: 10.88 },
      { item: "Flat White", price: 7.88 },
      { item: "Cold Americano", price: 8.88 },
      { item: "Cold Latte", price: 10.88 },
      { item: "Show Time Juice (strawberry, banana, apple)", price: 9.88 },
      { item: "Wake Up Juice (berries, banana, apple)", price: 9.88 },
      { item: "Orange Juice", price: 10.88 },
      { item: "Chocolate Protein Shake", price: 10.88 },
      { item: "Strawberry Protein Shake", price: 10.88 },
      { item: "Vanilla Protein Shake", price: 10.88 },
      { item: "Water", price: 2.0 },
    ],
  },
};

function buildMenuText(num) {
  const r = RESTAURANTS[num];
  const lines = r.menu.map((m, i) => `  ${i + 1}. ${m.item} — ${m.price}₾`);
  return `${r.emoji} ${r.name}\n${lines.join("\n")}`;
}

function fuzzyFindItem(restaurantNum, query) {
  const menu = RESTAURANTS[restaurantNum].menu;
  const q = query.toLowerCase();
  let match = menu.find((m) => m.item.toLowerCase() === q);
  if (match) return match;
  match = menu.find((m) => m.item.toLowerCase().includes(q));
  if (match) return match;
  const words = q.split(/\s+/);
  match = menu.find((m) =>
    words.some((w) => w.length > 2 && m.item.toLowerCase().includes(w))
  );
  return match || null;
}

// ─── State ────────────────────────────────────────────────────────────────────
let orders = {};
let knownGroups = new Set();
let adminUserId = process.env.ADMIN_USER_ID || null;

function resetOrders(groupId) { orders[groupId] = {}; }

function buildSummary(groupId) {
  const entries = Object.values(orders[groupId] || {});
  if (entries.length === 0) return "📋 No orders yet.";

  const byRestaurant = {};
  let grandTotal = 0;
  entries.forEach(({ name, restaurant, item, price }) => {
    if (!byRestaurant[restaurant]) byRestaurant[restaurant] = [];
    byRestaurant[restaurant].push({ name, item, price });
    grandTotal += price;
  });

  const lines = [`☕ Order Summary (${entries.length} orders)\n`];
  Object.entries(byRestaurant).forEach(([rest, items]) => {
    const restTotal = items.reduce((s, i) => s + i.price, 0);
    lines.push(`${rest} — ${restTotal.toFixed(2)}₾`);
    items.forEach(({ name, item, price }) =>
      lines.push(`  • ${name}: ${item} (${price}₾)`)
    );
    lines.push("");
  });
  lines.push(`💰 Grand Total: ${grandTotal.toFixed(2)}₾`);
  return lines.join("\n");
}

async function getUserName(userId, groupId) {
  try {
    const p = groupId
      ? await client.getGroupMemberProfile(groupId, userId)
      : await client.getProfile(userId);
    return p.displayName;
  } catch { return "Unknown"; }
}

// ─── Daily Reminder ───────────────────────────────────────────────────────────
cron.schedule(process.env.REMINDER_CRON || "0 9 * * 1-5", async () => {
  const msg = [
    "☕ Good morning! Time to order!\n",
    "Pick a restaurant:",
    `1️⃣ Balance Express 🥑\n   ${RESTAURANTS[1].url}`,
    `2️⃣ Meama Collect Bukia ☕\n   ${RESTAURANTS[2].url}`,
    `3️⃣ DRO Marjanishvili 🥦\n   ${RESTAURANTS[3].url}\n`,
    "Type !menu 1 / 2 / 3 to see drinks.",
    "Then order like:  2 Iced Latte  or  1 Matcha Latte",
    "Type !summary to check orders | !close to finalize",
  ].join("\n");

  for (const groupId of knownGroups) {
    resetOrders(groupId);
    try { await client.pushMessage(groupId, { type: "text", text: msg }); }
    catch (e) { console.error("[CRON]", e.message); }
  }
});

// ─── Webhook ──────────────────────────────────────────────────────────────────
app.post("/webhook", middleware(config), async (req, res) => {
  res.sendStatus(200);
  await Promise.all(req.body.events.map(handleEvent));
});

async function handleEvent(event) {
  if (event.type !== "message" || event.message.type !== "text") return;

  const { replyToken, source, message } = event;
  const text = message.text.trim();
  const userId = source.userId;
  const groupId = source.groupId || null;

  if (groupId) knownGroups.add(groupId);

  // DM: set admin
  if (!groupId && text.toLowerCase() === "!setadmin") {
    adminUserId = userId;
    return client.replyMessage(replyToken, {
      type: "text",
      text: `✅ You're now admin! Your ID: ${userId}`,
    });
  }
  if (!groupId) return;

  const lower = text.toLowerCase();

  // !menu [1|2|3]
  const menuMatch = lower.match(/^!menu\s+([123])$/);
  if (menuMatch)
    return client.replyMessage(replyToken, {
      type: "text",
      text: buildMenuText(parseInt(menuMatch[1])),
    });

  // !summary
  if (lower === "!summary")
    return client.replyMessage(replyToken, { type: "text", text: buildSummary(groupId) });

  // !close
  if (lower === "!close") {
    const summary = buildSummary(groupId);
    await client.replyMessage(replyToken, { type: "text", text: `🔒 Orders closed!\n\n${summary}` });
    if (adminUserId) {
      try {
        const p = await client.getGroupMemberProfile(groupId, userId);
        await client.pushMessage(adminUserId, {
          type: "text",
          text: `📩 Closed by ${p.displayName}\n\n${summary}`,
        });
      } catch (e) { console.error("[!close]", e.message); }
    }
    resetOrders(groupId);
    return;
  }

  // !reset
  if (lower === "!reset") {
    resetOrders(groupId);
    return client.replyMessage(replyToken, { type: "text", text: "🗑️ All orders cleared." });
  }

  // !help
  if (lower === "!help")
    return client.replyMessage(replyToken, {
      type: "text",
      text: "How to order:\n  [1/2/3] [item name]\n  e.g. 2 Iced Latte\n  e.g. 1 Matcha Latte\n  e.g. 3 Cappuccino\n\n!menu 1/2/3 — see menu\n!summary — current orders\n!close — finalize & DM admin\n!reset — clear orders",
    });

  // Order: "[1|2|3] item name"
  const orderMatch = text.match(/^([123])\s+(.+)$/);
  if (orderMatch) {
    const num = parseInt(orderMatch[1]);
    const query = orderMatch[2].trim();
    const restaurant = RESTAURANTS[num];
    const found = fuzzyFindItem(num, query);

    if (!found)
      return client.replyMessage(replyToken, {
        type: "text",
        text: `❌ "${query}" not found at ${restaurant.name}.\nType !menu ${num} to browse.`,
      });

    const name = await getUserName(userId, groupId);
    if (!orders[groupId]) orders[groupId] = {};
    orders[groupId][userId] = {
      name,
      restaurant: `${restaurant.emoji} ${restaurant.name}`,
      item: found.item,
      price: found.price,
    };

    const count = Object.keys(orders[groupId]).length;
    return client.replyMessage(replyToken, {
      type: "text",
      text: `✅ ${name}: ${found.item} @ ${restaurant.name} — ${found.price}₾\n(${count} order${count !== 1 ? "s" : ""} so far)`,
    });
  }
}

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Bot running on port ${PORT}`));
