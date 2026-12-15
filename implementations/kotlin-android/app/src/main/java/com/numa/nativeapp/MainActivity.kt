package com.numa.nativeapp

import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import android.os.Bundle
import android.os.Build
import android.os.SystemClock
import android.util.Log
import android.graphics.Color
import android.text.Editable
import android.text.TextWatcher
import android.text.InputType
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.util.Locale
import java.util.concurrent.Executors

data class Product(val id: Int, val name: String, val price: Double, val category: String, val description: String, val brand: String = "", val model: String = "", val sku: String = "", val variant: String = "", val aliases: String = "", val detailsText: String = "")
data class CartItem(val product: Product, var quantity: Int)

class MainActivity : ComponentActivity() {
    private lateinit var root: LinearLayout
    private val worker = Executors.newSingleThreadExecutor()
    private var token: String? = null
    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            if (busy) return
            if (page == "register") showLogin() else showHome()
        }
    }
    private var page = "login"
        set(value) {
            field = value
            updateBackNavigation()
        }
    private var busy = false
        set(value) {
            field = value
            updateBackNavigation()
        }
    private var cartRevision = 0
    private var cardEnabled = false
    private var cardMode = "unconfigured"
    private var checkoutId: String? = null
    private var checkoutCart: String? = null
    private var benchmarkSequence = 0
    private var products = listOf<Product>()
    private val cart = mutableListOf<CartItem>()
    private val messages = mutableListOf("bot" to "Hello! Welcome to Numa Superstore. How can I help you today?")
    private var category = "All"
    private var search = ""
    private val blue = Color.rgb(23,105,194)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        onBackPressedDispatcher.addCallback(this, backCallback)
        showLogin()
        if (Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.setSystemBarsAppearance(
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
            )
        } else {
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        }
    }
    override fun onDestroy() { worker.shutdownNow(); super.onDestroy() }

    private fun money(price: Double) = String.format(Locale.UK,"£%.2f",price)
    private fun text(value: String, size: Float = 17f): TextView = TextView(this).apply {
        text = value; textSize = size; setTextColor(Color.DKGRAY); setPadding(8,12,8,12)
    }
    private fun button(label: String, parent: LinearLayout = root, action: () -> Unit): Button = Button(this).apply {
        text = label; contentDescription = label; setTextColor(Color.WHITE); setBackgroundTintList(android.content.res.ColorStateList.valueOf(blue))
        setOnClickListener { if (!busy) action() }; parent.addView(this)
    }
    private fun field(label: String, password: Boolean = false, parent: LinearLayout = root): EditText = EditText(this).apply {
        hint = label; contentDescription = label; setSingleLine(true)
        inputType = if (password) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            else if (label.contains("Email")) InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS else InputType.TYPE_CLASS_TEXT
        parent.addView(this,LinearLayout.LayoutParams(-1,-2))
    }
    private fun productImage(product: Product, parent: LinearLayout = root, height: Int = 140) {
        val resource = when (product.id) {
            1 -> R.drawable.smartphone
            2 -> R.drawable.laptop
            3 -> R.drawable.t_shirt
            4 -> R.drawable.headphones
            5 -> R.drawable.coffee_maker
            6 -> R.drawable.chair
            else -> R.drawable.numa_logo
        }
        val picture = ImageView(this).apply {
            setImageResource(resource)
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = "Product photo of "+product.name
            setBackgroundColor(Color.WHITE)
        }
        parent.addView(picture, LinearLayout.LayoutParams(-1, (height*resources.displayMetrics.density).toInt()))
    }

    private fun screen(name: String, title: String, back: Boolean = false) {
        page = name
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(20,20,20,20); setBackgroundColor(Color.WHITE) }
        val scroll = ScrollView(this).apply { isFillViewport = true; addView(root) }
        if (Build.VERSION.SDK_INT >= 30) scroll.setOnApplyWindowInsetsListener { view, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom); insets
        }
        setContentView(scroll)
        val brand = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
        }
        val logoSize = (40*resources.displayMetrics.density).toInt()
        brand.addView(ImageView(this).apply {
            setImageResource(R.drawable.numa_logo)
            contentDescription = "Numa Superstore logo"
            scaleType = ImageView.ScaleType.FIT_CENTER
        }, LinearLayout.LayoutParams(logoSize,logoSize))
        brand.addView(text(title,25f),LinearLayout.LayoutParams(0,-2,1f))
        root.addView(brand)
        if (back) button("Back to shop") { showHome() }
    }
    private fun request(route: String, body: JSONObject? = null): JSONObject {
        val metricStarted = SystemClock.elapsedRealtimeNanos()
        var metricStatus: Int? = null
        var metricPayload: JSONObject? = null
        var metricSuccess = false
        val connection = URI(BuildConfig.API_BASE_URL.trimEnd('/')+route).toURL().openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 10000; connection.readTimeout = 55000
            connection.requestMethod = if (body == null) "GET" else "POST"
            connection.setRequestProperty("Content-Type","application/json")
            token?.let { connection.setRequestProperty("Authorization","Bearer $it") }
            if (body != null) { connection.doOutput = true; connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) } }
            val status = connection.responseCode
            metricStatus = status
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: "{}"
            val data = try { JSONObject(raw) } catch (_: Exception) { throw Exception("Unexpected server response. Check the backend address.") }
            metricPayload = data
            if (status !in 200..299) throw Exception(data.optString("error","The request failed"))
            metricSuccess = true
            return data
        } finally {
            if (route == "/api/chat") {
                val metric = JSONObject()
                    .put("framework", "kotlin")
                    .put("completedAtEpochMs", System.currentTimeMillis())
                    .put("requestId", ++benchmarkSequence)
                    .put("elapsedMs", (SystemClock.elapsedRealtimeNanos() - metricStarted) / 1000000.0)
                    .put("httpStatus", metricStatus ?: JSONObject.NULL)
                    .put("success", metricSuccess)
                    .put("mode", metricPayload?.opt("mode") ?: JSONObject.NULL)
                    .put("serverDurationMs", metricPayload?.opt("serverDurationMs") ?: JSONObject.NULL)
                Log.i("NumaBench", "NUMA_BENCH $metric")
            }
            connection.disconnect()
        }
    }
    private fun runRequest(task: () -> JSONObject, success: (JSONObject) -> Unit, failure: (() -> Unit)? = null) {
        if (busy) return
        busy = true
        val progress = ProgressBar(this); root.addView(progress)
        worker.execute {
            try {
                val result = task()
                runOnUiThread { if (!isFinishing && !isDestroyed) { busy = false; root.removeView(progress); success(result) } }
            } catch (error: Exception) {
                runOnUiThread { if (!isFinishing && !isDestroyed) {
                    busy = false; root.removeView(progress)
                    Toast.makeText(this,error.message ?: "Cannot reach the backend",Toast.LENGTH_LONG).show(); failure?.invoke()
                } }
            }
        }
    }
    private fun showLogin() {
        screen("login","Numa Superstore")
        root.addView(text("Welcome back",23f))
        val email = field("Email address"); val password = field("Password",true)
        button("Login") {
            if (email.text.isBlank() || password.text.isEmpty()) { Toast.makeText(this,"Please enter your email and password",Toast.LENGTH_LONG).show() }
            else runRequest({ request("/api/auth/login",JSONObject().put("email",email.text.toString().trim()).put("password",password.text.toString())) }, {
                token = it.getString("token"); loadProducts()
            })
        }
        button("Sign up") { showRegister() }
    }
    private fun showRegister() {
        screen("register","Create account")
        val name = field("Full name"); val email = field("Email address")
        val password = field("Password",true); val confirmation = field("Confirm password",true)
        button("Create account") {
            if (name.text.isBlank() || email.text.isBlank() || password.text.isEmpty() || confirmation.text.isEmpty()) {
                Toast.makeText(this,"Please fill in all fields",Toast.LENGTH_LONG).show()
            } else if (password.text.toString() != confirmation.text.toString()) {
                Toast.makeText(this,"Passwords do not match",Toast.LENGTH_LONG).show()
            } else runRequest({ request("/api/auth/register",JSONObject().put("name",name.text.toString().trim()).put("email",email.text.toString().trim()).put("password",password.text.toString())) }, {
                token = it.getString("token"); loadProducts()
            })
        }
        button("Back to login") { showLogin() }
    }
    private fun loadProducts() {
        screen("home","Numa Superstore")
        runRequest({ request("/api/products") }, {
            val data = it.getJSONArray("products")
            products = (0 until data.length()).map { i -> val p = data.getJSONObject(i)
                Product(p.getInt("id"),p.getString("name"),p.getDouble("price"),p.getString("category"),p.getString("description"),p.optString("brand"),p.optString("model"),p.optString("sku"),p.optString("variant"),p.optJSONArray("aliases")?.toString() ?: "",p.optString("detailsText")) }
            reloadCart { showHome() }
        }, { button("Retry catalogue") { loadProducts() } })
    }
    private fun showHome() {
        screen("home","Numa Superstore")
        button("Log out") { runRequest({ request("/api/auth/logout",JSONObject()) }, {
            token = null; cart.clear(); messages.clear(); messages.add("bot" to "Hello! Welcome to Numa Superstore. How can I help you today?"); showLogin()
        }) }
        button("My orders") { showOrders() }; button("Cart") { reloadCart { showCart() } }; button("AI assistant") { showChat() }
        val searchField = field("Search products..."); searchField.setText(search)
        val categories = Spinner(this)
        categories.adapter = ArrayAdapter(this,android.R.layout.simple_spinner_dropdown_item,listOf("All","Electronics","Fashion","Home"))
        categories.setSelection(listOf("All","Electronics","Fashion","Home").indexOf(category)); root.addView(categories)
        val grid = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }; root.addView(grid)
        fun render() {
            grid.removeAllViews()
            val filtered = products.filter { listOf(it.name,it.brand,it.model,it.description,it.aliases).joinToString(" ").lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]"),"").contains(search.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]"),"")) && (category == "All" || it.category == category) }
            if (filtered.isEmpty()) grid.addView(text("No products found"))
            filtered.chunked(2).forEach { pair ->
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }; grid.addView(row)
                pair.forEach { p ->
                    val card = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(8,8,8,8) }
                    row.addView(card,LinearLayout.LayoutParams(0,-2,1f))
                    productImage(p,card)
                    card.addView(text(p.name,20f)); card.addView(text(p.variant,14f)); card.addView(text(money(p.price)))
                    button("View ${p.name}",card) { showDetails(p) }
                }
            }
        }
        searchField.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { search = s.toString(); render() }
            override fun afterTextChanged(s: Editable?) {}
        })
        categories.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) { category = categories.getItemAtPosition(position).toString(); render() }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }
        render()
    }
    private fun showDetails(product: Product) {
        screen("details","Product Details",true)
        productImage(product,height=240)
        root.addView(text(product.name,25f)); root.addView(text(money(product.price),24f))
        root.addView(text(product.category)); root.addView(text(product.variant)); root.addView(text("Brand: "+product.brand+" | Model: "+product.model)); root.addView(text("SKU: "+product.sku))
        button("Add to Cart") {
            val next = cart.map { CartItem(it.product,it.quantity) }.toMutableList()
            val existing = next.find { it.product.id == product.id }
            if (existing == null) next.add(CartItem(product,1)) else existing.quantity++
            saveCart(next) { Toast.makeText(this,"${product.name} added to cart",Toast.LENGTH_SHORT).show() }
        }
        root.addView(text(product.detailsText.ifBlank { product.description }))
    }
    private fun showCart() {
        screen("cart","My Shopping Cart",true)
        button("Reload cart") { reloadCart { showCart() } }
        button("My orders") { showOrders() }
        if (cardEnabled && cart.isNotEmpty()) button(if (cardMode == "test") "Pay by card (test)" else "Pay by card") {
            android.app.AlertDialog.Builder(this).setTitle("Pay by card")
                .setMessage(if (cardMode == "test") "Stripe test checkout. No real payment will be taken." else "Continue to secure Stripe checkout. Collect your order from the store.")
                .setNegativeButton("Cancel",null).setPositiveButton("Continue") { _, _ -> payCard() }.show()
        }
        if (!cardEnabled) root.addView(text("Card payments are not set up yet. Payment on collection is available."))
        if (cart.isEmpty()) root.addView(text("Your cart is empty"))
        cart.toList().forEach { item ->
            productImage(item.product,height=80)
            root.addView(text(item.product.variant,14f))
            root.addView(text("${item.product.name}: ${money(item.product.price)} × ${item.quantity}"))
            button("Increase ${item.product.name}") { updateQuantity(item.product.id,item.quantity+1) }
            button("Decrease ${item.product.name}") { updateQuantity(item.product.id,item.quantity-1) }
            button("Remove ${item.product.name}") { updateQuantity(item.product.id,0) }
        }
        root.addView(text("Total: ${money(cart.sumOf { it.product.price*it.quantity })}",23f))
        if (cart.isNotEmpty()) button("Proceed to Checkout") {
            android.app.AlertDialog.Builder(this).setTitle("Confirm collection order")
                .setMessage("Payment is due on collection.").setNegativeButton("Cancel", null)
                .setPositiveButton("Place order") { _, _ ->

                    val items = JSONArray()
                    cart.forEach { item -> items.put(JSONObject().put("productId",item.product.id).put("quantity",item.quantity)) }
                    val signature = "collection-"+cartRevision+items.toString()
                    if (checkoutCart != signature) { checkoutId = null; checkoutCart = signature }
                    val requestId = checkoutId ?: java.util.UUID.randomUUID().toString().also { checkoutId = it }
                    runRequest({ request("/api/orders",JSONObject().put("requestId",requestId).put("items",items).put("revision",cartRevision)) }, {
                        val order = it.getJSONObject("order")
                        checkoutId = null
                        reloadCart { showCart() }
                        android.app.AlertDialog.Builder(this).setTitle("Order confirmed")
                            .setMessage("Order #"+order.getInt("id")+"\nTotal "+money(order.getDouble("total"))+"\nPay on collection")
                            .setPositiveButton("OK",null).show()
                    })
                }.show()
        }
    }
    private fun cartItems(items: List<CartItem> = cart): JSONArray = JSONArray().apply {
        items.forEach { put(JSONObject().put("productId",it.product.id).put("quantity",it.quantity)) }
    }
    private fun readCart(value: JSONObject) {
        val items = value.getJSONArray("items")
        cart.clear()
        for (i in 0 until items.length()) {
            val item = items.getJSONObject(i)
            cart.add(CartItem(products.first { it.id == item.getInt("productId") },item.getInt("quantity")))
        }
        cartRevision = value.getInt("revision")
    }
    private fun reloadCart(done: () -> Unit) {
        runRequest({
            val result = request("/api/cart")
            result.put("config",request("/api/payments/config"))
        }, {
            readCart(it.getJSONObject("cart"))
            cardEnabled = it.getJSONObject("config").getBoolean("enabled")
            cardMode = it.getJSONObject("config").getString("mode")
            done()
        }, { button("Retry saved cart") { reloadCart(done) } })
    }
    private fun saveCart(next: List<CartItem>, done: () -> Unit) {
        runRequest({ request("/api/cart",JSONObject().put("revision",cartRevision).put("items",cartItems(next))) }, {
            readCart(it.getJSONObject("cart")); done()
        }, { reloadCart { showCart() } })
    }
    private fun updateQuantity(id: Int, quantity: Int) {
        val next = cart.map { CartItem(it.product,if (it.product.id == id) quantity else it.quantity) }.filter { it.quantity > 0 }
        saveCart(next) { showCart() }
    }
    private fun openCheckout(address: String) {
        val uri = Uri.parse(address)
        if (uri.scheme != "https" || uri.host != "checkout.stripe.com") { Toast.makeText(this,"Invalid checkout address",Toast.LENGTH_LONG).show(); return }
        try { startActivity(Intent(Intent.ACTION_VIEW,uri)) }
        catch (_: Exception) { Toast.makeText(this,"Unable to open checkout",Toast.LENGTH_LONG).show() }
    }
    private fun payCard() {
        val items = cartItems()
        val signature = "card-"+cartRevision+items.toString()
        if (checkoutCart != signature) { checkoutId = null; checkoutCart = signature }
        val requestId = checkoutId ?: java.util.UUID.randomUUID().toString().also { checkoutId = it }
        runRequest({ request("/api/payments/checkout",JSONObject().put("requestId",requestId).put("items",items).put("revision",cartRevision)) }, {
            showOrders()
            openCheckout(it.getString("url"))
        })
    }
    private fun showOrders(refreshId: Int? = null) {
        screen("orders","My orders",true)
        runRequest({
            if (refreshId != null) request("/api/payments/$refreshId/refresh",JSONObject())
            request("/api/orders")
        }, { result ->
            button("Refresh orders") { showOrders() }
            val orders = result.getJSONArray("orders")
            if (orders.length() == 0) root.addView(text("No orders yet"))
            for (i in 0 until orders.length()) {
                val order = orders.getJSONObject(i)
                root.addView(text("Order #"+order.getInt("id")+" - "+money(order.getDouble("total")),23f))
                root.addView(text(order.getString("status")+" - "+order.getString("payment")))
                root.addView(text(order.getString("createdAt")))
                val items = order.getJSONArray("items")
                for (j in 0 until items.length()) {
                    val item = items.getJSONObject(j)
                    root.addView(text(item.getString("name")+" - "+item.getInt("quantity")))
                    if (item.optString("variant").isNotBlank()) root.addView(text(item.getString("variant"),14f))
                }
                if (order.getString("paymentMethod") == "card" && order.getString("status") == "pending") {
                    button("Check payment") { showOrders(order.getInt("id")) }
                    if (!order.isNull("checkoutUrl")) button("Resume secure checkout") { openCheckout(order.getString("checkoutUrl")) }
                }
            }
        }, { button("Retry orders") { showOrders(refreshId) } })
    }
    private fun showChat(draft: String = "") {
        screen("chat","Numa AI Assistant",true)
        messages.forEach { (sender,message) -> root.addView(text("${if (sender == "user") "You" else "Numa"}: $message")) }
        val input = field("Type your message..."); input.setText(draft)
        input.filters = arrayOf(android.text.InputFilter.LengthFilter(4000))
        button("Send") {
            val message = input.text.toString().trim()
            if (message.isNotEmpty()) {
                messages.add("user" to message); input.setText("")
                runRequest({ request("/api/chat",JSONObject().put("message",message)) }, {
                    val reply = it.getString("reply")
                    messages.add("bot" to (if (it.optString("mode") == "fixture") "[TEST MODE - not real AI] $reply" else reply)); showChat()
                }, { showChat(message) })
            }
        }
    }
    private fun updateBackNavigation() {
        backCallback.isEnabled = busy || page in listOf("details", "cart", "chat", "orders", "register")
    }
}
