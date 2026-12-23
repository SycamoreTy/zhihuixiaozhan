import React, { useState } from 'react';
import { X, Copy, Check, MessageCircle, ShieldCheck, QrCode } from 'lucide-react';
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
      setError('复制失败，请手动选中复制。');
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
      setError(err.message || '提交订单失败，请稍后重试。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setError('');
    const trimmedContact = contact.trim();
    if (!trimmedContact || trimmedContact.length > 100) {
      setError('请填写有效的微信号或邮箱（1~100字），方便店主核对并发货。');
      return;
    }
    if (note.trim().length > 300) {
      setError('备注内容不能超过 300 字。');
      return;
    }
    if (!user) {
      onRequireAuth?.({
        defaultTab: 'register',
        subtitle: '用 QQ / 163 等任意邮箱注册登录后即可生成专属订单',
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
      setError(err.message || '更新付款状态失败，请稍后重试。');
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
            {step === 'form' ? '填写下单信息' : '扫码完成付款'}
          </h2>
          <button type="button" className="icon-btn" onClick={() => onClose()} aria-label="关闭窗口">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="inline-alert error" style={{ marginBottom: 0 }}>{error}</div>}

          {step === 'form' && product && (
            <form onSubmit={handleCreateOrder} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="checkout-summary">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {product.category} · {product.name}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    {product.duration} · {product.warranty}
                  </div>
                </div>
                <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: 'var(--brand)' }}>
                  ¥{unitPrice.toFixed(1)}
                </div>
              </div>

              <div className="field">
                <label>购买数量</label>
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
                  <div>
                    <span style={{ fontSize: 13, color: 'var(--ink-muted)', marginRight: 6 }}>应付总额</span>
                    <span className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
                      ¥{totalPrice.toFixed(1)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="field">
                <label htmlFor="checkout-contact">您的微信号或常用邮箱 *</label>
                <input
                  id="checkout-contact"
                  className="input"
                  type="text"
                  maxLength={100}
                  required
                  placeholder="例如：微信 wxid_xxx 或 xxx@qq.com（用于发货和售后对接）"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                />
              </div>

              <div className="field">
                <label>选择付款方式</label>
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
                <label htmlFor="checkout-note">买家备注（选填）</label>
                <textarea
                  id="checkout-note"
                  className="textarea"
                  maxLength={300}
                  placeholder="例如：希望什么时候联系直充，或填写您的 OpenAI 注册邮箱（切勿填写密码）"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <span className="field-hint">
                  安全提示：请勿在备注中填写账号密码，直充方式将由客服一对一安全指导。
                </span>
              </div>

              <button
                type="submit"
                id="submit-order-btn"
                className="btn btn-primary btn-block"
                disabled={submitting}
              >
                <ShieldCheck size={17} />
                {submitting
                  ? '正在创建订单...'
                  : user
                    ? `提交订单 · 应付 ¥${totalPrice.toFixed(1)}`
                    : `邮箱登录 / 注册并提交订单（¥${totalPrice.toFixed(1)}）`}
              </button>
            </form>
          )}

          {step === 'pay' && order && (
            <>
              <div className="order-code-box">
                <div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>您的专属订单号（付款请备注）</div>
                  <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>
                    {order.orderNo}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleCopy(order.orderNo, 'orderNo')}
                >
                  {copiedField === 'orderNo' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedField === 'orderNo' ? '已复制' : '复制订单号'}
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
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  请使用<strong>{paymentMethod === 'alipay' ? '支付宝' : '微信'}</strong>扫描下方收款码，实付金额：
                  <span className="mono" style={{ fontSize: 22, fontWeight: 700, color: 'var(--brand)', marginLeft: 4 }}>
                    ¥{Number(order.totalPrice).toFixed(1)}
                  </span>
                </div>

                {activeQr ? (
                  <img
                    src={activeQr}
                    alt={paymentMethod === 'alipay' ? '支付宝收款码' : '微信收款码'}
                    className="qr-image"
                  />
                ) : (
                  <div className="qr-placeholder">
                    <QrCode size={32} style={{ color: 'var(--ink-muted)', marginBottom: 8 }} />
                    <div style={{ fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 4 }}>
                      店主暂未上传{paymentMethod === 'alipay' ? '支付宝' : '微信'}收款码图片
                    </div>
                    <div style={{ marginBottom: 10 }}>
                      请点击下方“联系在线客服”获取收款方式，或添加店主微信：
                      <strong className="mono">{storeSettings?.wechatId || '待配置'}</strong>
                    </div>
                    {storeSettings?.wechatId && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleCopy(storeSettings.wechatId, 'wechat')}
                      >
                        {copiedField === 'wechat' ? <Check size={14} /> : <Copy size={14} />}
                        {copiedField === 'wechat' ? '已复制微信号' : '复制店主微信号'}
                      </button>
                    )}
                  </div>
                )}

                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', textAlign: 'left', width: '100%' }}>
                  {storeSettings?.paymentNote}
                </div>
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
                    {submitting ? '正在通知店主...' : '我已完成付款，通知店主核对发货'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={() => {
                    onClose();
                    onOpenChatWithText?.(
                      `你好，我已下单 ${order.orderNo}（${order.productName} ×${order.quantity}，¥${Number(order.totalPrice).toFixed(1)}），麻烦帮忙确认一下发货~`
                    );
                  }}
                >
                  <MessageCircle size={16} />
                  打开在线客服沟通 / 发送付款确认
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
