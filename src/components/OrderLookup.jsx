import React, { useMemo, useState } from 'react';
import {
  Search,
  Copy,
  Check,
  MessageCircle,
  QrCode,
  CheckCircle2,
  Clock,
  PackageCheck,
  XCircle,
} from 'lucide-react';
import { api, formatTime } from '../api.js';

export const STATUS_LABELS = {
  pending_payment: '待付款',
  paid_reviewing: '已付款 · 待核对发货',
  fulfilled: '已发货',
  cancelled: '已取消',
};

export default function OrderLookup({
  user,
  orders,
  loading,
  onSignIn,
  onRefreshOrders,
  onOpenPayModal,
  onOpenChatWithText,
}) {
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [busyId, setBusyId] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.orderNo.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        (o.contact || '').toLowerCase().includes(q)
    );
  }, [orders, search]);

  const handleCopy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // ignore
    }
  };

  const handleStatusChange = async (order, nextStatus) => {
    setBusyId(order.id);
    try {
      await api.updateMyOrderStatus(order.id, nextStatus);
      await onRefreshOrders?.();
    } finally {
      setBusyId('');
    }
  };

  if (!user) {
    return (
      <section className="panel-card" style={{ maxWidth: 620, margin: '24px auto', textAlign: 'center', padding: '44px 28px' }}>
        <PackageCheck size={40} style={{ color: 'var(--brand)', marginBottom: 12 }} />
        <h2 className="section-title" style={{ marginBottom: 8 }}>自助订单查询与卡密提取</h2>
        <p className="section-sub" style={{ marginBottom: 22 }}>
          使用注册邮箱登录后，即可实时查看您的全部历史订单、收款核对进度以及店主发送的卡密与直充回执。
        </p>
        <button type="button" id="orders-signin-btn" className="btn btn-primary" onClick={onSignIn}>
          邮箱登录 / 注册查看订单
        </button>
      </section>
    );
  }

  return (
    <section>
      <div className="catalog-header">
        <div>
          <h2 className="section-title">我的订单与发货查询</h2>
          <p className="section-sub">店主核对收款后会第一时间在这里更新卡密或直充回执，页面自动实时刷新。</p>
        </div>
        <div style={{ position: 'relative', minWidth: 260, flex: '0 1 320px' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--ink-muted)',
            }}
          />
          <input
            id="order-search-input"
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="输入订单号或商品名称筛选..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="panel-card empty-state">正在加载您的订单记录...</div>
      ) : filtered.length === 0 ? (
        <div className="panel-card empty-state">
          <div style={{ fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 6 }}>
            {orders.length === 0 ? '您还没有下单记录' : '没有匹配该关键词的订单'}
          </div>
          <div style={{ fontSize: 13.5 }}>
            前往 OpenAI 专区选购会员后，所有订单与发货信息都会自动同步在这里。
          </div>
        </div>
      ) : (
        <div className="order-list">
          {filtered.map((order) => {
            const step1Done = true;
            const step2Done = order.status === 'paid_reviewing' || order.status === 'fulfilled';
            const step3Done = order.status === 'fulfilled';

            return (
              <article key={order.id} className="order-card">
                <div className="order-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontWeight: 700, fontSize: 15 }}>
                      {order.orderNo}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleCopy(order.orderNo, `no-${order.id}`)}
                    >
                      {copiedId === `no-${order.id}` ? <Check size={13} /> : <Copy size={13} />}
                      {copiedId === `no-${order.id}` ? '已复制' : '复制'}
                    </button>
                    <span className={`status-badge status-${order.status}`}>
                      {STATUS_LABELS[order.status] || order.status}
                    </span>
                  </div>
                  <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    下单时间：{formatTime(order.createdAt)}
                  </span>
                </div>

                {order.status !== 'cancelled' && (
                  <div className="progress-track">
                    <div className={`progress-step ${step1Done ? 'done' : ''}`}>
                      <CheckCircle2 size={14} /> 1. 已提交订单
                    </div>
                    <div className={`progress-step ${step2Done ? 'done' : ''}`}>
                      <Clock size={14} /> 2. 已付款待核对
                    </div>
                    <div className={`progress-step ${step3Done ? 'done' : ''}`}>
                      <PackageCheck size={14} /> 3. 已完成发货
                    </div>
                  </div>
                )}

                <div className="order-card-meta">
                  <div>
                    <div className="meta-label">商品套餐</div>
                    <div className="meta-value">
                      {order.category} · {order.productName} × {order.quantity}
                    </div>
                  </div>
                  <div>
                    <div className="meta-label">订单总额</div>
                    <div className="meta-value mono" style={{ color: 'var(--brand)', fontSize: 15 }}>
                      ¥{Number(order.totalPrice).toFixed(1)}
                    </div>
                  </div>
                  <div>
                    <div className="meta-label">预留联系方式</div>
                    <div className="meta-value">{order.contact}</div>
                  </div>
                  <div>
                    <div className="meta-label">付款方式</div>
                    <div className="meta-value">{order.paymentMethod === 'alipay' ? '支付宝' : '微信支付'}</div>
                  </div>
                </div>

                {order.note && (
                  <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                    <strong>我的备注：</strong>
                    {order.note}
                  </div>
                )}

                {order.status === 'fulfilled' && (
                  <div className="delivery-box">
                    <div className="delivery-box-head">
                      <span>发货回执 / 卡密信息</span>
                      {order.deliveryContent && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleCopy(order.deliveryContent, `del-${order.id}`)}
                        >
                          {copiedId === `del-${order.id}` ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === `del-${order.id}` ? '已复制内容' : '复制发货内容'}
                        </button>
                      )}
                    </div>
                    <pre className="delivery-content">
                      {order.deliveryContent || '店主已标记发货，请查看客服对话获取直充详情。'}
                    </pre>
                    {order.adminNote && (
                      <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--brand-hover)' }}>
                        <strong>店主说明：</strong>
                        {order.adminNote}
                      </div>
                    )}
                  </div>
                )}

                <div className="order-actions">
                  {order.status === 'pending_payment' && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onOpenPayModal(order)}
                      >
                        <QrCode size={14} /> 查看收款码付款
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyId === order.id}
                        onClick={() => handleStatusChange(order, 'paid_reviewing')}
                      >
                        <Check size={14} /> 我已完成付款
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busyId === order.id}
                        onClick={() => handleStatusChange(order, 'cancelled')}
                      >
                        <XCircle size={14} /> 取消订单
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      onOpenChatWithText(
                        `你好，咨询一下我的订单 ${order.orderNo}（${order.productName}），当前状态是「${STATUS_LABELS[order.status] || order.status}」。`
                      )
                    }
                  >
                    <MessageCircle size={14} /> 联系在线客服
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
