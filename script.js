let WHATSAPP = "62895358350088";

let PRODUCTS = [
  {
    id: "original",
    name: "Miss Matcha Original",
    category: "drink",
    size: "250 ml",
    price: 22000,
    stock_qty: 30,
    description: "Signature ceremonial grade pure matcha drink in a 250 ml ready-to-drink can.",
    image: "images/pure-matcha.jpg"
  },
  {
    id: "latte",
    name: "Matcha Latte",
    category: "drink",
    size: "250 ml",
    price: 22000,
    stock_qty: 30,
    description: "Our signature creamy matcha latte for your everyday matcha moment.",
    image: "images/matcha-latte.jpg"
  },
  {
    id: "strawberry",
    name: "Matcha Strawberry",
    category: "drink",
    size: "250 ml",
    price: 25000,
    stock_qty: 25,
    description: "A lovely combination of sweet strawberry and authentic matcha.",
    image: "images/matcha-strawberry.jpg"
  },
  {
    id: "choco",
    name: "Matcha Choco",
    category: "drink",
    size: "250 ml",
    price: 24000,
    stock_qty: 25,
    description: "Rich chocolate blended harmoniously with authentic pure matcha.",
    image: "images/matcha-choco.jpg"
  },
  {
    id: "ube",
    name: "Matcha Ube",
    category: "drink",
    size: "250 ml",
    price: 25000,
    stock_qty: 25,
    description: "A delightful fusion of sweet creamy ube and authentic matcha.",
    image: "images/matcha-ube.jpg"
  }
];

const money = value => new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0
}).format(value);

const $ = selector => document.querySelector(selector);

let cart = JSON.parse(localStorage.getItem("mmCart") || "[]");
let customer = JSON.parse(localStorage.getItem("mmCustomer") || "null");
let currentOrder = null;

/* ----------------------------------------------------
   GOOGLE ANALYTICS 4 — HELPER EVENT
---------------------------------------------------- */
function track(eventName, params = {}) {
  try {
    if (typeof gtag === "function") gtag("event", eventName, params);
  } catch (e) { /* abaikan error tracking */ }
}

function gaItem(product, qty = 1, options = {}) {
  const variant = [options.sugar, options.ice].filter(Boolean).join(" / ");
  return {
    item_id: product.id,
    item_name: product.name,
    price: Number(product.price) || 0,
    quantity: qty,
    ...(variant ? { item_variant: variant } : {})
  };
}

function gaCartItems() {
  return cart.map(item => {
    const product = PRODUCTS.find(p => p.id === item.id);
    return product ? gaItem(product, item.qty, item.options || {}) : null;
  }).filter(Boolean);
}

/* A/B test tombol hero (Eksperimen 1): A = "Shop Now", B = "Pesan Sekarang" */
const CTA_VARIANT = (() => {
  try {
    let v = localStorage.getItem("mmCtaVariant");
    if (v !== "A" && v !== "B") {
      v = Math.random() < 0.5 ? "A" : "B";
      localStorage.setItem("mmCtaVariant", v);
    }
    return v;
  } catch (e) {
    return "A";
  }
})();
const HERO_CTA_TEXT = CTA_VARIANT === "B" ? "Pesan Sekarang ↗" : "Shop Now ↗";
if (typeof gtag === "function") gtag("set", "user_properties", { cta_variant: CTA_VARIANT });
let ctaViewTracked = false;
let currentFilter = "all";
let trackerPollInterval = null;
let trackerBannerTimeout = null;
let trackerOrder = null;
let trackerHasPaid = false;

function saveCart() {
  localStorage.setItem("mmCart", JSON.stringify(cart));
  renderCart();
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2200);
}

function openModal(id) {
  $("#" + id).classList.add("show");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  $("#" + id).classList.remove("show");
  if (id === "orderTrackerOverlay") {
    clearInterval(trackerPollInterval);
    trackerPollInterval = null;
    clearTimeout(trackerBannerTimeout);
    trackerBannerTimeout = null;
  }
  if (!document.querySelector(".overlay.show")) {
    document.body.style.overflow = "";
  }
}

function renderTrackerProgress(order) {
  const status = order.order_status || "Pending";
  const stepIndex = status === "Processing" ? 1
    : ["Out for Delivery", "Ready for Pickup", "Shipped"].includes(status) ? 2
    : status === "Completed" ? 3
    : 0;
  const deliveryLabel = $("#trackerDeliveryLabel");
  deliveryLabel.textContent = status === "Ready for Pickup" || order.method === "Pickup"
    ? "Siap Diambil"
    : status === "Out for Delivery" || order.method === "Delivery" ? "Dalam Pengiriman Gojek" : "Dalam Pengiriman Gojek / Siap Diambil";

  document.querySelectorAll("#trackerProgress [data-step]").forEach(step => {
    const index = Number(step.dataset.step);
    step.classList.toggle("is-complete", index < stepIndex);
    step.classList.toggle("is-current", index === stepIndex);
  });
}

function renderTrackerOrder(order) {
  trackerOrder = order;
  $("#trackerOrderId").textContent = "#" + order.id;
  $("#trackerCurrentStatus").textContent = order.order_status || "Pending";

  if ((order.payment_status === "Paid" || order.order_status === "Completed") &&
      (cart.length || localStorage.getItem("mmCart") !== "[]")) {
    cart = [];
    saveCart();
  }

  const itemList = $("#trackerItems");
  itemList.textContent = "";
  (order.items || []).forEach(item => {
    const row = document.createElement("li");
    const name = document.createElement("span");
    const amount = document.createElement("span");
    name.textContent = `${item.product_name || "Matcha"} ×${item.quantity || 1}`;
    amount.textContent = item.subtotal == null ? "" : money(item.subtotal);
    row.append(name, amount);
    itemList.appendChild(row);
  });
  if (!itemList.children.length) {
    const emptyRow = document.createElement("li");
    emptyRow.textContent = "Rincian item tidak tersedia.";
    itemList.appendChild(emptyRow);
  }

  if (order.payment_status === "Paid") {
    $("#trackerPending").hidden = true;
    if (!trackerHasPaid) {
      trackerHasPaid = true;
      $("#trackerPaymentSuccess").hidden = false;
      $("#trackerProgress").hidden = true;
      clearTimeout(trackerBannerTimeout);
      trackerBannerTimeout = setTimeout(() => {
        $("#trackerPaymentSuccess").hidden = true;
        $("#trackerProgress").hidden = false;
        renderTrackerProgress(trackerOrder || order);
        trackerBannerTimeout = null;
      }, 2500);
    } else if (!trackerBannerTimeout) {
      $("#trackerPaymentSuccess").hidden = true;
      $("#trackerProgress").hidden = false;
      renderTrackerProgress(order);
    }
  } else {
    $("#trackerPending").hidden = false;
    $("#trackerPaymentSuccess").hidden = true;
    $("#trackerProgress").hidden = true;
  }
}

async function pollTrackedOrder(orderId) {
  try {
    const response = await fetch(`/api/orders?orderId=${encodeURIComponent(orderId)}&_t=${Date.now()}`, {
      cache: "no-store"
    });
    const data = await response.json();
    if (!response.ok || !data.order) {
      $("#trackerMessage").textContent = data.error || "Status pesanan belum dapat dimuat. Coba lagi.";
      return;
    }
    renderTrackerOrder(data.order);
    $("#trackerMessage").textContent = "Status diperbarui otomatis setiap 4 detik.";
  } catch (error) {
    console.error("Gagal memuat status pesanan:", error);
    $("#trackerMessage").textContent = "Koneksi bermasalah. Status pesanan akan dicoba kembali.";
  }
}

function getLastOrderId() {
  const savedId = localStorage.getItem("mmLastOrderId");
  if (savedId) return savedId.replace(/^#/, "").trim();
  try {
    const lastOrder = JSON.parse(localStorage.getItem("mmLastOrder") || "null");
    return String(lastOrder && lastOrder.id || "").replace(/^#/, "").trim();
  } catch (error) {
    console.error("Gagal membaca pesanan terakhir:", error);
    return "";
  }
}

function openOrderTracker(orderId) {
  const cleanId = String(orderId || getLastOrderId()).replace(/^#/, "").trim();
  if (!cleanId) {
    showToast("Belum ada pesanan untuk dilacak.");
    return;
  }

  localStorage.setItem("mmLastOrderId", cleanId);
  clearInterval(trackerPollInterval);
  clearTimeout(trackerBannerTimeout);
  trackerPollInterval = null;
  trackerBannerTimeout = null;
  trackerHasPaid = false;
  trackerOrder = null;
  $("#trackerOrderId").textContent = "#" + cleanId;
  $("#trackerCurrentStatus").textContent = "Pending";
  $("#trackerPending").hidden = false;
  $("#trackerPaymentSuccess").hidden = true;
  $("#trackerProgress").hidden = true;
  $("#trackerItems").innerHTML = "<li>Memuat pesanan...</li>";
  $("#trackerMessage").textContent = "";
  closeModal("paymentOverlay");
  openModal("orderTrackerOverlay");
  pollTrackedOrder(cleanId);
  trackerPollInterval = setInterval(() => pollTrackedOrder(cleanId), 4000);
}

function imageHTML(product, className = "product-photo") {
  return `
    <div class="${className}">
      <img src="${product.image}" alt="${product.name}"
        onerror="this.style.display='none'">
    </div>
  `;
}

/* PAGE CONTENT */

function homePage() {
  return `
    <section class="page">
      <div class="container hero">
        <div class="hero-copy">
          <span class="eyebrow">A MATCHA MOMENT FOR EVERY DAY</span>
          <h1>Find your <em>matcha</em> moment.</h1>
          <p>
            Discover the little joy of authentic pure matcha.
            Made with love in Semarang, for your everyday matcha ritual.
          </p>
          <div class="hero-buttons">
            <a href="#shop" data-page="shop" data-cta="hero" class="button pink">${HERO_CTA_TEXT}</a>
            <a href="#shop" data-page="shop" class="button outline">Lihat Menu</a>
          </div>
        </div>
        <div class="hero-image">
          <img src="images/hero-matcha.jpg" alt="Miss Matcha"
            onerror="this.style.display='none'">
          <span class="image-caption">Your daily matcha fix ♡</span>
        </div>
      </div>

      <div class="marquee">
        PURE MATCHA ✳ MADE FRESH ✳ GOOD MOOD ✳ MADE WITH LOVE
      </div>

      <section class="section">
        <div class="container split">
          <div class="split-image">
            <img src="images/about-matcha.jpg" alt="About Miss Matcha"
              onerror="this.style.display='none'">
          </div>
          <div class="content-copy">
            <span class="eyebrow">GET TO KNOW US</span>
            <h2>A little more about <em>Miss Matcha.</em></h2>
            <p>
              Miss Matcha hadir untuk membagikan pengalaman menikmati
              minuman matcha kaleng siap minum yang praktis, segar, dan berkualitas.
              Dibuat dengan standar kualitas ceremonial grade matcha authentic
              untuk menemani momen harianmu di Semarang.
            </p>
            <a href="#about" data-page="about" class="button pink">Discover Our Story ↗</a>
          </div>
        </div>
      </section>

      <section class="section favourite">
        <div class="container">
          <div class="section-heading">
            <span class="eyebrow">LOVED BY MATCHA PEOPLE</span>
            <h2>Our most <em>favourite.</em></h2>
            <p>Meet the matcha favourites made for your everyday little treat.</p>
          </div>
          <div class="favourite-card">
            <img src="images/favourite-matcha.jpg" alt="Our favourite matcha"
              onerror="this.style.display='none'">
            <h3>Matcha Latte</h3>
            <p>Our signature sip · Rp22.000</p>
            <button class="button pink" data-product="latte">Explore Product ↗</button>
          </div>
          <div class="section-heading" style="margin-top:35px">
            <a href="#shop" data-page="shop" class="button outline">Explore Our Menu ↗</a>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container section-heading">
          <span class="eyebrow">A LITTLE LOVE FROM OUR CUSTOMERS</span>
          <h2>Kind words, <em>happy hearts.</em></h2>
          <p>See what our customers say about their Miss Matcha experience.</p>
          <a href="#review" data-page="review" class="button pink">Read Our Reviews ↗</a>
        </div>
      </section>
    </section>
  `;
}

function aboutPage() {
  return `
    <section class="page">
      <div class="page-banner">
        <span class="eyebrow">OUR LITTLE STORY</span>
        <h1>Get to know <em>Miss Matcha.</em></h1>
        <p>More than just a cup of matcha. It's a little moment of happiness.</p>
      </div>

      <div class="container section">
        <div class="split">
          <div class="split-image">
            <img src="images/about-matcha.jpg" alt="Miss Matcha story"
              onerror="this.style.display='none'">
          </div>
          <div class="content-copy">
            <span class="eyebrow">WHO WE ARE</span>
            <h2>Made with love, <em>served with joy.</em></h2>
            <p>
              Miss Matcha adalah brand artisanal matcha di Semarang yang menghadirkan
              minuman matcha kaleng siap minum (canned matcha drinks).
              Kami percaya menikmati matcha berkualitas premium tidak harus rumit—cukup
              buka kalengnya dan nikmati kesegaran authentic pure matcha kapan saja dan di mana saja.
            </p>
          </div>
        </div>
      </div>

      <div class="container section">
        <div class="section-heading">
          <span class="eyebrow">WHAT WE OFFER</span>
          <h2>Our <em>products.</em></h2>
        </div>
        <div class="about-columns">
          <article class="about-box">
            <h3>Canned Matcha Drinks</h3>
            <p>
              Minuman matcha siap minum dalam kemasan kaleng praktis, higienis, dan ramah dibawa ke mana pun.
              Tersedia dalam 4 varian rasa favorit untuk menemani harimu.
            </p>
          </article>
          <article class="about-box">
            <h3>Ceremonial Grade Quality</h3>
            <p>
              Kami tidak menjual bubuk matcha mentah, melainkan menggunakan 100% Ceremonial Grade Matcha asli
              sebagai jaminan standar mutu bahan baku utama di setiap kaleng minuman kami.
            </p>
          </article>
          <article class="about-box">
            <h3>Freshly Handcrafted</h3>
            <p>
              Setiap kaleng dibuat secara fresh dengan racikan matcha dan susu yang seimbang.
              Kamu juga bebas mengatur tingkat gula (sugar level) dan es sesuai selera.
            </p>
          </article>
        </div>
      </div>

      <div class="section" style="background:#e9edda">
        <div class="container faq">
          <div class="section-heading">
            <span class="eyebrow">GOOD TO KNOW</span>
            <h2>Frequently asked <em>questions.</em></h2>
          </div>
          <details>
            <summary>Apa saja varian rasa minuman Miss Matcha?</summary>
            <p>Miss Matcha memiliki 4 varian rasa minuman kaleng siap minum:
              <br>• <b>Matcha Latte:</b> Perpaduan creamy susu segar dan bold-nya ceremonial matcha.
              <br>• <b>Matcha Strawberry:</b> Kombinasi manis asam strawberry segar dengan matcha authentic.
              <br>• <b>Matcha Ube:</b> Sensasi rasa ube manis lembut yang berpadu harmonis dengan matcha.
              <br>• <b>Matcha Choco:</b> Cokelat lezat yang rich berpadu sempurna dengan matcha.
            </p>
          </details>
          <details>
            <summary>Berapa lama daya tahan dan bagaimana cara penyimpanannya?</summary>
            <p>Karena disiapkan secara segar tanpa pengawet sintetis:
              <br>• <b>Di kulkas / chiller (suhu 2°C–4°C):</b> Tahan 3 hingga 5 hari dalam kondisi kaleng tertutup rapat.
              <br>• <b>Di suhu ruang:</b> Sebaiknya segera dikonsumsi dalam waktu 4–6 jam.
              <br><i>Tips: Nikmati dalam kondisi dingin untuk kesegaran dan kenikmatan rasa terbaik!</i>
            </p>
          </details>
          <details>
            <summary>Apakah tingkat kemanisan (sugar level) dan es bisa diatur?</summary>
            <p>Bisa banget! Kamu bisa memilih <b>Sugar Level</b> (Normal Sugar, Less Sugar, No Sugar) dan <b>Ice Level</b> (Normal Ice, Less Ice, No Ice) langsung di web sebelum checkout.</p>
          </details>
          <details>
            <summary>Apakah Miss Matcha menggunakan bubuk matcha asli?</summary>
            <p>Ya, 100% authentic! Kami menggunakan Ceremonial Grade Matcha Powder murni sebagai bahan baku utama untuk memastikan warna hijau alami, aroma aromatik yang kaya, dan rasa matcha yang pekat tanpa perisa buatan.</p>
          </details>
          <details>
            <summary>Bagaimana cara memesan melalui website ini?</summary>
            <p>Pilih varian rasa favoritmu di menu Shop, tentukan gula & es, masukkan ke keranjang belanja, lalu klik Checkout. Kamu bisa memilih metode Pickup atau Delivery, selesaikan pembayaran via QRIS, dan konfirmasi otomatis pesananmu ke WhatsApp admin kami.</p>
          </details>
        </div>
      </div>
    </section>
  `;
}

function shopPage() {
  const categories = [...new Set(PRODUCTS.map(p => p.category))];
  const products = PRODUCTS.filter(product =>
    currentFilter === "all" || product.category === currentFilter
  );

  return `
    <section class="page">
      <div class="page-banner">
        <span class="eyebrow">A LITTLE SOMETHING FOR YOU</span>
        <h1>Explore our <em>menu.</em></h1>
        <p>Find your favourite matcha and make it yours.</p>
      </div>

      <div class="container">
        <div class="page-intro">
          <span class="eyebrow">SHOP MISS MATCHA</span>
          <h2>All <em>products.</em></h2>
          <p>Refreshing handcrafted matcha drinks for your daily matcha fix.</p>
        </div>

        <!-- Delivery Disclaimer Banner -->
        <div class="disclaimer-box" style="margin-bottom: 24px;">
          <b>🛵 Informasi Layanan Pengiriman Miss Matcha:</b>
          <p>Miss Matcha currently provides delivery services within Semarang City only. This limitation is intended to maintain the freshness, quality, and taste of our milk-based beverages during delivery. Orders outside Semarang City are currently unavailable.</p>
          <small>Delivery fees are calculated based on the distance from our operational location in Tembalang, Semarang.</small>
        </div>

        ${categories.length > 1 ? `
        <div class="product-filters">
          <button class="filter ${currentFilter === "all" ? "active" : ""}" data-filter="all">All Products</button>
          ${categories.includes("drink") ? `<button class="filter ${currentFilter === "drink" ? "active" : ""}" data-filter="drink">Matcha Drinks</button>` : ""}
          ${categories.includes("powder") ? `<button class="filter ${currentFilter === "powder" ? "active" : ""}" data-filter="powder">Matcha Powder</button>` : ""}
        </div>
        ` : ""}

        <div class="product-grid">
          ${products.map(product => {
            const outOfStock = typeof product.stock_qty === "number" && product.stock_qty <= 0;
            return `
            <article class="product-card">
              ${imageHTML(product)}
              <div class="product-info">
                <small>${product.category === "drink" ? `MATCHA DRINK · ${product.size || "250 ml"}` : `${product.category.toUpperCase()} · ${product.size || ""}`}</small>
                <h3>${product.name}</h3>
                <p>${product.description}</p>
                <span class="price">${money(product.price)}</span>
                <button class="button ${outOfStock ? "outline" : "pink"}" data-product="${product.id}">
                  ${outOfStock ? "Stok Habis" : "View Product ↗"}
                </button>
              </div>
            </article>
          `;
          }).join("")}
        </div>
      </div>
    </section>
  `;
}

function reviewPage() {
  return `
    <section class="page">
      <div class="page-banner">
        <span class="eyebrow">KIND WORDS</span>
        <h1>Love notes from <em>our customers.</em></h1>
        <p>Little stories from people who enjoy Miss Matcha.</p>
      </div>
      <div class="container section">
        <div class="review-grid">
          <article class="review-card">
            <div class="stars">★★★★★</div>
            <p>"Matcha Latte-nya creamy banget, rasa ceremonial matchanya beneran bold dan kerasa premium!"</p>
            <small>Clarissa — Semarang</small>
          </article>
          <article class="review-card">
            <div class="stars">★★★★★</div>
            <p>"Matcha Strawberry enak dan seger banget! Manisnya pas apalagi bisa pilih opsi less sugar."</p>
            <small>Dion P. — Tembalang</small>
          </article>
          <article class="review-card">
            <div class="stars">★★★★★</div>
            <p>"Kemasan kalengnya estetik dan praktis banget dibawa ke mana-mana. Favoritku Matcha Ube!"</p>
            <small>Nadia K. — Banyumanik</small>
          </article>
        </div>
      </div>
    </section>
  `;
}

function contactPage() {
  return `
    <section class="page">
      <div class="page-banner">
        <span class="eyebrow">LET'S CONNECT</span>
        <h1>Say hello to <em>us!</em></h1>
        <p>We'd love to hear from you.</p>
      </div>
      <div class="container section">
        <div class="contact-grid">
          <article class="contact-card">
            <h3>Instagram ♡</h3>
            <p>Follow our matcha journey, new menus, and latest updates.</p>
            <a href="https://www.instagram.com/missmatcha.smg?hvrq=ZHlhNmQzeGc0ZDg4" target="_blank" rel="noopener">Visit Instagram ↗</a>
          </article>
          <article class="contact-card">
            <h3>WhatsApp ♡</h3>
            <p>Need help with your order? Let's chat with us.</p>
            <a href="https://wa.me/62895358350088" target="_blank" rel="noopener">Chat with us ↗</a>
          </article>
          <article class="contact-card">
            <h3>Based in Semarang</h3>
            <p>Find our order information and bazaar updates on Instagram.</p>
            <a href="https://www.instagram.com/missmatcha.smg?hvrq=ZHlhNmQzeGc0ZDg4" target="_blank" rel="noopener">Find our updates ↗</a>
          </article>
        </div>
      </div>
      <div class="container section">
        <div class="section-heading">
          <span class="eyebrow">LITTLE MOMENTS, BIG MEMORIES</span>
          <h2>Our <em>bazaar moments.</em></h2>
          <p>Take a look at our journey and memories in Semarang.</p>
        </div>
        <div class="gallery">
          <img src="images/bazar-1.jpg" alt="Miss Matcha bazaar 1" onerror="this.onerror=null;this.src='bazar 1.jpeg'">
          <img src="images/bazar-2.jpg" alt="Miss Matcha bazaar 2" onerror="this.onerror=null;this.src='bazar 2.jpeg'">
          <img src="images/bazar-3.jpg" alt="Miss Matcha bazaar 3" onerror="this.onerror=null;this.src='bazar 3.jpeg'">
        </div>
      </div>
    </section>
  `;
}

/* NAVIGATION */

const pages = {
  home: homePage,
  about: aboutPage,
  shop: shopPage,
  review: reviewPage,
  contact: contactPage
};

function navigate(page) {
  if (!pages[page]) page = "home";

  $("#app").innerHTML = pages[page]();

  if (page === "home" && !ctaViewTracked) {
    ctaViewTracked = true;
    track("cta_view", { cta_variant: CTA_VARIANT });
  }

  document.querySelectorAll("[data-page]").forEach(link => {
    link.classList.toggle("active", link.dataset.page === page);
  });

  $("#navigation").classList.remove("open");
  history.replaceState(null, "", "#" + page);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.addEventListener("click", event => {
  const link = event.target.closest("[data-page]");
  if (link) {
    event.preventDefault();
    navigate(link.dataset.page);
  }
});

window.addEventListener("hashchange", () => {
  navigate(location.hash.slice(1));
});

$("#menuToggle").addEventListener("click", () => {
  $("#navigation").classList.toggle("open");
});

/* PRODUCT DETAIL */

function openProduct(id) {
  const product = PRODUCTS.find(item => item.id === id);
  if (!product) return;

  track("view_item", { currency: "IDR", value: Number(product.price) || 0, items: [gaItem(product)] });

  const isDrink = product.category === "drink";
  const maxStock = typeof product.stock_qty === "number" ? product.stock_qty : 50;
  const outOfStock = maxStock <= 0;

  $("#productDetail").innerHTML = `
    ${imageHTML(product, "detail-photo")}
    <small class="eyebrow">${isDrink ? `MATCHA DRINK · ${product.size || "250 ml"}` : (product.size || "MISS MATCHA")}</small>
    <h2>${product.name}</h2>
    <p>${product.description}</p>
    <h3>${money(product.price)} ${outOfStock ? '<span class="badge warn-badge" style="margin-left:6px;">Stok Habis</span>' : (maxStock <= 5 ? `<span class="badge warn-badge" style="margin-left:6px;">Tersisa ${maxStock}</span>` : "")}</h3>

    ${isDrink ? `
      <div class="customize-row">
        <label>Sugar Level
          <select id="sugarOption">
            <option>Normal Sugar</option>
            <option>Less Sugar</option>
            <option>No Sugar</option>
          </select>
        </label>
        <label>Ice Level
          <select id="iceOption">
            <option>Normal Ice</option>
            <option>Less Ice</option>
            <option>No Ice</option>
          </select>
        </label>
      </div>
    ` : `
      <p class="hint">Enjoy preparing your own matcha ritual at home.</p>
    `}

    <label>Quantity
      <input id="productQty" type="number" min="1" max="${Math.max(1, maxStock)}" value="1" ${outOfStock ? "disabled" : ""}>
    </label>

    <div class="disclaimer-box" style="margin:12px 0;font-size:11px;">
      <b>🛵 Info Pengiriman:</b>
      <p style="margin:4px 0 0;">Miss Matcha currently provides delivery services within Semarang City only. Delivery fees are calculated based on the distance from our operational location in Tembalang, Semarang.</p>
    </div>

    <button class="button pink full" id="addProductButton" ${outOfStock ? "disabled style='opacity:0.55;cursor:not-allowed;'" : ""}>
      ${outOfStock ? "Stok Habis" : "Add to Cart"}
    </button>
  `;

  $("#addProductButton").onclick = () => {
    if (outOfStock) return;
    const qty = Math.max(1, Math.min(maxStock, Number($("#productQty").value) || 1));
    const options = isDrink ? {
      sugar: $("#sugarOption").value,
      ice: $("#iceOption").value
    } : {};

    addToCart(id, options, qty);
    closeModal("productOverlay");
  };

  openModal("productOverlay");
}

document.addEventListener("click", event => {
  const productButton = event.target.closest("[data-product]");
  if (productButton) openProduct(productButton.dataset.product);

  const filterButton = event.target.closest("[data-filter]");
  if (filterButton) {
    currentFilter = filterButton.dataset.filter;
    navigate("shop");
  }
});

/* CART */

function addToCart(id, options = {}, qty = 1) {
  const product = PRODUCTS.find(p => p.id === id);
  if (!product) {
    showToast("Produk tidak ditemukan.");
    return;
  }

  const key = id + "|" + (options.sugar || "") + "|" + (options.ice || "");
  const existing = cart.find(item => item.key === key);
  const currentTotalForProduct = cart.filter(i => i.id === id).reduce((s, i) => s + i.qty, 0);
  const maxStock = typeof product.stock_qty === "number" ? product.stock_qty : 999;

  if (currentTotalForProduct + qty > maxStock) {
    showToast(`Stok ${product.name} tersisa ${maxStock} kaleng.`);
    return;
  }

  if (existing) existing.qty += qty;
  else cart.push({ key, id, options, qty });

  saveCart();
  track("add_to_cart", {
    currency: "IDR",
    value: (Number(product.price) || 0) * qty,
    items: [gaItem(product, qty, options)]
  });
  showToast("Added to your cart ♡");
}

function totalCart() {
  return cart.reduce((sum, item) => {
    const product = PRODUCTS.find(p => p.id === item.id);
    return product ? sum + product.price * item.qty : sum;
  }, 0);
}

function renderCart() {
  $("#cartCount").textContent = cart.reduce((sum, item) => sum + item.qty, 0);
  const checkoutButton = $("#goCheckout");
  const cartHint = $("#cartOverlay .drawer-bottom .hint");
  checkoutButton.disabled = false;
  checkoutButton.textContent = cart.length ? "Proceed to Checkout" : "Explore Menu";
  cartHint.textContent = cart.length
    ? "Shipping fee will be confirmed during checkout."
    : "Pick your favourite matcha to get started.";

  if (!cart.length) {
    $("#cartItems").innerHTML = `<div class="empty">Your cart is waiting for a little matcha magic ♡</div>`;
  } else {
    $("#cartItems").innerHTML = cart.map(item => {
      const product = PRODUCTS.find(p => p.id === item.id);
      if (!product) return "";
      const options = [item.options.sugar, item.options.ice].filter(Boolean).join(" · ");

      return `
        <div class="cart-row">
          <div>
            <h4>${product.name}</h4>
            <p>${options || product.size || "Matcha Drink"}</p>
            <b>${money(product.price * item.qty)}</b>
          </div>
          <div class="cart-row-right">
            <div class="qty">
              <button data-qty="${item.key}" data-step="-1">−</button>
              <span>${item.qty}</span>
              <button data-qty="${item.key}" data-step="1">+</button>
            </div>
            <button class="remove" data-remove="${item.key}">Remove</button>
          </div>
        </div>
      `;
    }).join("");
  }

  $("#cartTotal").textContent = money(totalCart());
}

function saveCart() {
  localStorage.setItem("mmCart", JSON.stringify(cart));
  renderCart();
}

$("#cartButton").addEventListener("click", () => {
  renderCart();
  openModal("cartOverlay");
});

$("#cartItems").addEventListener("click", event => {
  const qtyButton = event.target.closest("[data-qty]");
  const removeButton = event.target.closest("[data-remove]");

  if (qtyButton) {
    const item = cart.find(x => x.key === qtyButton.dataset.qty);
    if (item) {
      const step = Number(qtyButton.dataset.step);
      if (step > 0) {
        const product = PRODUCTS.find(p => p.id === item.id);
        const totalForProd = cart.filter(i => i.id === item.id).reduce((s, i) => s + i.qty, 0);
        const maxStock = product && typeof product.stock_qty === "number" ? product.stock_qty : 999;
        if (totalForProd + step > maxStock) {
          showToast(`Stok ${product?.name || "produk"} tersisa ${maxStock} kaleng.`);
          return;
        }
      }
      item.qty += step;
      if (item.qty <= 0) cart = cart.filter(x => x.key !== item.key);
      saveCart();
    }
  }

  if (removeButton) {
    cart = cart.filter(x => x.key !== removeButton.dataset.remove);
    saveCart();
  }
});

/* ACCOUNT & PROFILE MANAGEMENT */

let accountFromCheckout = false;

function openAccountModal(fromCheckout = false) {
  accountFromCheckout = fromCheckout;
  if (customer) {
    $("#accountName").value = customer.name || "";
    $("#accountPhone").value = customer.phone || "";
    $("#accountMessage").textContent = "Your details are saved on this device.";
  } else {
    $("#accountName").value = "";
    $("#accountPhone").value = "";
    $("#accountMessage").textContent = "";
  }

  if (fromCheckout) {
    if ($("#accountEyebrow")) $("#accountEyebrow").textContent = "LENGKAPI DATA PEMESAN";
    if ($("#accountTitle")) $("#accountTitle").textContent = "Data Pemesan";
    if ($("#accountSubtitle")) $("#accountSubtitle").textContent = "Silakan lengkapi nama dan nomor WhatsApp Anda untuk melanjutkan pemesanan.";
    if ($("#saveAccountBtn")) $("#saveAccountBtn").textContent = "Simpan & Lanjut ke Checkout ↗";
    if ($("#resetAccountBtn")) $("#resetAccountBtn").style.display = "none";
  } else {
    if ($("#accountEyebrow")) $("#accountEyebrow").textContent = "WELCOME TO MISS MATCHA";
    if ($("#accountTitle")) $("#accountTitle").textContent = "My Account";
    if ($("#accountSubtitle")) $("#accountSubtitle").textContent = "Save your details to make your next order easier.";
    if ($("#saveAccountBtn")) $("#saveAccountBtn").textContent = "Save My Details";
    if ($("#resetAccountBtn")) $("#resetAccountBtn").style.display = (customer && customer.name) ? "block" : "none";
  }

  openModal("accountOverlay");
}

if ($("#resetAccountBtn")) {
  $("#resetAccountBtn").addEventListener("click", () => {
    customer = null;
    localStorage.removeItem("mmCustomer");
    $("#accountName").value = "";
    $("#accountPhone").value = "";
    $("#accountMessage").textContent = "Data akun telah dihapus dari perangkat ini.";
    $("#resetAccountBtn").style.display = "none";
    showToast("Data akun berhasil dihapus.");
  });
}

$("#accountButton").addEventListener("click", () => {
  openAccountModal(false);
});

$("#accountForm").addEventListener("submit", event => {
  event.preventDefault();

  customer = {
    name: $("#accountName").value.trim(),
    phone: $("#accountPhone").value.trim()
  };

  localStorage.setItem("mmCustomer", JSON.stringify(customer));

  // Sync with checkout form fields
  if ($("#buyerName")) $("#buyerName").value = customer.name;
  if ($("#buyerPhone")) $("#buyerPhone").value = customer.phone;

  closeModal("accountOverlay");

  if (accountFromCheckout) {
    // Option B: redirected from checkout flow
    showToast("Your details have been saved. Please continue with your checkout.");
    setMethod(selectedOrderMethod || "Delivery");
    openModal("checkoutOverlay");
  } else {
    // Option A: filled before shopping
    showToast("Your details have been saved successfully. You can now explore our products!");
    navigate("shop");
  }
});

/* ----------------------------------------------------
   OPERATIONAL LOCATIONS & CONFIGURATIONS
---------------------------------------------------- */

// Operational kitchen in Tembalang, Semarang (Origin for Delivery road distance)
const OPERATIONAL_ORIGIN = {
  name: "Miss Matcha Operational Kitchen, Tembalang, Semarang",
  lat: -7.0526,
  lng: 110.4350
};

// Self Pickup Location at Kos Ning House, Galangsewu
const SELF_PICKUP_LOCATION = {
  name: "Kos Ning House, Galangsewu, Tembalang, Semarang.",
  lat: -7.0558,
  lng: 110.4395,
  mapsUrl: "https://maps.app.goo.gl/Ft563yjXVgDTLiBj9?g_st=iw"
};

// Default Shipping Fee Configuration (Configurable via Admin)
const DEFAULT_SHIPPING_CONFIG = {
  tier1_max: 3, tier1_fee: 8000,
  tier2_max: 6, tier2_fee: 12000,
  tier3_max: 9, tier3_fee: 16000,
  tier4_max: 12, tier4_fee: 20000,
  tier5_max: 15, tier5_fee: 25000,
  max_km: 15,
  gmaps_api_key: ""
};

// Storefront Sync: Pulls live products, stock levels, and store settings from shared backend
async function syncStorefront() {
  try {
    const resp = await fetch(`/api/storefront?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) return;
    const ct = resp.headers.get("content-type") || "";
    if (!ct.includes("application/json")) return;
    const data = await resp.json();

    if (Array.isArray(data.products) && data.products.length > 0) {
      PRODUCTS = data.products;
      // Re-render current view so prices/products/stock match admin changes immediately
      const currentPage = location.hash.slice(1) || "home";
      if (currentPage === "shop" || currentPage === "home") {
        navigate(currentPage);
      }
      renderCart();
    }

    if (data.settings) {
      const s = data.settings;
      if (s.whatsapp_number) {
        WHATSAPP = s.whatsapp_number;
        const floatWa = $("#floatingWhatsApp");
        if (floatWa) {
          floatWa.href = `https://wa.me/${WHATSAPP}?text=Hi%20Miss%20Matcha!%20I%20would%20like%20to%20ask%20about%20your%20products.`;
        }
      }
      if (s.pickup_address) {
        SELF_PICKUP_LOCATION.name = s.pickup_address;
        const pickupH3 = document.querySelector(".pickup-card h3");
        if (pickupH3) pickupH3.textContent = s.pickup_address;
      }
      if (s.pickup_maps_url) {
        SELF_PICKUP_LOCATION.mapsUrl = s.pickup_maps_url;
        const pickupLink = document.querySelector(".pickup-map-btn");
        if (pickupLink) pickupLink.href = s.pickup_maps_url;
      }
      if (s.operational_lat && s.operational_lng) {
        OPERATIONAL_ORIGIN.lat = Number(s.operational_lat);
        OPERATIONAL_ORIGIN.lng = Number(s.operational_lng);
      }
      if (s.shipping_config) {
        Object.assign(DEFAULT_SHIPPING_CONFIG, s.shipping_config);
        saveShippingConfig({ ...DEFAULT_SHIPPING_CONFIG, ...s.shipping_config });
      }
    }
  } catch (e) {
    // Graceful static fallback when /api/storefront is offline
  }
}

function getShippingConfig() {
  const saved = localStorage.getItem("mmShippingConfig");
  if (!saved) return { ...DEFAULT_SHIPPING_CONFIG };
  try {
    return { ...DEFAULT_SHIPPING_CONFIG, ...JSON.parse(saved) };
  } catch (e) {
    return { ...DEFAULT_SHIPPING_CONFIG };
  }
}

function saveShippingConfig(config) {
  localStorage.setItem("mmShippingConfig", JSON.stringify(config));
}

// Global checkout state variables
let selectedOrderMethod = "Delivery"; // "Delivery" or "Pickup"
let currentPinLocation = { lat: -7.0526, lng: 110.4350, address: "Tembalang, Semarang" };
let confirmedDelivery = null; // { lat, lng, address, distanceKm, durationMin, shippingFee, isWithinSemarang, isAvailable }
let checkedPickupTravel = null; // { distanceKm, durationMin, originAddress, originCoords } (for Self Pickup)
let deliveryMapInstance = null;
let deliveryMarkerInstance = null;
let googleMapInstance = null;
let googleMarkerInstance = null;
let googlePlacesAttached = false;
let googleMapsLoadingPromise = null;

let runtimePublicConfig = {
  googleMapsBrowserKey: "",
  hasRoutesServerKey: false,
  paymentGatewayConfigured: false,
  paymentProvider: "Static QRIS (Manual Verification)",
  databaseConfigured: false
};

async function fetchPublicConfig() {
  try {
    const resp = await fetch("/api/public-config");
    if (resp.ok) {
      const contentType = resp.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = await resp.json();
        runtimePublicConfig = { ...runtimePublicConfig, ...data };
      }
    }
  } catch (e) {
    // Running in static/local preview mode without /api serverless functions
  }
}

function getEffectiveGoogleMapsKey() {
  const cfg = getShippingConfig();
  return (cfg.gmaps_api_key || runtimePublicConfig.googleMapsBrowserKey || "").trim();
}

function loadGoogleMapsScript(apiKey) {
  if (!apiKey) return Promise.resolve(false);
  if (window.google && window.google.maps && window.google.maps.places) {
    return Promise.resolve(true);
  }
  if (googleMapsLoadingPromise) return googleMapsLoadingPromise;

  googleMapsLoadingPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(window.google && window.google.maps));
    script.onerror = () => {
      googleMapsLoadingPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });
  return googleMapsLoadingPromise;
}

function formatDuration(minutes) {
  const mins = Math.max(1, Math.round(minutes || 0));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} jam ${m} menit` : `${h} jam`;
  }
  return `${mins} menit`;
}

// Calculate actual road distance and travel time
async function calculateRoadDistance(origin, destination) {
  // 1. Server-side Google Routes API v2 proxy (/api/routes)
  try {
    const apiResp = await fetch("/api/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origin, destination })
    });
    if (apiResp.ok) {
      const contentType = apiResp.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = await apiResp.json();
        if (typeof data.distanceKm === "number") {
          return {
            distanceKm: data.distanceKm,
            durationMin: data.durationMin || 1,
            provider: "Google Routes API"
          };
        }
      }
    }
  } catch (err) {
    // Fallback when running statically without /api/routes
  }

  // 2. Google Maps JS DirectionsService (if Browser Key is configured)
  const gmKey = getEffectiveGoogleMapsKey();
  if (gmKey && window.google && google.maps && google.maps.DirectionsService) {
    try {
      const directionsService = new google.maps.DirectionsService();
      const res = await new Promise((resolve, reject) => {
        directionsService.route({
          origin: new google.maps.LatLng(origin.lat, origin.lng),
          destination: new google.maps.LatLng(destination.lat, destination.lng),
          travelMode: google.maps.TravelMode.DRIVING
        }, (result, status) => {
          if (status === google.maps.DirectionsStatus.OK) resolve(result);
          else reject(status);
        });
      });
      const leg = res.routes[0].legs[0];
      return {
        distanceKm: parseFloat((leg.distance.value / 1000).toFixed(1)),
        durationMin: Math.max(1, Math.round(leg.duration.value / 60)),
        provider: "Google Maps Directions"
      };
    } catch (err) {
      console.warn("Google Maps Directions failed, using OSRM routing:", err);
    }
  }

  // 3. Real road routing via OSRM public engine
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=false`;
    const resp = await fetch(url);
    if (resp.ok) {
      const data = await resp.json();
      if (data.code === "Ok" && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        return {
          distanceKm: parseFloat((route.distance / 1000).toFixed(1)),
          durationMin: Math.max(1, Math.round(route.duration / 60)),
          provider: "OSRM Road Engine"
        };
      }
    }
  } catch (err) {
    console.warn("OSRM routing request failed:", err);
  }

  // 4. Fallback Haversine with 1.35x road curvature factor
  const R = 6371;
  const dLat = (destination.lat - origin.lat) * Math.PI / 180;
  const dLng = (destination.lng - origin.lng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(origin.lat * Math.PI / 180) * Math.cos(destination.lat * Math.PI / 180) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const rawDist = R * c * 1.35;
  return {
    distanceKm: parseFloat(rawDist.toFixed(1)),
    durationMin: Math.max(1, Math.round(rawDist * 3)),
    provider: "Estimated Fallback"
  };
}

// Validate destination is strictly within Semarang City (Kota Semarang)
function isLocationWithinSemarang(lat, lng, addressText = "") {
  const inCityBounds = (lat >= -7.125 && lat <= -6.935 && lng >= 110.26 && lng <= 110.505);
  if (addressText) {
    const lower = addressText.toLowerCase();
    const outsideKeywords = [
      "kabupaten semarang",
      "kab. semarang",
      "semarang regency",
      "ungaran",
      "kendal",
      "demak",
      "mranggen",
      "karangawen",
      "sayung",
      "kaliwungu",
      "boja",
      "bergas",
      "bawen",
      "ambarawa",
      "salatiga",
      "pringapus",
      "magelang",
      "solo",
      "surakarta",
      "yogyakarta",
      "jakarta"
    ];
    if (outsideKeywords.some(kw => lower.includes(kw))) {
      return false;
    }
    if (lower.includes("kota semarang") || lower.includes("semarang city")) {
      return inCityBounds || true;
    }
    if (lower.includes("semarang")) {
      return inCityBounds;
    }
  }
  return inCityBounds;
}

// Evaluate shipping fee tiers
function evaluateDeliveryFee(distanceKm, isWithinSemarang) {
  const cfg = getShippingConfig();
  if (!isWithinSemarang) {
    return {
      available: false,
      fee: 0,
      reason: "Lokasi berada di luar wilayah Kota Semarang. Layanan pengiriman belum tersedia."
    };
  }
  if (distanceKm > cfg.max_km) {
    return {
      available: false,
      fee: 0,
      reason: `Jarak pengantaran (${distanceKm} km) melebihi batas maksimal ${cfg.max_km} km. Pengiriman tidak tersedia.`
    };
  }

  let fee = cfg.tier5_fee;
  if (distanceKm <= cfg.tier1_max) fee = cfg.tier1_fee;
  else if (distanceKm <= cfg.tier2_max) fee = cfg.tier2_fee;
  else if (distanceKm <= cfg.tier3_max) fee = cfg.tier3_fee;
  else if (distanceKm <= cfg.tier4_max) fee = cfg.tier4_fee;
  else if (distanceKm <= cfg.tier5_max) fee = cfg.tier5_fee;

  return {
    available: true,
    fee: fee,
    reason: ""
  };
}

/* ----------------------------------------------------
   INTERACTIVE MAP PICKER
---------------------------------------------------- */

async function reverseGeocode(lat, lng) {
  if (window.google && google.maps && google.maps.Geocoder) {
    try {
      const geocoder = new google.maps.Geocoder();
      const res = await new Promise((resolve, reject) => {
        geocoder.geocode({ location: { lat, lng } }, (results, status) => {
          if (status === "OK" && results && results[0]) resolve(results[0].formatted_address);
          else reject(status);
        });
      });
      return res;
    } catch (e) {
      // Fallback to Nominatim
    }
  }
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
    const resp = await fetch(url, { headers: { "Accept-Language": "id,en" } });
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.display_name) {
        return data.display_name;
      }
    }
  } catch (e) {
    console.warn("Reverse geocode failed:", e);
  }
  return `Koordinat (${lat.toFixed(5)}, ${lng.toFixed(5)}), Semarang`;
}

async function handlePinMoved(lat, lng, knownAddress = "") {
  currentPinLocation.lat = lat;
  currentPinLocation.lng = lng;
  const addr = knownAddress || (await reverseGeocode(lat, lng));
  currentPinLocation.address = addr;
  const input = $("#mapSearchInput");
  if (input && !knownAddress) input.value = addr;

  // Keep confirmed fee synchronized whenever customer changes delivery location
  if (confirmedDelivery) {
    await confirmDeliveryLocation(true);
  }
}

async function initDeliveryMap() {
  const mapContainer = $("#deliveryMap");
  if (!mapContainer) return;

  const initialLat = currentPinLocation.lat;
  const initialLng = currentPinLocation.lng;

  // Prefer Google Maps JS API + Places Autocomplete when key is configured
  const gmKey = getEffectiveGoogleMapsKey();
  if (gmKey) {
    const loaded = await loadGoogleMapsScript(gmKey);
    if (loaded && window.google && google.maps) {
      if (deliveryMapInstance) {
        deliveryMapInstance.remove();
        deliveryMapInstance = null;
        deliveryMarkerInstance = null;
      }

      if (!googleMapInstance) {
        mapContainer.innerHTML = "";
        googleMapInstance = new google.maps.Map(mapContainer, {
          center: { lat: initialLat, lng: initialLng },
          zoom: 14,
          mapTypeControl: false,
          streetViewControl: false
        });

        // Operational origin marker
        new google.maps.Marker({
          position: { lat: OPERATIONAL_ORIGIN.lat, lng: OPERATIONAL_ORIGIN.lng },
          map: googleMapInstance,
          title: OPERATIONAL_ORIGIN.name,
          label: { text: "Kitchen", color: "#fff", fontSize: "10px", fontWeight: "bold" }
        });

        // Draggable customer destination pin
        googleMarkerInstance = new google.maps.Marker({
          position: { lat: initialLat, lng: initialLng },
          map: googleMapInstance,
          draggable: true,
          title: "Titik Pengantaran"
        });

        googleMarkerInstance.addListener("dragend", async () => {
          const pos = googleMarkerInstance.getPosition();
          await handlePinMoved(pos.lat(), pos.lng());
        });

        googleMapInstance.addListener("click", async (e) => {
          googleMarkerInstance.setPosition(e.latLng);
          await handlePinMoved(e.latLng.lat(), e.latLng.lng());
        });

        // Attach Google Places Autocomplete
        const searchInput = $("#mapSearchInput");
        if (searchInput && google.maps.places && !googlePlacesAttached) {
          const autocomplete = new google.maps.places.Autocomplete(searchInput, {
            componentRestrictions: { country: "id" },
            fields: ["formatted_address", "geometry", "name"]
          });
          autocomplete.addListener("place_changed", async () => {
            const place = autocomplete.getPlace();
            if (place.geometry && place.geometry.location) {
              const loc = place.geometry.location;
              googleMapInstance.setCenter(loc);
              googleMapInstance.setZoom(15);
              googleMarkerInstance.setPosition(loc);
              await handlePinMoved(loc.lat(), loc.lng(), place.formatted_address || place.name);
              showToast("Titik lokasi dipilih! Silakan cek ongkir atau klik Confirm Location.");
            }
          });
          googlePlacesAttached = true;
        }
      } else {
        googleMapInstance.setCenter({ lat: initialLat, lng: initialLng });
        if (googleMarkerInstance) googleMarkerInstance.setPosition({ lat: initialLat, lng: initialLng });
      }
      return;
    }
  }

  // Fallback: Interactive OpenStreetMap (Leaflet)
  if (typeof L === "undefined") {
    mapContainer.innerHTML = `<div style="padding:40px 20px;text-align:center;color:var(--muted);font-size:12px;">Memuat peta interaktif...</div>`;
    return;
  }

  if (deliveryMapInstance) {
    setTimeout(() => {
      deliveryMapInstance.invalidateSize();
      deliveryMapInstance.setView([initialLat, initialLng], 14);
      if (deliveryMarkerInstance) deliveryMarkerInstance.setLatLng([initialLat, initialLng]);
    }, 200);
    return;
  }

  mapContainer.innerHTML = "";
  deliveryMapInstance = L.map("deliveryMap", {
    center: [initialLat, initialLng],
    zoom: 14,
    scrollWheelZoom: true
  });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap"
  }).addTo(deliveryMapInstance);

  // Add marker for operational kitchen (origin)
  const originIcon = L.divIcon({
    className: "custom-map-icon",
    html: `<div style="background:#596641;color:white;padding:3px 7px;border-radius:12px;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.3);">🏠 Kitchen Tembalang</div>`,
    iconSize: [120, 24],
    iconAnchor: [60, 12]
  });
  L.marker([OPERATIONAL_ORIGIN.lat, OPERATIONAL_ORIGIN.lng], { icon: originIcon }).addTo(deliveryMapInstance);

  // Draggable customer destination marker
  deliveryMarkerInstance = L.marker([initialLat, initialLng], {
    draggable: true,
    autoPan: true
  }).addTo(deliveryMapInstance);

  deliveryMarkerInstance.on("dragend", async () => {
    const pos = deliveryMarkerInstance.getLatLng();
    await handlePinMoved(pos.lat, pos.lng);
  });

  deliveryMapInstance.on("click", async (e) => {
    deliveryMarkerInstance.setLatLng(e.latlng);
    await handlePinMoved(e.latlng.lat, e.latlng.lng);
  });

  setTimeout(() => {
    deliveryMapInstance.invalidateSize();
  }, 300);
}

// Use current browser geolocation
async function useCurrentLocationForDelivery() {
  if (!navigator.geolocation) {
    showToast("Browser tidak mendukung geolokasi.");
    return;
  }
  showToast("Mencari titik lokasi saat ini...");
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;

      if (googleMapInstance && googleMarkerInstance) {
        googleMapInstance.setCenter({ lat, lng });
        googleMapInstance.setZoom(15);
        googleMarkerInstance.setPosition({ lat, lng });
      }
      if (deliveryMapInstance && deliveryMarkerInstance) {
        deliveryMapInstance.setView([lat, lng], 15);
        deliveryMarkerInstance.setLatLng([lat, lng]);
      }

      await handlePinMoved(lat, lng);
      if (!confirmedDelivery) {
        showToast("Lokasi saat ini berhasil ditemukan! Klik Confirm Location.");
      }
    },
    (err) => {
      console.warn("Geolocation denied or error:", err);
      showToast("Izin lokasi tidak diberikan. Silakan cari alamat atau geser pin pada peta.");
    },
    { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 }
  );
}

// Search address using Google Geocoder or Nominatim
async function searchAddressInSemarang() {
  const input = $("#mapSearchInput");
  if (!input) return;
  const query = input.value.trim();
  if (!query) {
    showToast("Ketik alamat yang ingin dicari.");
    return;
  }

  showToast("Mencari alamat di Semarang...");
  if (window.google && google.maps && google.maps.Geocoder) {
    try {
      const geocoder = new google.maps.Geocoder();
      const res = await new Promise((resolve, reject) => {
        geocoder.geocode({ address: query + ", Semarang, Indonesia", componentRestrictions: { country: "ID" } }, (results, status) => {
          if (status === "OK" && results && results[0]) resolve(results[0]);
          else reject(status);
        });
      });
      const loc = res.geometry.location;
      const lat = loc.lat();
      const lng = loc.lng();
      if (googleMapInstance && googleMarkerInstance) {
        googleMapInstance.setCenter({ lat, lng });
        googleMapInstance.setZoom(15);
        googleMarkerInstance.setPosition({ lat, lng });
      }
      await handlePinMoved(lat, lng, res.formatted_address);
      if (!confirmedDelivery) showToast("Titik lokasi ditemukan! Klik Confirm Location.");
      return;
    } catch (e) {
      // Fallback to Nominatim
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + " Semarang")}&limit=1`;
    const resp = await fetch(url);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);

        if (googleMapInstance && googleMarkerInstance) {
          googleMapInstance.setCenter({ lat, lng });
          googleMapInstance.setZoom(15);
          googleMarkerInstance.setPosition({ lat, lng });
        }
        if (deliveryMapInstance && deliveryMarkerInstance) {
          deliveryMapInstance.setView([lat, lng], 15);
          deliveryMarkerInstance.setLatLng([lat, lng]);
        }

        await handlePinMoved(lat, lng, data[0].display_name);
        if (!confirmedDelivery) {
          showToast("Titik lokasi ditemukan! Silakan periksa dan klik Confirm Location.");
        }
        return;
      }
    }
    showToast("Alamat tidak ditemukan. Silakan geser pin manual pada peta.");
  } catch (e) {
    console.warn("Geocoding failed:", e);
    showToast("Pencarian alamat gagal. Silakan geser pin pada peta.");
  }
}

// Confirm Delivery Location
async function confirmDeliveryLocation(isAutoUpdate = false) {
  if (!isAutoUpdate) showToast("Menghitung jarak & rute jalan...");
  const lat = currentPinLocation.lat;
  const lng = currentPinLocation.lng;
  let address = currentPinLocation.address;
  if (!address || address.startsWith("Koordinat")) {
    address = await reverseGeocode(lat, lng);
    currentPinLocation.address = address;
  }

  const road = await calculateRoadDistance(OPERATIONAL_ORIGIN, { lat, lng });
  const isWithinSemarang = isLocationWithinSemarang(lat, lng, address);
  const feeEval = evaluateDeliveryFee(road.distanceKm, isWithinSemarang);

  confirmedDelivery = {
    lat: lat,
    lng: lng,
    address: address,
    distanceKm: road.distanceKm,
    durationMin: road.durationMin,
    shippingFee: feeEval.fee,
    isWithinSemarang: isWithinSemarang,
    isAvailable: feeEval.available,
    reason: feeEval.reason
  };

  // Update Confirmed Card UI
  const addrEl = $("#confirmedAddressText");
  const distEl = $("#deliveryDistanceBadge");
  const feeEl = $("#calculatedShippingFee");
  const warnEl = $("#deliveryWarning");
  const badgeEl = $("#serviceAreaBadge");

  if (addrEl) addrEl.textContent = address;
  if (distEl) distEl.textContent = `Jarak: ${road.distanceKm} km (~${formatDuration(road.durationMin)})`;
  if (feeEl) feeEl.textContent = feeEval.available ? money(feeEval.fee) : "Tidak Tersedia";

  if (badgeEl) {
    if (isWithinSemarang && feeEval.available) {
      badgeEl.className = "badge green-badge";
      badgeEl.textContent = "✓ Dalam Area Semarang";
    } else {
      badgeEl.className = "badge warn-badge";
      badgeEl.textContent = "✕ Di Luar Area Layanan";
    }
  }

  if (warnEl) {
    if (!feeEval.available) {
      warnEl.style.display = "block";
      warnEl.textContent = feeEval.reason;
    } else {
      warnEl.style.display = "none";
    }
  }

  renderCheckoutSummary();

  if (feeEval.available) {
    showToast(`Lokasi diperbarui: ${road.distanceKm} km · Ongkir ${money(feeEval.fee)}`);
  } else {
    showToast(feeEval.reason);
  }
}

/* ----------------------------------------------------
   SELF PICKUP DISTANCE & TRAVEL TIME CHECKER
---------------------------------------------------- */

async function calculatePickupDistance(originCoords, originLabel = "Lokasi Anda") {
  showToast("Menghitung jarak & waktu tempuh ke lokasi pickup...");
  const road = await calculateRoadDistance(originCoords, SELF_PICKUP_LOCATION);

  checkedPickupTravel = {
    distanceKm: road.distanceKm,
    durationMin: road.durationMin,
    originAddress: originLabel,
    originCoords: originCoords
  };

  const resBox = $("#pickupDistanceResult");
  const distVal = $("#pickupDistanceVal");
  const timeVal = $("#pickupTravelTimeVal");
  const routeLink = $("#pickupRouteLink");

  if (distVal) distVal.textContent = `${road.distanceKm} km`;
  if (timeVal) timeVal.textContent = `~${formatDuration(road.durationMin)} berkendara`;
  if (routeLink) {
    routeLink.href = `https://www.google.com/maps/dir/?api=1&origin=${originCoords.lat},${originCoords.lng}&destination=${SELF_PICKUP_LOCATION.lat},${SELF_PICKUP_LOCATION.lng}&travelmode=driving`;
  }
  if (resBox) resBox.style.display = "block";

  renderCheckoutSummary();
  showToast("Jarak & estimasi waktu tempuh berhasil dihitung!");
}

function handleCheckPickupDistance() {
  if (!navigator.geolocation) {
    $("#manualPickupOriginBox").style.display = "block";
    showToast("Silakan masukkan alamat awal Anda.");
    return;
  }

  showToast("Mendeteksi lokasi saat ini...");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      calculatePickupDistance(coords, "Lokasi GPS Pelanggan");
    },
    (err) => {
      console.warn("Geolocation permission denied:", err);
      const manualBox = $("#manualPickupOriginBox");
      if (manualBox) manualBox.style.display = "block";
      showToast("Izin lokasi tidak diberikan. Masukkan alamat awal secara manual di bawah.");
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

async function handleManualPickupDistance() {
  const input = $("#pickupOriginInput");
  if (!input) return;
  const query = input.value.trim();
  if (!query) {
    showToast("Masukkan alamat asal Anda di Semarang.");
    return;
  }
  showToast("Mencari titik alamat awal...");
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query + " Semarang")}&limit=1`;
    const resp = await fetch(url);
    if (resp.ok) {
      const data = await resp.json();
      if (data && data.length > 0) {
        const coords = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
        await calculatePickupDistance(coords, query);
        return;
      }
    }
    showToast("Alamat awal tidak ditemukan. Coba tambahkan kata Semarang atau nama kecamatan.");
  } catch (e) {
    showToast("Gagal menghitung jarak. Silakan coba lagi.");
  }
}

/* ----------------------------------------------------
   CHECKOUT & ORDER SUMMARY SYNCHRONIZATION
---------------------------------------------------- */

function setMethod(method) {
  selectedOrderMethod = method;
  const deliveryCard = $("#methodCardDelivery");
  const pickupCard = $("#methodCardPickup");
  const deliverySection = $("#deliverySection");
  const pickupSection = $("#pickupSection");
  const dateInput = $("#pickupDate");
  const timeInput = $("#pickupTime");

  if (method === "Delivery") {
    if (deliveryCard) deliveryCard.classList.add("active");
    if (pickupCard) pickupCard.classList.remove("active");
    if (deliverySection) deliverySection.style.display = "block";
    if (pickupSection) pickupSection.style.display = "none";
    if (dateInput) dateInput.required = false;
    if (timeInput) timeInput.required = false;
    initDeliveryMap();
  } else {
    if (deliveryCard) deliveryCard.classList.remove("active");
    if (pickupCard) pickupCard.classList.add("active");
    if (deliverySection) deliverySection.style.display = "none";
    if (pickupSection) pickupSection.style.display = "block";

    // Set default pickup date & time and enable required validation only in Pickup mode
    const today = new Date().toISOString().split("T")[0];
    if (dateInput) {
      dateInput.required = true;
      dateInput.min = today;
      if (!dateInput.value) dateInput.value = today;
    }
    if (timeInput) {
      timeInput.required = true;
      if (!timeInput.value) {
        const nextHour = new Date(Date.now() + 3600000);
        const hh = String(nextHour.getHours()).padStart(2, "0");
        timeInput.value = `${hh}:00`;
      }
    }
  }

  renderCheckoutSummary();
}

function renderCheckoutSummary() {
  const summaryEl = $("#checkoutSummary");
  if (!summaryEl) return;

  const subtotal = totalCart();
  let shippingFee = 0;

  if (selectedOrderMethod === "Delivery") {
    if (confirmedDelivery && confirmedDelivery.isAvailable) {
      shippingFee = confirmedDelivery.shippingFee;
    } else {
      shippingFee = 0;
    }
  } else {
    shippingFee = 0; // Self pickup is always Rp0
  }

  const finalTotal = subtotal + shippingFee;

  // Mini Items List
  summaryEl.innerHTML = `
    <div class="mini-order-list">
      ${cart.map(item => {
        const product = PRODUCTS.find(p => p.id === item.id);
        const options = [item.options.sugar, item.options.ice].filter(Boolean).join(" · ");
        return `
          <div class="mini-order-item">
            <div>
              <b>${product?.name || "Matcha"}</b> <small>x${item.qty} ${options ? `(${options})` : ""}</small>
            </div>
            <b>${money((product?.price || 0) * item.qty)}</b>
          </div>
        `;
      }).join("")}
    </div>
  `;

  // Line items
  if ($("#summarySubtotal")) $("#summarySubtotal").textContent = money(subtotal);
  if ($("#summaryMethodText")) $("#summaryMethodText").textContent = selectedOrderMethod === "Delivery" ? "Delivery (Diantar)" : "Self Pickup (Ambil Sendiri)";

  const locLabel = $("#summaryLocationLabel");
  const locVal = $("#summaryLocationVal");
  if (locLabel && locVal) {
    if (selectedOrderMethod === "Delivery") {
      locLabel.textContent = "Alamat Pengantaran:";
      locVal.textContent = confirmedDelivery ? confirmedDelivery.address : "(Tentukan & konfirmasi titik di peta)";
    } else {
      locLabel.textContent = "Lokasi Pickup:";
      locVal.textContent = "Kos Ning House, Galangsewu, Tembalang, Semarang.";
    }
  }

  const distRow = $("#summaryDistanceRow");
  const distVal = $("#summaryDistanceVal");
  if (distRow && distVal) {
    if (selectedOrderMethod === "Delivery") {
      distRow.style.display = "flex";
      distVal.textContent = confirmedDelivery ? `${confirmedDelivery.distanceKm} km` : "-";
    } else {
      distRow.style.display = "none";
    }
  }

  const pickupTravelRow = $("#summaryPickupTravelRow");
  const pickupTravelVal = $("#summaryPickupTravelVal");
  if (pickupTravelRow && pickupTravelVal) {
    if (selectedOrderMethod === "Pickup" && checkedPickupTravel) {
      pickupTravelRow.style.display = "flex";
      pickupTravelVal.textContent = `${checkedPickupTravel.distanceKm} km (~${formatDuration(checkedPickupTravel.durationMin)})`;
    } else {
      pickupTravelRow.style.display = "none";
    }
  }

  const shipFeeEl = $("#summaryShippingFee");
  if (shipFeeEl) {
    if (selectedOrderMethod === "Pickup") {
      shipFeeEl.textContent = "Rp0 (Self Pickup)";
    } else {
      shipFeeEl.textContent = confirmedDelivery && confirmedDelivery.isAvailable ? money(shippingFee) : (confirmedDelivery ? "Tidak Tersedia" : "Dihitung dari Peta");
    }
  }

  if ($("#checkoutTotal")) $("#checkoutTotal").textContent = money(finalTotal);

  // Sync Payment Modal
  if ($("#paymentMethodBadge")) $("#paymentMethodBadge").textContent = selectedOrderMethod === "Delivery" ? "Delivery (Semarang)" : "Self Pickup (Tembalang)";
  if ($("#paymentSubtotalVal")) $("#paymentSubtotalVal").textContent = money(subtotal);
  if ($("#paymentShippingVal")) $("#paymentShippingVal").textContent = money(shippingFee);
  if ($("#paymentTotal")) $("#paymentTotal").textContent = money(finalTotal);

  // Generate QRIS Dinamis sesuai nominal finalTotal
  const qrisBox = $("#dynamicQrisBox");
  const STATIC_QRIS = "00020101021126610014COM.GO-JEK.WWW01189360091432534453620210G2534453620303UMI51440014ID.CO.QRIS.WWW0215ID10254415495460303UMI5204899953033605802ID5924Digital Business Society6008SEMARANG61055027562140703A011103621630416D1";
  if (qrisBox && finalTotal > 0 && typeof QRCode !== "undefined" && STATIC_QRIS.startsWith("000201")) {
    qrisBox.innerHTML = "";
    const dynamicQrisText = generateDynamicQRIS(STATIC_QRIS, finalTotal);
    new QRCode(qrisBox, { text: dynamicQrisText, width: 220, height: 220 });
    if ($("#qrisPlaceholder")) $("#qrisPlaceholder").style.display = "none";
  }
}

/* ----------------------------------------------------
   CHECKOUT SUBMISSION & WHATSAPP GENERATION
---------------------------------------------------- */

$("#goCheckout").addEventListener("click", () => {
  if (!cart.length) {
    closeModal("cartOverlay");
    navigate("shop");
    window.location.hash = "#shop";
    $("#app .page").scrollIntoView({ behavior: "smooth" });
    return;
  }

  closeModal("cartOverlay");

  track("begin_checkout", { currency: "IDR", value: totalCart(), items: gaCartItems() });

  // Option B: Check if customer details exist. If not, open My Account first as step in checkout
  if (!customer || !customer.name || !customer.phone) {
    openAccountModal(true);
    return;
  }

  $("#buyerName").value = customer.name;
  $("#buyerPhone").value = customer.phone;

  setMethod(selectedOrderMethod || "Delivery");
  openModal("checkoutOverlay");
});

// Method radio events
document.querySelectorAll("input[name='orderMethod']").forEach(radio => {
  radio.addEventListener("change", (e) => {
    setMethod(e.target.value);
  });
});

// Map control buttons
if ($("#mapSearchBtn")) $("#mapSearchBtn").addEventListener("click", searchAddressInSemarang);
if ($("#mapSearchInput")) {
  $("#mapSearchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      searchAddressInSemarang();
    }
  });
}
if ($("#useCurrentLocationBtn")) $("#useCurrentLocationBtn").addEventListener("click", useCurrentLocationForDelivery);
if ($("#confirmLocationBtn")) $("#confirmLocationBtn").addEventListener("click", confirmDeliveryLocation);

// Pickup distance buttons
if ($("#checkPickupDistanceBtn")) $("#checkPickupDistanceBtn").addEventListener("click", handleCheckPickupDistance);
if ($("#showManualPickupBtn")) {
  $("#showManualPickupBtn").addEventListener("click", () => {
    const manualBox = $("#manualPickupOriginBox");
    if (manualBox) {
      manualBox.style.display = manualBox.style.display === "none" ? "block" : "none";
      if (manualBox.style.display === "block" && $("#pickupOriginInput")) {
        $("#pickupOriginInput").focus();
      }
    }
  });
}
if ($("#calcManualPickupDistanceBtn")) $("#calcManualPickupDistanceBtn").addEventListener("click", handleManualPickupDistance);

// Checkout Form Submit
$("#checkoutForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (!cart.length) {
    showToast("Keranjang belanja kosong.");
    return;
  }

  const subtotal = totalCart();
  let shippingFee = 0;
  const buyerName = $("#buyerName").value.trim();
  const buyerPhone = $("#buyerPhone").value.trim();
  const orderNotes = $("#orderNotes") ? $("#orderNotes").value.trim() : "";

  if (selectedOrderMethod === "Delivery") {
    if (!confirmedDelivery) {
      showToast("Silakan tentukan dan konfirmasi titik pengantaran pada peta terlebih dahulu!");
      $("#deliveryMap").scrollIntoView({ behavior: "smooth" });
      return;
    }
    if (!confirmedDelivery.isAvailable) {
      showToast(confirmedDelivery.reason || "Lokasi di luar area layanan pengiriman Kota Semarang.");
      return;
    }
    shippingFee = confirmedDelivery.shippingFee;
  } else {
    const pDate = $("#pickupDate") ? $("#pickupDate").value : "";
    const pTime = $("#pickupTime") ? $("#pickupTime").value : "";
    if (!pDate || !pTime) {
      showToast("Silakan tentukan tanggal dan jam perkiraan pengambilan!");
      return;
    }
    shippingFee = 0;
  }

  const extraAddress = $("#shippingAddress") ? $("#shippingAddress").value.trim() : "";

  const orderPayload = {
    name: buyerName,
    phone: buyerPhone,
    method: selectedOrderMethod,
    subtotal: subtotal,
    shippingFee: shippingFee,
    total: subtotal + shippingFee,
    notes: orderNotes,
    items: cart.map(item => ({ ...item }))
  };

  if (selectedOrderMethod === "Delivery") {
    orderPayload.deliveryAddress = extraAddress ? `${confirmedDelivery.address} (${extraAddress})` : confirmedDelivery.address;
    orderPayload.deliveryLat = confirmedDelivery.lat;
    orderPayload.deliveryLng = confirmedDelivery.lng;
    orderPayload.deliveryDistance = confirmedDelivery.distanceKm;
    orderPayload.deliveryDuration = confirmedDelivery.durationMin;
    orderPayload.mapsUrl = `https://www.google.com/maps?q=${confirmedDelivery.lat},${confirmedDelivery.lng}`;
  } else {
    orderPayload.pickupLocation = SELF_PICKUP_LOCATION.name;
    orderPayload.pickupMapsUrl = SELF_PICKUP_LOCATION.mapsUrl;
    orderPayload.pickupDate = $("#pickupDate").value;
    orderPayload.pickupTime = $("#pickupTime").value;
    if (checkedPickupTravel) {
      orderPayload.pickupTravelDistance = checkedPickupTravel.distanceKm;
      orderPayload.pickupTravelDuration = checkedPickupTravel.durationMin;
    }
  }

  // Persist order via authoritative backend API (with stock & price validation)
  const submitBtn = $("#submitCheckoutBtn");
  if (submitBtn) submitBtn.disabled = true;

  let persistedId = null;
  try {
    const apiResp = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderPayload)
    });
    const ct = apiResp.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const apiData = await apiResp.json();
      if (!apiResp.ok) {
        if (submitBtn) submitBtn.disabled = false;
        showToast(apiData.error || "Gagal memproses pesanan. Silakan periksa stok & detail Anda.");
        return;
      }
      if (apiData.order) {
        persistedId = apiData.order.id;
        orderPayload.subtotal = apiData.order.subtotal;
        orderPayload.shippingFee = apiData.order.shipping_fee;
        orderPayload.total = apiData.order.total;
      }
    }
  } catch (err) {
    // Offline/static fallback if /api/orders is not reachable
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }

  currentOrder = {
    ...orderPayload,
    id: persistedId || ("MM-" + Math.floor(100000 + Math.random() * 900000)),
    date: new Date().toISOString(),
    status: "Pending Payment"
  };

  // Sync and save customer profile
  customer = { name: buyerName, phone: buyerPhone };
  localStorage.setItem("mmCustomer", JSON.stringify(customer));

  // Keep local history copy on customer device
  let allOrders = JSON.parse(localStorage.getItem("mmOrders") || "[]");
  allOrders.unshift(currentOrder);
  localStorage.setItem("mmOrders", JSON.stringify(allOrders));
  localStorage.setItem("mmLastOrder", JSON.stringify(currentOrder));
  localStorage.setItem("mmLastOrderId", currentOrder.id);

  const idBadge = $("#orderIdBadge");
  if (idBadge) idBadge.textContent = "ID Pesanan: #" + currentOrder.id;

  renderCheckoutSummary();

  // Paksa buat QRIS Dinamis sesuai total pesanan saat ini
  const qrisBox = $("#dynamicQrisBox");
  const STATIC_QRIS = "00020101021126610014COM.GO-JEK.WWW01189360091432534453620210G2534453620303UMI51440014ID.CO.QRIS.WWW0215ID10254415495460303UMI5204899953033605802ID5924Digital Business Society6008SEMARANG61055027562140703A011103621630416D1";
  if (qrisBox && currentOrder.total > 0 && typeof QRCode !== "undefined") {
    qrisBox.innerHTML = "";
    const dynamicQrisText = generateDynamicQRIS(STATIC_QRIS, currentOrder.total);
    new QRCode(qrisBox, { text: dynamicQrisText, width: 220, height: 220 });
    if ($("#qrisImage")) $("#qrisImage").style.display = "none";
    if ($("#qrisPlaceholder")) $("#qrisPlaceholder").style.display = "none";
  }

  track("add_payment_info", {
    currency: "IDR",
    value: currentOrder.total,
    payment_type: "QRIS",
    items: gaCartItems()
  });

  closeModal("checkoutOverlay");
  openModal("paymentOverlay");

  // Keranjang dikosongkan SETELAH ringkasan pembayaran tampil (perbaikan total Rp0)
  if (persistedId) {
    cart = [];
    saveCart();
  }
});

/* ----------------------------------------------------
   WHATSAPP ORDER CONFIRMATION
---------------------------------------------------- */

$("#confirmPayment").addEventListener("click", () => {
  if (!currentOrder) return;

  const items = currentOrder.items.map(item => {
    const product = PRODUCTS.find(p => p.id === item.id);
    const options = [item.options.sugar, item.options.ice].filter(Boolean).join(", ");
    return `• ${product.name} x${item.qty}${options ? " (" + options + ")" : ""} = ${money(product.price * item.qty)}`;
  }).join("\n");

  const notesLine = currentOrder.notes ? `\n📝 Catatan: ${currentOrder.notes}` : "";
  let message = "";

  if (currentOrder.method === "Delivery") {
    // Template 7.A for Delivery
    message = `Halo Miss Matcha! ♡
Saya ingin melakukan pemesanan (Delivery) melalui website:

🧾 Order ID: #${currentOrder.id}
👤 Nama: ${currentOrder.name}
📱 WhatsApp: ${currentOrder.phone}

🍵 DETAIL PESANAN:
${items}${notesLine}

💵 Subtotal Produk: ${money(currentOrder.subtotal)}
🛵 Metode Pengiriman: Delivery
📍 Alamat Pengiriman: ${currentOrder.deliveryAddress}
🗺️ Link Google Maps: ${currentOrder.mapsUrl}
📏 Estimasi Jarak: ${currentOrder.deliveryDistance} km
📦 Ongkos Kirim: ${money(currentOrder.shippingFee)}
💰 TOTAL PEMBAYARAN: ${money(currentOrder.total)}
💳 Status Pembayaran: Pending Payment (Menunggu Verifikasi Transfer QRIS)

To confirm your order, please share your current location through WhatsApp. This will help us verify your delivery point and ensure your order arrives at the correct address. Thank you!

Bukti transfer QRIS akan saya kirimkan di chat ini. Terima kasih! ♡`.trim();

  } else {
    // Template 7.B for Self Pickup
    const travelInfo = currentOrder.pickupTravelDistance
      ? `📏 Estimasi Jarak Tempuh: ${currentOrder.pickupTravelDistance} km\n⏱️ Estimasi Waktu Tempuh: ~${formatDuration(currentOrder.pickupTravelDuration)}\n`
      : "";

    message = `Halo Miss Matcha! ♡
Saya ingin melakukan pemesanan (Self Pickup) melalui website:

🧾 Order ID: #${currentOrder.id}
👤 Nama: ${currentOrder.name}
📱 WhatsApp: ${currentOrder.phone}

🍵 DETAIL PESANAN:
${items}${notesLine}

💵 Subtotal Produk: ${money(currentOrder.subtotal)}
🏪 Metode Pengiriman: Self Pickup
🏠 Lokasi Pickup: ${currentOrder.pickupLocation}
🗺️ Google Maps Location: ${currentOrder.pickupMapsUrl}
${travelInfo}📅 Jadwal Pickup: ${currentOrder.pickupDate} jam ${currentOrder.pickupTime} WIB
📦 Ongkos Kirim: Rp0
💰 TOTAL PEMBAYARAN: ${money(currentOrder.total)}
💳 Status Pembayaran: Pending Payment (Menunggu Verifikasi Transfer QRIS)

Thank you for ordering from Miss Matcha! Your selected pickup location is Kos Ning House, Galangsewu, Tembalang, Semarang. Please confirm your preferred pickup schedule through this WhatsApp conversation. We look forward to seeing you!

Bukti transfer QRIS akan saya kirimkan di chat ini. Terima kasih! ♡`.trim();
  }

  // "purchase" = pesanan dikonfirmasi via WhatsApp (pembayaran tetap diverifikasi admin)
  track("purchase", {
    transaction_id: currentOrder.id,
    currency: "IDR",
    value: currentOrder.subtotal ?? currentOrder.total,
    shipping: currentOrder.shippingFee ?? 0,
    payment_type: "QRIS",
    items: (currentOrder.items || []).map(item => {
      const product = PRODUCTS.find(p => p.id === item.id);
      return product ? gaItem(product, item.qty, item.options || {}) : null;
    }).filter(Boolean)
  });
  track("whatsapp_click", { link_location: "konfirmasi_pesanan" });

  const url = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank");

  cart = [];
  saveCart();
  currentOrder = null;
  closeModal("paymentOverlay");
  showToast("Pesanan dibuat! Membuka WhatsApp untuk konfirmasi... ♡");
});

/* ----------------------------------------------------
   DEDICATED ADMIN PORTAL REDIRECT (SERVER-AUTHENTICATED)
---------------------------------------------------- */

$("#trackOrderButton").addEventListener("click", () => openOrderTracker());
$("#checkPaymentStatusButton").addEventListener("click", () => {
  openOrderTracker(currentOrder && currentOrder.id);
});

function openAdminPortal() {
  window.location.href = "admin.html";
}

if ($("#adminButton")) $("#adminButton").addEventListener("click", openAdminPortal);
if ($("#footerAdminLink")) $("#footerAdminLink").addEventListener("click", (e) => {
  e.preventDefault();
  openAdminPortal();
});

/* ----------------------------------------------------
   CLOSE BUTTONS & ROUTING
---------------------------------------------------- */

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => closeModal(button.dataset.close));
});

document.querySelectorAll(".overlay").forEach(overlay => {
  overlay.addEventListener("click", event => {
    if (event.target === overlay) closeModal(overlay.id);
  });
});

/* START */

$("#year").textContent = new Date().getFullYear();
renderCart();
fetchPublicConfig();
syncStorefront();

if (location.hash === "#admin") {
  openAdminPortal();
} else {
  navigate(location.hash.slice(1) || "home");
}
// Hitung Checksum CRC16 wajib standar QRIS Bank Indonesia
function calculateCRC16(str) {
  let crc = 0xFFFF;
  for (let c = 0; c < str.length; c++) {
    crc ^= str.charCodeAt(c) << 8;
    for (let i = 0; i < 8; i++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc = crc << 1;
      }
    }
  }
  return (crc & 0xFFFF).toString(16).toUpperCase().padStart(4, "0");
}

// Ubah String QRIS Statis menjadi QRIS Dinamis dengan Nominal Otomatis
function generateDynamicQRIS(staticQrisString, nominal) {
  let qris = staticQrisString.slice(0, -4);
  qris = qris.replace("010211", "010212");

  const amountStr = String(Math.round(nominal));
  const amountLength = String(amountStr.length).padStart(2, "0");
  const amountTag = `54${amountLength}${amountStr}`;

  const parts = qris.split("5802ID");
  if (parts.length === 2) {
    qris = `${parts[0]}${amountTag}5802ID${parts[1]}`;
  }

  const newCRC = calculateCRC16(qris);
  return qris + newCRC;
}

/* ----------------------------------------------------
   GA4 — KLIK WHATSAPP & TOMBOL HERO
---------------------------------------------------- */
document.addEventListener("click", event => {
  const cta = event.target.closest('[data-cta="hero"]');
  if (cta) track("cta_click", { cta_variant: CTA_VARIANT });

  const wa = event.target.closest('a[href*="wa.me"], a[href*="whatsapp.com"]');
  if (wa) {
    const area = wa.closest("[id]");
    track("whatsapp_click", { link_location: wa.id || (area ? area.id : "lainnya") });
  }
});