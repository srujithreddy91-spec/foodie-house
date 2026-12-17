import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const money = (value) => "₹" + Number(value || 0).toLocaleString("en-IN");
let db = null;
let menu = [];
let cart = new Map();
let activeCategory = "all";

function setMessage(id, message, type = "success") {
  const el = $(id);
  if (!el) return;
  el.textContent = message;
  el.className = "form-message " + (type === "error" ? "message-error" : "message-success");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

function showConfigError() {
  $("connectionMessage").textContent = "Add your Supabase Project URL and publishable key in config.js, then reload.";
  $("menuGrid").innerHTML = '<p class="empty-state">Supabase is not configured yet. Follow SETUP.txt to connect your database.</p>';
}

async function init() {
  if (!SUPABASE_URL.startsWith("https://") || SUPABASE_ANON_KEY.includes("YOUR_")) {
    showConfigError();
    return;
  }

  db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data, error } = await db.from("menu_items").select("id,name,description,category,food_type,price,image_url,is_available").eq("is_available", true).order("category").order("name");
  if (error) {
    $("connectionMessage").textContent = "Could not load menu: " + error.message;
    $("menuGrid").innerHTML = '<p class="empty-state">Menu could not load. Check the database setup.</p>';
    return;
  }
  menu = data || [];
  $("connectionMessage").textContent = "Menu connected. Orders and bookings go to the restaurant team.";
  renderFilters();
  renderMenu();
  setMinimumDate();
}

function renderFilters() {
  const categories = [...new Set(menu.map(item => item.category))];
  $("categoryFilters").innerHTML = `<button class="filter ${activeCategory === "all" ? "active" : ""}" data-category="all">All</button>` + categories.map(category => `<button class="filter ${activeCategory === category ? "active" : ""}" data-category="${escapeHTML(category)}">${escapeHTML(category)}</button>`).join("");
}

function renderMenu(query = "") {
  const q = query.toLowerCase().trim();
  const items = menu.filter(item => {
    const categoryOk = activeCategory === "all" || item.category === activeCategory;
    const text = `${item.name} ${item.description} ${item.category} ${item.food_type}`.toLowerCase();
    return categoryOk && (!q || text.includes(q));
  });
  if (!items.length) {
    $("menuGrid").innerHTML = '<p class="empty-state">No matching dishes. Try another search.</p>';
    return;
  }
  $("menuGrid").innerHTML = items.map(item => {
    const qty = cart.get(item.id)?.quantity || 0;
    return `<article class="food-card">
      <img src="${escapeHTML(item.image_url || "")}" alt="${escapeHTML(item.name)}" loading="lazy" onerror="this.src='https://images.unsplash.com/photo-1547592180-85f173990554?w=700'">
      <div class="food-info"><span>${escapeHTML(item.category)} · ${escapeHTML(item.food_type)}</span>
      <h3>${escapeHTML(item.name)}</h3><p>${escapeHTML(item.description || "Fresh and delicious.")}</p>
      <strong>${money(item.price)}</strong>
      <button class="add-cart" data-add="${item.id}">${qty ? `Added (${qty}) · Add more` : "Add to cart +"}</button></div>
    </article>`;
  }).join("");
}

$("categoryFilters").addEventListener("click", event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  activeCategory = button.dataset.category;
  renderFilters();
  renderMenu($("searchInput").value);
});

$("menuGrid").addEventListener("click", event => {
  const button = event.target.closest("[data-add]");
  if (!button) return;
  const item = menu.find(row => row.id === button.dataset.add);
  if (!item) return;
  const existing = cart.get(item.id);
  cart.set(item.id, { item, quantity: (existing?.quantity || 0) + 1 });
  renderMenu($("searchInput").value);
  renderCart();
});

function renderCart() {
  const lines = [...cart.values()];
  const count = lines.reduce((sum, row) => sum + row.quantity, 0);
  const total = lines.reduce((sum, row) => sum + Number(row.item.price) * row.quantity, 0);
  $("cartCount").textContent = count;
  $("cartTotal").textContent = money(total);
  if (!lines.length) {
    $("cartLines").innerHTML = '<p class="empty-state">Your cart is empty. Add a dish from the menu.</p>';
    return;
  }
  $("cartLines").innerHTML = lines.map(({item, quantity}) => `<div class="cart-line">
    <div><strong>${escapeHTML(item.name)}</strong><small>${money(item.price)} each · ${money(item.price * quantity)}</small></div>
    <div class="qty-controls"><button data-minus="${item.id}" aria-label="Decrease">−</button><strong>${quantity}</strong><button data-plus="${item.id}" aria-label="Increase">+</button><button data-remove="${item.id}" aria-label="Remove">×</button></div>
  </div>`).join("");
}

$("cartLines").addEventListener("click", event => {
  const id = event.target.dataset.plus || event.target.dataset.minus || event.target.dataset.remove;
  if (!id || !cart.has(id)) return;
  const row = cart.get(id);
  if (event.target.dataset.plus) row.quantity += 1;
  if (event.target.dataset.minus) row.quantity -= 1;
  if (event.target.dataset.remove || row.quantity <= 0) cart.delete(id);
  else cart.set(id, row);
  renderCart();
  renderMenu($("searchInput").value);
});

$("openCart").addEventListener("click", () => $("cartOverlay").hidden = false);
$("closeCart").addEventListener("click", () => $("cartOverlay").hidden = true);
$("cartOverlay").addEventListener("click", event => {
  if (event.target.id === "cartOverlay") $("cartOverlay").hidden = true;
});

$("orderType").addEventListener("change", () => {
  const isDineIn = $("orderType").value === "dine_in";
  $("orderTableLabel").hidden = !isDineIn;
  $("orderTable").required = isDineIn;
});

$("searchForm").addEventListener("submit", event => {
  event.preventDefault();
  const query = $("searchInput").value.trim();
  if (!query) {
    $("assistantAnswer").hidden = true;
    activeCategory = "all";
    renderFilters();
    renderMenu();
    return;
  }
  const normalized = query.toLowerCase();
  const budgetMatch = normalized.match(/(?:under|below|up to|within|budget|₹|rs\.?)[^0-9]*(\d+)/i);
  const budget = budgetMatch ? Number(budgetMatch[1]) : null;
  const vegOnly = /\b(veg|vegetarian|vegan)\b/.test(normalized) && !/non.?veg/.test(normalized);
  const nonVegOnly = /non.?veg|chicken|mutton|fish|egg/.test(normalized);
  let suggestions = menu.filter(item => {
    if (budget !== null && Number(item.price) > budget) return false;
    if (vegOnly && !["vegetarian", "vegan"].includes(String(item.food_type).toLowerCase())) return false;
    if (nonVegOnly && String(item.food_type).toLowerCase() !== "non-vegetarian") return false;
    return true;
  });
  const terms = normalized.split(/[^a-z0-9]+/).filter(word => word.length > 1 && !["i","want","food","some","under","below","with","for","the","and","please","show","me"].includes(word) && !/^\d+$/.test(word));
  suggestions = suggestions.map(item => {
    const text = `${item.name} ${item.category} ${item.description} ${item.food_type}`.toLowerCase();
    const score = terms.reduce((n, term) => n + (text.includes(term) ? 2 : 0), 0);
    return {...item, score};
  }).filter(item => terms.length === 0 || item.score > 0).sort((a,b) => b.score - a.score).slice(0,5);
  $("assistantAnswer").hidden = false;
  $("assistantAnswer").textContent = suggestions.length
    ? `🤖 Foodie Assistant: ${suggestions.map(item => `${item.name} (${money(item.price)})`).join(" · ")}`
    : "🤖 Foodie Assistant: I couldn't find a menu match. Try a dish name, cuisine or a different budget.";
  activeCategory = "all";
  renderFilters();
  renderMenu(query);
  document.getElementById("menu").scrollIntoView({behavior:"smooth"});
});

$("checkoutForm").addEventListener("submit", async event => {
  event.preventDefault();
  const submittedForm = event.currentTarget;
  if (!cart.size) {
    setMessage("checkoutMessage", "Your cart is empty.", "error");
    return;
  }
  const form = new FormData(submittedForm);
  const orderType = form.get("order_type");
  const items = [...cart.values()].map(row => ({menu_item_id: row.item.id, quantity: row.quantity}));
  const button = $("placeOrderButton");
  button.disabled = true;
  button.textContent = "Submitting order…";
  setMessage("checkoutMessage", "Sending your order to the restaurant…");
  const {data, error} = await db.rpc("place_order", {
    p_customer_name: form.get("customer_name"),
    p_phone: form.get("phone"),
    p_order_type: orderType,
    p_table_number: orderType === "dine_in" ? form.get("table_number") : null,
    p_notes: form.get("notes") || "",
    p_items: items
  });
  button.disabled = false;
  button.textContent = "Place order";
  if (error) {
    setMessage("checkoutMessage", error.message, "error");
    return;
  }
  cart.clear();
  renderCart();
  submittedForm.reset();
  $("orderTableLabel").hidden = false;
  $("orderTable").required = true;
  setMessage("checkoutMessage", `Order placed! Your order number is ${data.order_number}. Keep this number and your phone number to track it.`);
  const result = `Your Foodie House order #${data.order_number} is received. Total: ${money(data.total)}.`;
  alert(result);
});

// Capture the form before awaiting: Event.currentTarget is null outside dispatch.
$("bookingForm").addEventListener("submit", async event => {
  event.preventDefault();
  const bookingForm = event.currentTarget;
  const button = bookingForm.querySelector('button[type="submit"]');
  if (button.disabled) return;
  if (!db) {
    setMessage("bookingMessage", "Connection unavailable. Please reload and try again.", "error");
    return;
  }
  const form = new FormData(bookingForm);
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Sending request…";
  setMessage("bookingMessage", "Sending your reservation request…");
  try {
    const {data, error} = await db.rpc("create_booking", {
      p_customer_name: form.get("customer_name"),
      p_phone: form.get("phone"),
      p_table_number: form.get("table_number"),
      p_guests: Number(form.get("guests")),
      p_booking_date: form.get("booking_date"),
      p_booking_time: form.get("booking_time"),
      p_email: String(form.get("email") || "").trim(),
      p_notes: form.get("notes") || ""
    });
    if (error) throw error;
    if (!data || !data.booking_id) {
      setMessage("bookingMessage", "Reservation confirmation was not received. Check with the restaurant before submitting again.", "error");
      return;
    }
    bookingForm.reset();
    setMinimumDate();
    setMessage("bookingMessage", "Reservation request received. Awaiting restaurant confirmation.");
  } catch (error) {
    setMessage("bookingMessage", error?.message || "Could not confirm the reservation. Please check with the restaurant before retrying.", "error");
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
});

$("serviceForm").addEventListener("submit", async event => {
  event.preventDefault();
  const submittedForm = event.currentTarget;
  const form = new FormData(submittedForm);
  const request = {
    customer_name: form.get("customer_name"),
    table_number: form.get("table_number"),
    request_type: form.get("request_type"),
    message: form.get("message") || ""
  };
  const {error} = await db.from("service_requests").insert(request);
  if (error) {
    setMessage("serviceMessage", error.message, "error");
    return;
  }
  submittedForm.reset();
  setMessage("serviceMessage", "Your request has been sent to the waiter.");
});

$("trackForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const {data, error} = await db.rpc("track_order", {
    p_order_number: Number(form.get("order_number")),
    p_phone: form.get("phone")
  });
  if (error) {
    setMessage("trackResult", error.message, "error");
    return;
  }
  const items = (data.items || []).map(item => `${escapeHTML(item.name)} × ${item.quantity}`).join(", ");
  $("trackResult").innerHTML = `<strong>Order #${data.order_number}</strong><br>Status: <strong>${escapeHTML(data.status)}</strong><br>${items}<br>Total: ${money(data.total)}`;
});

function setMinimumDate() {
  const input = $("bookingDate");
  if (!input) return;
  const now = new Date();
  input.min = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0,10);
}

// Replace these sample details with the restaurant's actual contact information.
const RESTAURANT_ADDRESS = "YOUR RESTAURANT ADDRESS, CITY, STATE, INDIA";
const RESTAURANT_PHONE = "YOUR RESTAURANT PHONE";
const RESTAURANT_MAP_URL = "https://maps.google.com";
$("restaurantAddress").textContent = RESTAURANT_ADDRESS;
$("restaurantPhone").textContent = RESTAURANT_PHONE;
$("mapLink").href = RESTAURANT_MAP_URL;

init();
