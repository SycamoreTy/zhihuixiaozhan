import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Clock,
  Check,
  Search,
  LayoutDashboard,
  LogOut,
  LogIn,
  ArrowRight,
  MessageCircle,
} from 'lucide-react';
import { api } from './api.js';
import AuthModal from './components/AuthModal.jsx';
import CheckoutModal from './components/CheckoutModal.jsx';
import OrderLookup from './components/OrderLookup.jsx';
import ChatWidget from './components/ChatWidget.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';

const FAQS = [
  {
    q: '官方直充需要提供账号密码吗？',
    a: '默认采用安全直充或自助卡密兑换模式，请勿在订单备注中直接填写密码。下单付款后，店主会第一时间通过站内实时客服或微信指导您完成安全直充。',
  },
  {
    q: '付款后大概多久能发货？',
    a: '工作时间（09:00 - 23:30）内通常 3~15 分钟极速响应；您付款后点击「我已完成付款」或在右下角发一条订单号消息，店主会优先为您核对处理。',
  },
  {
    q: '30 天质保具体如何保障？',
    a: '本店 OpenAI 专区全线商品均享 30 天质保服务。有效期内如遇非个人违规导致的订阅异常或掉会员，凭订单号联系客服即可按约补发或售后处理。',
  },
  {
    q: '忘记保存卡密或想看发货进度怎么办？',
    a: '点击顶部「订单查询」即可随时查看历史订单进度与发货回执，所有卡密信息均安全绑定在您的注册邮箱账号下，仅您本人与店主可见。',
  },
];

const FALLBACK_SETTINGS = {
  storeName: '智慧小站',
  announcement: 'OpenAI 官方直充 · 全线商品 30 天质保 · 下单后人工极速核对发货',
  serviceHours: '每日 09:00 - 23:30 实时在线',
  wechatId: '请在店主后台填写你的微信号',
  wechatQrUrl: '',
  alipayQrUrl: '',
  supportQrUrl: '',
  paymentNote: '付款时请备注订单号，完成后点击「我已完成付款」或联系在线客服核对发货。',
};

export default function App() {
  const initialAdminRoute = typeof window !== 'undefined' && window.location.pathname === '/admin';
  const [activeView, setActiveView] = useState(initialAdminRoute ? 'admin' : 'store');
  const [user, setUser] = useState(null);
  const [authModal, setAuthModal] = useState(null);

  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [storeSettings, setStoreSettings] = useState(FALLBACK_SETTINGS);
  const [selectedCategory, setSelectedCategory] = useState('OpenAI');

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
      // ignore transient network error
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

  // Initial load
  useEffect(() => {
    loadStorefront();
    api
      .getMe()
      .then((res) => {
        setUser(res.user || null);
        if (initialAdminRoute && res.user?.role !== 'admin') {
          setAuthModal({
            adminMode: true,
            subtitle: '请输入管理员账号与密码进入店主后台',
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

  // Load user-specific data & background refresh polling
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
      subtitle: opts.subtitle || '国内直连无需外部账号，使用 QQ / 163 等任意邮箱即可注册登录',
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
    const set = new Set(products.map((p) => p.category));
    if (set.size === 0) return ['OpenAI'];
    return Array.from(set);
  }, [products]);

  const visibleProducts = useMemo(() => {
    if (!categories.includes(selectedCategory)) {
      return products;
    }
    return products.filter((p) => p.category === selectedCategory);
  }, [products, categories, selectedCategory]);

  const adminPendingCount = useMemo(() => {
    const reviewing = allOrders.filter((o) => o.status === 'paid_reviewing').length;
    const unread = allThreads.filter((t) => t.unreadByAdmin).length;
    return reviewing + unread;
  }, [allOrders, allThreads]);

  const openChatWithText = (msg) => {
    setChatPrefill(msg);
    setChatOpen(true);
  };

  const navigateView = (view) => {
    setActiveView(view);
    if (view === 'admin') {
      window.history.replaceState({}, '', '/admin');
    } else if (window.location.pathname === '/admin') {
      window.history.replaceState({}, '', '/');
    }
  };

  return (
    <div>
      {/* Top Announcement Bar */}
      <div className="notice-bar">
        <div className="notice-bar-inner">
          <div className="notice-text">
            <ShieldCheck size={15} />
            <span>{storeSettings.announcement}</span>
          </div>
          <div className="notice-hours">{storeSettings.serviceHours}</div>
        </div>
      </div>

      {/* Header */}
      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigateView('store')}
          >
            <span className="brand-mark">
              <Sparkles size={19} />
            </span>
            <span>
              <span className="brand-title">{storeSettings.storeName}</span>
              <span className="brand-sub">OpenAI 官方直充 · 30天质保</span>
            </span>
          </button>

          <nav className="nav-tabs" aria-label="主导航">
            <button
              type="button"
              id="nav-store-btn"
              className={`nav-tab ${activeView === 'store' ? 'active' : ''}`}
              onClick={() => navigateView('store')}
            >
              OpenAI 专区
            </button>
            <button
              type="button"
              id="nav-orders-btn"
              className={`nav-tab ${activeView === 'orders' ? 'active' : ''}`}
              onClick={() => navigateView('orders')}
            >
              <Search size={14} /> 订单查询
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
                  <span>{user.displayName || user.email}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleLogout}
                  title="退出登录"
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
          </div>
        </div>
      </header>

      <main className="main-container">
        {/* STOREFRONT VIEW */}
        {activeView === 'store' && (
          <>
            <section className="hero-section">
              <div>
                <div className="hero-eyebrow">OPENAI 官方直充专区</div>
                <h1 className="hero-title">稳定直充，30天质保，人工极速发货</h1>
                <p className="hero-desc">
                  精选 Go、Plus 与 Pro 100 三档官方直充方案。国内网络直连访问，无需折腾海外支付，下单扫码备注订单号，店主一对一核对发货，全程进度实时可查。
                </p>
                <div className="hero-actions">
                  <a href="#catalog" className="btn btn-primary">
                    选购会员套餐 <ArrowRight size={16} />
                  </a>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => navigateView('orders')}
                  >
                    自助查询订单
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setChatOpen(true)}
                  >
                    <MessageCircle size={16} /> 咨询在线客服
                  </button>
                </div>
              </div>

              <div className="hero-steps">
                <div className="hero-step-item">
                  <span className="hero-step-num">01</span>
                  <div>
                    <div className="hero-step-title">选择套餐并提交订单</div>
                    <div className="hero-step-sub">填写联系方式获取专属订单号，随时可查进度</div>
                  </div>
                </div>
                <div className="hero-step-item">
                  <span className="hero-step-num">02</span>
                  <div>
                    <div className="hero-step-title">微信 / 支付宝扫码付款</div>
                    <div className="hero-step-sub">备注订单号付款并点击通知店主核对</div>
                  </div>
                </div>
                <div className="hero-step-item">
                  <span className="hero-step-num">03</span>
                  <div>
                    <div className="hero-step-title">人工极速直充 · 30天质保</div>
                    <div className="hero-step-sub">发货回执同步显示在查单页，客服全程售后兜底</div>
                  </div>
                </div>
              </div>
            </section>

            <section id="catalog">
              <div className="catalog-header">
                <div>
                  <h2 className="section-title">会员分区与套餐定价</h2>
                  <p className="section-sub">全部套餐均享受官方直充渠道与 30 天质保承诺，按需选择即可。</p>
                </div>
                <div className="category-pills">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`category-pill ${selectedCategory === cat ? 'active' : ''}`}
                      onClick={() => setSelectedCategory(cat)}
                    >
                      {cat} 专区
                    </button>
                  ))}
                </div>
              </div>

              {productsLoading ? (
                <div className="panel-card empty-state">正在加载在售会员套餐...</div>
              ) : visibleProducts.length === 0 ? (
                <div className="panel-card empty-state">
                  当前分区暂无在售商品，请联系右下角客服或等待店主上架。
                </div>
              ) : (
                <div className="product-grid">
                  {visibleProducts.map((item) => {
                    const featured = item.id === 'openai-plus' || item.badge === '最受欢迎';
                    return (
                      <article
                        key={item.id}
                        className={`product-card ${featured ? 'featured' : ''}`}
                      >
                        <div>
                          <div className="product-top-row">
                            <span className="product-cat-label">{item.category} 专区</span>
                            {item.badge && <span className="product-badge">{item.badge}</span>}
                          </div>

                          <h3 className="product-name">{item.name}</h3>
                          <p className="product-subtitle">{item.subtitle}</p>

                          <div className="product-price-block">
                            <span className="price-currency">¥</span>
                            <span className="price-value">{Number(item.price).toFixed(1)}</span>
                            <span className="price-unit">/ 月</span>
                            {item.originalPrice > item.price && (
                              <span className="price-strike">
                                ¥{Number(item.originalPrice).toFixed(0)}
                              </span>
                            )}
                          </div>

                          <div className="product-meta-row">
                            <span className="meta-item">
                              <ShieldCheck size={14} style={{ color: 'var(--brand)' }} />
                              {item.warranty}
                            </span>
                            <span className="meta-item">
                              <Clock size={14} style={{ color: 'var(--ink-muted)' }} />
                              {item.duration}
                            </span>
                          </div>

                          <ul className="feature-list">
                            {(item.features || []).map((f, idx) => (
                              <li key={idx}>
                                <Check size={15} className="feature-check" />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <button
                          type="button"
                          id={`buy-${item.id}`}
                          className={`btn ${featured ? 'btn-primary' : 'btn-secondary'} btn-block`}
                          onClick={() => {
                            setPayExistingOrder(null);
                            setCheckoutProduct(item);
                          }}
                        >
                          立即下单 · ¥{Number(item.price).toFixed(1)}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="faq-section">
              <h2 className="section-title">购买须知与常见问题</h2>
              <p className="section-sub">下单前如有任何疑问，随时点击右下角「在线客服」直接对话。</p>
              <div className="faq-grid">
                {FAQS.map((item) => (
                  <div key={item.q} className="faq-item">
                    <h3 className="faq-q">{item.q}</h3>
                    <p className="faq-a">{item.a}</p>
                  </div>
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
            onSignIn={() =>
              openAuthModal({
                defaultTab: 'login',
                subtitle: '邮箱登录后可随时查询您的历史订单与卡密回执',
              })
            }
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
            <section className="panel-card" style={{ maxWidth: 460, margin: '36px auto', textAlign: 'center', padding: '40px 26px' }}>
              <LayoutDashboard size={36} style={{ color: 'var(--brand)', marginBottom: 12 }} />
              <h2 className="section-title" style={{ marginBottom: 8 }}>店主管理后台</h2>
              <p className="section-sub" style={{ marginBottom: 20 }}>
                请使用管理员账号和密码登录后台，管理订单发货、客服回复与收款码设置。
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  openAuthModal({
                    adminMode: true,
                    subtitle: '请输入管理员账号与密码',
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
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span>{storeSettings.storeName} · OpenAI 官方直充 · 30天质保 · 人工一对一售后支持</span>
          <button
            type="button"
            className="link-btn"
            style={{ color: 'var(--ink-muted)', fontWeight: 500 }}
            onClick={() => {
              if (isAdmin) {
                navigateView('admin');
              } else {
                openAuthModal({
                  adminMode: true,
                  subtitle: '店主管理员专用入口',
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
          subtitle={authModal.subtitle}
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
