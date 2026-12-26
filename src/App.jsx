import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  LayoutDashboard,
  LogOut,
  LogIn,
  ChevronDown,
  Sun,
  Moon,
  Ticket,
  ArrowRight,
} from 'lucide-react';
import { api } from './api.js';
import { BrandSeal, ZoneEmblem } from './components/BrandMark.jsx';
import AuthModal from './components/AuthModal.jsx';
import CheckoutModal from './components/CheckoutModal.jsx';
import OrderLookup from './components/OrderLookup.jsx';
import RedeemPortal from './components/RedeemPortal.jsx';
import ChatWidget from './components/ChatWidget.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';

const FAQS = [
  {
    q: '付款后多久发货？',
    a: '营业时间（09:00 - 23:30）内一般 5~15 分钟人工处理；急单可直接点右下角客服发订单号。',
  },
  {
    q: '直充类商品需要在备注里填密码吗？',
    a: '不需要。切勿在订单备注中填密码，付款后店主会通过在线客服或兑换页完成核销。',
  },
  {
    q: '卡密在哪里兑换？',
    a: '点击顶部「卡密兑换」进入兑换中心，输入卡密即可提交充值账号并实时查看进度，无需注册登录。',
  },
  {
    q: '质保期内异常怎么处理？',
    a: '质保期内非违规原因导致的订阅异常，凭订单号或兑换卡密联系客服即可按约补发或售后处理。',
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
  redeemNotice: '提交兑换后一般 5~15 分钟完成核销，可随时用同一卡密查询处理进度与质保到期日。',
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

function getInitialRoute() {
  if (typeof window === 'undefined') return { view: 'store', code: '' };
  const p = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  const code = (params.get('code') || '').trim().toUpperCase();
  if (p === '/admin') return { view: 'admin', code: '' };
  if (p === '/redeem') return { view: 'redeem', code };
  if (p === '/orders') return { view: 'orders', code: '' };
  return { view: 'store', code: '' };
}

export default function App() {
  const initialRoute = useMemo(getInitialRoute, []);
  const [activeView, setActiveView] = useState(initialRoute.view); // store | redeem | orders | admin
  const [redeemInitialCode, setRedeemInitialCode] = useState(initialRoute.code);
  const [quickRedeemInput, setQuickRedeemInput] = useState('');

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
  const [allCardKeys, setAllCardKeys] = useState([]);
  const [allUpstreams, setAllUpstreams] = useState([]);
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
      setAllCardKeys(data.cardKeys || []);
      setAllUpstreams(data.upstreams || []);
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
        if (initialRoute.view === 'admin' && res.user?.role !== 'admin') {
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
  }, [loadStorefront, initialRoute.view]);

  useEffect(() => {
    if (!user) {
      setMyOrders([]);
      setCustomerThread(null);
      setCustomerMessages([]);
      setAllOrders([]);
      setAllThreads([]);
      setAllCardKeys([]);
      setAllUpstreams([]);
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
    }, 4500);

    return () => clearInterval(timer);
  }, [user, activeView, chatOpen, loadBuyerData, loadAdminData]);

  // Browser back/forward sync
  useEffect(() => {
    const onPop = () => {
      const next = getInitialRoute();
      setActiveView(next.view);
      if (next.code) setRedeemInitialCode(next.code);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const name = storeSettings.storeName || '智慧小站';
    if (activeView === 'redeem') {
      document.title = `卡密兑换 · ${name}`;
    } else if (activeView === 'orders') {
      document.title = `订单查询 · ${name}`;
    } else if (activeView === 'admin') {
      document.title = `管理后台 · ${name}`;
    } else {
      document.title = name;
    }
  }, [activeView, storeSettings.storeName]);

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

  const navigateView = (view, opts = {}) => {
    setActiveView(view);
    if (view === 'redeem') {
      const code = (opts.code || '').trim().toUpperCase();
      if (code) setRedeemInitialCode(code);
      const target = code ? `/redeem?code=${encodeURIComponent(code)}` : '/redeem';
      window.history.pushState({}, '', target);
    } else if (view === 'orders') {
      window.history.pushState({}, '', '/orders');
    } else if (view === 'admin') {
      window.history.pushState({}, '', '/admin');
    } else {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
      navigateView('store');
    }
  };

  const categories = useMemo(() => {
    const counts = new Map();
    for (const p of products) {
      const c = p.category || '其他';
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    return Array.from(counts.entries());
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
    const redemptions = allCardKeys.filter(
      (k) => k.status === 'submitted' || k.status === 'processing'
    ).length;
    const unread = allThreads.filter((t) => t.unreadByAdmin).length;
    return reviewing + redemptions + unread;
  }, [allOrders, allCardKeys, allThreads]);

  const openChatWithText = (msg) => {
    setChatPrefill(msg);
    setChatOpen(true);
  };

  const handleQuickRedeem = (e) => {
    e.preventDefault();
    navigateView('redeem', { code: quickRedeemInput });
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
            <BrandSeal size={30} />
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
              id="nav-redeem-btn"
              className={`nav-tab ${activeView === 'redeem' ? 'active' : ''}`}
              onClick={() => navigateView('redeem')}
            >
              卡密兑换
            </button>
            <button
              type="button"
              id="nav-orders-btn"
              className={`nav-tab ${activeView === 'orders' ? 'active' : ''}`}
              onClick={() => navigateView('orders')}
            >
              我的订单
              {myOrders.length > 0 && <span className="count-pill">{myOrders.length}</span>}
            </button>
            {isAdmin && (
              <button
                type="button"
                id="nav-admin-btn"
                className={`nav-tab ${activeView === 'admin' ? 'active' : ''}`}
                onClick={() => navigateView('admin')}
              >
                <LayoutDashboard size={14} /> 后台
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
                <LogIn size={14} /> 登录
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
            {/* Category Rail + Search */}
            <div className="shop-toolbar">
              <div className="category-pills" role="tablist" aria-label="商品分区">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === 'ALL'}
                  className={`category-pill ${selectedCategory === 'ALL' ? 'active' : ''}`}
                  onClick={() => setSelectedCategory('ALL')}
                >
                  <span>全部</span>
                  <span className="pill-num">{products.length}</span>
                </button>
                {categories.map(([cat, cnt]) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === cat}
                    className={`category-pill ${selectedCategory === cat ? 'active' : ''}`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    <span>{cat} 专区</span>
                    <span className="pill-num">{cnt}</span>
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

            {/* Category Zones */}
            {productsLoading ? (
              <div className="panel-card empty-state">正在加载商品...</div>
            ) : groupedByCategory.length === 0 ? (
              <div className="panel-card empty-state">暂无匹配的商品</div>
            ) : (
              <div className="zone-list">
                {groupedByCategory.map(([catName, items]) => (
                  <section key={catName}>
                    <div className="zone-head">
                      <div className="zone-head-left">
                        <span className="zone-icon-box">
                          <ZoneEmblem category={catName} size={17} />
                        </span>
                        <h2 className="zone-title">{catName} 专区</h2>
                      </div>
                      <span className="zone-rule" />
                      <span className="zone-count">{items.length} 款</span>
                    </div>

                    <div className="product-grid">
                      {items.map((item) => {
                        const isFeatured = Boolean(item.badge);
                        return (
                          <article
                            key={item.id}
                            className={`product-card ${isFeatured ? 'featured' : ''}`}
                          >
                            <div>
                              <div className="product-head-row">
                                <h3 className="product-name">{item.name}</h3>
                                {item.badge && <span className="product-badge">{item.badge}</span>}
                              </div>

                              <div className="product-price-block">
                                <span className="price-currency">¥</span>
                                <span className="price-value">{Number(item.price).toFixed(1)}</span>
                                <span className="price-unit">/ {item.duration}</span>
                                {item.originalPrice > item.price && (
                                  <span className="price-strike">
                                    ¥{Number(item.originalPrice).toFixed(0)}
                                  </span>
                                )}
                              </div>

                              <div className="product-tags">
                                <span className="spec-tag">{item.deliveryMethod}</span>
                                <span className="spec-tag">{item.warranty}</span>
                              </div>

                              {item.subtitle && <p className="product-note">{item.subtitle}</p>}

                              {Array.isArray(item.features) && item.features.length > 0 && (
                                <ul className="feature-list">
                                  {item.features.map((f, idx) => (
                                    <li key={idx}>
                                      <span className="feature-dot" />
                                      <span>{f}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>

                            <button
                              type="button"
                              id={`buy-${item.id}`}
                              className={`btn ${isFeatured ? 'btn-primary' : 'btn-ink'} btn-block`}
                              onClick={() => {
                                setPayExistingOrder(null);
                                setCheckoutProduct(item);
                              }}
                            >
                              立即下单
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {/* Lower Utility Section: Quick Card-Key Redeem + Purchase Rules */}
            <div className="utility-grid">
              <section className="utility-card">
                <div className="utility-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Ticket size={18} style={{ color: 'var(--brand)' }} />
                    <h2 className="zone-title" style={{ fontSize: 16 }}>
                      已有卡密？自助兑换
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => navigateView('redeem')}
                  >
                    打开兑换页 →
                  </button>
                </div>

                <form className="quick-redeem-form" onSubmit={handleQuickRedeem}>
                  <input
                    id="home-quick-redeem-input"
                    className="input mono"
                    style={{ textTransform: 'uppercase' }}
                    placeholder="输入卡密，如 ZH-PLUS-XXXX-XXXX"
                    value={quickRedeemInput}
                    onChange={(e) => setQuickRedeemInput(e.target.value.toUpperCase())}
                  />
                  <button type="submit" className="btn btn-primary">
                    去兑换 <ArrowRight size={14} />
                  </button>
                </form>

                <div className="flow-mini-grid">
                  <div className="flow-mini-item">
                    <span className="flow-mini-num">1</span>
                    <span>选商品提交订单</span>
                  </div>
                  <div className="flow-mini-item">
                    <span className="flow-mini-num">2</span>
                    <span>扫码备注订单号</span>
                  </div>
                  <div className="flow-mini-item">
                    <span className="flow-mini-num">3</span>
                    <span>店主核对后发货</span>
                  </div>
                  <div className="flow-mini-item">
                    <span className="flow-mini-num">4</span>
                    <span>查单或卡密兑换</span>
                  </div>
                </div>
              </section>

              <section className="utility-card">
                <h2 className="zone-title" style={{ fontSize: 16, marginBottom: 12 }}>
                  购买与售后说明
                </h2>
                <div className="faq-list">
                  {FAQS.map((item) => (
                    <details key={item.q} className="faq-row">
                      <summary className="faq-summary">
                        <span>{item.q}</span>
                        <ChevronDown size={15} className="faq-chevron" />
                      </summary>
                      <div className="faq-body">{item.a}</div>
                    </details>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}

        {/* DEDICATED CARD-KEY REDEMPTION VIEW (/redeem) */}
        {activeView === 'redeem' && (
          <RedeemPortal
            initialCode={redeemInitialCode}
            storeSettings={storeSettings}
            onOpenChatWithText={openChatWithText}
            onBackToStore={() => navigateView('store')}
          />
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
            onGoRedeem={(code) => navigateView('redeem', { code })}
          />
        )}

        {/* ADMIN VIEW */}
        {activeView === 'admin' &&
          (isAdmin ? (
            <AdminDashboard
              products={adminProducts}
              storeSettings={storeSettings}
              allOrders={allOrders}
              allThreads={allThreads}
              allCardKeys={allCardKeys}
              allUpstreams={allUpstreams}
              storageInfo={storageInfo}
              onRefreshAdmin={loadAdminData}
            />
          ) : (
            <section
              className="panel-card"
              style={{ maxWidth: 420, margin: '48px auto', textAlign: 'center', padding: '36px 24px' }}
            >
              <LayoutDashboard size={32} style={{ color: 'var(--brand)', marginBottom: 14 }} />
              <h2 className="zone-title" style={{ marginBottom: 20 }}>
                店主管理后台
              </h2>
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
          ))}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ color: 'var(--ink-primary)' }}>{storeSettings.storeName}</strong>
            <span>·</span>
            <span>{storeSettings.serviceHours}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button
              type="button"
              className="link-btn"
              style={{ color: 'var(--ink-secondary)', fontWeight: 500 }}
              onClick={() => navigateView('redeem')}
            >
              卡密兑换中心
            </button>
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
