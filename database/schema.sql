CREATE DATABASE IF NOT EXISTS wallet_db;
USE wallet_db;

CREATE TABLE IF NOT EXISTS users (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100)  NOT NULL,
  email         VARCHAR(150)  NOT NULL UNIQUE,
  password_hash VARCHAR(255)  NOT NULL,
  created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS wallets (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     BIGINT UNSIGNED NULL UNIQUE,
  is_system   BOOLEAN         NOT NULL DEFAULT FALSE,
  balance     DECIMAL(15,2)   NOT NULL DEFAULT 0.00,
  currency    CHAR(3)         NOT NULL DEFAULT 'INR',
  version     INT UNSIGNED    NOT NULL DEFAULT 0,
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_wallet_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT chk_balance_non_negative CHECK (is_system = TRUE OR balance >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS transactions (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_id  CHAR(36)        NOT NULL UNIQUE,
  type          ENUM('TOPUP','TRANSFER') NOT NULL,
  amount        DECIMAL(15,2)   NOT NULL,
  status        ENUM('SUCCESS','FAILED') NOT NULL DEFAULT 'SUCCESS',
  description   VARCHAR(255)    NULL,
  created_at    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_amount_positive CHECK (amount > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ledger_entries (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id  BIGINT UNSIGNED NOT NULL,
  wallet_id       BIGINT UNSIGNED NOT NULL,
  entry_type      ENUM('DEBIT','CREDIT') NOT NULL,
  amount          DECIMAL(15,2)   NOT NULL,
  balance_after   DECIMAL(15,2)   NOT NULL,
  created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ledger_txn    FOREIGN KEY (transaction_id) REFERENCES transactions(id),
  CONSTRAINT fk_ledger_wallet FOREIGN KEY (wallet_id)      REFERENCES wallets(id),
  CONSTRAINT chk_ledger_amount_positive CHECK (amount > 0),
  INDEX idx_ledger_wallet_created (wallet_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id          BIGINT UNSIGNED NOT NULL,
  idempotency_key  VARCHAR(100)    NOT NULL,
  response_body    JSON            NULL,
  created_at       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_idem_user FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE KEY uq_user_key (user_id, idempotency_key)
) ENGINE=InnoDB;

-- System wallet: source of money for top-ups (not owned by any user)
INSERT INTO wallets (user_id, is_system, balance)
SELECT NULL, TRUE, 0.00
WHERE NOT EXISTS (SELECT 1 FROM wallets WHERE is_system = TRUE);