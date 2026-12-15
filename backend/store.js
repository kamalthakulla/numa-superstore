const { DatabaseSync } = require('node:sqlite');
const { randomBytes, createHash, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const fs = require('node:fs');
const path = require('node:path');
const deriveKey = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const catalogue = require('./catalogue.json');

function createStore(filename = path.join(__dirname, 'data', 'numa.sqlite')) {
  if (filename !== ':memory:') fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL, password_hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      request_id TEXT NOT NULL, items TEXT NOT NULL, total_pence INTEGER NOT NULL,
      created_at TEXT NOT NULL, UNIQUE(user_id, request_id));
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, price_pence INTEGER NOT NULL,
      category TEXT NOT NULL, icon TEXT NOT NULL);`);
  const productColumns = new Set(db.prepare('PRAGMA table_info(products)').all().map(column => column.name));
  if (!productColumns.has('description')) db.exec("ALTER TABLE products ADD COLUMN description TEXT NOT NULL DEFAULT ''");
  if (!productColumns.has('details')) db.exec("ALTER TABLE products ADD COLUMN details TEXT NOT NULL DEFAULT '{}'");
  db.exec('CREATE TABLE IF NOT EXISTS catalogue_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const seed = db.prepare('INSERT OR IGNORE INTO products(id,name,price_pence,category,icon) VALUES (?,?,?,?,?)');
  for (const product of catalogue) seed.run(product.id,product.name,product.pricePence,product.category,product.icon);
  const migration = 'detailed-products-20261129-v1';
  if (!db.prepare('SELECT id FROM catalogue_migrations WHERE id=?').get(migration)) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const hasOrders = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='orders'").get();
      if (hasOrders && db.prepare('PRAGMA table_info(orders)').all().some(column => column.name === 'item_details')) {
        for (const row of db.prepare('SELECT * FROM orders WHERE item_details IS NULL').all()) {
          const lines = JSON.parse(row.items).map(item => {
            const old = db.prepare('SELECT * FROM products WHERE id=?').get(item.productId);
            return {productId:item.productId,name:old?.name || 'Product #'+item.productId,quantity:item.quantity,unitPrice:old ? old.price_pence/100 : null};
          });
          const total = lines.reduce((sum,item) => sum+Math.round((item.unitPrice || 0)*100)*item.quantity,0);
          if (total !== row.total_pence) for (const item of lines) item.unitPrice = null;
          db.prepare('UPDATE orders SET item_details=? WHERE id=?').run(JSON.stringify(lines),row.id);
        }
      }
      const update = db.prepare('UPDATE products SET name=?,description=?,details=? WHERE id=?');
      for (const product of catalogue) {
        const {pricePence, ...details} = product;
        update.run(product.name,product.description,JSON.stringify(details),product.id);
      }
      db.prepare('INSERT INTO catalogue_migrations VALUES (?,?)').run(migration,new Date().toISOString());
      db.exec('COMMIT');
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  return {
    db,
    products() {
      return db.prepare('SELECT * FROM products ORDER BY id').all().map(p => ({
        ...JSON.parse(p.details), id: p.id, name: p.name, price: p.price_pence / 100,
        currency: 'GBP', category: p.category, icon: p.icon, description: p.description
      }));
    },
    placeOrder(userId, requestId, items) {
      db.exec('BEGIN IMMEDIATE');
      try {
        let row = db.prepare('SELECT * FROM orders WHERE user_id=? AND request_id=?').get(userId, requestId);
        if (row && row.items !== JSON.stringify(items)) {
          const error = new Error('This checkout request was already used for a different cart');
          error.status = 409;
          throw error;
        }
        if (!row) {
          const total = items.reduce((sum, item) => {
            const product = db.prepare('SELECT price_pence FROM products WHERE id=?').get(item.productId);
            if (!product) {
              const error = new Error('A product is no longer available');
              error.status = 400;
              throw error;
            }
            return sum + product.price_pence * item.quantity;
          }, 0);
          const result = db.prepare('INSERT INTO orders(user_id,request_id,items,total_pence,created_at) VALUES (?,?,?,?,?)')
            .run(userId, requestId, JSON.stringify(items), total, new Date().toISOString());
          row = db.prepare('SELECT * FROM orders WHERE id=?').get(result.lastInsertRowid);
        }
        db.exec('COMMIT');
        return { id: row.id, total: row.total_pence / 100, currency: 'GBP',
          status: 'confirmed', payment: 'Pay on collection', createdAt: row.created_at };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    async register(name, email, password) {
      const salt = randomBytes(16).toString('hex');
      const hash = (await deriveKey(password, salt, 64)).toString('hex');
      const result = db.prepare('INSERT INTO users(name,email,salt,password_hash) VALUES (?,?,?,?)').run(name,email,salt,hash);
      return { id: Number(result.lastInsertRowid), name, email };
    },
    async login(email, password) {
      const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
      const actual = await deriveKey(password, user?.salt || 'unknown-account-salt', 64);
      if (!user || !timingSafeEqual(actual, Buffer.from(user.password_hash, 'hex'))) return null;
      return { id: user.id, name: user.name, email: user.email };
    },
    session(user) {
      db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
      const token = randomBytes(32).toString('hex');
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), user.id, Date.now()+86400000);
      return { token, user, expiresInSeconds: 86400 };
    },
    user(token) {
      return db.prepare(`SELECT u.id,u.name,u.email FROM users u JOIN sessions s ON s.user_id=u.id
        WHERE s.token_hash=? AND s.expires>?`).get(digest(token), Date.now());
    },
    logout(token) { db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token)); },
    close() { db.close(); }
  };
}
module.exports = { createStore };
