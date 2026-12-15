const Stripe = require('stripe');
const express = require('express');

function commerce(store) {
  const db = store.db;
  db.exec(`CREATE TABLE IF NOT EXISTS carts (
    user_id INTEGER PRIMARY KEY REFERENCES users(id), items TEXT NOT NULL DEFAULT '[]', revision INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS payment_events (id TEXT PRIMARY KEY, received_at TEXT NOT NULL);`);
  const columns = new Set(db.prepare('PRAGMA table_info(orders)').all().map(row => row.name));
  for (const [name, definition] of Object.entries({
    payment_method: "TEXT NOT NULL DEFAULT 'collection'",
    payment_status: "TEXT NOT NULL DEFAULT 'unpaid'",
    status: "TEXT NOT NULL DEFAULT 'confirmed'",
    cart_revision: 'INTEGER', stripe_session: 'TEXT', checkout_url: 'TEXT', payment_intent: 'TEXT',
    item_details: 'TEXT'
  })) if (!columns.has(name)) db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${definition}`);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS orders_stripe_session ON orders(stripe_session)');

  function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = action(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function quote(items, empty = false) {
    if (!Array.isArray(items) || (!empty && !items.length) || items.length > 100 ||
        items.some(item => !item || !Number.isInteger(item.productId) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999) ||
        new Set(items.map(item => item.productId)).size !== items.length) fail('Please check the cart items and quantities');
    return [...items].sort((a,b) => a.productId-b.productId).map(item => {
      const product = db.prepare('SELECT * FROM products WHERE id=?').get(item.productId);
      if (!product) fail('A product is no longer available');
      const details = JSON.parse(product.details || '{}');
      return { productId: product.id, name: product.name, variant: details.variant || '', sku: details.sku || '', quantity: item.quantity, unitPrice: product.price_pence / 100 };
    });
  }
  function normal(items) { return items.map(({ productId, quantity }) => ({ productId, quantity })); }
  function cart(userId) {
    db.prepare('INSERT OR IGNORE INTO carts(user_id) VALUES (?)').run(userId);
    const row = db.prepare('SELECT * FROM carts WHERE user_id=?').get(userId);
    const details = quote(JSON.parse(row.items), true);
    return { revision: row.revision, items: normal(details), total: details.reduce((sum, i) => sum+Math.round(i.unitPrice*100)*i.quantity,0)/100, currency: 'GBP' };
  }
  function saveCart(userId, items, revision) {
    const details = quote(items, true);
    if (!Number.isInteger(revision) || revision < 0) fail('Reload your cart before saving');
    return transaction(() => {
      cart(userId);
      const result = db.prepare('UPDATE carts SET items=?, revision=revision+1 WHERE user_id=? AND revision=?')
        .run(JSON.stringify(normal(details)),userId,revision);
      if (!result.changes) fail('Your cart changed in another app. Reload it and try again.',409);
      return cart(userId);
    });
  }
  function clearPurchased(row) {
    const current = cart(row.user_id);
    if (row.cart_revision !== null && current.revision === row.cart_revision &&
        JSON.stringify(current.items) === JSON.stringify(normal(quote(JSON.parse(row.items))))) {
      db.prepare("UPDATE carts SET items='[]', revision=revision+1 WHERE user_id=?").run(row.user_id);
    }
  }
  function order(row) {
    if (!row) return null;
    return { id: row.id, total: row.total_pence/100, currency: 'GBP', status: row.status,
      paymentStatus: row.payment_status, paymentMethod: row.payment_method,
      payment: row.payment_method === 'card' ? (row.payment_status === 'paid' ? 'Paid by card' : 'Card payment pending') : 'Pay on collection',
      createdAt: row.created_at, items: row.item_details ? JSON.parse(row.item_details) : quote(JSON.parse(row.items)),
      checkoutUrl: row.status === 'pending' ? row.checkout_url : null };
  }
  function getOrder(userId, id) {
    const row = db.prepare('SELECT * FROM orders WHERE user_id=? AND id=?').get(userId,id);
    if (!row) fail('Order not found',404);
    return row;
  }
  function collection(userId, requestId, items, revision) {
    const details = quote(items);
    return transaction(() => {
      let row = db.prepare('SELECT * FROM orders WHERE user_id=? AND request_id=?').get(userId,requestId);
      if (row) {
        if (row.payment_method !== 'collection' || JSON.stringify(normal(quote(JSON.parse(row.items)))) !== JSON.stringify(normal(details))) fail('This checkout request was already used for a different cart',409);
        return order(row);
      }
      const total = details.reduce((sum, item) => sum+Math.round(item.unitPrice*100)*item.quantity,0);
      const result = db.prepare(`INSERT INTO orders(user_id,request_id,items,total_pence,created_at,cart_revision,item_details)
        VALUES (?,?,?,?,?,?,?)`).run(userId,requestId,JSON.stringify(normal(details)),total,new Date().toISOString(),revision ?? null,JSON.stringify(details));
      row = getOrder(userId,Number(result.lastInsertRowid));
      clearPurchased(row);
      return order(row);
    });
  }
  function pending(userId, requestId, items, revision) {
    const details = quote(items);
    return transaction(() => {
      let row = db.prepare('SELECT * FROM orders WHERE user_id=? AND request_id=?').get(userId,requestId);
      if (row) {
        if (row.payment_method !== 'card' || JSON.stringify(normal(quote(JSON.parse(row.items)))) !== JSON.stringify(normal(details))) fail('Checkout request was already used for a different order',409);
        return row;
      }
      const current = cart(userId);
      if (current.revision !== revision || JSON.stringify(current.items) !== JSON.stringify(normal(details))) fail('Your cart changed. Reload it before paying.',409);
      row = db.prepare("SELECT * FROM orders WHERE user_id=? AND cart_revision=? AND payment_method='card' AND status='pending'").get(userId,revision);
      if (row) return row;
      const total = details.reduce((sum, i) => sum+Math.round(i.unitPrice*100)*i.quantity,0);
      const result = db.prepare(`INSERT INTO orders(user_id,request_id,items,total_pence,created_at,payment_method,status,cart_revision,item_details)
        VALUES (?,?,?,?,?,'card','pending',?,?)`).run(userId,requestId,JSON.stringify(normal(details)),total,new Date().toISOString(),revision,JSON.stringify(details));
      return getOrder(userId,Number(result.lastInsertRowid));
    });
  }
  function applySession(session, eventId) {
    return transaction(() => {
      if (eventId && db.prepare('SELECT id FROM payment_events WHERE id=?').get(eventId)) return;
      const row = db.prepare('SELECT * FROM orders WHERE stripe_session=?').get(session.id);
      if (!row || session.client_reference_id !== String(row.id) || session.currency !== 'gbp' || session.amount_total !== row.total_pence) fail('Payment does not match its order',409);
      if (session.payment_status === 'paid') {
        db.prepare("UPDATE orders SET status='confirmed',payment_status='paid',payment_intent=? WHERE id=?")
          .run(typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id || null,row.id);
        if (row.payment_status !== 'paid') clearPurchased(row);
      } else if (session.status === 'expired' && row.payment_status !== 'paid') {
        db.prepare("UPDATE orders SET status='expired' WHERE id=?").run(row.id);
      }
      if (eventId) db.prepare('INSERT INTO payment_events VALUES (?,?)').run(eventId,new Date().toISOString());
    });
  }
  return { cart, saveCart, collection, pending, getOrder, order, applySession,
    list: userId => db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 100').all(userId).map(order),
    attach: (id, session) => db.prepare('UPDATE orders SET stripe_session=?,checkout_url=? WHERE id=? AND stripe_session IS NULL').run(session.id,session.url,id) };
}

function paymentRoutes(app, store, requireUser, options = {}) {
  const data = commerce(store);
  const secret = options.secretKey ?? process.env.STRIPE_SECRET_KEY;
  const webhookSecret = options.webhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET;
  const origin = (options.publicUrl ?? process.env.PUBLIC_BASE_URL ?? '').replace(/\/$/,'');
  const live = /^(sk|rk)_live_/.test(secret || '');
  let validOrigin = false;
  try { const url = new URL(origin); validOrigin = !url.username && !url.password && (url.protocol === 'https:' || (!live && url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))); } catch {}
  const ready = Boolean(secret && webhookSecret && validOrigin);
  const stripe = options.stripe || (secret ? new Stripe(secret, { maxNetworkRetries: 2, timeout: 20000 }) : null);
  const recent = new Map();
  app.locals.commerce = data;
  app.post('/api/payments/webhook',express.raw({ type: 'application/json', limit: '128kb' }),async (req,res,next) => {
    if (!ready) return res.status(503).json({ error: 'Card payments are not configured' });
    let event;
    try { event = stripe.webhooks.constructEvent(req.body,req.get('stripe-signature'),webhookSecret); }
    catch { return res.status(400).json({ error: 'Invalid payment signature' }); }
    try {
      if (['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired'].includes(event.type)) data.applySession(event.data.object,event.id);
      res.json({ received: true });
    } catch (error) { next(error); }
  });
  app.use(express.json({ limit: '16kb' }));
  app.get('/api/payments/config',requireUser,(_req,res) => res.json({ enabled: ready, mode: ready ? (live ? 'live' : 'test') : 'unconfigured' }));
  app.get('/api/cart',requireUser,(req,res) => res.json({ cart: data.cart(req.user.id) }));
  app.post('/api/cart',requireUser,(req,res) => res.json({ cart: data.saveCart(req.user.id,req.body?.items,req.body?.revision) }));
  app.get('/api/orders',requireUser,(req,res) => res.json({ orders: data.list(req.user.id) }));
  app.post('/api/payments/checkout',requireUser,async (req,res,next) => {
    if (!ready) return res.status(503).json({ error: 'Card payments are not set up yet. You can pay on collection.' });
    const { requestId, items, revision } = req.body || {};
    if (typeof requestId !== 'string' || !/^[A-Za-z0-9-]{8,100}$/.test(requestId)) return res.status(400).json({ error: 'Invalid checkout request' });
    const now = Date.now();
    if (recent.size > 10000) for (const [id, stamp] of recent) if (now-stamp > 2000) recent.delete(id);
    if (now-(recent.get(req.user.id) || 0) < 2000) return res.status(429).json({ error: 'Please wait a moment before trying again' });
    recent.set(req.user.id,now);
    try {
      let row = data.pending(req.user.id,requestId,items,revision);
      if (row.status !== 'pending') return res.status(409).json({ error: 'This checkout is finished. Refresh your orders.' });
      if (!row.stripe_session) {
        const session = await stripe.checkout.sessions.create({
          mode: 'payment', payment_method_types: ['card'], customer_email: req.user.email,
          client_reference_id: String(row.id), metadata: { orderId: String(row.id) },
          success_url: origin+'/payments/return', cancel_url: origin+'/payments/cancel',
          line_items: JSON.parse(row.item_details).map(item => ({ quantity: item.quantity,
            price_data: { currency: 'gbp', unit_amount: Math.round(item.unitPrice*100), product_data: { name: item.name+(item.variant ? ' - '+item.variant : '') } } }))
        }, { idempotencyKey: 'numa-order-'+row.id+'-'+row.request_id });
        data.attach(row.id,session);
        row = data.getOrder(req.user.id,row.id);
      }
      res.status(201).json({ order: data.order(row), url: row.checkout_url });
    } catch (error) { next(error); }
  });
  app.post('/api/payments/:id/refresh',requireUser,async (req,res,next) => {
    try {
      const row = data.getOrder(req.user.id,req.params.id);
      if (row.payment_method === 'card' && row.stripe_session && row.status === 'pending') {
        if (!ready) return res.status(503).json({ error: 'Card payments are not configured' });
        data.applySession(await stripe.checkout.sessions.retrieve(row.stripe_session));
      }
      res.json({ order: data.order(data.getOrder(req.user.id,row.id)), cart: data.cart(req.user.id) });
    } catch (error) { next(error); }
  });
  for (const route of ['/payments/return','/payments/cancel']) app.get(route,(_req,res) => res.type('html').send(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Numa Superstore</title><body style="font-family:system-ui;padding:32px"><h1>Numa Superstore</h1><p>Return to the app and open My orders. Choose Check payment to see the verified payment status.</p></body></html>'));
  return data;
}
module.exports = { commerce, paymentRoutes };
