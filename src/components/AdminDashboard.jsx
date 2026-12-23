import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  MessageSquare,
  ShoppingBag,
  Settings,
  Copy,
  Check,
  Send,
  Plus,
  Trash2,
  Upload,
  Save,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { api, compressImageToDataUrl, formatTime } from '../api.js';
import { STATUS_LABELS } from './OrderLookup.jsx';

export default function AdminDashboard({
  products,
  storeSettings,
  allOrders,
  allThreads,
  storageInfo,
  onRefreshAdmin,
}) {
  const [subTab, setSubTab] = useState('orders');
  const [orderFilter, setOrderFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [deliveryDrafts, setDeliveryDrafts] = useState({});
  const [noteDrafts, setNoteDrafts] = useState({});
  const [copiedKey, setCopiedKey] = useState('');
  const [busyId, setBusyId] = useState('');
  const [toast, setToast] = useState('');

  // Chat state
  const [selectedUid, setSelectedUid] = useState('');
  const [activeMessages, setActiveMessages] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const chatEndRef = useRef(null);

  // Product editor state
  const [editingProduct, setEditingProduct] = useState(null);
  const [savingProduct, setSavingProduct] = useState(false);

  // Store settings form
  const [settingsForm, setSettingsForm] = useState(storeSettings || {});
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (storeSettings) {
      setSettingsForm(storeSettings);
    }
  }, [storeSettings]);

  useEffect(() => {
    if (!selectedUid && allThreads.length > 0) {
      setSelectedUid(allThreads[0].ownerId);
    }
  }, [allThreads, selectedUid]);

  const loadSelectedChat = async (uid) => {
    if (!uid) {
      setActiveMessages([]);
      return;
    }
    try {
      const { messages } = await api.adminGetChatMessages(uid);
      setActiveMessages(messages || []);
    } catch {
      // ignore polling hiccup
    }
  };

  useEffect(() => {
    loadSelectedChat(selectedUid);
    if (!selectedUid || subTab !== 'chat') return undefined;
    const timer = setInterval(() => loadSelectedChat(selectedUid), 3500);
    return () => clearInterval(timer);
  }, [selectedUid, subTab]);

  useEffect(() => {
    if (subTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [subTab, activeMessages.length]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const handleCopy = async (val, key) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1600);
    } catch {
      // ignore
    }
  };

  const kpis = useMemo(() => {
    const reviewing = allOrders.filter((o) => o.status === 'paid_reviewing').length;
    const pending = allOrders.filter((o) => o.status === 'pending_payment').length;
    const fulfilledOrders = allOrders.filter((o) => o.status === 'fulfilled');
    const revenue = fulfilledOrders.reduce((sum, o) => sum + Number(o.totalPrice || 0), 0);
    const unreadChats = allThreads.filter((t) => t.unreadByAdmin).length;
    return { reviewing, pending, fulfilled: fulfilledOrders.length, revenue, unreadChats };
  }, [allOrders, allThreads]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return allOrders.filter((o) => {
      if (orderFilter !== 'all' && o.status !== orderFilter) return false;
      if (!q) return true;
      return (
        o.orderNo.toLowerCase().includes(q) ||
        (o.contact || '').toLowerCase().includes(q) ||
        (o.buyerEmail || '').toLowerCase().includes(q) ||
        (o.productName || '').toLowerCase().includes(q)
      );
    });
  }, [allOrders, orderFilter, orderSearch]);

  const handleUpdateOrder = async (order, nextStatus) => {
    setBusyId(order.id);
    try {
      const deliveryContent =
        deliveryDrafts[order.id] !== undefined
          ? deliveryDrafts[order.id]
          : order.deliveryContent || '';
      const adminNote =
        noteDrafts[order.id] !== undefined ? noteDrafts[order.id] : order.adminNote || '';
      await api.adminUpdateOrder(order.id, {
        status: nextStatus,
        deliveryContent,
        adminNote,
      });
      await onRefreshAdmin?.();
      showToast(`订单 ${order.orderNo} 已更新为「${STATUS_LABELS[nextStatus]}」`);
    } catch (err) {
      showToast(err.message || '更新订单失败');
    } finally {
      setBusyId('');
    }
  };

  const handleSelectThread = async (thread) => {
    setSelectedUid(thread.ownerId);
    await loadSelectedChat(thread.ownerId);
    if (thread.unreadByAdmin) {
      onRefreshAdmin?.();
    }
  };

  const handleAdminReply = async (e) => {
    e.preventDefault();
    const body = replyText.trim();
    if (!body || !selectedUid) return;
    setReplySending(true);
    try {
      await api.adminReplyChat(selectedUid, body);
      setReplyText('');
      await Promise.all([loadSelectedChat(selectedUid), onRefreshAdmin?.()]);
    } catch (err) {
      showToast(err.message || '发送回复失败');
    } finally {
      setReplySending(false);
    }
  };

  const startNewProduct = () => {
    setEditingProduct({
      isNew: true,
      id: `openai-plan-${Date.now().toString().slice(-4)}`,
      category: 'OpenAI',
      name: '',
      subtitle: '官方直充 · 30天质保',
      badge: '新品上架',
      price: 99.8,
      originalPrice: 120,
      duration: '1 个月（30天）',
      warranty: '30天稳定质保',
      deliveryMethod: '人工直充 / 自助卡密发货',
      featuresText: '官方渠道直充，稳定不掉线\n30天全程质保，掉订阅包售后',
      active: true,
      sortOrder: products.length + 1,
    });
  };

  const startEditProduct = (p) => {
    setEditingProduct({
      ...p,
      isNew: false,
      featuresText: Array.isArray(p.features) ? p.features.join('\n') : '',
    });
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (!editingProduct) return;
    const slug = editingProduct.id.trim();
    setSavingProduct(true);
    try {
      const features = (editingProduct.featuresText || '')
        .split('\n')
        .map((s) => s.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 10);

      await api.adminSaveProduct(slug, {
        category: editingProduct.category.trim(),
        name: editingProduct.name.trim(),
        subtitle: editingProduct.subtitle.trim(),
        badge: (editingProduct.badge || '').trim(),
        price: Number(editingProduct.price),
        originalPrice: Number(editingProduct.originalPrice || editingProduct.price),
        duration: editingProduct.duration.trim(),
        warranty: editingProduct.warranty.trim(),
        deliveryMethod: editingProduct.deliveryMethod.trim(),
        features,
        active: Boolean(editingProduct.active),
        sortOrder: Math.max(0, Math.min(1000, Math.round(Number(editingProduct.sortOrder || 1)))),
      });
      setEditingProduct(null);
      await onRefreshAdmin?.();
      showToast('商品已保存并生效');
    } catch (err) {
      showToast(err.message || '保存商品失败');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`确定要删除商品「${product.name}」吗？`)) return;
    try {
      await api.adminDeleteProduct(product.id);
      await onRefreshAdmin?.();
      showToast(`已删除商品「${product.name}」`);
    } catch (err) {
      showToast(err.message || '删除失败');
    }
  };

  const handleResetDefaults = async () => {
    setSavingProduct(true);
    try {
      await api.adminResetProducts();
      await onRefreshAdmin?.();
      showToast('已恢复默认 OpenAI 分区 3 款商品');
    } catch (err) {
      showToast(err.message || '重置失败');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleQrFileChange = async (field, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setSettingsForm((prev) => ({ ...prev, [field]: dataUrl }));
      showToast('二维码图片已加载，请记得点击下方「保存店铺设置与收款码」');
    } catch (err) {
      showToast(err.message || '图片处理失败');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.adminSaveSettings(settingsForm);
      await onRefreshAdmin?.();
      showToast('店铺设置与收款码已保存并实时生效');
    } catch (err) {
      showToast(err.message || '保存设置失败');
    } finally {
      setSavingSettings(false);
    }
  };

  const selectedThread = allThreads.find((t) => t.ownerId === selectedUid);
  const selectedCustomerOrders = allOrders.filter((o) => o.ownerId === selectedUid);

  return (
    <section>
      <div className="catalog-header">
        <div>
          <h2 className="section-title">店主管理后台</h2>
          <p className="section-sub">实时接收客户订单、填卡密一键发货、回复在线客服，并随时调整价格与收款码。</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRefreshAdmin?.()}>
          <RefreshCw size={14} /> 刷新数据
        </button>
      </div>

      {storageInfo?.onRender && storageInfo?.storageMode === 'file' && (
        <div className="inline-alert">
          <span>
            <strong>数据持久化提醒：</strong>当前运行在 Render 免费临时磁盘模式，容器休眠重启后会重置本地数据。请在 Render 环境变量中填入免费的 Neon 或 Supabase PostgreSQL 连接串 <code>DATABASE_URL</code>，即可永久免费保存全部订单、收款码与聊天记录。
          </span>
        </div>
      )}

      {toast && (
        <div className="inline-alert success">
          <span>{toast}</span>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">待核对收款（需处理）</div>
          <div className="kpi-value" style={{ color: kpis.reviewing > 0 ? '#d97706' : 'var(--ink-primary)' }}>
            {kpis.reviewing}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">待付款订单</div>
          <div className="kpi-value">{kpis.pending}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">已发货订单</div>
          <div className="kpi-value" style={{ color: 'var(--brand)' }}>{kpis.fulfilled}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">已发货累计收款</div>
          <div className="kpi-value">¥{kpis.revenue.toFixed(1)}</div>
        </div>
      </div>

      <div className="admin-tabs">
        <button
          type="button"
          className={`btn ${subTab === 'orders' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('orders')}
        >
          <Package size={15} /> 订单与发货
          {kpis.reviewing > 0 && <span className="count-pill alert">{kpis.reviewing}</span>}
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'chat' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('chat')}
        >
          <MessageSquare size={15} /> 实时客服对话
          {kpis.unreadChats > 0 && <span className="count-pill alert">{kpis.unreadChats}</span>}
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'products' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('products')}
        >
          <ShoppingBag size={15} /> 商品与定价（{products.length}）
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'settings' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('settings')}
        >
          <Settings size={15} /> 收款码与店铺设置
        </button>
      </div>

      {/* TAB 1: ORDERS */}
      {subTab === 'orders' && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginBottom: 16,
            }}
          >
            <div className="category-pills">
              {[
                ['all', `全部 (${allOrders.length})`],
                ['paid_reviewing', `待核对 (${kpis.reviewing})`],
                ['pending_payment', `待付款 (${kpis.pending})`],
                ['fulfilled', `已发货 (${kpis.fulfilled})`],
                ['cancelled', '已取消'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`category-pill ${orderFilter === key ? 'active' : ''}`}
                  onClick={() => setOrderFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="搜索订单号 / 买家微信号 / 邮箱..."
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
            />
          </div>

          {filteredOrders.length === 0 ? (
            <div className="panel-card empty-state">当前筛选条件下暂无订单。</div>
          ) : (
            <div className="order-list">
              {filteredOrders.map((order) => {
                const draftDelivery =
                  deliveryDrafts[order.id] !== undefined
                    ? deliveryDrafts[order.id]
                    : order.deliveryContent || '';
                const draftNote =
                  noteDrafts[order.id] !== undefined
                    ? noteDrafts[order.id]
                    : order.adminNote || '';

                return (
                  <div key={order.id} className="order-card">
                    <div className="order-card-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontWeight: 700 }}>{order.orderNo}</span>
                        <span className={`status-badge status-${order.status}`}>
                          {STATUS_LABELS[order.status] || order.status}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                          {order.buyerName} ({order.buyerEmail})
                        </span>
                      </div>
                      <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        下单：{formatTime(order.createdAt)}
                      </span>
                    </div>

                    <div className="order-card-meta">
                      <div>
                        <div className="meta-label">购买套餐</div>
                        <div className="meta-value">
                          {order.category} · {order.productName} × {order.quantity}
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">应收金额</div>
                        <div className="meta-value mono" style={{ color: 'var(--brand)', fontSize: 16 }}>
                          ¥{Number(order.totalPrice).toFixed(1)}（{order.paymentMethod === 'alipay' ? '支付宝' : '微信'}）
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">买家联系方式</div>
                        <div className="meta-value" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{order.contact}</span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 6px' }}
                            onClick={() => handleCopy(order.contact, `ct-${order.id}`)}
                          >
                            {copiedKey === `ct-${order.id}` ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">买家备注</div>
                        <div className="meta-value">{order.note || '无'}</div>
                      </div>
                    </div>

                    <div className="field">
                      <label>发货内容（填入卡密、充值链接或直充完成回执，买家查单可见）</label>
                      <textarea
                        className="textarea"
                        style={{ minHeight: 70 }}
                        maxLength={1000}
                        placeholder="例如：充值卡密 XXXXX-XXXXX，兑换网址 https://... 或 已为您的账号完成 Plus 官方直充，30天质保自今日起生效。"
                        value={draftDelivery}
                        onChange={(e) =>
                          setDeliveryDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                      />
                    </div>

                    <div className="field">
                      <label>店主说明 / 质保备注（选填）</label>
                      <input
                        className="input"
                        maxLength={500}
                        placeholder="例如：质保到期日 2027-01-23，期间如遇掉订阅随时联系补发"
                        value={draftNote}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                      />
                    </div>

                    <div className="order-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === order.id}
                        onClick={() => handleUpdateOrder(order, 'fulfilled')}
                      >
                        <CheckCircle2 size={14} /> 保存内容并确认发货
                      </button>
                      {order.status !== 'paid_reviewing' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busyId === order.id}
                          onClick={() => handleUpdateOrder(order, 'paid_reviewing')}
                        >
                          标为待核对
                        </button>
                      )}
                      {order.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={busyId === order.id}
                          onClick={() => handleUpdateOrder(order, 'cancelled')}
                        >
                          取消订单
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setSelectedUid(order.ownerId);
                          setSubTab('chat');
                        }}
                      >
                        <MessageSquare size={14} /> 去客服窗口联系买家
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVE CHAT */}
      {subTab === 'chat' && (
        <div className="admin-chat-layout">
          <div className="thread-list">
            <div className="thread-list-head">客户咨询列表（{allThreads.length}）</div>
            <div className="thread-items">
              {allThreads.length === 0 ? (
                <div className="empty-state" style={{ padding: 28, fontSize: 13 }}>
                  暂无客户发起在线对话。
                </div>
              ) : (
                allThreads.map((t) => (
                  <button
                    key={t.ownerId}
                    type="button"
                    className={`thread-item ${selectedUid === t.ownerId ? 'active' : ''}`}
                    onClick={() => handleSelectThread(t)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: 13.5 }}>{t.customerName || '访客'}</strong>
                      {t.unreadByAdmin && <span className="count-pill alert">新</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{t.customerEmail}</div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: 'var(--ink-secondary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {t.lastSenderRole === 'admin' ? '你：' : ''}
                      {t.lastMessage}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{formatTime(t.updatedAt)}</div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="chat-pane">
            {selectedThread ? (
              <>
                <div className="chat-pane-head">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{selectedThread.customerName}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      {selectedThread.customerEmail} · 关联订单 {selectedCustomerOrders.length} 笔
                    </div>
                  </div>
                  {selectedCustomerOrders[0] && (
                    <span className={`status-badge status-${selectedCustomerOrders[0].status}`}>
                      最近：{selectedCustomerOrders[0].orderNo}（{STATUS_LABELS[selectedCustomerOrders[0].status]}）
                    </span>
                  )}
                </div>

                <div className="chat-messages">
                  {activeMessages.map((m) => {
                    const mine = m.senderRole === 'admin';
                    return (
                      <div key={m.id} className={`msg-row ${mine ? 'mine' : 'theirs'}`}>
                        <div className="msg-bubble">{m.text}</div>
                        <span className="msg-time">
                          {mine ? '店主回复' : m.senderName} · {formatTime(m.createdAt)}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>

                <form className="chat-input-bar" onSubmit={handleAdminReply}>
                  <input
                    className="input"
                    maxLength={1000}
                    placeholder="输入回复内容，客户网页气泡将实时收到..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={replySending || !replyText.trim()}
                  >
                    <Send size={15} /> 回复
                  </button>
                </form>
              </>
            ) : (
              <div className="empty-state" style={{ margin: 'auto' }}>
                请从左侧选择一位客户开始实时回复。
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCTS */}
      {subTab === 'products' && (
        <div>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={startNewProduct}>
              <Plus size={15} /> 新增商品 / 分区
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={savingProduct}
              onClick={handleResetDefaults}
            >
              <RefreshCw size={14} /> 恢复默认 OpenAI 三款商品
            </button>
          </div>

          {editingProduct && (
            <form className="panel-card" style={{ marginBottom: 20 }} onSubmit={handleSaveProduct}>
              <h3 style={{ marginTop: 0, marginBottom: 14 }}>
                {editingProduct.isNew ? '新增商品' : `编辑商品：${editingProduct.name}`}
              </h3>
              <div className="settings-grid">
                <div className="field">
                  <label>商品唯一 ID（英文字母/数字/短横线）</label>
                  <input
                    className="input mono"
                    required
                    disabled={!editingProduct.isNew}
                    value={editingProduct.id}
                    onChange={(e) => setEditingProduct({ ...editingProduct, id: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>所属分区（例如 OpenAI / Claude / Gemini）</label>
                  <input
                    className="input"
                    required
                    value={editingProduct.category}
                    onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>商品名称</label>
                  <input
                    className="input"
                    required
                    value={editingProduct.name}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>亮点标签</label>
                  <input
                    className="input"
                    value={editingProduct.badge || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, badge: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>售价（人民币 ¥）</label>
                  <input
                    className="input mono"
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={editingProduct.price}
                    onChange={(e) => setEditingProduct({ ...editingProduct, price: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>划线参考价（人民币 ¥）</label>
                  <input
                    className="input mono"
                    type="number"
                    step="0.1"
                    min="0"
                    value={editingProduct.originalPrice || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, originalPrice: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label>有效期描述</label>
                  <input
                    className="input"
                    required
                    value={editingProduct.duration}
                    onChange={(e) => setEditingProduct({ ...editingProduct, duration: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>质保承诺</label>
                  <input
                    className="input"
                    required
                    value={editingProduct.warranty}
                    onChange={(e) => setEditingProduct({ ...editingProduct, warranty: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>发货方式</label>
                  <input
                    className="input"
                    required
                    value={editingProduct.deliveryMethod}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, deliveryMethod: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label>排序序号</label>
                  <input
                    className="input mono"
                    type="number"
                    min="1"
                    value={editingProduct.sortOrder}
                    onChange={(e) => setEditingProduct({ ...editingProduct, sortOrder: e.target.value })}
                  />
                </div>
              </div>

              <div className="field" style={{ marginTop: 14 }}>
                <label>简短介绍</label>
                <input
                  className="input"
                  required
                  value={editingProduct.subtitle}
                  onChange={(e) => setEditingProduct({ ...editingProduct, subtitle: e.target.value })}
                />
              </div>

              <div className="field" style={{ marginTop: 14 }}>
                <label>商品卖点列表（每行一条）</label>
                <textarea
                  className="textarea"
                  value={editingProduct.featuresText}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, featuresText: e.target.value })
                  }
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 16 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                  <input
                    type="checkbox"
                    checked={editingProduct.active}
                    onChange={(e) => setEditingProduct({ ...editingProduct, active: e.target.checked })}
                  />
                  前台显示上架
                </label>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingProduct}>
                  <Save size={14} /> {savingProduct ? '保存中...' : '保存商品'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditingProduct(null)}
                >
                  取消
                </button>
              </div>
            </form>
          )}

          <div className="order-list">
            {products.map((p) => (
              <div key={p.id} className="order-card">
                <div className="order-card-head">
                  <div>
                    <span className="product-cat-label" style={{ marginRight: 8 }}>{p.category}</span>
                    <strong style={{ fontSize: 16 }}>{p.name}</strong>
                    <span className="mono" style={{ marginLeft: 12, fontWeight: 700, color: 'var(--brand)' }}>
                      ¥{Number(p.price).toFixed(1)}
                    </span>
                    {!p.active && (
                      <span className="status-badge status-cancelled" style={{ marginLeft: 8 }}>已下架</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEditProduct(p)}>
                      编辑定价 / 介绍
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteProduct(p)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  {p.subtitle} · {p.warranty} · {p.deliveryMethod}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: STORE SETTINGS */}
      {subTab === 'settings' && (
        <form className="panel-card" onSubmit={handleSaveSettings}>
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>收款码与店铺基础配置</h3>
          <div className="settings-grid">
            <div className="field">
              <label>店铺名称</label>
              <input
                className="input"
                maxLength={60}
                required
                value={settingsForm.storeName || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, storeName: e.target.value })}
              />
            </div>
            <div className="field">
              <label>店主客服微信号</label>
              <input
                className="input"
                maxLength={64}
                required
                placeholder="填写你的微信号，方便客户复制添加"
                value={settingsForm.wechatId || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, wechatId: e.target.value })}
              />
            </div>
            <div className="field">
              <label>顶部公告栏文案</label>
              <input
                className="input"
                maxLength={240}
                value={settingsForm.announcement || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, announcement: e.target.value })}
              />
            </div>
            <div className="field">
              <label>人工发货服务时间</label>
              <input
                className="input"
                maxLength={80}
                value={settingsForm.serviceHours || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, serviceHours: e.target.value })}
              />
            </div>
          </div>

          <div className="field" style={{ marginTop: 14 }}>
            <label>付款弹窗提示语</label>
            <textarea
              className="textarea"
              maxLength={300}
              value={settingsForm.paymentNote || ''}
              onChange={(e) => setSettingsForm({ ...settingsForm, paymentNote: e.target.value })}
            />
          </div>

          <div className="qr-upload-grid" style={{ marginTop: 18 }}>
            {[
              ['wechatQrUrl', '微信收款码'],
              ['alipayQrUrl', '支付宝收款码'],
              ['supportQrUrl', '客服微信二维码（选填）'],
            ].map(([field, label]) => (
              <div key={field} className="qr-upload-box">
                <div style={{ fontWeight: 700, fontSize: 14 }}>{label}</div>
                {settingsForm[field] ? (
                  <img src={settingsForm[field]} alt={label} className="qr-preview-thumb" />
                ) : (
                  <div
                    className="qr-preview-thumb"
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      color: 'var(--ink-muted)',
                      fontSize: 12.5,
                    }}
                  >
                    暂未上传图片
                  </div>
                )}
                <label className="btn btn-secondary btn-sm btn-block" style={{ cursor: 'pointer' }}>
                  <Upload size={14} /> 上传本地图片
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => handleQrFileChange(field, e)}
                  />
                </label>
                <input
                  className="input"
                  style={{ fontSize: 12.5 }}
                  placeholder="或粘贴 https:// 图片链接"
                  value={settingsForm[field]?.startsWith('data:') ? '' : settingsForm[field] || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, [field]: e.target.value })}
                />
                {settingsForm[field] && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSettingsForm({ ...settingsForm, [field]: '' })}
                  >
                    清除图片
                  </button>
                )}
              </div>
            ))}
          </div>

          <div style={{ marginTop: 22 }}>
            <button type="submit" id="save-settings-btn" className="btn btn-primary" disabled={savingSettings}>
              <Save size={16} /> {savingSettings ? '正在保存...' : '保存店铺设置与收款码'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
