const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const Stripe = require('stripe');
const { createStore } = require('./store');
const { createApp } = require('./server');
const { commerce } = require('./commerce');

test('Carts and historical prices persist across database restart without losing existing orders', async () => {
  const folder = mkdtempSync(path.join(tmpdir(),'numa-commerce-'));
  const filename = path.join(folder,'numa.sqlite');
  let store = createStore(filename);
  const user = await store.register('Storage','storage@example.test','Storage123');
  const old = store.placeOrder(user.id,'legacy-order-001',[{productId:1,quantity:1}]);
  let data = commerce(store);
  let cart = data.saveCart(user.id,[{productId:2,quantity:2}],0);
  const placed = data.collection(user.id,'saved-order-001',cart.items,cart.revision);
  assert.equal(data.cart(user.id).items.length,0);
  assert.equal(data.collection(user.id,'saved-order-001',cart.items,cart.revision).id,placed.id);
  data.saveCart(user.id,[{productId:3,quantity:3}],data.cart(user.id).revision);
  store.db.prepare('UPDATE products SET price_pence=1 WHERE id=2').run();
  store.close(); store = createStore(filename); data = commerce(store);
  try {
    assert.equal(data.cart(user.id).items[0].quantity,3);
    const orders = data.list(user.id);
    assert.equal(orders.length,2);
    assert.equal(orders[0].total,1399.98);
    assert.equal(orders[0].items[0].unitPrice,699.99);
    assert.equal(orders[1].id,old.id);
    assert.throws(() => data.saveCart(user.id,[],0), {status:409});
    assert.throws(() => data.saveCart(user.id,[{productId:999,quantity:1}],2), {status:400});
  } finally { store.close(); rmSync(folder,{recursive:true}); }
});

test('Card payment verifies amount, deduplicates events and preserves a newer cart', async () => {
  const store = createStore(':memory:');
  const user = await store.register('Payment','payment@example.test','Payment123');
  const data = commerce(store);
  try {
    const cart = data.saveCart(user.id,[{productId:1,quantity:1}],0);
    const row = data.pending(user.id,'card-order-001',cart.items,cart.revision);
    assert.equal(data.pending(user.id,'card-order-002',cart.items,cart.revision).id,row.id);
    data.attach(row.id,{id:'cs_test_one',url:'https://checkout.stripe.com/test'});
    const paid = {id:'cs_test_one',client_reference_id:String(row.id),currency:'gbp',amount_total:29999,payment_status:'paid',payment_intent:'pi_one',status:'complete'};
    assert.throws(() => data.applySession({...paid,amount_total:1},'evt_bad'),{status:409});
    assert.equal(data.order(data.getOrder(user.id,row.id)).paymentStatus,'unpaid');
    data.saveCart(user.id,[{productId:2,quantity:1}],cart.revision);
    data.applySession(paid,'evt_paid');
    data.applySession(paid,'evt_paid');
    data.applySession({...paid,payment_status:'unpaid',status:'expired'},'evt_late');
    assert.equal(data.order(data.getOrder(user.id,row.id)).paymentStatus,'paid');
    assert.equal(data.order(data.getOrder(user.id,row.id)).status,'confirmed');
    assert.equal(data.cart(user.id).items[0].productId,2);
    assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM payment_events').get().n,2);
    const current = data.cart(user.id);
    const second = data.pending(user.id,'card-order-003',current.items,current.revision);
    data.attach(second.id,{id:'cs_test_two',url:'https://checkout.stripe.com/test2'});
    data.applySession({...paid,id:'cs_test_two',client_reference_id:String(second.id),amount_total:69999},'evt_second');
    assert.equal(data.cart(user.id).items.length,0);
  } finally { store.close(); }
});

test('Hosted checkout, signed webhooks, access control, retries and payment refresh', async () => {
  const store = createStore(':memory:');
  const signer = new Stripe('sk_test_not_real');
  const sessions = new Map(); let creates = 0;
  const stripe = {webhooks:signer.webhooks,checkout:{sessions:{
    async create(params,options) {
      creates++;
      assert.match(options.idempotencyKey,/^numa-order-/);
      assert.equal(params.line_items[0].price_data.unit_amount,29999);
      const session = {id:'cs_test_api',url:'https://checkout.stripe.com/api',client_reference_id:params.client_reference_id,currency:'gbp',amount_total:29999,payment_status:'unpaid',status:'open'};
      sessions.set(session.id,session); return session;
    },
    async retrieve(id) { return sessions.get(id); }
  }}};
  const server = createApp({store,chatMode:'catalogue',payments:{stripe,secretKey:'sk_test_not_real',webhookSecret:'whsec_testing',publicUrl:'http://localhost:3000'}}).listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  const base = 'http://127.0.0.1:'+server.address().port;
  let token;
  async function call(route,body) {
    const res = await fetch(base+route,{method:body ? 'POST':'GET',headers:{'Content-Type':'application/json',...(token ? {Authorization:'Bearer '+token}:{})},...(body ? {body:JSON.stringify(body)}:{})});
    return {status:res.status,body:await res.json()};
  }
  try {
    for (const route of ['/api/cart','/api/orders','/api/payments/config']) assert.equal((await call(route)).status,401);
    token = (await call('/api/auth/register',{name:'API',email:'api@example.test',password:'Testing123'})).body.token;
    const firstToken = token;
    assert.equal((await call('/api/payments/config')).body.mode,'test');
    const cart = (await call('/api/cart',{revision:0,items:[{productId:1,quantity:1}]})).body.cart;
    const checkout = await call('/api/payments/checkout',{requestId:'api-card-001',items:cart.items,revision:cart.revision});
    assert.equal(checkout.status,201); assert.equal(creates,1);
    const order = checkout.body.order;
    assert.equal(order.paymentStatus,'unpaid');
    assert.equal((await call('/api/payments/'+order.id+'/refresh',{})).body.order.paymentStatus,'unpaid');
    token = (await call('/api/auth/register',{name:'Other',email:'other@example.test',password:'Testing123'})).body.token;
    assert.equal((await call('/api/orders')).body.orders.length,0);
    assert.equal((await call('/api/payments/'+order.id+'/refresh',{})).status,404);
    token = firstToken;
    assert.equal((await call('/api/cart',{revision:0,items:[]})).status,409);
    const session = {...sessions.get('cs_test_api'),payment_status:'paid',status:'complete',payment_intent:'pi_verified'};
    sessions.set(session.id,session);
    const payload = JSON.stringify({id:'evt_verified',type:'checkout.session.completed',data:{object:session}});
    let response = await fetch(base+'/api/payments/webhook',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':'invalid'},body:payload});
    assert.equal(response.status,400);
    const signature = signer.webhooks.generateTestHeaderString({payload,secret:'whsec_testing'});
    for (let i=0;i<2;i++) {
      response = await fetch(base+'/api/payments/webhook',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':signature},body:payload});
      assert.equal(response.status,200);
    }
    assert.equal((await call('/api/orders')).body.orders[0].paymentStatus,'paid');
    assert.equal((await call('/api/cart')).body.cart.items.length,0);
    assert.equal((await call('/api/payments/'+order.id+'/refresh',{})).body.order.paymentStatus,'paid');
  } finally { await new Promise(resolve => server.close(resolve)); store.close(); }
});

test('Unconfigured and insecure live payments remain unavailable', async () => {
  for (const payments of [{secretKey:'',webhookSecret:'',publicUrl:''},{secretKey:'sk_live_not_real',webhookSecret:'whsec_example',publicUrl:'http://localhost:3000'}]) {
    const store = createStore(':memory:');
    const user = await store.register('Configuration','config@example.test','Testing123');
    const token = store.session(user).token;
    const server = createApp({store,chatMode:'catalogue',payments}).listen(0,'127.0.0.1');
    await new Promise(resolve => server.once('listening',resolve));
    const base = 'http://127.0.0.1:'+server.address().port;
    try {
      const config = await fetch(base+'/api/payments/config',{headers:{Authorization:'Bearer '+token}});
      assert.equal((await config.json()).enabled,false);
      const pay = await fetch(base+'/api/payments/checkout',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'});
      assert.equal(pay.status,503);
      assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,0);
    } finally { await new Promise(resolve => server.close(resolve)); store.close(); }
  }
});
