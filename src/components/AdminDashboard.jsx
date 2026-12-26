import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  Ticket,
  KeyRound,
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
  Download,
  ExternalLink,
  RotateCcw,
  Ban,
  GitBranch,
} from 'lucide-react';
import { api, compressImageToDataUrl, downloadTextFile, formatTime } from '../api.js';
import { STATUS_LABELS } from './OrderLookup.jsx';
import { CARD_STATUS_LABELS } from './RedeemPortal.jsx';

function defaultWarrantyPlus30() {
  const dt = new Date(Date.now() + 30 * 86400000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function AdminDashboard({
  products,
  storeSettings,
  allOrders,
  allThreads,
  allCardKeys,
  allUpstreams,
  storageInfo,
  onRefreshAdmin,
}) {
  const [subTab, setSubTab] = useState('orders');
  const [toast, setToast] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [busyId, setBusyId] = useState('');

  // Orders state
  const [orderFilter, setOrderFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [deliveryDrafts, setDeliveryDrafts] = useState({});
  const [noteDrafts, setNoteDrafts] = useState({});

  // Redemptions queue state
  const [redeemFilter, setRedeemFilter] = useState('pending'); // pending | completed | failed | all
  const [redeemSearch, setRedeemSearch] = useState('');
  const [receiptDrafts, setReceiptDrafts] = useState({});
  const [warrantyDrafts, setWarrantyDrafts] = useState({});
  const [upstreamRefDrafts, setUpstreamRefDrafts] = useState({});
  const [upstreamSelDrafts, setUpstreamSelDrafts] = useState({});
  const [failReasonDrafts, setFailReasonDrafts] = useState({});

  // Card-Key Batch Generator & Inventory state
  const [genProductId, setGenProductId] = useState('');
  const [genCount, setGenCount] = useState(5);
  const [genPrefix, setGenPrefix] = useState('ZH');
  const [genBatchLabel, setGenBatchLabel] = useState('');
  const [genBusy, setGenBusy] = useState(false);
  const [lastBatchKeys, setLastBatchKeys] = useState([]);
  const [keyStatusFilter, setKeyStatusFilter] = useState('unused');
  const [keySearch, setKeySearch] = useState('');

  // Chat state
  const [selectedUid, setSelectedUid] = useState('');
  const [activeMessages, setActiveMessages] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const chatEndRef = useRef(null);

  // Product & Upstream editor state
  const [editingProduct, setEditingProduct] = useState(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [editingUpstream, setEditingUpstream] = useState(null);
  const [savingUpstream, setSavingUpstream] = useState(false);

  // Store settings form
  const [settingsForm, setSettingsForm] = useState(storeSettings || {});
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (storeSettings) setSettingsForm(storeSettings);
  }, [storeSettings]);

  useEffect(() => {
    if (!genProductId && products.length > 0) {
      setGenProductId(products[0].id);
    }
  }, [products, genProductId]);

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
      // ignore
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
    setTimeout(() => setToast(''), 3000);
  };

  const handleCopy = async (val, key) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1600);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const kpis = useMemo(() => {
    const reviewing = allOrders.filter((o) => o.status === 'paid_reviewing').length;
    const pendingRedemptions = allCardKeys.filter(
      (k) => k.status === 'submitted' || k.status === 'processing'
    ).length;
    const fulfilledOrders = allOrders.filter((o) => o.status === 'fulfilled');
    const orderRevenue = fulfilledOrders.reduce((sum, o) => sum + Number(o.totalPrice || 0), 0);
    const orderCost = fulfilledOrders.reduce(
      (sum, o) => sum + Number(o.unitCost || 0) * Number(o.quantity || 1),
      0
    );
    // Standalone completed external card keys (not linked to an internal store order)
    const externalCompletedKeys = allCardKeys.filter((k) => k.status === 'completed' && !k.orderNo);
    const extRevenue = externalCompletedKeys.reduce((sum, k) => sum + Number(k.price || 0), 0);
    const extCost = externalCompletedKeys.reduce((sum, k) => sum + Number(k.costPrice || 0), 0);

    const totalRevenue = orderRevenue + extRevenue;
    const estimatedProfit = totalRevenue - (orderCost + extCost);
    const unreadChats = allThreads.filter((t) => t.unreadByAdmin).length;
    const unusedKeys = allCardKeys.filter((k) => k.status === 'unused').length;

    return {
      reviewing,
      pendingRedemptions,
      fulfilledCount: fulfilledOrders.length,
      totalRevenue,
      estimatedProfit,
      unreadChats,
      unusedKeys,
    };
  }, [allOrders, allCardKeys, allThreads]);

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

  const redemptionTickets = useMemo(() => {
    const q = redeemSearch.trim().toLowerCase();
    return allCardKeys
      .filter((k) => k.status !== 'unused' && k.status !== 'void')
      .filter((k) => {
        if (redeemFilter === 'pending') return k.status === 'submitted' || k.status === 'processing';
        if (redeemFilter !== 'all' && k.status !== redeemFilter) return false;
        return true;
      })
      .filter((k) => {
        if (!q) return true;
        return (
          k.code.toLowerCase().includes(q) ||
          (k.targetAccount || '').toLowerCase().includes(q) ||
          (k.buyerContact || '').toLowerCase().includes(q) ||
          (k.batchLabel || '').toLowerCase().includes(q) ||
          (k.productName || '').toLowerCase().includes(q)
        );
      });
  }, [allCardKeys, redeemFilter, redeemSearch]);

  const filteredCardKeys = useMemo(() => {
    const q = keySearch.trim().toLowerCase();
    return allCardKeys.filter((k) => {
      if (keyStatusFilter !== 'all' && k.status !== keyStatusFilter) return false;
      if (!q) return true;
      return (
        k.code.toLowerCase().includes(q) ||
        (k.batchLabel || '').toLowerCase().includes(q) ||
        (k.productName || '').toLowerCase().includes(q)
      );
    });
  }, [allCardKeys, keyStatusFilter, keySearch]);

  // Order handlers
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

  const handleIssueKeysForOrder = async (order) => {
    if (
      !window.confirm(
        `确认为订单 ${order.orderNo} 自动签发 ${order.quantity} 张「${order.productName}」专属兑换卡密并标记已发货？`
      )
    ) {
      return;
    }
    setBusyId(order.id);
    try {
      const res = await api.adminIssueKeysForOrder(order.id);
      setDeliveryDrafts((prev) => ({ ...prev, [order.id]: res.order.deliveryContent }));
      await onRefreshAdmin?.();
      showToast(`已为 ${order.orderNo} 签发 ${res.keys.length} 张卡密并完成发货`);
    } catch (err) {
      showToast(err.message || '签发卡密失败');
    } finally {
      setBusyId('');
    }
  };

  // Redemption ticket handlers
  const handleUpdateRedemption = async (ticket, nextStatus) => {
    setBusyId(ticket.code);
    try {
      const payload = {
        status: nextStatus,
        upstreamId: upstreamSelDrafts[ticket.code] || ticket.upstreamId,
        upstreamOrderRef:
          upstreamRefDrafts[ticket.code] !== undefined
            ? upstreamRefDrafts[ticket.code]
            : ticket.upstreamOrderRef || '',
      };
      if (nextStatus === 'completed') {
        payload.receipt =
          receiptDrafts[ticket.code] !== undefined
            ? receiptDrafts[ticket.code]
            : ticket.receipt || `已完成 ${ticket.productName} 直充，请登录账号确认会员权益。`;
        payload.warrantyUntil =
          warrantyDrafts[ticket.code] !== undefined
            ? warrantyDrafts[ticket.code]
            : ticket.warrantyUntil || defaultWarrantyPlus30();
      }
      if (nextStatus === 'failed') {
        payload.failReason =
          failReasonDrafts[ticket.code] !== undefined
            ? failReasonDrafts[ticket.code]
            : ticket.failReason || '目标账号信息核对异常，请修改后重新提交。';
      }
      await api.adminUpdateCardKey(ticket.code, payload);
      await onRefreshAdmin?.();
      showToast(`卡密 ${ticket.code} 已更新为「${CARD_STATUS_LABELS[nextStatus]}」`);
    } catch (err) {
      showToast(err.message || '更新兑换工单失败');
    } finally {
      setBusyId('');
    }
  };

  // Card key batch handlers
  const handleGenerateBatch = async (e) => {
    e.preventDefault();
    if (!genProductId) return;
    setGenBusy(true);
    try {
      const { keys } = await api.adminGenerateCardKeys({
        productId: genProductId,
        count: Number(genCount),
        prefix: genPrefix.trim() || 'ZH',
        batchLabel: genBatchLabel.trim(),
      });
      setLastBatchKeys(keys || []);
      await onRefreshAdmin?.();
      showToast(`成功生成 ${keys.length} 张卡密`);
    } catch (err) {
      showToast(err.message || '生成失败');
    } finally {
      setGenBusy(false);
    }
  };

  const handleToggleVoidKey = async (k) => {
    setBusyId(k.code);
    try {
      const next = k.status === 'void' ? 'unused' : 'void';
      await api.adminUpdateCardKey(k.code, { status: next });
      await onRefreshAdmin?.();
      showToast(`卡密 ${k.code} 已${next === 'void' ? '作废' : '恢复可用'}`);
    } catch (err) {
      showToast(err.message || '操作失败');
    } finally {
      setBusyId('');
    }
  };

  const handleDeleteKey = async (k) => {
    if (!window.confirm(`确定删除卡密 ${k.code} 吗？`)) return;
    setBusyId(k.code);
    try {
      await api.adminDeleteCardKey(k.code);
      await onRefreshAdmin?.();
      showToast(`已删除卡密 ${k.code}`);
    } catch (err) {
      showToast(err.message || '删除失败');
    } finally {
      setBusyId('');
    }
  };

  // Chat handlers
  const handleSelectThread = async (thread) => {
    setSelectedUid(thread.ownerId);
    await loadSelectedChat(thread.ownerId);
    if (thread.unreadByAdmin) onRefreshAdmin?.();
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

  // Product & Upstream handlers
  const startNewProduct = () => {
    setEditingProduct({
      isNew: true,
      id: `item-${Date.now().toString().slice(-4)}`,
      category: 'OpenAI',
      name: '',
      subtitle: '',
      badge: '',
      price: 99.8,
      costPrice: 80,
      originalPrice: 0,
      duration: '1个月',
      warranty: '30天质保',
      deliveryMethod: '官方直充',
      redeemHint: '填写目标账号或邮箱（切勿填写密码）',
      upstreamId: allUpstreams.find((u) => u.isDefault)?.id || 'up_default',
      featuresText: '官方直充，30天质保\n拍下付款后人工核对发货',
      active: true,
      sortOrder: products.length + 1,
    });
  };

  const startEditProduct = (p) => {
    setEditingProduct({
      ...p,
      isNew: false,
      costPrice: p.costPrice ?? 0,
      redeemHint: p.redeemHint || '',
      upstreamId: p.upstreamId || 'up_default',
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
        subtitle: (editingProduct.subtitle || '').trim(),
        badge: (editingProduct.badge || '').trim(),
        price: Number(editingProduct.price),
        costPrice: Number(editingProduct.costPrice || 0),
        originalPrice: Number(editingProduct.originalPrice || 0),
        duration: editingProduct.duration.trim(),
        warranty: editingProduct.warranty.trim(),
        deliveryMethod: editingProduct.deliveryMethod.trim(),
        redeemHint: (editingProduct.redeemHint || '').trim(),
        upstreamId: editingProduct.upstreamId || 'up_default',
        features,
        active: Boolean(editingProduct.active),
        sortOrder: Math.max(0, Math.min(1000, Math.round(Number(editingProduct.sortOrder || 1)))),
      });
      setEditingProduct(null);
      await onRefreshAdmin?.();
      showToast('商品已保存');
    } catch (err) {
      showToast(err.message || '保存商品失败');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`确定删除商品「${product.name}」吗？`)) return;
    try {
      await api.adminDeleteProduct(product.id);
      await onRefreshAdmin?.();
      showToast(`已删除「${product.name}」`);
    } catch (err) {
      showToast(err.message || '删除失败');
    }
  };

  const handleSaveUpstream = async (e) => {
    e.preventDefault();
    if (!editingUpstream) return;
    setSavingUpstream(true);
    try {
      await api.adminSaveUpstream(editingUpstream.id, editingUpstream);
      setEditingUpstream(null);
      await onRefreshAdmin?.();
      showToast('上游渠道已保存，未核销卡密将自动按新配置路由');
    } catch (err) {
      showToast(err.message || '保存渠道失败');
    } finally {
      setSavingUpstream(false);
    }
  };

  const handleSetDefaultUpstream = async (u) => {
    try {
      await api.adminSaveUpstream(u.id, { ...u, isDefault: true, active: true });
      await onRefreshAdmin?.();
      showToast(`已切换默认上游渠道为「${u.name}」`);
    } catch (err) {
      showToast(err.message || '切换失败');
    }
  };

  const handleDeleteUpstream = async (u) => {
    if (!window.confirm(`确定删除渠道「${u.name}」吗？`)) return;
    try {
      await api.adminDeleteUpstream(u.id);
      await onRefreshAdmin?.();
      showToast(`已删除渠道「${u.name}」`);
    } catch (err) {
      showToast(err.message || '删除失败');
    }
  };

  // Settings handlers
  const handleQrFileChange = async (field, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setSettingsForm((prev) => ({ ...prev, [field]: dataUrl }));
      showToast('图片已读取，点击底部保存即生效');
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
      showToast('店铺设置与收款码已保存');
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
      <div className="shop-toolbar" style={{ marginBottom: 18 }}>
        <h2 className="zone-title">店主管理后台</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRefreshAdmin?.()}>
          <RefreshCw size={14} /> 刷新数据
        </button>
      </div>

      {storageInfo?.onRender && storageInfo?.storageMode === 'file' && (
        <div className="inline-alert">
          当前使用临时本地存储，请在 Render 环境变量配置 Neon PostgreSQL 的 <code>DATABASE_URL</code> 以永久保存数据。
        </div>
      )}

      {toast && <div className="inline-alert success">{toast}</div>}

      {/* KPI Row */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">待核对订单</div>
          <div
            className="kpi-value"
            style={{ color: kpis.reviewing > 0 ? 'var(--accent-warm)' : 'var(--ink-primary)' }}
          >
            {kpis.reviewing}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">待处理兑换</div>
          <div
            className="kpi-value"
            style={{ color: kpis.pendingRedemptions > 0 ? 'var(--accent-warm)' : 'var(--ink-primary)' }}
          >
            {kpis.pendingRedemptions}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">累计营收</div>
          <div className="kpi-value">¥{kpis.totalRevenue.toFixed(1)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">估算毛利</div>
          <div className="kpi-value" style={{ color: 'var(--brand)' }}>
            ¥{kpis.estimatedProfit.toFixed(1)}
          </div>
        </div>
      </div>

      {/* 6 Navigation Tabs */}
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
          className={`btn ${subTab === 'redemptions' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('redemptions')}
        >
          <Ticket size={15} /> 兑换核销
          {kpis.pendingRedemptions > 0 && (
            <span className="count-pill alert">{kpis.pendingRedemptions}</span>
          )}
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'card_keys' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('card_keys')}
        >
          <KeyRound size={15} /> 卡密库（余 {kpis.unusedKeys}）
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'chat' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('chat')}
        >
          <MessageSquare size={15} /> 在线客服
          {kpis.unreadChats > 0 && <span className="count-pill alert">{kpis.unreadChats}</span>}
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'products' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('products')}
        >
          <ShoppingBag size={15} /> 商品与上游
        </button>
        <button
          type="button"
          className={`btn ${subTab === 'settings' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setSubTab('settings')}
        >
          <Settings size={15} /> 收款码与设置
        </button>
      </div>

      {/* TAB 1: ORDERS */}
      {subTab === 'orders' && (
        <div>
          <div className="shop-toolbar" style={{ marginBottom: 16 }}>
            <div className="category-pills">
              {[
                ['all', `全部 (${allOrders.length})`],
                ['paid_reviewing', `待核对 (${kpis.reviewing})`],
                ['pending_payment', '待付款'],
                ['fulfilled', `已发货 (${kpis.fulfilledCount})`],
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
              style={{ maxWidth: 260 }}
              placeholder="搜索订单号 / 买家微信号..."
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
            />
          </div>

          {filteredOrders.length === 0 ? (
            <div className="panel-card empty-state">暂无订单</div>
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
                      <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                        {formatTime(order.createdAt)}
                      </span>
                    </div>

                    <div className="order-card-meta">
                      <div>
                        <div className="meta-label">商品</div>
                        <div className="meta-value">
                          [{order.category}] {order.productName} × {order.quantity}
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">应收</div>
                        <div className="meta-value mono" style={{ color: 'var(--brand)', fontSize: 16 }}>
                          ¥{Number(order.totalPrice).toFixed(1)}（{order.paymentMethod === 'alipay' ? '支付宝' : '微信'}）
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">联系方式</div>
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
                        <div className="meta-label">备注</div>
                        <div className="meta-value">{order.note || '无'}</div>
                      </div>
                    </div>

                    <div className="field">
                      <label>发货内容（卡密 / 兑换链接 / 直充回执）</label>
                      <textarea
                        className="textarea"
                        style={{ minHeight: 68 }}
                        maxLength={1500}
                        placeholder="可直接手动填写，或点击下方「一键签发专属卡密并发货」"
                        value={draftDelivery}
                        onChange={(e) =>
                          setDeliveryDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                      />
                    </div>

                    <div className="field">
                      <label>质保 / 补充说明（选填）</label>
                      <input
                        className="input"
                        maxLength={500}
                        placeholder="例如：质保至 2027-01-25"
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
                        <CheckCircle2 size={14} /> 保存并确认发货
                      </button>
                      {order.status !== 'fulfilled' && order.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="btn btn-ink btn-sm"
                          disabled={busyId === order.id}
                          onClick={() => handleIssueKeysForOrder(order)}
                        >
                          <Ticket size={14} /> 一键签发专属卡密并发货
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
                        <MessageSquare size={14} /> 联系买家
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REDEMPTION QUEUE */}
      {subTab === 'redemptions' && (
        <div>
          <div className="shop-toolbar" style={{ marginBottom: 16 }}>
            <div className="category-pills">
              {[
                ['pending', `待处理 (${kpis.pendingRedemptions})`],
                ['completed', '已完成'],
                ['failed', '已退回'],
                ['all', '全部工单'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`category-pill ${redeemFilter === key ? 'active' : ''}`}
                  onClick={() => setRedeemFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className="input"
              style={{ maxWidth: 260 }}
              placeholder="搜卡密 / 目标邮箱 / 微信 / 批次..."
              value={redeemSearch}
              onChange={(e) => setRedeemSearch(e.target.value)}
            />
          </div>

          {redemptionTickets.length === 0 ? (
            <div className="panel-card empty-state">当前没有待处理的卡密兑换申请</div>
          ) : (
            <div className="order-list">
              {redemptionTickets.map((t) => {
                const draftReceipt =
                  receiptDrafts[t.code] !== undefined
                    ? receiptDrafts[t.code]
                    : t.receipt || '';
                const draftWarranty =
                  warrantyDrafts[t.code] !== undefined
                    ? warrantyDrafts[t.code]
                    : t.warrantyUntil || defaultWarrantyPlus30();
                const draftRef =
                  upstreamRefDrafts[t.code] !== undefined
                    ? upstreamRefDrafts[t.code]
                    : t.upstreamOrderRef || '';
                const draftUpstream = upstreamSelDrafts[t.code] || t.upstreamId || 'up_default';
                const draftFail =
                  failReasonDrafts[t.code] !== undefined
                    ? failReasonDrafts[t.code]
                    : t.failReason || '';

                return (
                  <div key={t.code} className="order-card">
                    <div className="order-card-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontWeight: 700 }}>{t.code}</span>
                        <span className={`status-badge status-${t.status}`}>
                          {CARD_STATUS_LABELS[t.status] || t.status}
                        </span>
                        <span className="spec-tag">
                          [{t.category}] {t.productName}
                        </span>
                        {t.batchLabel && (
                          <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                            来源：{t.batchLabel}
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                        提交：{formatTime(t.submittedAt)}
                      </span>
                    </div>

                    <div className="order-card-meta">
                      <div>
                        <div className="meta-label">目标充值账号</div>
                        <div className="meta-value" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{t.targetAccount}</span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 6px' }}
                            onClick={() => handleCopy(t.targetAccount, `acc-${t.code}`)}
                          >
                            {copiedKey === `acc-${t.code}` ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">买家微信 / 邮箱</div>
                        <div className="meta-value" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{t.buyerContact}</span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 6px' }}
                            onClick={() => handleCopy(t.buyerContact, `bc-${t.code}`)}
                          >
                            {copiedKey === `bc-${t.code}` ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">售价 / 成本</div>
                        <div className="meta-value mono">
                          ¥{Number(t.price || 0).toFixed(1)} / 成本 ¥{Number(t.costPrice || 0).toFixed(1)}
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">买家备注</div>
                        <div className="meta-value">{t.buyerNote || '无'}</div>
                      </div>
                    </div>

                    <div className="settings-grid-3">
                      <div className="field">
                        <label>核销所用上游渠道</label>
                        <select
                          className="select"
                          value={draftUpstream}
                          onChange={(e) =>
                            setUpstreamSelDrafts((prev) => ({ ...prev, [t.code]: e.target.value }))
                          }
                        >
                          {allUpstreams.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label>质保到期日（买家可见）</label>
                        <input
                          className="input mono"
                          type="date"
                          value={draftWarranty}
                          onChange={(e) =>
                            setWarrantyDrafts((prev) => ({ ...prev, [t.code]: e.target.value }))
                          }
                        />
                      </div>
                      <div className="field">
                        <label>上游采购单号（仅内部记录）</label>
                        <input
                          className="input mono"
                          placeholder="如 16688 订单号"
                          value={draftRef}
                          onChange={(e) =>
                            setUpstreamRefDrafts((prev) => ({ ...prev, [t.code]: e.target.value }))
                          }
                        />
                      </div>
                    </div>

                    <div className="field">
                      <label>充值完成回执（买家在兑换页可见）</label>
                      <textarea
                        className="textarea"
                        style={{ minHeight: 62 }}
                        maxLength={1200}
                        placeholder="例如：已完成官方直充，请刷新 ChatGPT 页面确认会员状态。"
                        value={draftReceipt}
                        onChange={(e) =>
                          setReceiptDrafts((prev) => ({ ...prev, [t.code]: e.target.value }))
                        }
                      />
                    </div>

                    {t.status !== 'completed' && (
                      <div className="field">
                        <label>退回重填原因（仅点击「退回重填」时展示给买家）</label>
                        <input
                          className="input"
                          maxLength={400}
                          placeholder="例如：填写的邮箱未注册 OpenAI 账号，请核对后重新提交"
                          value={draftFail}
                          onChange={(e) =>
                            setFailReasonDrafts((prev) => ({ ...prev, [t.code]: e.target.value }))
                          }
                        />
                      </div>
                    )}

                    <div className="order-actions">
                      {t.status === 'submitted' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busyId === t.code}
                          onClick={() => handleUpdateRedemption(t, 'processing')}
                        >
                          标为充值中
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === t.code}
                        onClick={() => handleUpdateRedemption(t, 'completed')}
                      >
                        <CheckCircle2 size={14} /> 确认充值完成
                      </button>
                      {t.status !== 'completed' && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={busyId === t.code}
                          onClick={() => handleUpdateRedemption(t, 'failed')}
                        >
                          <RotateCcw size={14} /> 退回买家重填
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CARD KEYS GENERATOR & INVENTORY */}
      {subTab === 'card_keys' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form className="panel-card" onSubmit={handleGenerateBatch}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>批量生成自有兑换卡密</h3>
              <span className="mono" style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                兑换网址：{origin}/redeem
              </span>
            </div>

            <div className="settings-grid">
              <div className="field">
                <label>对应商品</label>
                <select
                  className="select"
                  value={genProductId}
                  onChange={(e) => setGenProductId(e.target.value)}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.category}] {p.name}（¥{Number(p.price).toFixed(1)}）
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>生成数量（1~100）</label>
                <input
                  className="input mono"
                  type="number"
                  min="1"
                  max="100"
                  required
                  value={genCount}
                  onChange={(e) => setGenCount(e.target.value)}
                />
              </div>
              <div className="field">
                <label>卡密前缀（默认 ZH）</label>
                <input
                  className="input mono"
                  maxLength={6}
                  value={genPrefix}
                  onChange={(e) => setGenPrefix(e.target.value.toUpperCase())}
                />
              </div>
              <div className="field">
                <label>批次备注（如：闲鱼上架 / 小红书）</label>
                <input
                  className="input"
                  maxLength={60}
                  placeholder="方便区分卡密销售渠道"
                  value={genBatchLabel}
                  onChange={(e) => setGenBatchLabel(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <button type="submit" id="generate-keys-btn" className="btn btn-primary" disabled={genBusy}>
                <Plus size={15} /> {genBusy ? '生成中...' : `批量生成 ${genCount} 张卡密`}
              </button>
            </div>
          </form>

          {lastBatchKeys.length > 0 && (
            <div className="delivery-box">
              <div className="delivery-box-head">
                <span>本次新生成 {lastBatchKeys.length} 张卡密</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      handleCopy(lastBatchKeys.map((k) => k.code).join('\n'), 'batch-pure')
                    }
                  >
                    {copiedKey === 'batch-pure' ? <Check size={13} /> : <Copy size={13} />}
                    复制纯卡密
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      handleCopy(
                        lastBatchKeys
                          .map(
                            (k) =>
                              `卡密：${k.code} | 兑换地址：${origin}/redeem?code=${encodeURIComponent(k.code)}`
                          )
                          .join('\n'),
                        'batch-links'
                      )
                    }
                  >
                    {copiedKey === 'batch-links' ? <Check size={13} /> : <ExternalLink size={13} />}
                    复制卡密 + 兑换链接
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      downloadTextFile(
                        `zhihuixiaozhan-keys-${Date.now()}.txt`,
                        lastBatchKeys
                          .map(
                            (k) =>
                              `${k.code}\t${k.category}-${k.productName}\t${origin}/redeem?code=${encodeURIComponent(k.code)}`
                          )
                          .join('\n')
                      )
                    }
                  >
                    <Download size={13} /> 导出 TXT
                  </button>
                </div>
              </div>
              <pre className="delivery-content" style={{ maxHeight: 200, overflowY: 'auto' }}>
                {lastBatchKeys.map((k) => k.code).join('\n')}
              </pre>
            </div>
          )}

          <div>
            <div className="shop-toolbar" style={{ marginBottom: 12 }}>
              <div className="category-pills">
                {[
                  ['unused', `未使用 (${kpis.unusedKeys})`],
                  ['submitted', '待核销'],
                  ['processing', '处理中'],
                  ['completed', '已完成'],
                  ['void', '已作废'],
                  ['all', `全部 (${allCardKeys.length})`],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`category-pill ${keyStatusFilter === key ? 'active' : ''}`}
                    onClick={() => setKeyStatusFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                className="input"
                style={{ maxWidth: 260 }}
                placeholder="搜索卡密或批次..."
                value={keySearch}
                onChange={(e) => setKeySearch(e.target.value)}
              />
            </div>

            {filteredCardKeys.length === 0 ? (
              <div className="panel-card empty-state">暂无匹配的卡密记录</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {filteredCardKeys.map((k) => (
                  <div key={k.code} className="key-code-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontWeight: 700, fontSize: 14 }}>{k.code}</span>
                      <span className={`status-badge status-${k.status}`}>
                        {CARD_STATUS_LABELS[k.status] || k.status}
                      </span>
                      <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                        [{k.category}] {k.productName}
                      </span>
                      {k.batchLabel && (
                        <span className="spec-tag">{k.batchLabel}</span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleCopy(k.code, `k-${k.code}`)}
                      >
                        {copiedKey === `k-${k.code}` ? <Check size={13} /> : <Copy size={13} />}
                        复制码
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          handleCopy(
                            `兑换卡密：${k.code}\n兑换地址：${origin}/redeem?code=${encodeURIComponent(k.code)}`,
                            `kl-${k.code}`
                          )
                        }
                      >
                        {copiedKey === `kl-${k.code}` ? <Check size={13} /> : <ExternalLink size={13} />}
                        复制发客户文案
                      </button>
                      {(k.status === 'unused' || k.status === 'void') && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busyId === k.code}
                            onClick={() => handleToggleVoidKey(k)}
                          >
                            <Ban size={13} /> {k.status === 'void' ? '恢复' : '作废'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busyId === k.code}
                            onClick={() => handleDeleteKey(k)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LIVE CHAT */}
      {subTab === 'chat' && (
        <div className="admin-chat-layout">
          <div className="thread-list">
            <div className="thread-list-head">客户对话（{allThreads.length}）</div>
            <div className="thread-items">
              {allThreads.length === 0 ? (
                <div className="empty-state" style={{ padding: 28, fontSize: 13 }}>
                  暂无客户消息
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
                      {selectedThread.customerEmail} · 订单 {selectedCustomerOrders.length} 笔
                    </div>
                  </div>
                  {selectedCustomerOrders[0] && (
                    <span className={`status-badge status-${selectedCustomerOrders[0].status}`}>
                      {selectedCustomerOrders[0].orderNo}（{STATUS_LABELS[selectedCustomerOrders[0].status]}）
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
                          {mine ? '店主' : m.senderName} · {formatTime(m.createdAt)}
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
                    placeholder="输入回复..."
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
                请选择左侧对话
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: PRODUCTS & UPSTREAM CHANNELS */}
      {subTab === 'products' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Products Manager */}
          <div>
            <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={startNewProduct}>
                <Plus size={15} /> 新增商品 / 分区
              </button>
            </div>

            {editingProduct && (
              <form className="panel-card" style={{ marginBottom: 18 }} onSubmit={handleSaveProduct}>
                <h3 style={{ marginTop: 0, marginBottom: 14 }}>
                  {editingProduct.isNew ? '新增商品' : `编辑：${editingProduct.name}`}
                </h3>
                <div className="settings-grid">
                  <div className="field">
                    <label>商品唯一 ID</label>
                    <input
                      className="input mono"
                      required
                      disabled={!editingProduct.isNew}
                      value={editingProduct.id}
                      onChange={(e) => setEditingProduct({ ...editingProduct, id: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>所属专区（如 OpenAI / Claude / Gemini）</label>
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
                    <label>角标（选填，如 热卖）</label>
                    <input
                      className="input"
                      value={editingProduct.badge || ''}
                      onChange={(e) => setEditingProduct({ ...editingProduct, badge: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>售价（¥）</label>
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
                    <label>进货成本参考（¥，仅后台算毛利）</label>
                    <input
                      className="input mono"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editingProduct.costPrice ?? 0}
                      onChange={(e) => setEditingProduct({ ...editingProduct, costPrice: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>有效期</label>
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
                    <label>交付方式</label>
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
                    <label>绑定上游渠道</label>
                    <select
                      className="select"
                      value={editingProduct.upstreamId || 'up_default'}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, upstreamId: e.target.value })
                      }
                    >
                      {allUpstreams.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field" style={{ marginTop: 12 }}>
                  <label>兑换页目标账号提示语（选填）</label>
                  <input
                    className="input"
                    placeholder="例如：填写您的 OpenAI 登录邮箱（切勿填写密码）"
                    value={editingProduct.redeemHint || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, redeemHint: e.target.value })}
                  />
                </div>

                <div className="field" style={{ marginTop: 12 }}>
                  <label>规格说明（每行一条）</label>
                  <textarea
                    className="textarea"
                    value={editingProduct.featuresText}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, featuresText: e.target.value })
                    }
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 14 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                    <input
                      type="checkbox"
                      checked={editingProduct.active}
                      onChange={(e) => setEditingProduct({ ...editingProduct, active: e.target.checked })}
                    />
                    前台显示上架
                  </label>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingProduct}>
                    <Save size={14} /> 保存商品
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
              {products.map((p) => {
                const margin = Number(p.price || 0) - Number(p.costPrice || 0);
                return (
                  <div key={p.id} className="order-card">
                    <div className="order-card-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span className="product-cat-label">{p.category}</span>
                        <strong style={{ fontSize: 16 }}>{p.name}</strong>
                        <span className="mono" style={{ fontWeight: 700, color: 'var(--brand)' }}>
                          ¥{Number(p.price).toFixed(1)}
                        </span>
                        {Number(p.costPrice) > 0 && (
                          <span className="mono" style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                            成本 ¥{Number(p.costPrice).toFixed(2)} · 差价 ¥{margin.toFixed(2)}
                          </span>
                        )}
                        {!p.active && <span className="status-badge status-cancelled">已下架</span>}
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEditProduct(p)}>
                          编辑
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteProduct(p)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                      {[p.deliveryMethod, p.warranty, p.duration].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Upstream Supplier Channels */}
          <div className="panel-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <GitBranch size={17} style={{ color: 'var(--brand)' }} />
                <h3 style={{ margin: 0, fontSize: 16 }}>上游供货渠道（随时切换，自有卡密永不失效）</h3>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  setEditingUpstream({
                    id: `up_${Date.now().toString().slice(-5)}`,
                    name: '',
                    type: 'manual',
                    sourceUrl: '',
                    apiEndpoint: '',
                    note: '',
                    isDefault: false,
                    active: true,
                  })
                }
              >
                <Plus size={14} /> 新增上游渠道
              </button>
            </div>

            {editingUpstream && (
              <form
                style={{
                  padding: 16,
                  background: 'var(--bg-tint)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  marginBottom: 14,
                }}
                onSubmit={handleSaveUpstream}
              >
                <div className="settings-grid">
                  <div className="field">
                    <label>渠道名称</label>
                    <input
                      className="input"
                      required
                      placeholder="例如：16688 熊猫源头 / 备用源头 B"
                      value={editingUpstream.name}
                      onChange={(e) => setEditingUpstream({ ...editingUpstream, name: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>对接方式</label>
                    <select
                      className="select"
                      value={editingUpstream.type}
                      onChange={(e) => setEditingUpstream({ ...editingUpstream, type: e.target.value })}
                    >
                      <option value="manual">人工后台核销</option>
                      <option value="api">API 自动对接（预留）</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>上游采购网址（选填，方便快速跳转）</label>
                    <input
                      className="input"
                      placeholder="https://..."
                      value={editingUpstream.sourceUrl || ''}
                      onChange={(e) =>
                        setEditingUpstream({ ...editingUpstream, sourceUrl: e.target.value })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>API 接口地址（选填）</label>
                    <input
                      className="input mono"
                      placeholder="拿到上游开放 API 后填写"
                      value={editingUpstream.apiEndpoint || ''}
                      onChange={(e) =>
                        setEditingUpstream({ ...editingUpstream, apiEndpoint: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="field" style={{ marginTop: 10 }}>
                  <label>备注（如拿货价、质保规则、对接群）</label>
                  <input
                    className="input"
                    value={editingUpstream.note || ''}
                    onChange={(e) => setEditingUpstream({ ...editingUpstream, note: e.target.value })}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(editingUpstream.isDefault)}
                      onChange={(e) =>
                        setEditingUpstream({ ...editingUpstream, isDefault: e.target.checked })
                      }
                    />
                    设为默认上游渠道
                  </label>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingUpstream}>
                    <Save size={14} /> 保存渠道
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEditingUpstream(null)}
                  >
                    取消
                  </button>
                </div>
              </form>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {allUpstreams.map((u) => (
                <div key={u.id} className="key-code-row">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>{u.name}</strong>
                      {u.isDefault && <span className="status-badge status-completed">当前默认</span>}
                      <span className="spec-tag">{u.type === 'api' ? 'API 预留' : '人工核销'}</span>
                    </div>
                    {u.note && (
                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
                        {u.note}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {u.sourceUrl && (
                      <a
                        href={u.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                      >
                        <ExternalLink size={13} /> 打开采购页
                      </a>
                    )}
                    {!u.isDefault && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleSetDefaultUpstream(u)}
                      >
                        设为默认
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditingUpstream(u)}
                    >
                      编辑
                    </button>
                    {u.id !== 'up_default' && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteUpstream(u)}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: STORE SETTINGS */}
      {subTab === 'settings' && (
        <form className="panel-card" onSubmit={handleSaveSettings}>
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>收款码与基础设置</h3>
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
              <label>店主微信号</label>
              <input
                className="input"
                maxLength={64}
                required
                value={settingsForm.wechatId || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, wechatId: e.target.value })}
              />
            </div>
            <div className="field">
              <label>营业时间</label>
              <input
                className="input"
                maxLength={80}
                value={settingsForm.serviceHours || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, serviceHours: e.target.value })}
              />
            </div>
            <div className="field">
              <label>兑换页底部提示语</label>
              <input
                className="input"
                maxLength={300}
                value={settingsForm.redeemNotice || ''}
                onChange={(e) => setSettingsForm({ ...settingsForm, redeemNotice: e.target.value })}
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
                  <div className="qr-preview-thumb qr-preview-empty">暂未上传图片</div>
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
              <Save size={16} /> {savingSettings ? '保存中...' : '保存设置'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
