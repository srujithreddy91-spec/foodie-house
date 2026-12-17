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

  db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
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
  await startOrdering();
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

let visit = null, busy = false, ready = false, qrMode = false;
const visitKey = "foodie.visit.v1";

async function callGuest(name, args) {
  const {data, error} = await db.rpc(name, args);
  if (error) throw error;
  if (!data || data.success === false) throw new Error("No confirmation received.");
  return data;
}

function saveVisit() {
  sessionStorage.setItem(visitKey, JSON.stringify(visit));
}

function drawVisit() {
  const retry = !!visit?.retry;
  const active = visit?.status === "active";
  const first = !visit?.order;
  const form = $("checkoutForm");
  $("visit").hidden = !qrMode;
  $("visitTitle").textContent = visit ? "Table " + visit.table : "Table check";
  $("cartTitle").textContent = visit ? "Table " + visit.table : qrMode ? "Check table QR" : "Takeaway";
  $("visitStatus").textContent = !visit ? "Scan a valid table QR." :
    retry ? "Order unconfirmed. Retry the saved order before requesting the bill." :
    first ? "Choose your dishes below." :
    "Order #" + visit.number + " · " + (visit.status === "pending" ? "Waiting for waiter acceptance" : visit.status.replaceAll("_"," "));
  $("refreshVisit").hidden = first;
  $("requestBill").hidden = !active;
  $("requestBill").disabled = busy || retry || !ready;
  $("refreshVisit").disabled = busy;
  $("retryVisit").hidden = !retry;
  $("retryVisit").disabled = busy || !ready;
  $("endVisit").hidden = !["closed","cancelled","expired","completed","paid"].includes(visit?.status) || retry;
  for (const name of ["phone","customer_name"]) {
    const field = form.elements[name];
    field.disabled = !first;
    field.closest("label").hidden = !first;
  }
  $("placeOrderButton").disabled = busy || !ready || retry || (!first && !active);
  $("placeOrderButton").textContent = busy ? "Please wait…" : retry ? "Retry from table panel" :
    !first && !active ? "Check table status" : active ? "Order more" : qrMode ? "Place table order" : "Place takeaway order";
  $("cartLines").inert = $("menuGrid").inert = busy || retry;
  const table = $("serviceForm").elements.table_number;
  if (visit) table.value = visit.table;
  table.disabled = qrMode;
}

async function refreshVisit() {
  if (!visit?.order) return;
  const state = await callGuest("get_customer_session", {
    p_order_id: visit.order, p_customer_token: visit.token
  });
  if (state.table_number !== visit.table || !state.session_status) throw Error("Check your table with the waiter.");
  visit.status = state.session_status;
  visit.session = state.session_id;
  saveVisit();
  $("billLines").replaceChildren();
  if (!visit.session || !["active","bill_requested"].includes(visit.status)) return;
  const bill = await callGuest("get_session_bill", sessionArgs());
  visit.status = bill.session_status;
  const rows = bill.orders.map(order => {
    const row = document.createElement("p");
    row.textContent = "#" + order.order_number + " · " + order.status + " · " +
      order.items.map(i => i.name + " × " + i.quantity).join(", ") + " · " + money(order.total);
    return row;
  });
  const total = document.createElement("strong");
  total.textContent = "Running total " + money(bill.total);
  $("billLines").replaceChildren(...rows, total);
}

function sessionArgs() {
  return {p_session_id:visit.session, p_customer_token:visit.token};
}

async function runVisit(action) {
  if (busy) return;
  busy = true;
  drawVisit();
  $("visitError").textContent = "";
  try { await action(); }
  catch (error) {
    $("visitError").textContent = error.message || "Could not refresh your table. Ask the waiter.";
  } finally { busy = false; drawVisit(); }
}

async function startOrdering() {
  const params = new URLSearchParams(location.search);
  const qr = params.get("qr") ?? params.get("qr_token");
  qrMode = qr !== null;
  if (!qrMode) { ready = true; drawVisit(); return; }
  await runVisit(async () => {
    const previous = JSON.parse(sessionStorage.getItem(visitKey) || "null");
    if (previous?.qr !== qr && previous?.retry) throw Error("Resolve the previous order in its original table link first.");
    const result = await callGuest("identify_qr_table", {p_qr_token:qr});
    if (!/^T(0[1-9]|1[0-2])$/.test(result.table_number)) throw Error("Invalid table.");
    visit = previous?.qr === qr && previous.table === result.table_number ? previous :
      {qr, table:result.table_number, status:"new"};
    saveVisit();
    ready = true;
    await refreshVisit();
  });
}

$("refreshVisit").addEventListener("click", () => runVisit(refreshVisit));
$("requestBill").addEventListener("click", () => runVisit(async () => {
  if (!visit?.session || visit.retry || visit.status !== "active") return;
  const result = await callGuest("request_session_bill", sessionArgs());
  visit.status = result.session_status;
  saveVisit();
  await refreshVisit();
}));
$("endVisit").addEventListener("click", () => {
  if (busy || visit?.retry || $("endVisit").hidden) return;
  sessionStorage.removeItem(visitKey);
  location.reload();
});
$("retryVisit").addEventListener("click", () => submitOrder(true));
$("checkoutForm").addEventListener("submit", event => {
  event.preventDefault();
  submitOrder(false);
});

async function submitOrder(retry) {
  if (!ready || busy || (!retry && $("placeOrderButton").disabled)) return;
  if (retry && !visit?.retry) return;
  if (!retry && !cart.size) return setMessage("checkoutMessage","Your cart is empty.","error");
  const form = $("checkoutForm");
  const fields = new FormData(form);
  const items = [...cart.values()].map(({item,quantity}) => ({menu_item_id:item.id, quantity}));
  const details = {p_notes:fields.get("notes") || "", p_items:items};
  const additional = !!visit?.order;
  if (additional && !retry && (visit.status !== "active" || !visit.session)) return;
  busy = true;
  drawVisit();
  $("visitError").textContent = "";
  setMessage("checkoutMessage","Sending order…");
  try {
    let result;
    if (additional) {
      if (!retry) {
        visit.retry = {...details, p_request_id:crypto.randomUUID(), p_session_id:visit.session};
      }
      saveVisit();
      result = await callGuest("place_session_order_idempotent", {
        ...visit.retry, p_customer_token:visit.token
      });
    } else {
      const guest = {...details,p_customer_name:fields.get("customer_name"),p_phone:fields.get("phone")};
      result = visit ? await callGuest("place_qr_first_order",{...guest,p_qr_token:visit.qr})
                     : await callGuest("place_takeaway_order",guest);
    }
    if (!result.order_number || !result.order_id) throw Error("Missing order confirmation.");
    if (visit) {
      if (!additional) {
        if (!result.customer_token) throw Error("Missing table confirmation.");
        Object.assign(visit,{order:result.order_id,number:result.order_number,token:result.customer_token,status:"pending"});
      }
      delete visit.retry;
      saveVisit();
    }
    cart.clear();
    renderCart();
    renderMenu($("searchInput").value);
    form.reset();
    const message = "Order #" + result.order_number + " received · " + money(result.total);
    setMessage("checkoutMessage",message);
    if (visit) {
      $("visitReceipt").textContent = message;
      $("cartOverlay").hidden = true;
      $("visit").scrollIntoView({block:"center"});
    }
  } catch (error) {
    if (additional && error.code === "P0001" && !retry) {
      delete visit.retry;
      saveVisit();
    }
    const message = visit?.retry ? "Confirmation missing. Use Retry saved order or ask your waiter." :
      error.code === "P0001" ? error.message : "Order unconfirmed. Check with staff before ordering again.";
    setMessage("checkoutMessage",message,"error");
    if (visit) $("visitError").textContent = message;
    if (visit?.retry) $("cartOverlay").hidden = true;
    return;
  } finally { busy = false; drawVisit(); }
  if (visit) await runVisit(refreshVisit);
}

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
  if (qrMode && !visit) return setMessage("serviceMessage","Scan a valid table QR.","error");
  if (qrMode && form.get("request_type") === "bill") {
    if (visit.status !== "active" || visit.retry) return setMessage("serviceMessage","Check your table panel first.","error");
    $("requestBill").click();
    $("visit").scrollIntoView({block:"center"});
    return;
  }
  const request = {
    customer_name: form.get("customer_name"),
    table_number: visit?.table || form.get("table_number"),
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

