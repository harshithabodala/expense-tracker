const API = "/api/transactions";

const els = {
  todayDate: document.getElementById("todayDate"),
  totalIncome: document.getElementById("totalIncome"),
  totalExpense: document.getElementById("totalExpense"),
  totalBalance: document.getElementById("totalBalance"),
  txnForm: document.getElementById("txnForm"),
  txnBody: document.getElementById("txnBody"),
  categoryBars: document.getElementById("categoryBars"),
  filterMonth: document.getElementById("filterMonth"),
  filterType: document.getElementById("filterType"),
  clearFilters: document.getElementById("clearFilters"),
  editDialog: document.getElementById("editDialog"),
  editForm: document.getElementById("editForm"),
  cancelEdit: document.getElementById("cancelEdit"),
  toast: document.getElementById("toast"),
  submitBtn: document.getElementById("submitBtn"),
};

const currency = (n) =>
  "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function showToast(msg, isError = false) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  els.toast.classList.toggle("error", isError);
  setTimeout(() => els.toast.classList.add("hidden"), 2600);
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

els.todayDate.textContent = new Date().toLocaleDateString("en-IN", {
  weekday: "long", year: "numeric", month: "long", day: "numeric",
});
document.getElementById("f_date").value = todayISO();

// ---------- Fetch helpers ----------

async function apiGet(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Request failed");
  return res.json();
}

async function apiSend(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || err.error || "Request failed");
  }
  return res.json();
}

// ---------- Load & render ----------

async function loadTransactions() {
  const params = new URLSearchParams();
  if (els.filterMonth.value) params.set("month", els.filterMonth.value);
  if (els.filterType.value) params.set("type", els.filterType.value);

  els.txnBody.innerHTML = `<tr><td colspan="5" class="empty-row">Loading entries…</td></tr>`;
  try {
    const rows = await apiGet(`${API}?${params.toString()}`);
    renderRows(rows);
  } catch (e) {
    els.txnBody.innerHTML = `<tr><td colspan="5" class="empty-row">Could not load entries. Is the server running?</td></tr>`;
  }
}

function renderRows(rows) {
  if (!rows.length) {
    els.txnBody.innerHTML = `<tr><td colspan="5" class="empty-row">No entries yet — add your first transaction.</td></tr>`;
    return;
  }
  els.txnBody.innerHTML = rows.map((r) => `
    <tr class="type-${r.type}">
      <td class="mono">${r.txn_date}</td>
      <td><span class="cat-tag">${escapeHtml(r.category)}</span></td>
      <td>${escapeHtml(r.description || "")}</td>
      <td class="right amount-cell">${r.type === "expense" ? "−" : "+"}${currency(r.amount)}</td>
      <td>
        <div class="row-actions">
          <button class="icon-btn" data-edit="${r.id}" title="Edit">Edit</button>
          <button class="icon-btn" data-delete="${r.id}" title="Delete">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");

  els.txnBody.querySelectorAll("[data-edit]").forEach((btn) =>
    btn.addEventListener("click", () => openEdit(rows.find((r) => r.id == btn.dataset.edit)))
  );
  els.txnBody.querySelectorAll("[data-delete]").forEach((btn) =>
    btn.addEventListener("click", () => deleteTxn(btn.dataset.delete))
  );
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

async function loadSummary() {
  try {
    const data = await apiGet("/api/summary");
    els.totalIncome.textContent = currency(data.totals.total_income);
    els.totalExpense.textContent = currency(data.totals.total_expense);
    els.totalBalance.textContent = currency(data.totals.balance);
    renderCategoryBars(data.by_category);
  } catch (e) {
    els.totalIncome.textContent = "—";
    els.totalExpense.textContent = "—";
    els.totalBalance.textContent = "—";
  }
}

function renderCategoryBars(categories) {
  if (!categories.length) {
    els.categoryBars.innerHTML = `<p class="empty-row">No expenses recorded yet.</p>`;
    return;
  }
  const max = Math.max(...categories.map((c) => c.total));
  els.categoryBars.innerHTML = categories.map((c) => `
    <div class="cat-bar-row">
      <span class="cat-bar-name">${escapeHtml(c.category)}</span>
      <span class="cat-bar-track"><span class="cat-bar-fill" style="width:${(c.total / max) * 100}%"></span></span>
      <span class="cat-bar-amount">${currency(c.total)}</span>
    </div>
  `).join("");
}

async function refreshAll() {
  await Promise.all([loadTransactions(), loadSummary()]);
}

// ---------- Create ----------

els.txnForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.submitBtn.disabled = true;
  const payload = {
    type: document.getElementById("f_type").value,
    category: document.getElementById("f_category").value.trim(),
    amount: parseFloat(document.getElementById("f_amount").value),
    description: document.getElementById("f_description").value.trim(),
    txn_date: document.getElementById("f_date").value,
  };
  try {
    await apiSend(API, "POST", payload);
    showToast("Entry added to ledger");
    els.txnForm.reset();
    document.getElementById("f_date").value = todayISO();
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  } finally {
    els.submitBtn.disabled = false;
  }
});

// ---------- Update ----------

function openEdit(row) {
  document.getElementById("e_id").value = row.id;
  document.getElementById("e_type").value = row.type;
  document.getElementById("e_amount").value = row.amount;
  document.getElementById("e_category").value = row.category;
  document.getElementById("e_date").value = row.txn_date;
  document.getElementById("e_description").value = row.description || "";
  els.editDialog.classList.remove("hidden");
}

els.cancelEdit.addEventListener("click", () => els.editDialog.classList.add("hidden"));

els.editForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("e_id").value;
  const payload = {
    type: document.getElementById("e_type").value,
    category: document.getElementById("e_category").value.trim(),
    amount: parseFloat(document.getElementById("e_amount").value),
    description: document.getElementById("e_description").value.trim(),
    txn_date: document.getElementById("e_date").value,
  };
  try {
    await apiSend(`${API}/${id}`, "PUT", payload);
    showToast("Entry updated");
    els.editDialog.classList.add("hidden");
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
});

// ---------- Delete ----------

async function deleteTxn(id) {
  if (!confirm("Delete this entry? This cannot be undone.")) return;
  try {
    await apiSend(`${API}/${id}`, "DELETE", {});
    showToast("Entry deleted");
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
}

// ---------- Filters ----------

els.filterMonth.addEventListener("change", loadTransactions);
els.filterType.addEventListener("change", loadTransactions);
els.clearFilters.addEventListener("click", () => {
  els.filterMonth.value = "";
  els.filterType.value = "";
  loadTransactions();
});

refreshAll();
