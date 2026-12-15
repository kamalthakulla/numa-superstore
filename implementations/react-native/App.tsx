import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  type ImageSourcePropType,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

const productImages: Record<number, ImageSourcePropType> = {
  1: require('./assets/smartphone.jpg'),
  2: require('./assets/laptop.jpg'),
  3: require('./assets/t_shirt.jpg'),
  4: require('./assets/headphones.jpg'),
  5: require('./assets/coffee_maker.jpg'),
  6: require('./assets/chair.jpg'),
};
const numaLogo = require('./assets/numa_logo.png');

type Product = {
  id: number;
  name: string;
  price: number;
  category: string;
  description: string;
  brand?: string;
  model?: string;
  sku?: string;
  variant?: string;
  aliases?: string[];
  detailsText?: string;
};
type CartItem = { product: Product; quantity: number };
type Message = { sender: 'user' | 'bot'; text: string };
type Page = 'login' | 'register' | 'home' | 'details' | 'cart' | 'chat' | 'orders';
const baseUrl =
  Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
const money = (value: number) => `£${value.toFixed(2)}`;

declare const performance: { now(): number };

let benchmarkSequence = 0;

async function request(route: string, token: string | null, body?: object) {
  const metricStarted = performance.now();
  let metricStatus: number | null = null;
  let metricPayload: { mode?: string; serverDurationMs?: number } = {};
  let metricSuccess = false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);
  try {
    const response = await fetch(baseUrl + route, {
      method: body === undefined ? 'GET' : 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    metricStatus = response.status;
    const data = await response.json();
    metricPayload = data;
    if (!response.ok) {
      throw new Error(data.error || 'The request failed');
    }
    metricSuccess = true;
    return data;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The server took too long. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (route === '/api/chat') {
      console.info(
        'NUMA_BENCH ' +
          JSON.stringify({
            framework: 'react-native', completedAtEpochMs: Date.now(),
            requestId: ++benchmarkSequence,
            elapsedMs: performance.now() - metricStarted,
            httpStatus: metricStatus,
            success: metricSuccess,
            mode: metricPayload?.mode ?? null,
            serverDurationMs: metricPayload?.serverDurationMs ?? null,
          }),
      );
    }
  }
}

function Button({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

function Store() {
  const [page, setPage] = useState<Page>('login');
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [revision, setRevision] = useState(0);
  const [cardEnabled, setCardEnabled] = useState(false);
  const [cardMode, setCardMode] = useState('unconfigured');
  const [orders, setOrders] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      sender: 'bot',
      text: 'Hello! Welcome to Numa Superstore. How can I help you today?',
    },
  ]);

  function navigate(next: Page) {
    if (busy) return;
    setError('');
    setPage(next);
    if (next === 'cart') refreshCart();
    if (next === 'orders') loadOrders();
  }
  async function loadProducts(session = token) {
    const data = await request('/api/products', session);
    setProducts(data.products);
    await refreshCart(session, data.products);
  }
  async function authenticate() {
    if (busy) {
      return;
    }
    if (!email.trim() || !password || (page === 'register' && !name.trim())) {
      setError('Please fill in all fields');
      return;
    }
    if (page === 'register' && password !== confirmation) {
      setError('Passwords do not match');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await request(`/api/auth/${page}`, null, {
        email: email.trim(),
        password,
        ...(page === 'register' ? { name: name.trim() } : {}),
      });
      setToken(data.token);
      setPassword('');
      setConfirmation('');
      navigate('home');
      await loadProducts(data.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cannot reach the backend');
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    if (busy) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await request('/api/auth/logout', token, {});
      setToken(null);
      setCart([]);
      setMessages([
        {
          sender: 'bot',
          text: 'Hello! Welcome to Numa Superstore. How can I help you today?',
        },
      ]);
      navigate('login');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Logout failed');
    } finally {
      setBusy(false);
    }
  }

  const [checkoutId, setCheckoutId] = useState<string | null>(null);
  const [checkoutCart, setCheckoutCart] = useState<string | null>(null);
  async function checkout() {
    if (busy || !cart.length) return;
    const items = cart.map(item => ({ productId: item.product.id, quantity: item.quantity }));
    const signature = JSON.stringify(['collection',items,revision]);
    const requestId = (signature === checkoutCart ? checkoutId : null) || 'order-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    setCheckoutId(requestId);
    setCheckoutCart(signature);
    setBusy(true);
    try {
      const result = await request('/api/orders', token, {
        requestId, items, revision,
      });
      await refreshCart();
      setCheckoutId(null);
      Alert.alert('Order confirmed', 'Order #' + result.order.id + '\nTotal ' + money(result.order.total) + '\nPay on collection');
    } catch (error) {
      Alert.alert('Checkout failed', error instanceof Error ? error.message : 'Please try again');
    } finally { setBusy(false); }
  }

  async function refreshCart(session = token, catalogue = products) {
    try {
      const result = await request('/api/cart', session);
      const config = await request('/api/payments/config', session);
      setCart(result.cart.items.map((item: {productId: number; quantity: number}) => ({product: catalogue.find(p => p.id === item.productId)!,quantity: item.quantity})));
      setRevision(result.cart.revision);
      setCardEnabled(config.enabled);
      setCardMode(config.mode);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load saved cart'); }
  }
  async function saveCart(next: CartItem[], added?: Product) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await request('/api/cart', token, {revision, items: next.map(item => ({productId: item.product.id,quantity: item.quantity}))});
      setRevision(result.cart.revision); setCart(next);
      if (added) Alert.alert('Shopping cart', added.name + ' added to cart');
    } catch(e) { setError(e instanceof Error ? e.message : 'Unable to save cart'); await refreshCart(); }
    finally { setBusy(false); }
  }
  function add(product: Product) {
    const found = cart.some(item => item.product.id === product.id);
    saveCart(found ? cart.map(item => item.product.id === product.id ? {...item,quantity: item.quantity+1} : item) : [...cart,{product,quantity: 1}],product);
  }
  function change(id: number, amount: number) {
    saveCart(cart.map(item => item.product.id === id ? {...item,quantity: item.quantity+amount} : item).filter(item => item.quantity > 0));
  }
  async function loadOrders(id?: number) {
    setBusy(true); setError('');
    try {
      if (id !== undefined) await request('/api/payments/'+id+'/refresh',token,{});
      const result = await request('/api/orders',token);
      setOrders(result.orders);
      await refreshCart();
    } catch(e) { setError(e instanceof Error ? e.message : 'Unable to load orders'); }
    finally { setBusy(false); }
  }
  async function openCheckout(address: string) {
    if (!address.startsWith('https://checkout.stripe.com/')) throw new Error('Invalid checkout address');
    await Linking.openURL(address);
  }
  async function payCard() {
    if (busy || !cart.length) return;
    setBusy(true); setError('');
    try {
      const items = cart.map(item => ({productId:item.product.id,quantity:item.quantity}));
      const signature = JSON.stringify(['card',items,revision]);
      const requestId = (signature === checkoutCart ? checkoutId : null) || 'card-'+Date.now()+'-'+Math.random().toString(36).slice(2);
      setCheckoutId(requestId); setCheckoutCart(signature);
      const result = await request('/api/payments/checkout',token,{requestId,items,revision});
      setPage('orders');
      await loadOrders();
      await openCheckout(result.url);
    } catch(e) { setError(e instanceof Error ? e.message : 'Unable to open checkout'); }
    finally { setBusy(false); }
  }

  async function send() {
    const text = message.trim();
    if (!text || busy) {
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    setMessages(items => [...items, { sender: 'user', text }]);
    try {
      const result = await request('/api/chat', token, { message: text });
      if (typeof result.reply !== 'string' || !result.reply.trim()) {
        throw new Error('The assistant returned an empty reply');
      }
      setMessages(items => [
        ...items,
        {
          sender: 'bot',
          text:
            (result.mode === 'fixture' ? '[TEST MODE - not real AI] ' : '') +
            result.reply,
        },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to get a reply');
      setMessage(text);
    } finally {
      setBusy(false);
    }
  }
  const authenticated = page !== 'login' && page !== 'register';
  const filtered = products.filter(
    p =>
      [p.name,p.brand,p.model,p.description,...(p.aliases || [])].join(' ').toLowerCase().replace(/[^a-z0-9]/g,'').includes(search.toLowerCase().replace(/[^a-z0-9]/g,'')) &&
      (category === 'All' || p.category === category),
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View style={styles.brand}>
          <Image source={numaLogo} style={styles.logo} accessibilityLabel="Numa Superstore logo" />
          <Text style={styles.title}>Numa Superstore</Text>
        </View>
        {authenticated && (
          <Button
            label={page === 'home' ? 'Log out' : 'Back to shop'}
            disabled={busy}
            onPress={() => (page === 'home' ? logout() : navigate('home'))}
          />
        )}
      </View>
      {busy && (
        <ActivityIndicator accessibilityLabel="Loading" color="#1769c2" />
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      {!authenticated && (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.heading}>
            {page === 'login' ? 'Welcome back' : 'Create account'}
          </Text>
          <Text>Your AI-powered shopping assistant</Text>
          {page === 'register' && (
            <TextInput
              accessibilityLabel="Full name"
              placeholder="Full name"
              value={name}
              onChangeText={setName}
              style={styles.input}
            />
          )}
          <TextInput
            accessibilityLabel="Email address"
            placeholder="Email address"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            style={styles.input}
          />
          <TextInput
            accessibilityLabel="Password"
            placeholder="Password"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            style={styles.input}
          />
          {page === 'register' && (
            <TextInput
              accessibilityLabel="Confirm password"
              placeholder="Confirm password"
              secureTextEntry
              value={confirmation}
              onChangeText={setConfirmation}
              style={styles.input}
            />
          )}
          <Button
            label={page === 'login' ? 'Login' : 'Create account'}
            disabled={busy}
            onPress={authenticate}
          />
          <Button
            label={page === 'login' ? 'Sign up' : 'Back to login'}
            disabled={busy}
            onPress={() => navigate(page === 'login' ? 'register' : 'login')}
          />
        </ScrollView>
      )}
      {page === 'home' && (
        <View style={styles.flex}>
          <View style={styles.row}>
            <Button label="My orders" onPress={() => navigate('orders')} />
            <Button label="Cart" onPress={() => navigate('cart')} />
            <Button label="AI assistant" onPress={() => navigate('chat')} />
          </View>
          <TextInput
            accessibilityLabel="Search products"
            placeholder="Search products..."
            value={search}
            onChangeText={setSearch}
            style={styles.input}
          />
          <View style={styles.row}>
            {['All', 'Electronics', 'Fashion', 'Home'].map(c => (
              <Pressable
                key={c}
                accessibilityRole="button"
                onPress={() => setCategory(c)}
                style={[styles.chip, category === c && styles.activeChip]}
              >
                <Text>{c}</Text>
              </Pressable>
            ))}
          </View>
          {!busy && products.length === 0 && (
            <Button
              label="Retry catalogue"
              onPress={() => {
                setBusy(true);
                loadProducts()
                  .catch(e => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            />
          )}
          <FlatList
            data={filtered}
            numColumns={2}
            keyExtractor={p => String(p.id)}
            ListEmptyComponent={
              <Text style={styles.content}>No products found</Text>
            }
            renderItem={({ item }) => (
              <View style={styles.card}>
                <Image source={productImages[item.id] || numaLogo} style={styles.productPhoto} resizeMode="contain" accessibilityLabel={'Product photo of ' + item.name} />
                <Text style={styles.product}>{item.name}</Text>
                  <Text>{item.variant}</Text>
                <Text>{item.category}</Text>
                <Text style={styles.price}>{money(item.price)}</Text>
                <Button
                  label={`View ${item.name}`}
                  onPress={() => {
                    setSelected(item);
                    navigate('details');
                  }}
                />
              </View>
            )}
          />
        </View>
      )}
      {page === 'details' && selected && (
        <ScrollView contentContainerStyle={styles.content}>
          <Image source={productImages[selected.id] || numaLogo} style={styles.detailPhoto} resizeMode="contain" accessibilityLabel={'Product photo of ' + selected.name} />
          <Text style={styles.heading}>{selected.name}</Text>
          <Text style={styles.price}>{money(selected.price)}</Text>
          <Text>{selected.category}</Text>
          <Text>{selected.variant}</Text>
          <Text>Brand: {selected.brand} | Model: {selected.model}</Text>
          <Text>SKU: {selected.sku}</Text>
          <Button label="Add to Cart" onPress={() => add(selected)} />
          <Text style={styles.description}>{selected.detailsText || selected.description}</Text>
        </ScrollView>
      )}
      {page === 'cart' && (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>My Shopping Cart</Text>
          <Button label="Reload cart" disabled={busy} onPress={() => refreshCart()} />
          <Button label="My orders" disabled={busy} onPress={() => navigate('orders')} />
          {cart.length > 0 && <Button label={cardMode === 'test' ? 'Pay by card (test)' : 'Pay by card'} disabled={busy || !cardEnabled} onPress={() => Alert.alert('Pay by card',cardMode === 'test' ? 'Stripe test checkout. No real payment will be taken.' : 'Continue to secure Stripe checkout. Collect your order from the store.',[{text:'Cancel',style:'cancel'},{text:'Continue',onPress:payCard}])} />}
          {!cardEnabled && <Text>Card payments are not set up yet. Payment on collection is available.</Text>}
          {cart.length === 0 && <Text>Your cart is empty</Text>}
          {cart.map(item => (
            <View style={styles.cartItem} key={item.product.id}>
              <Image source={productImages[item.product.id] || numaLogo} style={styles.cartPhoto} resizeMode="contain" accessibilityLabel={'Product photo of ' + item.product.name} />
              <Text style={styles.product}>{item.product.name}</Text>
              <Text>{item.product.variant}</Text>
              <Text>{money(item.product.price)}</Text>
              <View style={styles.row}>
                <Button
                  label={`Decrease ${item.product.name}`}
                  onPress={() => change(item.product.id, -1)}
                />
                <Text>{item.quantity}</Text>
                <Button
                  label={`Increase ${item.product.name}`}
                  onPress={() => change(item.product.id, 1)}
                />
              </View>
              <Button
                label={`Remove ${item.product.name}`}
                onPress={() =>
                  saveCart(cart.filter(i => i.product.id !== item.product.id))
                }
              />
            </View>
          ))}
          <Text style={styles.heading}>
            Total:{' '}
            {money(
              cart.reduce(
                (sum, item) => sum + item.product.price * item.quantity,
                0,
              ),
            )}
          </Text>
          {cart.length > 0 && (
            <Button
              label={busy ? "Placing order..." : "Proceed to Checkout"}
              disabled={busy}
              onPress={() => Alert.alert('Confirm collection order', 'Payment is due on collection.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Place order', onPress: checkout }])}
            />
          )}
        </ScrollView>
      )}
      {page === 'orders' && (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>My orders</Text>
          <Button label="Back to shop" disabled={busy} onPress={() => navigate('home')} />
          <Button label="Refresh orders" disabled={busy} onPress={() => loadOrders()} />
          {orders.length === 0 && <Text>No orders yet</Text>}
          {orders.map(order => <View style={styles.cartItem} key={order.id}>
            <Text style={styles.product}>Order #{order.id} - {money(order.total)}</Text>
            <Text>{order.status} - {order.payment}</Text><Text>{order.createdAt}</Text>
            {order.items.map((item: {name:string;quantity:number;variant?:string}, i:number) => <Text key={i}>{item.name} - {item.quantity}{item.variant ? " ("+item.variant+")" : ""}</Text>)}
            {order.paymentMethod === 'card' && order.status === 'pending' && <>
              <Button label="Check payment" disabled={busy} onPress={() => loadOrders(order.id)} />
              {order.checkoutUrl && <Button label="Resume secure checkout" disabled={busy} onPress={() => openCheckout(order.checkoutUrl).catch(e => setError(e.message))} />}
            </>}
          </View>)}
        </ScrollView>
      )}
      {page === 'chat' && (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <FlatList
            data={messages}
            keyExtractor={(_, i) => String(i)}
            renderItem={({ item }) => (
              <View
                style={[
                  styles.bubble,
                  item.sender === 'user' ? styles.userBubble : styles.botBubble,
                ]}
              >
                <Text>{item.text}</Text>
              </View>
            )}
          />
          <TextInput
            accessibilityLabel="Chat message"
            placeholder="Type your message..."
            maxLength={4000}
            editable={!busy}
            value={message}
            onChangeText={setMessage}
            style={styles.input}
            onSubmitEditing={send}
          />
          <Button
            label="Send"
            onPress={send}
            disabled={busy || !message.trim()}
          />
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Store />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  flex: { flex: 1 },
  header: { padding: 16, borderBottomWidth: 1, borderColor: '#ddd' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  logo: { width: 40, height: 40, borderRadius: 8 },
  title: { flex: 1, fontSize: 24, fontWeight: '700', color: '#1769c2' },
  productPhoto: { width: '100%', height: 130, backgroundColor: '#fff', borderRadius: 8 },
  detailPhoto: { width: '100%', height: 240, backgroundColor: '#fff' },
  cartPhoto: { width: 80, height: 80, backgroundColor: '#fff', borderRadius: 8 },
  heading: { fontSize: 24, fontWeight: '700', marginVertical: 16 },
  content: { padding: 20, gap: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#aaa',
    borderRadius: 8,
    padding: 14,
    margin: 8,
    color: '#111',
  },
  button: {
    backgroundColor: '#1769c2',
    borderRadius: 8,
    padding: 12,
    marginVertical: 4,
  },
  buttonText: { color: '#fff', fontWeight: '600', textAlign: 'center' },
  disabled: { opacity: 0.45 },
  error: { color: '#a71919', padding: 12 },
  row: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingHorizontal: 8,
  },
  chip: { padding: 10, backgroundColor: '#eee', borderRadius: 18 },
  activeChip: { backgroundColor: '#b7d8fa' },
  card: {
    flex: 1,
    padding: 16,
    margin: 8,
    backgroundColor: '#f2f6fa',
    borderRadius: 12,
    gap: 12,
  },
  product: { fontSize: 18, fontWeight: '600' },
  price: { fontSize: 20, color: '#217641' },
  description: { fontSize: 16, lineHeight: 24, marginVertical: 20 },
  cartItem: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
  },
  bubble: { padding: 14, margin: 8, borderRadius: 12, maxWidth: '85%' },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#c6e2ff' },
  botBubble: { alignSelf: 'flex-start', backgroundColor: '#eee' },
});
