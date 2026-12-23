import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Store,
  Search,
  LayoutDashboard,
  LogOut,
  LogIn,
  ChevronDown,
  Sun,
  Moon,
} from 'lucide-react';
import { api } from './api.js';
import AuthModal from './components/AuthModal.jsx';
import CheckoutModal from './components/CheckoutModal.jsx';
import OrderLookup from './components/OrderLookup.jsx';
import ChatWidget from './components/ChatWidget.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';

const FAQS = [
  {
    q: '付款后多久发货？',
    a: '营业时间（09:00 - 23:30）内一般 5~15 分钟人工处理；急单可直接点右下角客服发订单号。',
  },
  {
    q: '直充类商品需要在备注里填密码吗？',
    a: '不需要。切勿在订单备注中填密码，付款后店主会通过在线客服或微信发具体操作说明或卡密。',
  },
  {
    q: '质保怎么售后？',
    a: '商品详情标注了质保期限（如 30 天质保）。质保期内非违规原因异常，凭订单号联系客服补发或处理。',
  },
  {
    q: '在哪里查看发货内容和卡密？',
    a: '点击顶部「订单查询」，用下单时的邮箱登录后即可实时查看处理进度和发货回执。',
  },
];

const FALLBACK_SETTINGS = {
  storeName: '智慧小站',
  announcement: '',
  serviceHours: '营业时间 09:00 - 23:30',
  wechatId: '请在后台填写微信号',
  wechatQrUrl: '',
  alipayQrUrl: '',
  supportQrUrl: '',
  paymentNote: '扫码付款时请备注订单号，付完点下方「我已完成付款」通知店主发货。',
};

function getInitialTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = localStorage.getItem('zhihui_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export default function App() {
  const initialAdminRoute = typeof window !== 'undefined' && window.location.pathname === '/admin';
  const [activeView, setActiveView] = useState(initialAdminRoute ? 'admin' : 'store');
  const [theme, setTheme] = useState(getInitialTheme);
  const [user, setUser] = useState(null);
  const [authModal, setAuthModal] = useState(null);

  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [storeSettings, setStoreSettings] = useState(FALLBACK_SETTINGS);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [catalogSearch, setCatalogSearch] = useState('');

  // Buyer state
  const [myOrders, setMyOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [customerThread, setCustomerThread] = useState(null);
  const [customerMessages, setCustomerMessages] = useState([]);

  // Admin state
  const [adminProducts, setAdminProducts] = useState([]);
  const [allOrders, setAllOrders] = useState([]);
  const [allThreads, setAllThreads] = useState([]);
  const [storageInfo, setStorageInfo] = useState(null);

  // Modals & chat
  const [checkoutProduct, setCheckoutProduct] = useState(null);
  const [payExistingOrder, setPayExistingOrder] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPrefill, setChatPrefill] = useState('');

  const isAdmin = user?.role === 'admin';

  const loadStorefront = useCallback(async () => {
    try {
      const data = await api.getStorefront();
      setProducts(data.products || []);
      if (data.settings) setStoreSettings({ ...FALLBACK_SETTINGS, ...data.settings });
    } catch {
      // ignore transient error
    } finally {
      setProductsLoading(false);
    }
  }, []);

  const loadBuyerData = useCallback(async () => {
    try {
      const [ordRes, chatRes] = await Promise.all([api.getMyOrders(), api.getMyChat()]);
      setMyOrders(ordRes.orders || []);
      setCustomerThread(chatRes.thread || null);
      setCustomerMessages(chatRes.messages || []);
    } catch {
      // ignore
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    try {
      const data = await api.getAdminOverview();
      setAllOrders(data.orders || []);
      setAllThreads(data.threads || []);
      setAdminProducts(data.products || []);
      if (data.settings) setStoreSettings({ ...FALLBACK_SETTINGS, ...data.settings });
      setStorageInfo({ storageMode: data.storageMode, onRender: data.onRender });
      setProducts((data.products || []).filter((p) => p.active !== false));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadStorefront();
    api
      .getMe()
      .then((res) => {
        setUser(res.user || null);
        if (initialAdminRoute && res.user?.role !== 'admin') {
          setAuthModal({
            adminMode: true,
            onSuccess: (u) => {
              setUser(u);
              if (u?.role === 'admin') {
                setActiveView('admin');
              }
            },
          });
        }
      })
      .catch(() => {});
  }, [loadStorefront, initialAdminRoute]);

  useEffect(() => {
    if (!user) {
      setMyOrders([]);
      setCustomerThread(null);
      setCustomerMessages([]);
      setAllOrders([]);
      setAllThreads([]);
      return undefined;
    }
    setOrdersLoading(true);
    loadBuyerData();
    if (user.role === 'admin') {
      loadAdminData();
    }

    const timer = setInterval(() => {
      if (user.role === 'admin' && activeView === 'admin') {
        loadAdminData();
      } else if (activeView === 'orders' || chatOpen) {
        loadBuyerData();
      }
    }, 4000);

    return () => clearInterval(timer);
  }, [user, activeView, chatOpen, loadBuyerData, loadAdminData]);

  const openAuthModal = (opts = {}) => {
    setAuthModal({
      defaultTab: opts.defaultTab || 'login',
      adminMode: Boolean(opts.adminMode),
      onSuccess: opts.onSuccess || null,
    });
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setUser(null);
    if (activeView === 'admin') {
      setActiveView('store');
      window.history.replaceState({}, '', '/');
    }
  };

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return Array.from(set);
  }, [products]);

  const visibleProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.warranty || '').toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, catalogSearch]);

  const groupedByCategory = useMemo(() => {
    const map = new Map();
    for (const item of visibleProducts) {
      const cat = item.category || '其他';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push(item);
    }
    return Array.from(map.entries());
  }, [visibleProducts]);

  const adminPendingCount = useMemo(() => {
    const reviewing = allOrders.filter((o) => o.status === 'paid_reviewing').length;
    const unread = allThreads.filter((t) => t.unreadByAdmin).length;
    return reviewing + unread;
  }, [allOrders, allThreads]);

  const openChatWithText = (msg) => {
    setChatPrefill(msg);
    setChatOpen(true);
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('zhihui_theme', next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const navigateView = (view) => {
    setActiveView(view);
    if (view === 'admin') {
      window.history.replaceState({}, '', '/admin');
    } else if (window.location.pathname === '/admin') {
      window.history.replaceState({}, '', '/');
    }
  };

  return (
    <div className="page-shell">
      {/* Header */}
      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigateView('store')}
          >
            <span className="brand-mark">
              <Store size={18} />
            </span>
            <h1 className="brand-title">{storeSettings.storeName}</h1>
          </button>

          <nav className="nav-tabs" aria-label="主导航">
            <button
              type="button"
              id="nav-store-btn"
              className={`nav-tab ${activeView === 'store' ? 'active' : ''}`}
              onClick={() => navigateView('store')}
            >
              全部商品
            </button>
            <button
              type="button"
              id="nav-orders-btn"
              className={`nav-tab ${activeView === 'orders' ? 'active' : ''}`}
              onClick={() => navigateView('orders')}
            >
              订单查询
              {myOrders.length > 0 && <span className="count-pill">{myOrders.length}</span>}
            </button>
            {isAdmin && (
              <button
                type="button"
                id="nav-admin-btn"
                className={`nav-tab ${activeView === 'admin' ? 'active' : ''}`}
                onClick={() => navigateView('admin')}
              >
                <LayoutDashboard size={14} /> 店主后台
                {adminPendingCount > 0 && (
                  <span className="count-pill alert">{adminPendingCount}</span>
                )}
              </button>
            )}
          </nav>

          <div className="header-actions">
            {user ? (
              <>
                <div className="user-chip">
                  <span className="user-avatar">
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </span>
                  <span className="user-name-text">{user.displayName || user.email}</span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={handleLogout}
                  title="退出登录"
                  aria-label="退出登录"
                >
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <button
                type="button"
                id="header-signin-btn"
                className="btn btn-secondary btn-sm"
                onClick={() => openAuthModal({ defaultTab: 'login' })}
              >
                <LogIn size={15} /> 登录 / 注册
              </button>
            )}

            <button
              type="button"
              id="theme-toggle-btn"
              className="icon-btn theme-toggle-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? '切换到日间模式' : '切换到夜间模式'}
              aria-label={theme === 'dark' ? '切换到日间模式' : '切换到夜间模式'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {/* STOREFRONT VIEW */}
        {activeView === 'store' && (
          <>
            {/* Shop Toolbar: Category Zones + Search */}
            <div className="shop-toolbar">
              <div className="category-pills" role="tablist" aria-label="商品分区">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === 'ALL'}
                  className={`category-pill ${selectedCategory === 'ALL' ? 'active' : ''}`}
                  onClick={() => setSelectedCategory('ALL')}
                >
                  全部专区
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === cat}
                    className={`category-pill ${selectedCategory === cat ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat} 专区
                  </button>
                ))}
              </div>

              <div className="search-wrap">
                <Search size={15} className="search-icon" />
                <input
                  id="catalog-search-input"
                  className="input search-input"
                  type="text"
                  placeholder="搜索商品..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                />
              </div>
            </div>

            {/* Compact Purchase Flow */}
            <div className="flow-strip">
              <span className="flow-label">下单流程</span>
              <div className="flow-steps">
                <span className="flow-item">1. 选商品下单</span>
                <span className="flow-sep">→</span>
                <span className="flow-item">2. 扫码备注单号</span>
                <span className="flow-sep">→</span>
                <span className="flow-item">3. 店主核对发货</span>
                <span className="flow-sep">→</span>
                <span className="flow-item">4. 订单页查卡密</span>
              </div>
            </div>

            {/* Category Sections */}
            {productsLoading ? (
              <div className="panel-card empty-state">正在加载商品...</div>
            ) : groupedByCategory.length === 0 ? (
              <div className="panel-card empty-state">暂无匹配的商品</div>
            ) : (
              <div className="zone-list">
                {groupedByCategory.map(([catName, items]) => (
                  <section key={catName} className="zone-section">
                    <div className="zone-head">
                      <h2 className="zone-title">{catName} 专区</h2>
                      <span className="zone-count">{items.length} 件商品</span>
                    </div>

                    <div className="product-grid">
                      {items.map((item) => (
                        <article key={item.id} className="product-card">
                          <div>
                            <div className="product-head-row">
                              <h3 className="product-name">{item.name}</h3>
                              {item.badge && <span className="product-badge">{item.badge}</span>}
                            </div>

                            <div className="product-tags">
                              <span className="spec-tag">{item.deliveryMethod}</span>
                              <span className="spec-tag">{item.warranty}</span>
                              <span className="spec-tag">{item.duration}</span>
                            </div>

                            {item.subtitle && (
                              <p className="product-note">{item.subtitle}</p>
                            )}

                            <div className="product-price-block">
                              <span className="price-currency">¥</span>
                              <span className="price-value">{Number(item.price).toFixed(1)}</span>
                              {item.originalPrice > item.price && (
                                <span className="price-strike">
                                  ¥{Number(item.originalPrice).toFixed(0)}
                                </span>
                              )}
                            </div>

                            {Array.isArray(item.features) && item.features.length > 0 && (
                              <ul className="feature-list">
                                {item.features.map((f, idx) => (
                                  <li key={idx}>{f}</li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <button
                            type="button"
                            id={`buy-${item.id}`}
                            className="btn btn-primary btn-block"
                            onClick={() => {
                              setPayExistingOrder(null);
                              setCheckoutProduct(item);
                            }}
                          >
                            立即购买
                          </button>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {/* Compact Collapsible FAQ */}
            <section className="faq-section">
              <h2 className="zone-title" style={{ marginBottom: 14 }}>购买说明</h2>
              <div className="faq-list">
                {FAQS.map((item) => (
                  <details key={item.q} className="faq-row">
                    <summary className="faq-summary">
                      <span>{item.q}</span>
                      <ChevronDown size={16} className="faq-chevron" />
                    </summary>
                    <div className="faq-body">{item.a}</div>
                  </details>
                ))}
              </div>
            </section>
          </>
        )}

        {/* ORDERS VIEW */}
        {activeView === 'orders' && (
          <OrderLookup
            user={user}
            orders={myOrders}
            loading={ordersLoading}
            onSignIn={() => openAuthModal({ defaultTab: 'login' })}
            onRefreshOrders={loadBuyerData}
            onOpenPayModal={(ord) => {
              setCheckoutProduct(null);
              setPayExistingOrder(ord);
            }}
            onOpenChatWithText={openChatWithText}
          />
        )}

        {/* ADMIN VIEW */}
        {activeView === 'admin' && (
          isAdmin ? (
            <AdminDashboard
              products={adminProducts}
              storeSettings={storeSettings}
              allOrders={allOrders}
              allThreads={allThreads}
              storageInfo={storageInfo}
              onRefreshAdmin={loadAdminData}
            />
          ) : (
            <section className="panel-card" style={{ maxWidth: 420, margin: '48px auto', textAlign: 'center', padding: '36px 24px' }}>
              <LayoutDashboard size={32} style={{ color: 'var(--brand)', marginBottom: 14 }} />
              <h2 className="zone-title" style={{ marginBottom: 20 }}>店主管理后台</h2>
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() =>
                  openAuthModal({
                    adminMode: true,
                    onSuccess: (u) => {
                      setUser(u);
                      if (u?.role === 'admin') navigateView('admin');
                    },
                  })
                }
              >
                登录管理后台
              </button>
            </section>
          )
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>{storeSettings.storeName}</span>
          <span>·</span>
          <span>{storeSettings.serviceHours}</span>
          <span>·</span>
          <button
            type="button"
            className="link-btn"
            style={{ color: 'var(--ink-secondary)', fontWeight: 500 }}
            onClick={() => {
              if (isAdmin) {
                navigateView('admin');
              } else {
                openAuthModal({
                  adminMode: true,
                  onSuccess: (u) => {
                    setUser(u);
                    if (u?.role === 'admin') navigateView('admin');
                  },
                });
              }
            }}
          >
            店主后台
          </button>
        </div>
      </footer>

      {/* Checkout / Payment QR Modal */}
      {(checkoutProduct || payExistingOrder) && (
        <CheckoutModal
          product={checkoutProduct}
          existingOrder={payExistingOrder}
          storeSettings={storeSettings}
          user={user}
          onClose={(action) => {
            setCheckoutProduct(null);
            setPayExistingOrder(null);
            if (action === 'go_orders') {
              navigateView('orders');
            }
          }}
          onOrderCreated={() => loadBuyerData()}
          onOrderUpdated={() => loadBuyerData()}
          onOpenChatWithText={openChatWithText}
          onRequireAuth={openAuthModal}
        />
      )}

      {/* Auth Modal */}
      {authModal && (
        <AuthModal
          defaultTab={authModal.defaultTab}
          adminMode={authModal.adminMode}
          onClose={() => setAuthModal(null)}
          onSuccess={(authedUser) => {
            setUser(authedUser);
            const cb = authModal.onSuccess;
            setAuthModal(null);
            if (cb) cb(authedUser);
          }}
        />
      )}

      {/* Floating Customer Support Bubble */}
      {activeView !== 'admin' && (
        <ChatWidget
          isOpen={chatOpen}
          setIsOpen={setChatOpen}
          prefillText={chatPrefill}
          onClearPrefill={() => setChatPrefill('')}
          user={user}
          thread={customerThread}
          messages={customerMessages}
          storeSettings={storeSettings}
          onRefreshChat={loadBuyerData}
          onRequireAuth={openAuthModal}
        />
      )}
    </div>
  );
}
