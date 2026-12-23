import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, X, Send, Copy, Check, QrCode } from 'lucide-react';
import { api, formatTime } from '../api.js';

const QUICK_QUESTIONS = [
  '官方直充需要提供密码吗？',
  '付款后大概多久能发货？',
  '30天质保如果掉订阅怎么售后？',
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
      setErrMsg(err.message || '消息发送失败，请稍后重试。');
    } finally {
      setSending(false);
    }
  };

  const sendMessage = async (contentToSend) => {
    const body = (contentToSend ?? text).trim();
    if (!body) return;
    if (body.length > 1000) {
      setErrMsg('单条消息不能超过 1000 字。');
      return;
    }
    setErrMsg('');
    if (!user) {
      onRequireAuth?.({
        defaultTab: 'register',
        subtitle: '邮箱登录或注册后即可开启专属一对一实时客服对话',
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
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>在线客服 · 人工实时对接</div>
              <div style={{ fontSize: 12, color: '#a7d5c8' }}>
                {storeSettings?.serviceHours || '每日 09:00 - 23:30 实时在线'}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'rgba(255,255,255,0.14)', color: '#fff', padding: '5px 10px' }}
                onClick={() => setShowWechatCard((v) => !v)}
              >
                <QrCode size={13} /> 店主微信
              </button>
              <button
                type="button"
                aria-label="收起客服窗口"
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
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, color: 'var(--brand-hover)' }}>
                  店主微信号：<span className="mono">{storeSettings?.wechatId || '暂未配置'}</span>
                </div>
                <div style={{ color: 'var(--ink-secondary)' }}>添加微信方便发付款截图与下月续费提醒</div>
              </div>
              {storeSettings?.supportQrUrl ? (
                <img
                  src={storeSettings.supportQrUrl}
                  alt="客服微信二维码"
                  style={{ width: 62, height: 62, objectFit: 'contain', borderRadius: 6, background: '#fff' }}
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
                您好！欢迎光临{storeSettings?.storeName || '本店'}。有关 Go / Plus / Pro 100 官方直充、30天质保或已下单催发，直接在这里发消息给我即可实时沟通。
              </div>
            </div>

            {messages.map((m) => {
              const mine = m.senderRole === 'customer';
              return (
                <div key={m.id} className={`msg-row ${mine ? 'mine' : 'theirs'}`}>
                  <div className="msg-bubble">{m.text}</div>
                  <span className="msg-time">
                    {mine ? '我' : '店主客服'} · {formatTime(m.createdAt)}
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
              placeholder={user ? '输入消息，实时发给店主...' : '输入问题，点击发送时将快捷登录...'}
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
        <MessageCircle size={19} />
        <span>在线客服</span>
        {thread?.unreadByCustomer && <span className="fab-dot" aria-label="有未读客服回复" />}
      </button>
    </>
  );
}
