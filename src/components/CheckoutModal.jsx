import React, { useState } from 'react';
import { X, Copy, Check, MessageCircle, QrCode } from 'lucide-react';
import { api } from '../api.js';

export default function CheckoutModal({
  product,
  existingOrder,
  storeSettings,
  user,
  onClose,
  onOrderCreated,
  onOrderUpdated,
  onOpenChatWithText,
  onRequireAuth,
}) {
  const [step, setStep] = useState(existingOrder ? 'pay' : 'form');
  const [order, setOrder] = useState(existingOrder || null);
  const [quantity, setQuantity] = useState(1);
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(existingOrder?.paymentMethod || 'wechat');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedField, setCopiedField] = useState('');

  const unitPrice = existingOrder ? existingOrder.unitPrice : Number(product?.price || 0);
  const totalPrice = existingOrder
    ? existingOrder.totalPrice
    : Number((unitPrice * quantity).toFixed(2));

  const handleCopy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      setTimeout(() => setCopiedField(''), 1800);
    } catch {
      setError('复制失败，请手动选中复制');
    }
  };

  const submitOrder = async (trimmedContact) => {
    setSubmitting(true);
    setError('');
    try {
      const { order: created } = await api.createOrder({
        productId: product.id,
        quantity,
        contact: trimmedContact,
        note: note.trim(),
        paymentMethod,
      });
      setOrder(created);
      setStep('pay');
      onOrderCreated?.(created);
    } catch (err) {
      setError(err.message || '提交订单失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setError('');
    const trimmedContact = contact.trim();
    if (!trimmedContact || trimmedContact.length > 100) {
      setError('请填写微信号或邮箱，方便发货联系');
      return;
    }
    if (note.trim().length > 300) {
      setError('备注不能超过 300 字');
      return;
    }
    if (!user) {
      onRequireAuth?.({
        defaultTab: 'register',
        onSuccess: () => submitOrder(trimmedContact),
      });
      return;
    }
    await submitOrder(trimmedContact);
  };

  const handleConfirmPaid = async () => {
    if (!order?.id) return;
    setSubmitting(true);
    setError('');
    try {
      const { order: updated } = await api.updateMyOrderStatus(order.id, 'paid_reviewing');
      setOrder(updated);
      onOrderUpdated?.(updated);
      onClose('go_orders');
    } catch (err) {
      setError(err.message || '更新状态失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const activeQr =
    paymentMethod === 'alipay' ? storeSettings?.alipayQrUrl : storeSettings?.wechatQrUrl;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="checkout-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="checkout-modal-title" className="modal-title">
            {step === 'form' ? '确认下单' : '扫码付款'}
          </h2>
          <button type="button" className="icon-btn" onClick={() => onClose()} aria-label="关闭窗口">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="inline-alert error" style={{ marginBottom: 0 }}>{error}</div>}

          {step === 'form' && product && (
            <form onSubmit={handleCreateOrder} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div className="checkout-summary">
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  [{product.category}] {product.name} · {product.duration} · {product.warranty}
                </div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 700, color: 'var(--brand)' }}>
                  ¥{unitPrice.toFixed(1)}
                </div>
              </div>

              <div className="field">
                <label>数量</label>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div className="qty-control">
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    >
                      −
                    </button>
                    <span className="qty-val">{quantity}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                    >
                      +
                    </button>
                  </div>
                  <div className="mono" style={{ fontSize: 21, fontWeight: 700 }}>
                    合计 ¥{totalPrice.toFixed(1)}
                  </div>
                </div>
              </div>

              <div className="field">
                <label htmlFor="checkout-contact">联系微信号或邮箱 *</label>
                <input
                  id="checkout-contact"
                  className="input"
                  type="text"
                  maxLength={100}
                  required
                  placeholder="填写微信号或常用邮箱，用于发货通知"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                />
              </div>

              <div className="field">
                <label>付款方式</label>
                <div className="pay-method-grid">
                  <button
                    type="button"
                    className={`pay-method-btn ${paymentMethod === 'wechat' ? 'active' : ''}`}
                    onClick={() => setPaymentMethod('wechat')}
                  >
                    微信支付
                  </button>
                  <button
                    type="button"
                    className={`pay-method-btn ${paymentMethod === 'alipay' ? 'active' : ''}`}
                    onClick={() => setPaymentMethod('alipay')}
                  >
                    支付宝
                  </button>
                </div>
              </div>

              <div className="field">
                <label htmlFor="checkout-note">备注（选填）</label>
                <textarea
                  id="checkout-note"
                  className="textarea"
                  maxLength={300}
                  placeholder="选填（切勿在此填写账号密码）"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              <button
                type="submit"
                id="submit-order-btn"
                className="btn btn-primary btn-block"
                disabled={submitting}
              >
                {submitting
                  ? '提交中...'
                  : user
                    ? `提交订单 · ¥${totalPrice.toFixed(1)}`
                    : `登录 / 注册并提交订单 · ¥${totalPrice.toFixed(1)}`}
              </button>
            </form>
          )}

          {step === 'pay' && order && (
            <>
              <div className="order-code-box">
                <div className="mono" style={{ fontSize: 15, fontWeight: 700 }}>
                  订单号：{order.orderNo}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleCopy(order.orderNo, 'orderNo')}
                >
                  {copiedField === 'orderNo' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedField === 'orderNo' ? '已复制' : '复制'}
                </button>
              </div>

              <div className="pay-method-grid">
                <button
                  type="button"
                  className={`pay-method-btn ${paymentMethod === 'wechat' ? 'active' : ''}`}
                  onClick={() => setPaymentMethod('wechat')}
                >
                  微信收款码
                </button>
                <button
                  type="button"
                  className={`pay-method-btn ${paymentMethod === 'alipay' ? 'active' : ''}`}
                  onClick={() => setPaymentMethod('alipay')}
                >
                  支付宝收款码
                </button>
              </div>

              <div className="qr-panel">
                <div style={{ fontSize: 14 }}>
                  {paymentMethod === 'alipay' ? '支付宝' : '微信'}扫码支付：
                  <strong className="mono" style={{ fontSize: 22, color: 'var(--brand)', marginLeft: 4 }}>
                    ¥{Number(order.totalPrice).toFixed(1)}
                  </strong>
                </div>

                {activeQr ? (
                  <img
                    src={activeQr}
                    alt={paymentMethod === 'alipay' ? '支付宝收款码' : '微信收款码'}
                    className="qr-image"
                  />
                ) : (
                  <div className="qr-placeholder">
                    <QrCode size={28} style={{ color: 'var(--ink-secondary)', marginBottom: 8 }} />
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>
                      暂未上传{paymentMethod === 'alipay' ? '支付宝' : '微信'}收款码，请联系客服付款
                    </div>
                    {storeSettings?.wechatId && (
                      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                        <span className="mono">微信：{storeSettings.wechatId}</span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleCopy(storeSettings.wechatId, 'wechat')}
                        >
                          {copiedField === 'wechat' ? <Check size={13} /> : <Copy size={13} />}
                          {copiedField === 'wechat' ? '已复制' : '复制'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {storeSettings?.paymentNote && (
                  <div style={{ fontSize: 13, color: 'var(--ink-secondary)', width: '100%', textAlign: 'left' }}>
                    {storeSettings.paymentNote}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {order.status === 'pending_payment' && (
                  <button
                    type="button"
                    id="confirm-paid-btn"
                    className="btn btn-primary btn-block"
                    disabled={submitting}
                    onClick={handleConfirmPaid}
                  >
                    <Check size={17} />
                    {submitting ? '提交中...' : '我已完成付款'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={() => {
                    onClose();
                    onOpenChatWithText?.(
                      `你好，我已下单 ${order.orderNo}（${order.productName} ×${order.quantity}，¥${Number(order.totalPrice).toFixed(1)}），麻烦核对发货。`
                    );
                  }}
                >
                  <MessageCircle size={16} />
                  联系在线客服
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
