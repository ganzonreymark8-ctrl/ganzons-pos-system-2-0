// ============================================================
// Ganzon's POS — Core Application Script
// ============================================================

/* ------------------------------------------------------------
   1. SETTINGS & HELPERS
------------------------------------------------------------ */
const DEFAULT_PRODUCTS = [
    { id: 1, name: 'Coca Cola',     category: 'Drinks', price: 30,  cost: 18, stock: 120, icon: '🥤' },
    { id: 2, name: 'Pepsi',         category: 'Drinks', price: 30,  cost: 18, stock: 95,  icon: '🥤' },
    { id: 3, name: 'Sprite',        category: 'Drinks', price: 30,  cost: 18, stock: 85,  icon: '🥤' },
    { id: 4, name: 'Royal',         category: 'Drinks', price: 30,  cost: 18, stock: 60,  icon: '🥤' },
    { id: 5, name: 'Lays',          category: 'Snacks', price: 65,  cost: 35, stock: 40,  icon: '🍟' },
    { id: 6, name: 'Oreo',          category: 'Snacks', price: 20,  cost: 10, stock: 70,  icon: '🍪' },
    { id: 7, name: 'Pringles',      category: 'Snacks', price: 120, cost: 65, stock: 22,  icon: '🥨' },
    { id: 8, name: 'Mineral Water', category: 'Drinks', price: 20,  cost: 10, stock: 150, icon: '💧' }
];

function getCurrency() {
    return localStorage.getItem('pos_currency') || '₱';
}
function getVatRate() {
    const v = parseFloat(localStorage.getItem('pos_vat_rate'));
    return isNaN(v) ? 12 : v;
}
function getStoreName() {
    return localStorage.getItem('pos_store_name') || "Ganzon's POS";
}
function money(amount) {
    const n = Number(amount) || 0;
    return getCurrency() + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
}
function dayKey(date = new Date()) {
    const d = new Date(date);
    return d.getFullYear() + '-' +
           String(d.getMonth() + 1).padStart(2, '0') + '-' +
           String(d.getDate()).padStart(2, '0');
}
function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

/* ------------------------------------------------------------
   2. DATA ACCESS
------------------------------------------------------------ */
function getProducts() {
    try {
        const list = JSON.parse(localStorage.getItem('pos_products') || 'null');
        if (Array.isArray(list) && list.length) return list;
    } catch { /* ignore */ }
    return DEFAULT_PRODUCTS.map(p => ({ ...p }));
}
function saveProducts(list) { localStorage.setItem('pos_products', JSON.stringify(list)); }
function findProduct(id)    { return getProducts().find(p => String(p.id) === String(id)); }

function getSales() {
    try { return JSON.parse(localStorage.getItem('pos_sales_history') || '[]'); }
    catch { return []; }
}
function saveSales(list) { localStorage.setItem('pos_sales_history', JSON.stringify(list)); }

function getCustomers() {
    try { return JSON.parse(localStorage.getItem('pos_customers') || '[]'); }
    catch { return []; }
}
function saveCustomers(list) { localStorage.setItem('pos_customers', JSON.stringify(list)); }

/* ------------------------------------------------------------
   3. CART
------------------------------------------------------------ */
let cart = [];

function loadCart() {
    try {
        const raw = JSON.parse(localStorage.getItem('pos_cart') || '[]');
        cart = Array.isArray(raw) ? raw : [];
    } catch { cart = []; }
    // Remove lines pointing to products that no longer exist
    const products = getProducts();
    cart = cart.filter(line => products.some(p => p.id === line.id));
    persistCart();
}
function persistCart() { localStorage.setItem('pos_cart', JSON.stringify(cart)); }

function cartTotals() {
    const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
    const rate = getVatRate();
    const vat = rate > 0 ? subtotal * rate / (100 + rate) : 0;  // VAT-inclusive
    return {
        subtotal: +subtotal.toFixed(2),
        vat: +vat.toFixed(2),
        total: +subtotal.toFixed(2)
    };
}

function addToCart(productId) {
    const product = findProduct(productId);
    if (!product) return showToast('Product not found.', 'error');
    if (product.stock <= 0) return showToast(product.name + ' is out of stock.', 'error');

    const line = cart.find(i => i.id === product.id);
    const current = line ? line.qty : 0;

    if (current >= product.stock)
        return showToast(`Only ${product.stock} "${product.name}" available.`, 'warning');

    if (line) line.qty++;
    else cart.push({ id: product.id, name: product.name, price: product.price, qty: 1, icon: product.icon });

    persistCart();
    renderCart();
}

function updateQty(index, change) {
    const line = cart[index];
    if (!line) return;

    const product = findProduct(line.id);
    const next = line.qty + change;

    if (next <= 0) { cart.splice(index, 1); }
    else if (product && next > product.stock) {
        return showToast(`Only ${product.stock} "${product.name}" available.`, 'warning');
    } else {
        line.qty = next;
    }

    persistCart();
    renderCart();
}

function removeFromCart(index) {
    cart.splice(index, 1);
    persistCart();
    renderCart();
}

function clearCart() {
    if (!cart.length) return;
    if (!confirm('Clear the current cart?')) return;
    cart = [];
    persistCart();
    renderCart();
    showToast('Cart cleared.', 'info');
}

/* ------------------------------------------------------------
   4. RENDER — CART
------------------------------------------------------------ */
function renderCart() {
    const container = document.getElementById('cartItems');
    if (!container) return;

    if (!cart.length) {
        container.innerHTML = `<p class="empty-state">Your cart is empty</p>`;
    } else {
        container.innerHTML = cart.map((item, index) => {
            const subtotal = item.price * item.qty;
            return `
                <div class="cart-item">
                    <div class="item-info">
                        <span class="cart-icon">${escapeHtml(item.icon || '📦')}</span>
                        <div class="cart-meta">
                            <strong>${escapeHtml(item.name)}</strong>
                            <span>${money(item.price)}</span>
                        </div>
                    </div>
                    <div class="cart-controls">
                        <div class="qty-control">
                            <button type="button" onclick="updateQty(${index}, -1)" aria-label="Decrease">−</button>
                            <span>${item.qty}</span>
                            <button type="button" onclick="updateQty(${index}, 1)" aria-label="Increase">+</button>
                        </div>
                        <span class="cart-subtotal">${money(subtotal)}</span>
                        <button type="button" class="remove-btn" onclick="removeFromCart(${index})" aria-label="Remove">
                            <i class="fas fa-xmark"></i>
                        </button>
                    </div>
                </div>`;
        }).join('');
    }

    const t = cartTotals();
    setText('cartSubtotal', money(t.subtotal).replace(getCurrency(), ''));
    setText('cartVat', money(t.vat).replace(getCurrency(), ''));
    setText('cartTotal', money(t.total));
    updateChange();
    renderCashierStats();
}

function updateChange() {
    const cashInput = document.getElementById('cashTendered');
    if (!cashInput) return;

    const cash = parseFloat(cashInput.value);
    const total = cartTotals().total;

    if (isNaN(cash) || cash <= 0) { setText('changeAmount', '0.00'); return; }
    const change = cash - total;
    setText('changeAmount', change >= 0 ? money(change).replace(getCurrency(), '') : '0.00');
}

function renderCashierStats() {
    const sales = getSales();
    const today = dayKey();
    const todays = sales.filter(s => dayKey(s.date) === today);
    setText('todaySales', todays.reduce((s, x) => s + x.total, 0).toFixed(2));
    setText('todayTransactions', todays.length);
    setText('cartCount', cart.reduce((s, i) => s + i.qty, 0));
}

/* ------------------------------------------------------------
   5. CHECKOUT
------------------------------------------------------------ */
function checkout() {
    if (!cart.length) return showToast('Your cart is empty!', 'error');

    const cashInput = document.getElementById('cashTendered');
    const cash = parseFloat(cashInput.value);

    if (isNaN(cash) || cash <= 0) return showToast('Please enter the cash tendered.', 'warning');

    const totals = cartTotals();
    if (cash < totals.total)
        return showToast('Insufficient cash. Short by ' + money(totals.total - cash), 'error');

    // Validate stock against current data
    const products = getProducts();
    for (const line of cart) {
        const p = products.find(x => x.id === line.id);
        if (!p) return showToast(`"${line.name}" is no longer available.`, 'error');
        if (p.stock < line.qty) return showToast(`Not enough stock for "${p.name}".`, 'error');
    }

    // Deduct stock & compute profit
    let profit = 0;
    cart.forEach(line => {
        const p = products.find(x => x.id === line.id);
        p.stock -= line.qty;
        profit += (p.price - (p.cost || 0)) * line.qty;
    });
    saveProducts(products);

    // Optional customer
    const customerSelect = document.getElementById('saleCustomer');
    const customerId = customerSelect ? customerSelect.value : '';
    const customers = getCustomers();
    const customer = customers.find(c => String(c.id) === customerId);

    const user = JSON.parse(localStorage.getItem('pos_current_user') || 'null');

    const sale = {
        id: 'INV-' + Date.now(),
        date: new Date().toISOString(),
        items: cart.map(i => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })),
        subtotal: totals.subtotal,
        vat: totals.vat,
        total: totals.total,
        profit: +profit.toFixed(2),
        cash: cash,
        change: +(cash - totals.total).toFixed(2),
        customer: customer ? customer.name : 'Walk-in',
        cashier: user ? user.name : 'Cashier'
    };

    const sales = getSales();
    sales.push(sale);
    saveSales(sales);

    if (customer) {
        customer.spent = (customer.spent || 0) + sale.total;
        saveCustomers(customers);
    }

    showToast('Payment successful! Change: ' + money(sale.change), 'success');
    showReceipt(sale);

    cart = [];
    persistCart();
    cashInput.value = '';
    if (customerSelect) customerSelect.value = '';

    renderCart();
    refreshPageData();
}

/* ------------------------------------------------------------
   6. RECEIPT
------------------------------------------------------------ */
function showReceipt(sale) {
    const body = document.getElementById('receiptBody');
    if (!body) return;

    const rows = sale.items.map(i => `
        <tr>
            <td>${escapeHtml(i.name)}<br><small>${i.qty} × ${money(i.price)}</small></td>
            <td class="right">${money(i.qty * i.price)}</td>
        </tr>`).join('');

    body.innerHTML = `
        <div class="receipt">
            <h2>${escapeHtml(getStoreName())}</h2>
            <p class="center muted">Official Receipt</p>
            <hr>
            <p class="flex-between"><span>Invoice</span><strong>${escapeHtml(sale.id)}</strong></p>
            <p class="flex-between"><span>Date</span><span>${new Date(sale.date).toLocaleString()}</span></p>
            <p class="flex-between"><span>Cashier</span><span>${escapeHtml(sale.cashier)}</span></p>
            <p class="flex-between"><span>Customer</span><span>${escapeHtml(sale.customer)}</span></p>
            <hr>
            <table class="receipt-table">${rows}</table>
            <hr>
            <p class="flex-between"><span>Subtotal</span><span>${money(sale.subtotal)}</span></p>
            <p class="flex-between"><span>VAT (${getVatRate()}% incl.)</span><span>${money(sale.vat)}</span></p>
            <p class="flex-between total-line"><span>Total</span><span>${money(sale.total)}</span></p>
            <p class="flex-between"><span>Cash</span><span>${money(sale.cash)}</span></p>
            <p class="flex-between"><span>Change</span><span>${money(sale.change)}</span></p>
            <hr>
            <p class="center muted">Thank you for your purchase! 💙</p>
        </div>`;

    openModal('receiptModal');
}

function printReceipt() { window.print(); }

/* ------------------------------------------------------------
   7. MODALS
------------------------------------------------------------ */
function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
}
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
}

/* ------------------------------------------------------------
   8. PRODUCTS (CASHIER)
------------------------------------------------------------ */
function loadProducts() {
    const container = document.getElementById('productGridContainer');
    if (!container) return;

    const products = getProducts();
    const q = (document.getElementById('searchProduct')?.value || '').toLowerCase();
    const filtered = products.filter(p => p.name.toLowerCase().includes(q));

    if (!filtered.length) {
        container.innerHTML = `<p class="empty-state">No products found.</p>`;
        return;
    }

    container.innerHTML = filtered.map(p => `
        <div class="product-card ${p.stock <= 0 ? 'out' : ''}">
            <div class="product-icon">${escapeHtml(p.icon || '📦')}</div>
            <h4>${escapeHtml(p.name)}</h4>
            <div class="price">${money(p.price)}</div>
            <div class="stock ${p.stock <= 10 ? 'low' : ''}">
                ${p.stock <= 0 ? 'Out of stock' : 'Stock: ' + p.stock}
            </div>
            <button class="add-btn" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart(${p.id})">
                <i class="fas fa-plus"></i> Add
            </button>
        </div>`).join('');
}

function searchProducts() { loadProducts(); }

function loadCustomerOptions() {
    const select = document.getElementById('saleCustomer');
    if (!select) return;
    const current = select.value;
    const customers = getCustomers();
    select.innerHTML = `<option value="">Walk-in Customer</option>` +
        customers.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    select.value = current;
}

/* ------------------------------------------------------------
   9. INVENTORY
------------------------------------------------------------ */
function loadInventory() {
    const tbody = document.getElementById('inventoryTable');
    if (!tbody) return;

    const products = getProducts();
    const q = (document.getElementById('invSearch')?.value || '').toLowerCase();
    const filtered = products.filter(p =>
        (p.name + ' ' + p.category).toLowerCase().includes(q));

    let low = 0, inStock = 0, value = 0;

    tbody.innerHTML = filtered.map(p => {
        const isLow = p.stock <= 10;
        const isOut = p.stock <= 0;
        if (isLow) low++; else inStock++;
        value += p.stock * (p.cost || 0);

        const badge = isOut
            ? `<span class="badge badge-red">Out of Stock</span>`
            : isLow
                ? `<span class="badge badge-amber">Low Stock</span>`
                : `<span class="badge badge-green">In Stock</span>`;

        return `
            <tr>
                <td><span class="cell-icon">${escapeHtml(p.icon || '📦')}</span> ${escapeHtml(p.name)}</td>
                <td>${escapeHtml(p.category || '—')}</td>
                <td>${p.stock}</td>
                <td>${money(p.price)}</td>
                <td>${badge}</td>
                <td class="actions">
                    <button class="btn-icon btn-edit" onclick="openProductModal(${p.id})" title="Edit">
                        <i class="fas fa-pen"></i>
                    </button>
                    <button class="btn-icon btn-delete" onclick="deleteProduct(${p.id})" title="Delete">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>`;
    }).join('') || `<tr><td colspan="6" class="empty-state">No products found.</td></tr>`;

    setText('invTotal', products.length);
    setText('invLow', low);
    setText('invInStock', inStock);
    setText('invValue', value.toLocaleString(undefined, { maximumFractionDigits: 0 }));
}

function searchInventory() { loadInventory(); }

function openProductModal(id) {
    const isEdit = id !== undefined && id !== null;
    const product = isEdit ? findProduct(id) : null;

    document.getElementById('productModalTitle').textContent = isEdit ? 'Edit Product' : 'Add Product';
    document.getElementById('pId').value       = product ? product.id : '';
    document.getElementById('pName').value     = product ? product.name : '';
    document.getElementById('pCategory').value = product ? product.category : 'Drinks';
    document.getElementById('pIcon').value     = product ? (product.icon || '📦') : '📦';
    document.getElementById('pPrice').value    = product ? product.price : '';
    document.getElementById('pCost').value     = product ? (product.cost ?? '') : '';
    document.getElementById('pStock').value    = product ? product.stock : '';

    openModal('productModal');
    setTimeout(() => document.getElementById('pName').focus(), 100);
}

function saveProductForm() {
    const id       = document.getElementById('pId').value;
    const name     = document.getElementById('pName').value.trim();
    const category = document.getElementById('pCategory').value;
    const icon     = document.getElementById('pIcon').value.trim() || '📦';
    const price    = parseFloat(document.getElementById('pPrice').value);
    const cost     = parseFloat(document.getElementById('pCost').value);
    const stock    = parseInt(document.getElementById('pStock').value, 10);

    if (!name)                        return showToast('Product name is required.', 'warning');
    if (isNaN(price) || price <= 0)   return showToast('Price must be greater than 0.', 'warning');
    if (isNaN(cost) || cost < 0)      return showToast('Cost cannot be negative.', 'warning');
    if (isNaN(stock) || stock < 0)    return showToast('Stock cannot be negative.', 'warning');

    const products = getProducts();

    if (id) {
        const product = products.find(p => String(p.id) === String(id));
        if (!product) return showToast('Product not found.', 'error');
        Object.assign(product, { name, category, icon, price, cost, stock });
        showToast('Product updated.', 'success');
    } else {
        products.push({ id: Date.now(), name, category, icon, price, cost, stock });
        showToast('Product added.', 'success');
    }

    saveProducts(products);
    closeModal('productModal');
    loadInventory();
    loadProducts();
    loadDashboard();
}

function deleteProduct(id) {
    const product = findProduct(id);
    if (!product) return;
    if (!confirm(`Delete "${product.name}"? This cannot be undone.`)) return;

    saveProducts(getProducts().filter(p => String(p.id) !== String(id)));

    // Remove it from the cart too
    cart = cart.filter(l => String(l.id) !== String(id));
    persistCart();

    loadInventory();
    loadProducts();
    renderCart();
    loadDashboard();
    showToast('Product deleted.', 'info');
}

/* ------------------------------------------------------------
   10. SALES
------------------------------------------------------------ */
let salesFilter = { date: '', query: '' };

function loadSales() {
    const tbody = document.getElementById('salesTable');
    if (!tbody) return;

    const all = getSales();
    const filtered = all.slice().reverse().filter(s => {
        const matchDate  = !salesFilter.date || dayKey(s.date) === salesFilter.date;
        const haystack   = (s.id + ' ' + (s.items || []).map(i => i.name).join(' ')).toLowerCase();
        const matchQuery = !salesFilter.query || haystack.includes(salesFilter.query);
        return matchDate && matchQuery;
    });

    tbody.innerHTML = filtered.map(s => `
        <tr>
            <td>${escapeHtml(s.id)}</td>
            <td>${new Date(s.date).toLocaleString()}</td>
            <td class="cell-wrap">${escapeHtml((s.items || []).map(i => `${i.name} ×${i.qty}`).join(', '))}</td>
            <td>${money(s.total)}</td>
            <td><span class="badge badge-green">Completed</span></td>
        </tr>`).join('') || `<tr><td colspan="5" class="empty-state">No sales records found.</td></tr>`;

    const today = dayKey();
    const total = all.reduce((sum, s) => sum + s.total, 0);
    const todayTotal = all.filter(s => dayKey(s.date) === today).reduce((sum, s) => sum + s.total, 0);

    setText('salesTotal', total.toFixed(2));
    setText('salesCount', all.length);
    setText('salesAvg', (all.length ? total / all.length : 0).toFixed(2));
    setText('salesToday', todayTotal.toFixed(2));
}

function filterSales() {
    const input = document.getElementById('filterDate');
    if (!input || !input.value) return showToast('Please select a date.', 'warning');
    salesFilter.date = input.value;
    loadSales();
}

function clearFilter() {
    const input = document.getElementById('filterDate');
    if (input) input.value = '';
    salesFilter = { date: '', query: '' };
    loadSales();
}

function searchSales() {
    const input = document.getElementById('salesSearch');
    salesFilter.query = input ? input.value.toLowerCase().trim() : '';
    loadSales();
}

/* ------------------------------------------------------------
   11. CUSTOMERS
------------------------------------------------------------ */
function loadCustomers() {
    const tbody = document.getElementById('customerTable');
    if (!tbody) return;

    const customers = getCustomers();
    const q = (document.getElementById('customerSearch')?.value || '').toLowerCase();
    const filtered = customers.filter(c =>
        (c.name + ' ' + (c.phone || '') + ' ' + (c.email || '')).toLowerCase().includes(q));

    tbody.innerHTML = filtered.map((c, index) => `
        <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(c.name)}</td>
            <td>${escapeHtml(c.phone || '—')}</td>
            <td>${escapeHtml(c.email || '—')}</td>
            <td>${money(c.spent || 0)}</td>
            <td class="actions">
                <button class="btn-icon btn-delete" onclick="deleteCustomer(${c.id})" title="Delete">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>`).join('') || `<tr><td colspan="6" class="empty-state">No customers found.</td></tr>`;

    setText('customerTotal', customers.length);
    setText('customerActive', customers.filter(c => (c.spent || 0) > 0).length);
    setText('customerSpent', money(customers.reduce((s, c) => s + (c.spent || 0), 0)));

    loadCustomerOptions();
}

function addCustomer() {
    const name  = document.getElementById('customerName');
    const phone = document.getElementById('customerPhone');
    const email = document.getElementById('customerEmail');

    if (!name.value.trim()) return showToast('Please enter the customer name.', 'warning');
    if (email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))
        return showToast('Please enter a valid email address.', 'warning');

    const customers = getCustomers();
    customers.push({
        id: Date.now(),
        name: name.value.trim(),
        phone: phone.value.trim() || '—',
        email: email.value.trim() || '—',
        spent: 0
    });
    saveCustomers(customers);

    name.value = phone.value = email.value = '';
    loadCustomers();
    showToast('Customer added.', 'success');
}

function deleteCustomer(id) {
    const customer = getCustomers().find(c => String(c.id) === String(id));
    if (!customer) return;
    if (!confirm(`Delete "${customer.name}"?`)) return;

    saveCustomers(getCustomers().filter(c => String(c.id) !== String(id)));
    loadCustomers();
    showToast('Customer deleted.', 'info');
}

function searchCustomers() { loadCustomers(); }

/* ------------------------------------------------------------
   12. DASHBOARD
------------------------------------------------------------ */
function loadDashboard() {
    const sales = getSales();
    const products = getProducts();

    const totalSales  = sales.reduce((s, x) => s + x.total, 0);
    const totalProfit = sales.reduce((s, x) => s + (x.profit ?? x.total * 0.4), 0);
    const lowStock    = products.filter(p => p.stock <= 10).length;

    setText('totalSales', totalSales.toFixed(2));
    setText('totalProfit', totalProfit.toFixed(2));
    setText('totalOrders', sales.length);
    setText('totalProducts', products.length);
    setText('totalLowStock', lowStock);

    renderWeeklyChart(sales);
    renderTopProducts(sales);
    renderRecentTransactions(sales);
}

function renderWeeklyChart(sales) {
    const el = document.getElementById('weeklyChart');
    if (!el) return;

    const days = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = dayKey(d);
        const total = sales.filter(s => dayKey(s.date) === key)
                           .reduce((sum, s) => sum + s.total, 0);
        days.push({ label: d.toLocaleDateString('en-US', { weekday: 'short' }), total });
    }

    const max = Math.max(...days.map(d => d.total), 1);

    el.innerHTML = days.map(d => `
        <div class="bar-wrapper">
            <span class="bar-value">${d.total ? money(d.total).replace(getCurrency(), '') : ''}</span>
            <div class="bar" style="height:${Math.max(6, (d.total / max) * 140)}px" title="${money(d.total)}"></div>
            <span class="bar-label">${d.label}</span>
        </div>`).join('');
}

function renderTopProducts(sales) {
    const el = document.getElementById('topProducts');
    if (!el) return;

    const counts = {};
    sales.forEach(s => (s.items || []).forEach(i => {
        counts[i.name] = (counts[i.name] || 0) + i.qty;
    }));

    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);

    if (!sorted.length) {
        el.innerHTML = `<p class="empty-state">No sales data yet.</p>`;
        return;
    }

    const medalColors = ['#f59e0b', '#94a3b8', '#b45309'];

    el.innerHTML = sorted.map(([name, qty], i) => `
        <div class="list-row">
            <span>
                ${i < 3 ? `<i class="fas fa-medal" style="color:${medalColors[i]}"></i>` : ''}
                ${escapeHtml(name)}
            </span>
            <span class="fw-600">${qty} pcs</span>
        </div>`).join('');
}

function renderRecentTransactions(sales) {
    const tbody = document.getElementById('recentTransactions');
    if (!tbody) return;

    const recent = sales.slice(-5).reverse();

    tbody.innerHTML = recent.map(s => `
        <tr>
            <td>${escapeHtml(s.id)}</td>
            <td class="cell-wrap">${escapeHtml((s.items || []).map(i => i.name).join(', '))}</td>
            <td>${new Date(s.date).toLocaleString()}</td>
            <td>${money(s.total)}</td>
            <td><span class="badge badge-green">Completed</span></td>
        </tr>`).join('') || `<tr><td colspan="5" class="empty-state">No transactions yet.</td></tr>`;
}

/* ------------------------------------------------------------
   13. REPORTS
------------------------------------------------------------ */
function loadReports() {
    const sales = getSales();
    const totalSales  = sales.reduce((s, x) => s + x.total, 0);
    const totalProfit = sales.reduce((s, x) => s + (x.profit ?? x.total * 0.4), 0);

    setText('reportTotalSales', totalSales.toFixed(2));
    setText('reportTotalProfit', totalProfit.toFixed(2));
    setText('reportTotalTransactions', sales.length);
    setText('statRevenue', money(totalSales));
    setText('statTransactions', sales.length);
    setText('statAverage', money(sales.length ? totalSales / sales.length : 0));

    const today = dayKey();
    const todayTotal = sales.filter(s => dayKey(s.date) === today)
                            .reduce((sum, s) => sum + s.total, 0);
    setText('statToday', money(todayTotal));

    // Monthly summary (last 6 months with data)
    const months = {};
    sales.forEach(s => {
        const d = new Date(s.date);
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        if (!months[key]) months[key] = { label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), sales: 0, profit: 0 };
        months[key].sales  += s.total;
        months[key].profit += (s.profit ?? s.total * 0.4);
    });

    const tbody = document.getElementById('monthlyReport');
    if (tbody) {
        const rows = Object.keys(months).sort().slice(-6).map(k => `
            <tr>
                <td>${months[k].label}</td>
                <td>${money(months[k].sales)}</td>
                <td>${money(months[k].profit)}</td>
            </tr>`).join('');
        tbody.innerHTML = rows || `<tr><td colspan="3" class="empty-state">No data available</td></tr>`;
    }

    // Best seller (by quantity)
    const counts = {};
    sales.forEach(s => (s.items || []).forEach(i => {
        counts[i.name] = (counts[i.name] || 0) + i.qty;
    }));
    const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    setText('reportBestSeller', best ? best[0] : '—');
}

/* ------------------------------------------------------------
   14. SETTINGS
------------------------------------------------------------ */
function loadSettings() {
    const vat = document.getElementById('vatRate');
    const cur = document.getElementById('currencySymbol');
    const store = document.getElementById('storeName');

    if (vat)   vat.value = getVatRate();
    if (cur)   cur.value = getCurrency();
    if (store) store.value = getStoreName();
}

function savePreferences() {
    const vat = parseFloat(document.getElementById('vatRate').value);
    const cur = document.getElementById('currencySymbol').value.trim();
    const store = document.getElementById('storeName').value.trim();

    if (isNaN(vat) || vat < 0 || vat > 50)
        return showToast('VAT rate must be between 0 and 50.', 'warning');
    if (!cur) return showToast('Currency symbol is required.', 'warning');

    localStorage.setItem('pos_vat_rate', String(vat));
    localStorage.setItem('pos_currency', cur);
    localStorage.setItem('pos_store_name', store || "Ganzon's POS");

    refreshPageData();
    showToast('Preferences saved.', 'success');
}

function clearSales() {
    if (!confirm('Clear ALL sales history? This cannot be undone.')) return;
    localStorage.removeItem('pos_sales_history');
    refreshPageData();
    showToast('Sales data cleared.', 'info');
}

function resetInventory() {
    if (!confirm('Reset inventory to the default product list?')) return;
    saveProducts(DEFAULT_PRODUCTS.map(p => ({ ...p })));
    loadInventory();
    loadProducts();
    loadDashboard();
    showToast('Inventory reset.', 'success');
}

function backupData() {
    const data = {
        version: 2,
        exportedAt: new Date().toISOString(),
        products: getProducts(),
        sales: getSales(),
        customers: getCustomers(),
        preferences: {
            vatRate: getVatRate(),
            currency: getCurrency(),
            storeName: getStoreName()
        }
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ganzon-pos-backup-${dayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded.', 'success');
}

function restoreData() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';

    input.onchange = e => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = ev => {
            try {
                const data = JSON.parse(ev.target.result);
                if (data.products)  saveProducts(data.products);
                if (data.sales)     saveSales(data.sales);
                if (data.customers) saveCustomers(data.customers);

                if (data.preferences) {
                    if (data.preferences.vatRate !== undefined) localStorage.setItem('pos_vat_rate', data.preferences.vatRate);
                    if (data.preferences.currency)              localStorage.setItem('pos_currency', data.preferences.currency);
                    if (data.preferences.storeName)             localStorage.setItem('pos_store_name', data.preferences.storeName);
                }

                showToast('Data restored successfully.', 'success');
                setTimeout(() => location.reload(), 900);
            } catch {
                showToast('Invalid backup file.', 'error');
            }
        };
        reader.readAsText(file);
    };

    input.click();
}

function resetSystem() {
    if (!confirm('⚠️ This will erase EVERYTHING (products, sales, customers, accounts). Continue?')) return;
    if (!confirm('Are you absolutely sure?')) return;

    localStorage.clear();
    showToast('System reset. Redirecting…', 'info');
    setTimeout(() => (window.location.href = 'index.html'), 1200);
}

/* ------------------------------------------------------------
   15. LOGOUT
------------------------------------------------------------ */
function logout() {
    if (!confirm('Log out of Ganzon\'s POS?')) return;
    localStorage.removeItem('pos_current_user');
    window.location.href = 'index.html';
}

/* ------------------------------------------------------------
   16. PAGE REFRESH ROUTER
------------------------------------------------------------ */
function refreshPageData() {
    const page = window.location.pathname.split('/').pop() || 'dashboard.html';

    if (page === 'cashier.html')   { loadProducts(); renderCart(); loadCustomerOptions(); }
    if (page === 'inventory.html') { loadInventory(); }
    if (page === 'sales.html')     { loadSales(); }
    if (page === 'reports.html')   { loadReports(); }
    if (page === 'customers.html') { loadCustomers(); }
    if (page === 'dashboard.html') { loadDashboard(); }
    if (page === 'settings.html')  { loadSettings(); }
}

/* ------------------------------------------------------------
   17. INIT
------------------------------------------------------------ */
document.addEventListener('DOMContentLoaded', () => {
    // User info in header
    const user = JSON.parse(localStorage.getItem('pos_current_user') || 'null');
    if (user) {
        document.querySelectorAll('#userName').forEach(el => el.textContent = user.name);
        document.querySelectorAll('#userAvatar').forEach(el => el.textContent = user.name.charAt(0).toUpperCase());
        document.querySelectorAll('#settingsUser').forEach(el => el.textContent = user.name);
        document.querySelectorAll('#welcomeMsg').forEach(el => el.textContent = 'Welcome back, ' + user.name + '!');
    }

    loadCart();
    refreshPageData();

    // Close modals with ESC / backdrop click
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
        backdrop.addEventListener('click', e => {
            if (e.target === backdrop) backdrop.classList.remove('open');
        });
    });
});