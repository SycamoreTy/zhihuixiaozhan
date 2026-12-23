import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Copy, Check, QrCode } from 'lucide-react';
import { api, formatTime } from '../api.js';

const QUICK_QUESTIONS = [
  '付款后多久发货？',
  '怎么查订单和卡密？',
  '质保售后怎么处理？',
];

export default function ChatWidget({
  isOpen,
  setIsOpen,
  prefillText,
  onClearPrefill,
  user,
  thread,
  messages,
  storeSettings,
  onRefreshChat,
  onRequireAuth,
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showWechatCard, setShowWechatCard] = useState(false);
  const [copiedWx, setCopiedWx] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    if (prefillText) {
      setText(prefillText);
      onClearPrefill?.();
    }
  }, [prefillText, onClearPrefill]);

  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages.length]);

  useEffect(() => {
    if (isOpen && user && thread?.unreadByCustomer) {
      api.markCustomerChatRead().then(() => onRefreshChat?.()).catch(() => {});
    }
  }, [isOpen, user, thread?.unreadByCustomer]);

  const deliverMessage = async (body) => {
    setErrMsg('');
    setSending(true);
    try {
      await api.sendCustomerMessage(body);
      setText('');
      await onRefreshChat?.();
    } catch (err) {
      setErrMsg(err.message || '发送失败，请重试');
    } finally {
      setSending(false);
    }
  };

  const sendMessage = async (contentToSend) => {
    const body = (contentToSend ?? text).trim();
    if (!body) return;
    if (body.length > 1000) {
      setErrMsg('单条消息不能超过 1000 字');
      return;
    }
    setErrMsg('');
    if (!user) {
      onRequireAuth?.({
        defaultTab: 'register',
        onSuccess: () => deliverMessage(body),
      });
      return;
    }
    await deliverMessage(body);
  };

  const handleCopyWechat = async () => {
    if (!storeSettings?.wechatId) return;
    try {
      await navigator.clipboard.writeText(storeSettings.wechatId);
      setCopiedWx(true);
      setTimeout(() => setCopiedWx(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <>
      {isOpen && (
        <aside className="chat-drawer" aria-label="在线客服对话">
          <div className="chat-drawer-head">
            <span style={{ fontWeight: 700, fontSize: 15 }}>在线客服</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'rgba(255,255,255,0.16)', color: '#fff', padding: '5px 10px' }}
                onClick={() => setShowWechatCard((v) => !v)}
              >
                <QrCode size={13} /> 店主微信
              </button>
              <button
                type="button"
                aria-label="关闭客服窗口"
                onClick={() => setIsOpen(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#fff',
                  padding: 4,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {showWechatCard && (
            <div
              style={{
                padding: '12px 14px',
                background: '#f0faf6',
                borderBottom: '1px solid var(--brand-border)',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ fontWeight: 600, color: 'var(--brand-hover)' }}>
                微信：<span className="mono">{storeSettings?.wechatId || '暂未设置'}</span>
              </div>
              {storeSettings?.supportQrUrl ? (
                <img
                  src={storeSettings.supportQrUrl}
                  alt="客服微信二维码"
                  style={{ width: 64, height: 64, objectFit: 'contain', borderRadius: 6, background: '#fff' }}
                />
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyWechat}>
                  {copiedWx ? <Check size={13} /> : <Copy size={13} />}
                  {copiedWx ? '已复制' : '复制'}
                </button>
              )}
            </div>
          )}

          <div className="quick-chips">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                className="quick-chip"
                disabled={sending}
                onClick={() => sendMessage(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <div className="chat-messages">
            <div className="msg-row theirs">
              <div className="msg-bubble">
                你好，请问有什么可以帮您？催单请直接发订单号。
              </div>
            </div>

            {messages.map((m) => {
              const mine = m.senderRole === 'customer';
              return (
                <div key={m.id} className={`msg-row ${mine ? 'mine' : 'theirs'}`}>
                  <div className="msg-bubble">{m.text}</div>
                  <span className="msg-time">
                    {mine ? '我' : '客服'} · {formatTime(m.createdAt)}
                  </span>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {errMsg && (
            <div style={{ padding: '8px 12px', background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 12 }}>
              {errMsg}
            </div>
          )}

          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              id="chat-widget-input"
              className="input"
              style={{ padding: '8px 12px' }}
              maxLength={1000}
              placeholder="输入消息..."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <button
              type="submit"
              id="chat-widget-send-btn"
              className="btn btn-primary btn-sm"
              disabled={sending || !text.trim()}
            >
              <Send size={15} />
            </button>
          </form>
        </aside>
      )}

      <button
        type="button"
        id="chat-fab-btn"
        className="chat-fab"
        onClick={() => setIsOpen((v) => !v)}
        aria-label="打开在线客服"
      >
        <MessageCircle size={18} />
        <span>在线客服</span>
        {thread?.unreadByCustomer && <span className="fab-dot" aria-label="有未读消息" />}
      </button>
    </>
  );
}
