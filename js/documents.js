/* ============================================================
   FULLSHELF RECEIPTS & DELIVERY NOTES
   Staff-only companion to the quotation/invoice workspace.
   Receipts are created by the database when a payment is recorded.
   Delivery notes are created manually by staff from an invoice.
   ============================================================ */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (value) => (Number(value) || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const today = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  const showDate = (value) => value ? String(value).slice(0, 10).split("-").reverse().join("/") : "";
  const currency = (value) => money(value) + " KES";
  const companyLines = () => (SITE.address || "").split("\n").filter(Boolean);
  const logo = () => SITE.logo ? `<img class="qd-logo" src="${esc(SITE.logo)}" alt="FullShelf logo" onerror="this.remove()">` : `<strong>${esc(SITE.name)}</strong>`;
  const companyHeader = () => `<div class="qd-head"><div>${logo()}</div><div class="qd-co"><p><strong>${esc(SITE.name)}</strong></p>${companyLines().map((x) => `<p>${esc(x)}</p>`).join("")}<p>Tax ID: ${esc(SITE.kraPin || "")}</p><p>${esc(SITE.phone || "")}</p><p>${esc(SITE.email || "")}</p></div></div>`;
  const getInvoiceData = (invoice) => invoice && invoice.data ? invoice.data : {};
  const getFields = (invoice) => getInvoiceData(invoice).fields || {};
  const getLines = (invoice) => Array.isArray(getInvoiceData(invoice).lines) ? getInvoiceData(invoice).lines : [];
  const customerName = (invoice) => {
    const f = getFields(invoice);
    return f["q-cname"] || f["q-cco"] || invoice.customer || "Customer";
  };
  const lineTotals = (lines) => {
    let subtotal = 0, vat = 0;
    lines.forEach((line) => {
      const amount = (Number(line.qty) || 0) * (Number(line.price) || 0);
      subtotal += amount;
      vat += amount * (Number(line.vat) || 0) / 100;
    });
    return { subtotal, vat, total: subtotal + vat };
  };
  let invoices = [];
  let currentDeliveryInvoice = null;

  function setStatus(message, bad) {
    const el = $("qt-status");
    if (!el) return;
    el.hidden = !message;
    el.textContent = message || "";
    el.style.color = bad ? "#b3261e" : "";
  }

  function invoiceOptionLabel(invoice) {
    const paid = Number(invoice.amount_paid) || 0;
    const total = Number(invoice.total) || 0;
    const balance = invoice.balance == null ? Math.max(total - paid, 0) : Number(invoice.balance);
    return `${invoice.number} · ${customerName(invoice)} · Balance ${currency(balance)}`;
  }

  async function loadInvoicesForDocuments() {
    invoices = await BACKEND.listInvoices();
    ["qt-payment-invoice", "qt-delivery-invoice"].forEach((id) => {
      const select = $(id);
      const previous = select.value;
      select.innerHTML = `<option value="">Select an invoice</option>` + invoices.map((invoice) => `<option value="${esc(invoice.number)}">${esc(invoiceOptionLabel(invoice))}</option>`).join("");
      if (invoices.some((invoice) => invoice.number === previous)) select.value = previous;
    });
    const invoiceList = $("qt-invoice-list");
    if (invoiceList) invoiceList.innerHTML = invoices.length ? invoices.map((invoice) => {
      const paid = Number(invoice.amount_paid) || 0;
      const balance = invoice.balance == null ? Math.max((Number(invoice.total) || 0) - paid, 0) : Number(invoice.balance);
      return `<li><span>${esc(invoice.number)} · ${esc(invoice.customer || "No name")} · Total ${currency(invoice.total)} · Paid ${currency(paid)} · Balance ${currency(balance)}</span><button type="button" class="text-link" data-open-invoice="${esc(invoice.number)}">Open</button></li>`;
    }).join("") : "<li>No saved invoices yet.</li>";
  }

  function selectedInvoice(number) {
    return invoices.find((invoice) => invoice.number === number);
  }

  async function loadReceipts() {
    const rows = await BACKEND.listReceipts();
    $("qt-receipt-list").innerHTML = rows.length ? rows.map((row) => `<li><span>${esc(row.receipt_number)} · ${esc(row.customer || "Customer")} · ${currency(row.amount)}</span><button type="button" class="text-link" data-open-receipt="${esc(row.receipt_number)}">Open / Print</button></li>`).join("") : "<li>No receipts generated yet.</li>";
  }

  async function loadDeliveryNotes() {
    const rows = await BACKEND.listDeliveryNotes();
    $("qt-delivery-list").innerHTML = rows.length ? rows.map((row) => `<li><span>${esc(row.number)} · ${esc(row.customer || "Customer")} · ${esc(row.invoice_number)}</span><button type="button" class="text-link" data-open-delivery="${esc(row.number)}">Open / Print</button></li>`).join("") : "<li>No delivery notes generated yet.</li>";
  }

  function receiptMarkup(row) {
    const data = row.data || {};
    const payment = data.payment || {};
    const fields = data.customer || {};
    const paidBefore = Number(data.amount_paid_before) || 0;
    const paidAfter = Number(data.amount_paid_after) || 0;
    const balance = Number(data.balance_after) || 0;
    const invoiceLines = Array.isArray(data.lines) ? data.lines : [];
    const customer = [fields.name, fields.company, fields.phone, fields.email, fields.address].filter(Boolean);
    return `${companyHeader()}<div class="qd-to"><p class="lbl">Received from</p>${customer.map((v) => `<p>${esc(v)}</p>`).join("")}</div>
      <h2 class="qd-title">OFFICIAL RECEIPT</h2>
      <div class="qd-meta"><div><b>Receipt No.</b>${esc(row.receipt_number)}</div><div><b>Payment Date</b>${showDate(payment.date || row.created_at)}</div><div><b>Invoice No.</b>${esc(row.invoice_number)}</div></div>
      <table class="qd-table"><thead><tr><th>DESCRIPTION</th><th class="r">AMOUNT</th></tr></thead><tbody><tr><td>Payment received against invoice ${esc(row.invoice_number)}</td><td class="r">${currency(row.amount)}</td></tr></tbody></table>
      <table class="qd-totals"><tr><td>Invoice total</td><td>${currency(data.invoice_total)}</td></tr><tr><td>Previously received</td><td>${currency(paidBefore)}</td></tr><tr><td>This payment</td><td>${currency(row.amount)}</td></tr><tr><td>Total received</td><td>${currency(paidAfter)}</td></tr><tr class="grand"><td>Outstanding balance</td><td>${currency(balance)}</td></tr></table>
      <div class="qd-block"><h4>Payment details</h4><p>Method: ${esc(payment.method || "")}</p><p>Transaction reference: ${esc(payment.reference || "—")}</p>${payment.notes ? `<p>Notes: ${esc(payment.notes)}</p>` : ""}</div>
      ${invoiceLines.length ? `<div class="qd-block"><h4>Invoice items</h4><p>${invoiceLines.map((line) => `${esc(line.name)} (${esc(line.qty)} ${Number(line.qty) === 1 ? "unit" : "units"})`).join("; ")}</p></div>` : ""}
      <p class="qd-foot">Thank you for your payment. ${esc(SITE.name)} · ${esc(SITE.email)} · ${esc(SITE.phone)}<br><strong class="qd-website">Website: www.fullshelf.co.ke</strong></p>`;
  }

  function deliveryMarkup(row) {
    const data = row.data || {};
    const customer = data.customer || {};
    const lines = Array.isArray(data.lines) ? data.lines : [];
    const customerLines = [customer.name, customer.company, customer.phone, customer.email].filter(Boolean);
    const body = lines.map((line) => `<tr><td>${esc(line.name)}</td><td class="r">${esc(line.orderedQty)}</td><td class="r">${esc(line.deliveredQty)}</td><td>${esc(line.condition || "")}</td></tr>`).join("");
    return `${companyHeader()}<h2 class="qd-title">DELIVERY NOTE</h2>
      <div class="qd-meta"><div><b>Delivery Note No.</b>${esc(row.number)}</div><div><b>Delivery Date</b>${showDate(data.deliveryDate)}</div><div><b>Invoice No.</b>${esc(row.invoice_number)}</div></div>
      <div class="qd-to"><p class="lbl">Deliver to</p>${customerLines.map((v) => `<p>${esc(v)}</p>`).join("")}<p>${esc(data.deliveryAddress || customer.address || "")}</p></div>
      <table class="qd-table"><thead><tr><th>DESCRIPTION</th><th class="r">QTY ORDERED</th><th class="r">QTY DELIVERED</th><th>CONDITION / REMARKS</th></tr></thead><tbody>${body}</tbody></table>
      ${data.notes ? `<div class="qd-block"><h4>Delivery notes</h4><p>${esc(data.notes)}</p></div>` : ""}
      <div class="qd-meta" style="margin-top:2.5rem"><div><b>Dispatched by</b>${esc(data.dispatchedBy || "________________________")}</div><div><b>Received by</b>________________________</div><div><b>Date / Time</b>________________________</div></div>
      <p class="qd-foot">Please confirm the quantities and condition of goods received. ${esc(SITE.name)} · ${esc(SITE.phone)}<br><strong class="qd-website">Website: www.fullshelf.co.ke</strong></p>`;
  }

  function printDocument(markup, title) {
    const paper = $("q-paper");
    if (!paper) return;
    paper.innerHTML = markup;
    const previousTitle = document.title;
    document.title = title;
    window.print();
    document.title = previousTitle;
    // Restore the live quotation/invoice preview after the receipt or delivery-note print.
    const dateField = $("q-date");
    if (dateField) dateField.dispatchEvent(new Event("input", { bubbles: true }));
  }

  async function openReceipt(number) {
    const rows = await BACKEND.getReceipt(number);
    if (!rows.length) throw new Error("Receipt not found.");
    printDocument(receiptMarkup(rows[0]), "Receipt " + number);
  }

  async function openDeliveryNote(number) {
    const rows = await BACKEND.getDeliveryNote(number);
    if (!rows.length) throw new Error("Delivery note not found.");
    printDocument(deliveryMarkup(rows[0]), "Delivery Note " + number);
  }

  async function recordPayment(event) {
    event.preventDefault();
    const invoice = selectedInvoice($("qt-payment-invoice").value);
    if (!invoice) return setStatus("Select an invoice first.", true);
    const amount = Number($("qt-payment-amount").value);
    const total = Number(invoice.total) || 0;
    const paid = Number(invoice.amount_paid) || 0;
    const balance = invoice.balance == null ? Math.max(total - paid, 0) : Number(invoice.balance);
    if (!(amount > 0)) return setStatus("Enter a payment amount greater than zero.", true);
    if (amount > balance + 0.001) return setStatus("The payment exceeds the outstanding invoice balance of " + currency(balance) + ".", true);
    const fields = getFields(invoice);
    const customer = {
      name: fields["q-cname"] || "",
      company: fields["q-cco"] || "",
      phone: fields["q-cphone"] || "",
      email: fields["q-cemail"] || "",
      address: fields["q-caddr"] || ""
    };
    const lines = getLines(invoice);
    const payment = {
      date: $("qt-payment-date").value,
      method: $("qt-payment-method").value,
      reference: $("qt-payment-reference").value.trim(),
      notes: $("qt-payment-notes").value.trim()
    };
    const submitButton = event.submitter || $("qt-payment-form").querySelector('button[type="submit"]');
    if (submitButton && submitButton.disabled) return;
    if (submitButton) submitButton.disabled = true;
    const payload = {
      p_invoice_number: invoice.number,
      p_amount: amount,
      p_method: payment.method,
      p_reference: payment.reference || null,
      p_payment_date: payment.date,
      p_notes: payment.notes || null,
      p_data: { customer, lines, invoice_total: total, payment }
    };
    try {
      setStatus("Recording payment and generating receipt...");
      const result = await BACKEND.recordPayment(payload);
      const receipt = Array.isArray(result) ? result[0] : result;
      if (!receipt || !receipt.receipt_number) throw new Error("Payment was recorded but the receipt response was incomplete. Refresh the saved receipts list before retrying to avoid recording the payment twice.");
      $("qt-payment-form").reset();
      $("qt-payment-date").value = today();
      setStatus("Payment recorded. Receipt " + receipt.receipt_number + " generated.");
      printDocument(receiptMarkup(receipt), "Receipt " + receipt.receipt_number);
      Promise.all([loadInvoicesForDocuments(), loadReceipts()]).catch((refreshError) => {
        setStatus("Payment and receipt were saved. The lists could not refresh: " + refreshError.message, true);
      });
    } catch (error) {
      setStatus("Could not record payment: " + error.message, true);
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function loadDeliveryLines() {
    const invoice = selectedInvoice($("qt-delivery-invoice").value);
    currentDeliveryInvoice = invoice || null;
    const container = $("qt-delivery-lines");
    if (!invoice) {
      container.innerHTML = '<p class="hint">Select an invoice to load its items and remaining quantities.</p>';
      return;
    }
    const invoiceLines = getLines(invoice);
    const existing = await BACKEND.listDeliveryNotesForInvoice(invoice.number);
    const deliveredByName = {};
    existing.forEach((note) => ((note.data && note.data.lines) || []).forEach((line) => {
      const key = String(line.lineIndex);
      deliveredByName[key] = (deliveredByName[key] || 0) + (Number(line.deliveredQty) || 0);
    }));
    container.innerHTML = invoiceLines.length ? `<div class="qt-scroll"><table class="qt-lines"><thead><tr><th>Item</th><th>Ordered</th><th>Previously delivered</th><th>Remaining</th><th>Deliver now</th></tr></thead><tbody>${invoiceLines.map((line, index) => {
      const ordered = Number(line.qty) || 0;
      const previous = deliveredByName[String(index)] || 0;
      const remaining = Math.max(ordered - previous, 0);
      return `<tr><td>${esc(line.name)}</td><td>${ordered}</td><td>${previous}</td><td>${remaining}</td><td><input type="number" min="0" max="${remaining}" step="1" value="0" data-delivery-index="${index}" aria-label="Quantity to deliver for ${esc(line.name)}"></td></tr>`;
    }).join("")}</tbody></table></div>` : '<p class="hint">This invoice has no line items.</p>';
    const f = getFields(invoice);
    if (!$("qt-delivery-address").value) $("qt-delivery-address").value = f["q-caddr"] || "";
  }

  async function createDeliveryNote(event) {
    event.preventDefault();
    const invoice = currentDeliveryInvoice || selectedInvoice($("qt-delivery-invoice").value);
    if (!invoice || invoice.number !== $("qt-delivery-invoice").value) return setStatus("Select an invoice and load its items first.", true);
    const originalLines = getLines(invoice);
    const inputs = Array.from(document.querySelectorAll("[data-delivery-index]"));
    const selected = [];
    for (const input of inputs) {
      const index = Number(input.dataset.deliveryIndex);
      const original = originalLines[index];
      const deliveredQty = Number(input.value) || 0;
      const orderedQty = Number(original.qty) || 0;
      const max = Number(input.max) || 0;
      if (deliveredQty < 0 || deliveredQty > max || deliveredQty > orderedQty) return setStatus("A delivery quantity exceeds the remaining quantity for " + original.name + ". Please check the quantities.", true);
      if (deliveredQty > 0) selected.push({ lineIndex: index, name: original.name, orderedQty, deliveredQty, condition: "" });
    }
    if (!selected.length) return setStatus("Enter at least one quantity to deliver.", true);
    const submitButton = event.submitter || $("qt-delivery-form").querySelector('button[type="submit"]');
    if (submitButton && submitButton.disabled) return;
    if (submitButton) submitButton.disabled = true;
    try {
      setStatus("Saving delivery note...");
      const fields = getFields(invoice);
      const customer = {
        name: fields["q-cname"] || "",
        company: fields["q-cco"] || "",
        phone: fields["q-cphone"] || "",
        email: fields["q-cemail"] || "",
        address: fields["q-caddr"] || ""
      };
      const data = {
        deliveryDate: $("qt-delivery-date").value,
        deliveryAddress: $("qt-delivery-address").value.trim(),
        dispatchedBy: $("qt-delivery-dispatch").value.trim(),
        notes: $("qt-delivery-notes").value.trim(),
        customer,
        lines: selected
      };
      const payload = { p_invoice_number: invoice.number, p_data: data };
      const result = await BACKEND.saveDeliveryNote(payload);
      const row = Array.isArray(result) ? result[0] : result;
      if (!row || !row.number) throw new Error("The delivery note response was incomplete. Refresh the delivery-note register before retrying.");
      setStatus("Delivery note " + row.number + " saved successfully.");
      printDocument(deliveryMarkup(row), "Delivery Note " + row.number);
      Promise.all([loadDeliveryNotes(), loadDeliveryLines()]).catch((refreshError) => {
        setStatus("Delivery note " + row.number + " was saved. The lists could not refresh: " + refreshError.message, true);
      });
    } catch (error) {
      setStatus("Could not save delivery note: " + error.message, true);
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function refreshDocumentLists() {
    try {
      await Promise.all([loadInvoicesForDocuments(), loadReceipts(), loadDeliveryNotes()]);
    } catch (error) {
      setStatus("Could not load receipt and delivery note records: " + error.message, true);
    }
  }

  function init() {
    if (!BACKEND || !BACKEND.enabled) return;
    $("qt-payment-date").value = today();
    $("qt-delivery-date").value = today();
    $("qt-payment-form").addEventListener("submit", recordPayment);
    $("qt-delivery-form").addEventListener("submit", createDeliveryNote);
    $("qt-delivery-invoice").addEventListener("change", () => loadDeliveryLines().catch((error) => setStatus(error.message, true)));
    $("qt-receipt-list").addEventListener("click", (event) => {
      const button = event.target.closest("[data-open-receipt]");
      if (button) openReceipt(button.dataset.openReceipt).catch((error) => setStatus(error.message, true));
    });
    $("qt-delivery-list").addEventListener("click", (event) => {
      const button = event.target.closest("[data-open-delivery]");
      if (button) openDeliveryNote(button.dataset.openDelivery).catch((error) => setStatus(error.message, true));
    });
    const account = $("qt-account");
    const observer = new MutationObserver(() => {
      if (!$('qt-signed').hidden && !account.dataset.documentsLoaded) {
        account.dataset.documentsLoaded = "yes";
        refreshDocumentLists();
      }
      if ($('qt-signed').hidden) account.dataset.documentsLoaded = "";
    });
    observer.observe($("qt-signed"), { attributes: true, attributeFilter: ["hidden"] });
    if (BACKEND.signedIn()) refreshDocumentLists();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
