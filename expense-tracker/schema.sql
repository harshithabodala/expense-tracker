-- Expense Tracker System — MySQL schema
-- Run this once to create the database and tables:
--   mysql -u root -p < schema.sql

CREATE DATABASE IF NOT EXISTS expense_tracker;
USE expense_tracker;

CREATE TABLE IF NOT EXISTS users (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    name          VARCHAR(100)  NOT NULL,
    email         VARCHAR(150)  NOT NULL UNIQUE,
    password_hash VARCHAR(255)  NOT NULL,
    created_at    TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transactions (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    type        ENUM('income', 'expense') NOT NULL,
    category    VARCHAR(60)   NOT NULL,
    amount      DECIMAL(10,2) NOT NULL,
    description VARCHAR(255),
    txn_date    DATE          NOT NULL,
    created_at  TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_date (user_id, txn_date),
    INDEX idx_user_category (user_id, category)
);

-- Seed a default demo user so the app works immediately.
-- Password is "demo1234" (hashed with werkzeug's generate_password_hash
-- at app startup on first run — see app.py `ensure_demo_user`).
INSERT INTO users (id, name, email, password_hash)
VALUES (1, 'Demo User', 'demo@example.com', 'placeholder')
ON DUPLICATE KEY UPDATE id = id;

-- A few sample transactions so the dashboard isn't empty on first load.
INSERT INTO transactions (user_id, type, category, amount, description, txn_date) VALUES
(1, 'income',  'Salary',        45000.00, 'Monthly salary',        CURDATE() - INTERVAL 12 DAY),
(1, 'expense', 'Groceries',       2350.00, 'Weekly groceries',      CURDATE() - INTERVAL 10 DAY),
(1, 'expense', 'Rent',           15000.00, 'August rent',           CURDATE() - INTERVAL 9 DAY),
(1, 'expense', 'Transport',        850.00, 'Fuel + cab',            CURDATE() - INTERVAL 6 DAY),
(1, 'expense', 'Entertainment',   1200.00, 'Movies & dining out',   CURDATE() - INTERVAL 4 DAY),
(1, 'income',  'Freelance',       6000.00, 'Side project payment',  CURDATE() - INTERVAL 3 DAY),
(1, 'expense', 'Utilities',       2100.00, 'Electricity + internet',CURDATE() - INTERVAL 2 DAY);
