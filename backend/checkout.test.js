const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('./server');
const { createStore } = require('./store');

test('Collection orders use catalogue totals and prevent duplicate submission', async () => {
  const store = createStore(':memory:');
  const user = await store.register('Order Test', 'order@example.test', 'OrderTest123');
  const items = [{ productId: 1, quantity: 2 }, { productId: 3, quantity: 1 }];
  try {
    const order = store.placeOrder(user.id, 'order-test-001', items);
    assert.equal(order.total, 619.97);
    assert.equal(order.payment, 'Pay on collection');
    assert.equal(store.placeOrder(user.id, 'order-test-001', items).id, order.id);
    assert.throws(() => store.placeOrder(user.id, 'order-test-001', [{ productId: 1, quantity: 1 }]), { status: 409 });
    assert.throws(() => store.placeOrder(user.id, 'order-test-002', [{ productId: 999, quantity: 1 }]), { status: 400 });
    assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM orders').get().count, 1);
  } finally { store.close(); }
});

test('Catalogue assistant and checkout require a valid user session', async () => {
  const store = createStore(':memory:');
  const server = createApp({ store, chatMode: 'catalogue' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let token;
  async function post(route, body) {
    const response = await fetch(base + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  try {
    assert.equal((await post('/api/orders', {})).status, 401);
    token = (await post('/api/auth/register', { name: 'Flow Test', email: 'flow@example.test', password: 'FlowTest123' })).body.token;
    const order = await post('/api/orders', { requestId: 'flow-order-001', items: [{ productId: 2, quantity: 1 }] });
    assert.equal(order.status, 201);
    assert.equal(order.body.order.total, 699.99);
    for (const quantity of [0, -1, 1.5, 1000]) {
      assert.equal((await post('/api/orders', { requestId: 'invalid-order', items: [{ productId: 1, quantity }] })).status, 400);
    }
    const price = await post('/api/chat', { message: 'What is the Smartphone price?' });
    assert.equal(price.body.mode, 'catalogue');
    assert.match(price.body.reply, /299\.99/);
    const checkout = await post('/api/chat', { message: 'How do I checkout?' });
    assert.match(checkout.body.reply, /collection/);
    const delivery = await post('/api/chat', { message: 'Is delivery available?' });
    assert.match(delivery.body.reply, /unavailable/);
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
  }
});
