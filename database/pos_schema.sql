-- ============================================================
--  Ganzon's POS — MySQL 8.0+ Database Schema
-- ------------------------------------------------------------
--  Import:  mysql -u root -p < database/pos_schema.sql
--  Test:    SOURCE database/pos_schema.sql   (inside the mysql client)
--
--  Maps the existing localStorage data in js/script.js + js/auth.js:
--    pos_users          -> users
--    pos_products       -> products, categories
--    pos_customers      -> customers
--    pos_sales_history  -> sales, sale_items
--    pos_vat_rate       -> settings.vat_rate
--    pos_currency       -> settings.currency_symbol
--    pos_store_name     -> settings.store_name
--
--  Requirements: MySQL 8.0.16+ (CHECK constraints are enforced),
--  InnoDB (for foreign keys and transactional integrity).
-- ============================================================


-- ------------------------------------------------------------
-- 0. DATABASE
-- ------------------------------------------------------------
DROP DATABASE IF EXISTS pos_db;

CREATE DATABASE pos_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE pos_db;


-- ------------------------------------------------------------
-- 1. TABLES
--    Dropped in reverse dependency order so re-imports are safe.
-- ------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS stock_movements;
DROP TABLE IF EXISTS sale_items;
DROP TABLE IF EXISTS sales;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS settings;

SET FOREIGN_KEY_CHECKS = 1;


-- 1.1 Users (cashiers, managers, admins) ------------------------
CREATE TABLE users (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name          VARCHAR(120)    NOT NULL,
    email         VARCHAR(190)    NOT NULL,
    password      VARCHAR(255)    NOT NULL COMMENT 'bcrypt hash, never plain text',
    role          ENUM('admin', 'manager', 'cashier') NOT NULL DEFAULT 'cashier',
    is_active     BOOLEAN         NOT NULL DEFAULT TRUE,
    last_login_at DATETIME        NULL,
    created_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                  ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    KEY idx_users_role (role)
) ENGINE = InnoDB;


-- 1.2 Categories (products.category) ----------------------------
CREATE TABLE categories (
    id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name        VARCHAR(80)  NOT NULL,
    description VARCHAR(255) NULL,

    PRIMARY KEY (id),
    UNIQUE KEY uq_categories_name (name)
) ENGINE = InnoDB;


-- 1.3 Products (pos_products) -----------------------------------
CREATE TABLE products (
    id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    sku                 VARCHAR(50)     NULL,
    barcode             VARCHAR(100)    NULL,
    name                VARCHAR(150)    NOT NULL,
    category_id         INT UNSIGNED    NULL,
    icon                VARCHAR(16)     NOT NULL DEFAULT '📦',
    price               DECIMAL(12, 2)  NOT NULL,
    cost                DECIMAL(12, 2)  NOT NULL DEFAULT 0.00,
    stock               INT             NOT NULL DEFAULT 0,
    low_stock_threshold INT             NOT NULL DEFAULT 10,
    is_active           BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE KEY uq_products_sku (sku),
    UNIQUE KEY uq_products_barcode (barcode),
    KEY idx_products_name (name),
    KEY idx_products_category (category_id),
    KEY idx_products_stock (stock),

    CONSTRAINT fk_products_category
        FOREIGN KEY (category_id) REFERENCES categories (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_products_price CHECK (price >= 0),
    CONSTRAINT chk_products_cost  CHECK (cost  >= 0),
    CONSTRAINT chk_products_stock CHECK (stock >= 0)
) ENGINE = InnoDB;


-- 1.4 Customers (pos_customers) ---------------------------------
CREATE TABLE customers (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name        VARCHAR(150)    NOT NULL,
    phone       VARCHAR(40)     NULL,
    email       VARCHAR(190)    NULL,
    total_spent DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,
    visit_count INT UNSIGNED    NOT NULL DEFAULT 0,
    notes       VARCHAR(500)    NULL,
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    KEY idx_customers_name (name),
    KEY idx_customers_phone (phone),
    KEY idx_customers_email (email),

    CONSTRAINT chk_customers_spent CHECK (total_spent >= 0)
) ENGINE = InnoDB;


-- 1.5 Sales headers (pos_sales_history) -------------------------
CREATE TABLE sales (
    id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    invoice_no    VARCHAR(40)     NOT NULL COMMENT 'e.g. INV-20261118-0001',
    sale_date     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    subtotal      DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,
    vat_rate      DECIMAL(5, 2)   NOT NULL DEFAULT 12.00,
    vat_amount    DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,
    total         DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,
    profit        DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,
    payment_method ENUM('cash', 'card', 'gcash', 'other') NOT NULL DEFAULT 'cash',
    cash_tendered DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,
    change_amount DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,
    customer_id   BIGINT UNSIGNED NULL,
    cashier_id    BIGINT UNSIGNED NULL,

    PRIMARY KEY (id),
    UNIQUE KEY uq_sales_invoice (invoice_no),
    KEY idx_sales_date (sale_date),
    KEY idx_sales_customer (customer_id),
    KEY idx_sales_cashier (cashier_id),

    CONSTRAINT fk_sales_customer
        FOREIGN KEY (customer_id) REFERENCES customers (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_sales_cashier
        FOREIGN KEY (cashier_id) REFERENCES users (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_sales_total  CHECK (total   >= 0),
    CONSTRAINT chk_sales_change CHECK (change_amount >= 0)
) ENGINE = InnoDB;


-- 1.6 Sale line items (cart lines inside each sale) -------------
--     Prices/names are snapshotted so historical receipts never
--     change when a product is edited or deleted.
CREATE TABLE sale_items (
    id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    sale_id      BIGINT UNSIGNED NOT NULL,
    product_id   BIGINT UNSIGNED NULL,
    product_name VARCHAR(150)    NOT NULL,
    unit_price   DECIMAL(12, 2)  NOT NULL,
    unit_cost    DECIMAL(12, 2)  NOT NULL DEFAULT 0.00,
    quantity     INT UNSIGNED    NOT NULL,
    line_total   DECIMAL(14, 2)  NOT NULL DEFAULT 0.00,

    PRIMARY KEY (id),
    KEY idx_sale_items_sale (sale_id),
    KEY idx_sale_items_product (product_id),

    CONSTRAINT fk_sale_items_sale
        FOREIGN KEY (sale_id) REFERENCES sales (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_sale_items_product
        FOREIGN KEY (product_id) REFERENCES products (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_sale_items_qty CHECK (quantity > 0)
) ENGINE = InnoDB;


-- 1.7 Stock audit trail (restock, sale, return, adjustment) -----
CREATE TABLE stock_movements (
    id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    product_id     BIGINT UNSIGNED NOT NULL,
    movement_type  ENUM('initial', 'restock', 'sale', 'return', 'adjustment') NOT NULL,
    quantity_change INT            NOT NULL COMMENT 'negative = stock out',
    stock_after    INT             NULL,
    reason         VARCHAR(255)    NULL,
    sale_id        BIGINT UNSIGNED NULL,
    user_id        BIGINT UNSIGNED NULL,
    created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    KEY idx_stock_movements_product (product_id, created_at),
    KEY idx_stock_movements_sale (sale_id),
    KEY idx_stock_movements_type (movement_type),

    CONSTRAINT fk_stock_movements_product
        FOREIGN KEY (product_id) REFERENCES products (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_stock_movements_sale
        FOREIGN KEY (sale_id) REFERENCES sales (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_stock_movements_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE = InnoDB;


-- 1.8 Store settings (single row, id = 1) -----------------------
CREATE TABLE settings (
    id                   TINYINT UNSIGNED NOT NULL DEFAULT 1,
    store_name           VARCHAR(150)    NOT NULL DEFAULT 'Ganzon''s POS',
    currency_symbol      VARCHAR(8)      NOT NULL DEFAULT '₱',
    vat_rate             DECIMAL(5, 2)   NOT NULL DEFAULT 12.00,
    low_stock_threshold  INT UNSIGNED    NOT NULL DEFAULT 10,
    receipt_footer       VARCHAR(255)    NULL DEFAULT 'Thank you for your purchase!',
    updated_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP
                                         ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    CONSTRAINT chk_settings_single_row CHECK (id = 1),
    CONSTRAINT chk_settings_vat CHECK (vat_rate >= 0 AND vat_rate <= 50)
) ENGINE = InnoDB;


-- ------------------------------------------------------------
-- 2. TRIGGERS
--    Keep stock, sales totals and customer spend consistent
--    automatically, so the app layer cannot forget to update them.
-- ------------------------------------------------------------
DELIMITER $$


-- 2.1 Compute each line total before it is stored ---------------
DROP TRIGGER IF EXISTS trg_sale_items_before_insert$$
CREATE TRIGGER trg_sale_items_before_insert
BEFORE INSERT ON sale_items
FOR EACH ROW
BEGIN
    SET NEW.line_total = ROUND(NEW.unit_price * NEW.quantity, 2);
END$$


-- 2.2 Deduct stock, log the movement, recompute the sale -------
DROP TRIGGER IF EXISTS trg_sale_items_after_insert$$
CREATE TRIGGER trg_sale_items_after_insert
AFTER INSERT ON sale_items
FOR EACH ROW
BEGIN
    DECLARE v_stock       INT;
    DECLARE v_customer_id BIGINT UNSIGNED;

    -- Deduct stock and write the audit row
    IF NEW.product_id IS NOT NULL THEN
        UPDATE products
           SET stock = stock - NEW.quantity
         WHERE id = NEW.product_id;

        SELECT stock INTO v_stock FROM products WHERE id = NEW.product_id;

        INSERT INTO stock_movements
               (product_id, movement_type, quantity_change, stock_after, sale_id)
        VALUES (NEW.product_id, 'sale', -NEW.quantity, v_stock, NEW.sale_id);
    END IF;

    -- Recalculate the whole sale from its lines (VAT is inclusive)
    UPDATE sales s
       SET s.subtotal   = (SELECT COALESCE(SUM(line_total), 0)
                             FROM sale_items WHERE sale_id = s.id),
           s.vat_amount = ROUND(
               (SELECT COALESCE(SUM(line_total), 0) FROM sale_items WHERE sale_id = s.id)
               * s.vat_rate / (100 + s.vat_rate), 2),
           s.total      = (SELECT COALESCE(SUM(line_total), 0)
                             FROM sale_items WHERE sale_id = s.id),
           s.profit     = (SELECT COALESCE(SUM((unit_price - unit_cost) * quantity), 0)
                             FROM sale_items WHERE sale_id = s.id)
     WHERE s.id = NEW.sale_id;

    -- Recalculate the buyer's lifetime spend (recompute, never increment)
    SELECT s.customer_id INTO v_customer_id FROM sales WHERE id = NEW.sale_id;

    IF v_customer_id IS NOT NULL THEN
        UPDATE customers c
           SET c.total_spent = (SELECT COALESCE(SUM(s.total), 0)
                                  FROM sales s WHERE s.customer_id = c.id),
               c.visit_count = (SELECT COUNT(*)
                                  FROM sales s WHERE s.customer_id = c.id)
         WHERE c.id = v_customer_id;
    END IF;
END$$


-- 2.3 Put stock back and recompute when a line is removed ------
DROP TRIGGER IF EXISTS trg_sale_items_after_delete$$
CREATE TRIGGER trg_sale_items_after_delete
AFTER DELETE ON sale_items
FOR EACH ROW
BEGIN
    DECLARE v_stock       INT;
    DECLARE v_customer_id BIGINT UNSIGNED;

    IF OLD.product_id IS NOT NULL THEN
        UPDATE products
           SET stock = stock + OLD.quantity
         WHERE id = OLD.product_id;

        SELECT stock INTO v_stock FROM products WHERE id = OLD.product_id;

        INSERT INTO stock_movements
               (product_id, movement_type, quantity_change, stock_after, reason, sale_id)
        VALUES (OLD.product_id, 'return', OLD.quantity, v_stock,
                'Sale line removed', OLD.sale_id);
    END IF;

    UPDATE sales s
       SET s.subtotal   = (SELECT COALESCE(SUM(line_total), 0)
                             FROM sale_items WHERE sale_id = s.id),
           s.vat_amount = ROUND(
               (SELECT COALESCE(SUM(line_total), 0) FROM sale_items WHERE sale_id = s.id)
               * s.vat_rate / (100 + s.vat_rate), 2),
           s.total      = (SELECT COALESCE(SUM(line_total), 0)
                             FROM sale_items WHERE sale_id = s.id),
           s.profit     = (SELECT COALESCE(SUM((unit_price - unit_cost) * quantity), 0)
                             FROM sale_items WHERE sale_id = s.id)
     WHERE s.id = OLD.sale_id;

    SELECT s.customer_id INTO v_customer_id FROM sales WHERE id = OLD.sale_id;

    IF v_customer_id IS NOT NULL THEN
        UPDATE customers c
           SET c.total_spent = (SELECT COALESCE(SUM(s.total), 0)
                                  FROM sales s WHERE s.customer_id = c.id),
               c.visit_count = (SELECT COUNT(*)
                                  FROM sales s WHERE s.customer_id = c.id)
         WHERE c.id = v_customer_id;
    END IF;
END$$


DELIMITER ;


-- ------------------------------------------------------------
-- 3. VIEWS (handy for dashboards and reports)
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW v_inventory_status AS
SELECT
    p.id,
    p.name,
    p.icon,
    c.name                                          AS category,
    p.stock,
    p.low_stock_threshold,
    p.price,
    p.cost,
    ROUND(p.stock * p.cost, 2)                      AS stock_value,
    CASE
        WHEN p.stock <= 0                  THEN 'Out of Stock'
        WHEN p.stock <= p.low_stock_threshold THEN 'Low Stock'
        ELSE 'In Stock'
    END                                             AS status
FROM products p
LEFT JOIN categories c ON c.id = p.category_id
WHERE p.is_active = TRUE;


CREATE OR REPLACE VIEW v_product_sales AS
SELECT
    si.product_id,
    si.product_name,
    SUM(si.quantity)                                AS units_sold,
    ROUND(SUM(si.line_total), 2)                    AS revenue,
    ROUND(SUM((si.unit_price - si.unit_cost) * si.quantity), 2) AS profit
FROM sale_items si
GROUP BY si.product_id, si.product_name;


CREATE OR REPLACE VIEW v_daily_sales AS
SELECT
    DATE(s.sale_date)                               AS sale_day,
    COUNT(*)                                        AS transactions,
    ROUND(SUM(s.subtotal), 2)                       AS gross_sales,
    ROUND(SUM(s.vat_amount), 2)                     AS vat_collected,
    ROUND(SUM(s.profit), 2)                         AS gross_profit
FROM sales s
GROUP BY DATE(s.sale_date);


-- ------------------------------------------------------------
-- 4. SEED DATA
-- ------------------------------------------------------------
START TRANSACTION;

-- 4.1 Store settings -------------------------------------------
INSERT INTO settings (id, store_name, currency_symbol, vat_rate, low_stock_threshold)
VALUES (1, 'Ganzon''s POS', '₱', 12.00, 10);


-- 4.2 Users ----------------------------------------------------
-- NOTE: the hashes below are bcrypt hashes of "password".
--       Replace them, or hash real passwords server-side, before
--       going live.
INSERT INTO users (id, name, email, password, role) VALUES
(1, 'Store Admin', 'admin@ganzonpos.test',
 '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi', 'admin'),
(2, 'Cashier One', 'cashier@ganzonpos.test',
 '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi', 'cashier');


-- 4.3 Categories & products (matches DEFAULT_PRODUCTS) ---------
INSERT INTO categories (id, name, description) VALUES
(1, 'Drinks', 'Bottled and canned beverages'),
(2, 'Snacks', 'Chips, biscuits and other snacks');

INSERT INTO products (id, name, category_id, icon, price, cost, stock) VALUES
(1, 'Coca Cola',     1, '🥤', 30.00,  18.00, 120),
(2, 'Pepsi',         1, '🥤', 30.00,  18.00,  95),
(3, 'Sprite',        1, '🥤', 30.00,  18.00,  85),
(4, 'Royal',         1, '🥤', 30.00,  18.00,  60),
(5, 'Lays',          2, '🍟', 65.00,  35.00,  40),
(6, 'Oreo',          2, '🍪', 20.00,  10.00,  70),
(7, 'Pringles',      2, '🥨', 120.00, 65.00,  22),
(8, 'Mineral Water', 1, '💧', 20.00,  10.00, 150);


-- 4.4 Customers ------------------------------------------------
INSERT INTO customers (id, name, phone, email) VALUES
(1, 'Maria Santos', '09171234567', 'maria.santos@example.com'),
(2, 'Jose Dela Cruz', '09181234567', 'jose.delacruz@example.com');


-- 4.5 A demo sale (triggers do the rest) -----------------------
--    2x Coca Cola + 1x Lays, cash payment, walk-in customer.
--    Stock is deducted and totals are recalculated by the
--    triggers in section 2.
INSERT INTO sales (id, invoice_no, sale_date, vat_rate, payment_method,
                   cash_tendered, change_amount, customer_id, cashier_id)
VALUES (1, 'INV-20261118-0001', '2026-11-18 10:30:00', 12.00, 'cash',
        200.00, 75.00, 1, 2);

INSERT INTO sale_items (sale_id, product_id, product_name, unit_price, unit_cost, quantity)
VALUES
(1, 1, 'Coca Cola', 30.00, 18.00, 2),
(1, 5, 'Lays',      65.00, 35.00, 1);

COMMIT;


-- ------------------------------------------------------------
-- 5. VERIFY
--    Expected: sale total 125.00, VAT 13.39, profit 54.00;
--    Coca Cola stock 118, Lays stock 39;
--    Maria Santos total_spent 125.00, visit_count 1.
-- ------------------------------------------------------------
SELECT 'sales' AS section, invoice_no, subtotal, vat_amount, total, profit
  FROM sales;

SELECT 'products' AS section, name, stock FROM products ORDER BY id;

SELECT 'customers' AS section, name, total_spent, visit_count FROM customers;

SELECT 'inventory' AS section, name, stock, status FROM v_inventory_status;