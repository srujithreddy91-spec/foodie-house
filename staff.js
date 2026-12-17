import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = id => document.getElementById(id);
const money = value => "₹" + Number(value || 0).toLocaleString("en-IN");
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
let db = null;
let currentUser = null;
let profile = null;
let activeSection = "overview";
let realtimeChannel = null;

function notice(message, type = "success") {
  const el = $("staffLoginMessage");
  if (el) {
    el.textContent = message;
    el.className = "form-message " + (type === "error" ? "message-error" : "message-success");
  }
}

function setContent(html) {
  $("staffContent").innerHTML = html;
}

function statusChip(status) {
  return `<span class="status-chip status-${escapeHTML(String(status).toLowerCase())}">${escapeHTML(status)}</span>`;
}

function roleLabel(role) {
  return role === "owner" ? "Owner" : role === "waiter" ? "Waiter" : "Kitchen team";
}

async function signIn(event) {
  event.preventDefault();
  if (!db) return notice("Add your Supabase details in config.js first.", "error");
  const email = $("staffEmail").value.trim();
  const password = $("staffPassword").value;
  const button = $("staffLoginButton");
  button.disabled = true;
  button.textContent = "Signing in…";
  const {data, error} = await db.auth.signInWithPassword({email, password});
  button.disabled = false;
  button.textContent = "Sign in";
  if (error) return notice(error.message, "error");
  currentUser = data.user;
  await loadProfile();
}

async function loadProfile() {
  const {data, error} = await db.from("profiles").select("id,full_name,role").eq("id", currentUser.id).single();
  if (error || !data) {
    await db.auth.signOut();
    currentUser = null;
    return notice("Your staff profile is missing. Ask the owner to assign your role in Supabase.", "error");
  }
  profile = data;
  $("staffLogin").hidden = true;
  $("staffApp").hidden = false;
  $("staffName").textContent = profile.full_name;
  $("staffRole").textContent = roleLabel(profile.role);
  buildNavigation();
  await renderSection(activeSection);
  subscribeToChanges();
}

function buildNavigation() {
  activeSection = profile.role === "owner" ? "overview" : profile.role === "waiter" ? "orders" : "kitchen";
  const items = profile.role === "owner"
    ? [{id:"overview",label:"▦ Overview"},{id:"orders",label:"🧾 All orders"},{id:"bookings",label:"📅 Bookings"},{id:"menu",label:"🍽 Menu management"},{id:"requests",label:"🔔 Service requests"},{id:"analytics",label:"📈 Analytics"}]
    : profile.role === "waiter"
      ? [{id:"orders",label:"🧾 Floor orders"},{id:"bookings",label:"📅 Reservations"},{id:"requests",label:"🔔 Table requests"}]
      : [{id:"kitchen",label:"👨‍🍳 Kitchen queue"}];
  $("staffNav").innerHTML = items.map(item => `<button type="button" data-section="${item.id}" class="${item.id === activeSection ? "active" : ""}">${item.label}</button>`).join("");
  $("staffNav").querySelectorAll("button").forEach(button => {
    button.addEventListener("click", async () => {
      activeSection = button.dataset.section;
      $("staffNav").querySelectorAll("button").forEach(b => b.classList.toggle("active", b === button));
      await renderSection(activeSection);
    });
  });
}

async function fetchOrders() {
  const {data, error} = await db.from("orders").select("*, order_items(*)").order("created_at", {ascending:false}).limit(100);
  if (error) throw error;
  return data || [];
}

async function fetchBookings() {
  const {data, error} = await db.from("table_bookings").select("*").order("created_at", {ascending:false}).limit(100);
  if (error) throw error;
  return data || [];
}

async function fetchRequests() {
  const {data, error} = await db.from("service_requests").select("*").order("created_at", {ascending:false}).limit(100);
  if (error) throw error;
  return data || [];
}

async function fetchMenu() {
  const {data, error} = await db.from("menu_items").select("*").order("category").order("name");
  if (error) throw error;
  return data || [];
}

function orderActions(order) {
  const status = order.status;
  const actions = [];
  if (profile.role === "waiter") {
    if (status === "new") actions.push(["accepted", "Accept order"]);
    if (status === "ready") actions.push(["served", "Mark served"]);
    if (["new","accepted"].includes(status)) actions.push(["cancelled", "Cancel"]);
  }
  if (profile.role === "kitchen") {
    if (status === "accepted") actions.push(["preparing", "Start preparing"]);
    if (status === "preparing") actions.push(["ready", "Mark ready"]);
  }
  if (profile.role === "owner") {
    const next = {new:"accepted",accepted:"preparing",preparing:"ready",ready:"served",served:"completed"};
    if (next[status]) actions.push([next[status], "Next: " + next[status]]);
    if (!['completed','cancelled'].includes(status)) actions.push(["cancelled", "Cancel order"]);
  }
  return actions.map(([next,label]) => `<button class="staff-action ${next === "cancelled" ? "danger" : ""}" data-order-id="${order.id}" data-next-status="${next}">${label}</button>`).join(" ");
}

function renderOrderCard(order) {
  const items = (order.order_items || []).map(item => `<li>${escapeHTML(item.item_name)} × ${item.quantity}</li>`).join("");
  return `<article class="order-card">
    <div class="order-card-top"><strong>Order #${order.order_number}</strong>${statusChip(order.status)}</div>
    <p><strong>${escapeHTML(order.customer_name)}</strong> · ${escapeHTML(order.phone)}<br>${order.order_type === "dine_in" ? "Table " + escapeHTML(order.table_number) : "Takeaway"} · ${new Date(order.created_at).toLocaleString()}</p>
    <ul>${items}</ul>
    <div class="order-card-top"><strong>${money(order.total)}</strong><span>${escapeHTML(order.notes || "No special notes")}</span></div>
    <div>${orderActions(order)}</div>
  </article>`;
}

async function updateOrder(orderId, nextStatus) {
  const {data, error} = await db.rpc("advance_order_status", {p_order_id:orderId, p_next_status:nextStatus});
  if (error) return alert(error.message);
  await renderSection(activeSection);
}

async function renderOrderWorkspace(mode) {
  const orders = await fetchOrders();
  let visible = orders;
  if (mode === "kitchen") visible = orders.filter(order => ["accepted","preparing"].includes(order.status));
  if (mode === "waiter") visible = orders.filter(order => ["new","accepted","ready","served"].includes(order.status));
  const title = mode === "kitchen" ? "Kitchen queue" : mode === "waiter" ? "Floor orders" : "All restaurant orders";
  const counts = `<div class="staff-stats">
    <div class="staff-card staff-stat"><span>New</span><strong>${orders.filter(o=>o.status==="new").length}</strong></div>
    <div class="staff-card staff-stat"><span>Preparing</span><strong>${orders.filter(o=>o.status==="preparing").length}</strong></div>
    <div class="staff-card staff-stat"><span>Ready</span><strong>${orders.filter(o=>o.status==="ready").length}</strong></div>
    <div class="staff-card staff-stat"><span>Served</span><strong>${orders.filter(o=>o.status==="served").length}</strong></div>
  </div>`;
  setContent(`${counts}<section class="staff-card"><div class="order-card-top"><h2>${title}</h2><button class="staff-action secondary" id="refreshOrders">Refresh</button></div><div class="staff-order-list">${visible.length ? visible.map(renderOrderCard).join("") : '<p class="empty-state">No orders in this queue right now.</p>'}</div></section>`);
  $("refreshOrders")?.addEventListener("click", () => renderSection(activeSection));
  $("staffContent").querySelectorAll("[data-order-id]").forEach(button => button.addEventListener("click", () => updateOrder(button.dataset.orderId, button.dataset.nextStatus)));
}

async function renderBookings() {
  const rows = await fetchBookings();
  const html = rows.map(row => `<tr>
    <td><strong>${escapeHTML(row.customer_name)}</strong><br><span class="muted">${escapeHTML(row.phone)}</span></td>
    <td>${escapeHTML(row.table_number)}</td><td>${escapeHTML(row.booking_date)}<br>${escapeHTML(row.booking_time)}</td>
    <td>${row.guests}</td><td>${statusChip(row.status)}</td>
    <td>${row.status === "pending" ? `<button class="staff-action" data-booking="${row.id}" data-booking-status="confirmed">Confirm</button> <button class="staff-action danger" data-booking="${row.id}" data-booking-status="cancelled">Cancel</button>` : "—"}</td>
  </tr>`).join("");
  setContent(`<section class="staff-card"><h2>Reservations</h2><div class="staff-table-wrap"><table class="staff-table"><thead><tr><th>GUEST</th><th>TABLE</th><th>DATE / TIME</th><th>GUESTS</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>${html || '<tr><td colspan="6" class="empty-state">No reservations yet.</td></tr>'}</tbody></table></div></section>`);
  $("staffContent").querySelectorAll("[data-booking]").forEach(button => button.addEventListener("click", async () => {
    const {error} = await db.from("table_bookings").update({status:button.dataset.bookingStatus}).eq("id",button.dataset.booking);
    if (error) alert(error.message); else renderSection("bookings");
  }));
}

async function renderRequests() {
  const rows = await fetchRequests();
  setContent(`<section class="staff-card"><h2>Table service requests</h2><div class="staff-order-list">${rows.length ? rows.map(row => `<article class="request-card"><div><strong>Table ${escapeHTML(row.table_number)} · ${escapeHTML(row.request_type).toUpperCase()}</strong><p>${escapeHTML(row.customer_name)} · ${escapeHTML(row.message || "No message")}<br>${new Date(row.created_at).toLocaleString()}</p>${statusChip(row.status)}</div>${row.status === "pending" ? `<button class="staff-action" data-request="${row.id}">Mark handled</button>` : ""}</article>`).join("") : '<p class="empty-state">No customer requests.</p>'}</div></section>`);
  $("staffContent").querySelectorAll("[data-request]").forEach(button => button.addEventListener("click", async () => {
    const {error} = await db.from("service_requests").update({status:"handled"}).eq("id",button.dataset.request);
    if (error) alert(error.message); else renderRequests();
  }));
}

async function uploadMenuImage(file) {
  if (!file) return "";
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image smaller than 5 MB.");
  const extension = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${Date.now()}-${crypto.randomUUID()}.${extension}`;
  const {error} = await db.storage.from("food-images").upload(path, file, {upsert:false, contentType:file.type});
  if (error) throw error;
  const {data} = db.storage.from("food-images").getPublicUrl(path);
  return data.publicUrl;
}

async function renderMenuManagement() {
  const rows = await fetchMenu();
  setContent(`<section class="staff-card"><h2>Add a menu item</h2><form id="newMenuForm" class="staff-menu-form">
    <label>Dish name<input name="name" required maxlength="120"></label>
    <label>Category<select name="category"><option>Indian</option><option>Chinese</option><option>Italian</option><option>Fast Food</option><option>Dessert</option><option>Drinks</option></select></label>
    <label>Price (₹)<input name="price" type="number" min="1" step="0.01" required></label>
    <label>Food type<select name="food_type"><option>Vegetarian</option><option>Non-vegetarian</option><option>Vegan</option><option>Not specified</option></select></label>
    <label class="wide">Description<input name="description" maxlength="500"></label>
    <label class="wide">Food photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required></label>
    <button class="staff-action wide" type="submit" id="saveMenuButton">Save menu item</button><p id="menuMessage" class="wide"></p>
  </form></section>
  <section class="staff-card"><h2>Current menu</h2>${rows.length ? rows.map(item => `<div class="staff-menu-item"><img src="${escapeHTML(item.image_url || "")}" alt=""><div class="grow"><strong>${escapeHTML(item.name)}</strong><small>${escapeHTML(item.category)} · ${escapeHTML(item.food_type)} · ${money(item.price)} · ${item.is_available ? "Available" : "Hidden"}</small></div><button class="staff-action secondary" data-toggle-menu="${item.id}" data-available="${item.is_available}">${item.is_available ? "Hide" : "Show"}</button><button class="staff-action danger" data-delete-menu="${item.id}">Delete</button></div>`).join("") : '<p class="empty-state">No dishes added.</p>'}</section>`);
  $("newMenuForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("photo");
    const button = $("saveMenuButton");
    button.disabled = true;
    button.textContent = "Uploading and saving…";
    try {
      const imageUrl = await uploadMenuImage(file);
      const {error} = await db.from("menu_items").insert({
        name:String(form.get("name")).trim(), category:form.get("category"),
        price:Number(form.get("price")), food_type:form.get("food_type"),
        description:String(form.get("description") || "").trim(), image_url:imageUrl, is_available:true
      });
      if (error) throw error;
      await renderMenuManagement();
    } catch (error) {
      const message = $("menuMessage");
      if (message) { message.textContent = error.message; message.className = "wide message-error"; }
      button.disabled = false;
      button.textContent = "Save menu item";
    }
  });
  $("staffContent").querySelectorAll("[data-toggle-menu]").forEach(button => button.addEventListener("click", async () => {
    const {error} = await db.from("menu_items").update({is_available:button.dataset.available !== "true"}).eq("id",button.dataset.toggleMenu);
    if (error) alert(error.message); else renderMenuManagement();
  }));
  $("staffContent").querySelectorAll("[data-delete-menu]").forEach(button => button.addEventListener("click", async () => {
    if (!confirm("Delete this menu item? Existing orders remain unchanged.")) return;
    const {error} = await db.from("menu_items").delete().eq("id",button.dataset.deleteMenu);
    if (error) alert(error.message); else renderMenuManagement();
  }));
}

async function renderOwnerOverview() {
  const [orders, bookings, menu] = await Promise.all([fetchOrders(), fetchBookings(), fetchMenu()]);
  const revenue = orders.reduce((sum, row) => sum + Number(row.total || 0), 0);
  setContent(`<div class="staff-stats">
    <div class="staff-card staff-stat"><span>Orders</span><strong>${orders.length}</strong></div>
    <div class="staff-card staff-stat"><span>Reservations</span><strong>${bookings.length}</strong></div>
    <div class="staff-card staff-stat"><span>Recorded order value</span><strong>${money(revenue)}</strong></div>
    <div class="staff-card staff-stat"><span>Available menu items</span><strong>${menu.filter(x=>x.is_available).length}</strong></div>
  </div>
  <section class="staff-card"><h2>Current order flow</h2><div class="staff-stats">
    ${["new","accepted","preparing","ready","served","completed"].map(status => `<div class="staff-card staff-stat"><span>${status}</span><strong>${orders.filter(o=>o.status===status).length}</strong></div>`).join("")}
  </div></section>
  <section class="staff-card"><h2>Latest orders</h2><div class="staff-order-list">${orders.slice(0,8).map(renderOrderCard).join("") || '<p class="empty-state">No orders yet.</p>'}</div></section>`);
  $("staffContent").querySelectorAll("[data-order-id]").forEach(button => button.addEventListener("click", () => updateOrder(button.dataset.orderId,button.dataset.nextStatus)));
}

async function renderAnalytics() {
  const [orders, bookings] = await Promise.all([fetchOrders(), fetchBookings()]);
  const revenue = orders.reduce((sum,row) => sum + Number(row.total || 0),0);
  const completed = orders.filter(row=>row.status === "completed").length;
  const confirmed = bookings.filter(row=>row.status === "confirmed").length;
  const avg = orders.length ? revenue / orders.length : 0;
  const popular = {};
  orders.forEach(order => (order.order_items || []).forEach(item => popular[item.item_name] = (popular[item.item_name] || 0) + item.quantity));
  const entries = Object.entries(popular).sort((a,b)=>b[1]-a[1]).slice(0,8);
  setContent(`<div class="staff-stats">
    <div class="staff-card staff-stat"><span>Order value</span><strong>${money(revenue)}</strong></div>
    <div class="staff-card staff-stat"><span>Average order</span><strong>${money(avg)}</strong></div>
    <div class="staff-card staff-stat"><span>Completed</span><strong>${completed}</strong></div>
    <div class="staff-card staff-stat"><span>Confirmed bookings</span><strong>${confirmed}</strong></div>
  </div><section class="staff-card"><h2>Popular dishes</h2>${entries.length ? entries.map(([name,qty])=>`<div class="staff-menu-item"><div class="grow"><strong>${escapeHTML(name)}</strong><small>${qty} units ordered</small></div></div>`).join("") : '<p class="empty-state">No sales data yet.</p>'}</section><p class="notice">These figures summarize orders recorded in this database. They are not payment-settled revenue until payment processing is connected.</p>`);
}

async function renderSection(section) {
  $("staffPageTitle").textContent = section === "overview" ? "Owner overview" : section === "kitchen" ? "Kitchen queue" : section.charAt(0).toUpperCase() + section.slice(1);
  setContent('<p class="empty-state">Loading…</p>');
  try {
    if (section === "overview") return await renderOwnerOverview();
    if (section === "orders") return await renderOrderWorkspace(profile.role === "waiter" ? "waiter" : "owner");
    if (section === "kitchen") return await renderOrderWorkspace("kitchen");
    if (section === "bookings") return await renderBookings();
    if (section === "requests") return await renderRequests();
    if (section === "menu") return await renderMenuManagement();
    if (section === "analytics") return await renderAnalytics();
  } catch (error) {
    setContent(`<div class="notice message-error">Could not load this section: ${escapeHTML(error.message)}</div>`);
  }
}

function subscribeToChanges() {
  if (realtimeChannel) db.removeChannel(realtimeChannel);
  realtimeChannel = db.channel("foodie-house-staff-live")
    .on("postgres_changes", {event:"*", schema:"public", table:"orders"}, () => renderSection(activeSection))
    .on("postgres_changes", {event:"*", schema:"public", table:"order_items"}, () => renderSection(activeSection))
    .on("postgres_changes", {event:"*", schema:"public", table:"table_bookings"}, () => renderSection(activeSection))
    .on("postgres_changes", {event:"*", schema:"public", table:"service_requests"}, () => renderSection(activeSection))
    .on("postgres_changes", {event:"*", schema:"public", table:"menu_items"}, () => renderSection(activeSection))
    .subscribe();
}

async function signOut() {
  if (realtimeChannel) await db.removeChannel(realtimeChannel);
  await db.auth.signOut();
  currentUser = null;
  profile = null;
  $("staffApp").hidden = true;
  $("staffLogin").hidden = false;
  $("staffLoginForm").reset();
  notice("Signed out.");
}

$("staffLoginForm").addEventListener("submit", signIn);
$("staffSignOut").addEventListener("click", signOut);

async function init() {
  if (!SUPABASE_URL.startsWith("https://") || SUPABASE_ANON_KEY.includes("YOUR_")) {
    notice("Supabase is not configured. Follow SETUP.txt and edit config.js.", "error");
    return;
  }
  db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const {data} = await db.auth.getSession();
  if (data.session) {
    currentUser = data.session.user;
    await loadProfile();
  }
  db.auth.onAuthStateChange((_event, session) => {
    if (!session && profile) {
      profile = null;
      currentUser = null;
      $("staffApp").hidden = true;
      $("staffLogin").hidden = false;
    }
  });
}

init();
