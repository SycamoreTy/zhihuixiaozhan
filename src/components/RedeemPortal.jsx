import React, { useCallback, useEffect, useState } from 'react';
import {
  Ticket,
  Check,
  Copy,
  RefreshCw,
  MessageCircle,
  ClipboardPaste,
  CheckCircle2,
  Clock,
  Loader2,
  AlertCircle,
  ArrowLeft,
} from 'lucide-react';
import { api, formatTime } from '../api.js';

export const CARD_STATUS_LABELS = {
  unused: '未使用',
  submitted: '已提交 · 待充值',
  processing: '充值处理中',
  completed: '已完成',
  failed: '需重新提交',
  void: '已作废',
};

const RECENT_STORAGE_KEY = 'zhihui_recent_redeem_codes';

function loadRecentCodes() {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentCode(code) {
  try {
    const norm = String(code || '').trim().toUpperCase();
    if (!norm) return loadRecentCodes();
    const prev = loadRecentCodes().filter((c) => c !== norm);
    const next = [norm, ...prev].slice(0, 6);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export default function RedeemPortal({
  initialCode = '',
  storeSettings,
  onOpenChatWithText,
  onBackToStore,
}) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [recentCodes, setRecentCodes] = useState(loadRecentCodes);
  const [card, setCard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  // Redemption submission form
  const [targetAccount, setTargetAccount] = useState('');
  const [buyerContact, setBuyerContact] = useState('');
  const [buyerNote, setBuyerNote] = useState('');

  const lookupCode = useCallback(async (raw, silent = false) => {
    const clean = String(raw || '').trim().toUpperCase();
    if (!clean) {
      setError('请输入卡密');
      return;
    }
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const { card: found } = await api.lookupCardKey(clean);
      setCard(found);
      setCodeInput(found.code);
      setRecentCodes(saveRecentCode(found.code));
      if (!silent) {
        setTargetAccount((prev) => prev || found.targetAccount || '');
        setBuyerContact((prev) => prev || found.buyerContact || '');
        setBuyerNote((prev) => prev || found.buyerNote || '');
      }
      if (typeof window !== 'undefined' && window.location.pathname === '/redeem') {
        const url = new URL(window.location.href);
        url.searchParams.set('code', found.code);
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    } catch (err) {
      if (!silent) {
        setCard(null);
        setError(err.message || '未找到该卡密');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode) {
      setCodeInput(initialCode);
      lookupCode(initialCode);
    }
  }, [initialCode, lookupCode]);

  // Auto-poll live progress while ticket is pending/processing
  useEffect(() => {
    if (!card || !['submitted', 'processing'].includes(card.status)) return undefined;
    const timer = setInterval(() => {
      lookupCode(card.code, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [card, lookupCode]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        const trimmed = text.trim().toUpperCase();
        setCodeInput(trimmed);
        lookupCode(trimmed);
      }
    } catch {
      setError('浏览器未允许读取剪贴板，请直接粘贴到输入框');
    }
  };

  const handleCopy = async (val, key) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore
    }
  };

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    setTargetAccount('');
    setBuyerContact('');
    setBuyerNote('');
    lookupCode(codeInput);
  };

  const handleRedeemSubmit = async (e) => {
    e.preventDefault();
    if (!card) return;
    setError('');
    if (!targetAccount.trim()) {
      setError('请填写目标充值账号或邮箱');
      return;
    }
    if (!buyerContact.trim()) {
      setError('请填写联系微信号或常用邮箱');
      return;
    }
    setSubmitting(true);
    try {
      const { card: updated } = await api.submitCardRedemption({
        code: card.code,
        targetAccount: targetAccount.trim(),
        buyerContact: buyerContact.trim(),
        buyerNote: buyerNote.trim(),
      });
      setCard(updated);
      setRecentCodes(saveRecentCode(updated.code));
    } catch (err) {
      setError(err.message || '提交兑换失败');
    } finally {
      setSubmitting(false);
    }
  };

  const stepIndex =
    !card
      ? 0
      : card.status === 'unused' || card.status === 'failed'
        ? 1
        : card.status === 'submitted'
          ? 2
          : card.status === 'processing'
            ? 3
            : 4;

  return (
    <div className="redeem-shell">
      {/* Lookup Box */}
      <section className="redeem-card">
        <div className="redeem-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Ticket size={20} style={{ color: 'var(--brand)' }} />
            <h2 className="zone-title">卡密自助兑换</h2>
          </div>
          {onBackToStore && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToStore}>
              <ArrowLeft size={14} /> 返回商城
            </button>
          )}
        </div>

        <form onSubmit={handleLookupSubmit} className="redeem-input-row">
          <input
            id="redeem-code-input"
            className="input redeem-code-input"
            type="text"
            maxLength={64}
            placeholder="输入卡密（如 ZH-PLUS-XXXX-XXXX）"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handlePaste}
            title="粘贴剪贴板内容"
          >
            <ClipboardPaste size={15} /> 粘贴
          </button>
          <button
            type="submit"
            id="redeem-lookup-btn"
            className="btn btn-primary"
            disabled={loading || !codeInput.trim()}
          >
            {loading ? '查询中...' : '验证卡密'}
          </button>
        </form>

        {recentCodes.length > 0 && (
          <div className="recent-codes-row">
            <span>最近查询：</span>
            {recentCodes.map((rc) => (
              <button
                key={rc}
                type="button"
                className="recent-code-chip"
                onClick={() => {
                  setCodeInput(rc);
                  lookupCode(rc);
                }}
              >
                {rc}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="inline-alert error" style={{ marginTop: 14, marginBottom: 0 }}>
            {error}
          </div>
        )}
      </section>

      {/* Verified Card Ticket */}
      {card && (
        <section className="ticket-card">
          <div className="ticket-top">
            <div className="ticket-top-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="product-cat-label">{card.category}</span>
                <strong style={{ fontSize: 18 }}>{card.productName}</strong>
                <span className={`status-badge status-${card.status}`}>
                  {CARD_STATUS_LABELS[card.status] || card.status}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => lookupCode(card.code)}
                disabled={loading}
              >
                <RefreshCw size={14} /> 刷新状态
              </button>
            </div>

            <div className="ticket-top-row">
              <div className="product-tags" style={{ marginBottom: 0 }}>
                <span className="spec-tag">{card.deliveryMethod}</span>
                <span className="spec-tag">{card.warranty}</span>
                <span className="spec-tag">{card.duration}</span>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                  {card.code}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 6px' }}
                  onClick={() => handleCopy(card.code, 'code')}
                >
                  {copiedKey === 'code' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>
          </div>

          <div className="ticket-body">
            {/* Stepper */}
            <div className="redeem-stepper">
              <div className={`redeem-step ${stepIndex >= 1 ? 'done' : ''}`}>
                <CheckCircle2 size={13} /> 1. 已验证
              </div>
              <div className={`redeem-step ${stepIndex >= 2 ? 'done' : ''}`}>
                <Clock size={13} /> 2. 已提交
              </div>
              <div
                className={`redeem-step ${
                  stepIndex >= 4 ? 'done' : stepIndex === 3 ? 'active' : ''
                }`}
              >
                <Loader2 size={13} /> 3. 充值中
              </div>
              <div className={`redeem-step ${stepIndex >= 4 ? 'done' : ''}`}>
                <Check size={13} /> 4. 已完成
              </div>
            </div>

            {/* Rejected notice */}
            {card.status === 'failed' && (
              <div className="inline-alert error" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
                  <AlertCircle size={15} /> 上次提交未通过，请修改后重新提交
                </div>
                <div>{card.failReason || '请核对目标账号信息是否正确，或联系客服协助处理。'}</div>
              </div>
            )}

            {/* Form when unused or failed */}
            {(card.status === 'unused' || card.status === 'failed') && (
              <form
                onSubmit={handleRedeemSubmit}
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <div className="field">
                  <label htmlFor="redeem-target-account">目标充值账号 / 邮箱 *</label>
                  <input
                    id="redeem-target-account"
                    className="input"
                    type="text"
                    maxLength={160}
                    required
                    placeholder={card.redeemHint || '请填写需要充值的目标账号或邮箱（切勿填写密码）'}
                    value={targetAccount}
                    onChange={(e) => setTargetAccount(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="redeem-buyer-contact">您的微信号或邮箱 *</label>
                  <input
                    id="redeem-buyer-contact"
                    className="input"
                    type="text"
                    maxLength={100}
                    required
                    placeholder="用于充值进度通知与 30 天质保售后"
                    value={buyerContact}
                    onChange={(e) => setBuyerContact(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="redeem-buyer-note">补充备注（选填）</label>
                  <textarea
                    id="redeem-buyer-note"
                    className="textarea"
                    maxLength={300}
                    placeholder="例如：方便配合直充的时间段（切勿填写密码）"
                    value={buyerNote}
                    onChange={(e) => setBuyerNote(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  id="redeem-submit-btn"
                  className="btn btn-primary btn-block"
                  disabled={submitting}
                >
                  {submitting ? '正在提交...' : '确认提交兑换'}
                </button>
              </form>
            )}

            {/* Live Ticket Status View */}
            {['submitted', 'processing', 'completed'].includes(card.status) && (
              <>
                <div className="redeem-info-grid">
                  <div>
                    <div className="meta-label">充值目标账号</div>
                    <div className="meta-value">{card.targetAccount}</div>
                  </div>
                  <div>
                    <div className="meta-label">预留联系方式</div>
                    <div className="meta-value">{card.buyerContact}</div>
                  </div>
                  <div>
                    <div className="meta-label">提交时间</div>
                    <div className="meta-value">{formatTime(card.submittedAt)}</div>
                  </div>
                  <div>
                    <div className="meta-label">
                      {card.status === 'completed' ? '质保到期日' : '当前进度'}
                    </div>
                    <div className="meta-value mono" style={{ color: 'var(--brand)' }}>
                      {card.status === 'completed'
                        ? card.warrantyUntil || '30天质保生效中'
                        : card.status === 'processing'
                          ? '正在为您办理充值...'
                          : '排队等待店主核销'}
                    </div>
                  </div>
                </div>

                {card.buyerNote && (
                  <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                    提交备注：{card.buyerNote}
                  </div>
                )}

                {card.status === 'completed' && (
                  <div className="delivery-box">
                    <div className="delivery-box-head">
                      <span>兑换回执</span>
                      {card.receipt && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleCopy(card.receipt, 'receipt')}
                        >
                          {copiedKey === 'receipt' ? <Check size={13} /> : <Copy size={13} />}
                          {copiedKey === 'receipt' ? '已复制' : '复制回执'}
                        </button>
                      )}
                    </div>
                    <pre className="delivery-content">
                      {card.receipt || '已完成充值，请登录目标账号核对订阅状态。'}
                    </pre>
                  </div>
                )}

                <div className="order-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      onOpenChatWithText?.(
                        `你好，咨询一下我的兑换卡密 ${card.code}（${card.productName}，目标账号 ${card.targetAccount}），当前状态：${CARD_STATUS_LABELS[card.status] || card.status}。`
                      )
                    }
                  >
                    <MessageCircle size={14} /> 联系在线客服
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Compact bottom notice */}
      <div className="redeem-notice-bar">
        <span>
          {storeSettings?.redeemNotice ||
            '提交兑换后一般 5~15 分钟完成核销，可随时用同一卡密查询进度与质保到期日。'}
        </span>
        <button
          type="button"
          className="link-btn"
          onClick={() =>
            onOpenChatWithText?.(
              card ? `你好，关于卡密 ${card.code} 想咨询一下。` : '你好，卡密兑换遇到问题想咨询一下。'
            )
          }
        >
          联系客服
        </button>
      </div>
    </div>
  );
}
