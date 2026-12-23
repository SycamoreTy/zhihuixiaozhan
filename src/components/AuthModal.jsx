import React, { useState } from 'react';
import { X, Mail, Lock, User } from 'lucide-react';
import { api } from '../api.js';

export default function AuthModal({
  defaultTab = 'login',
  subtitle,
  adminMode = false,
  onClose,
  onSuccess,
}) {
  const [tab, setTab] = useState(adminMode ? 'login' : defaultTab);
  const [identifier, setIdentifier] = useState(adminMode ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError(tab === 'register' ? '请输入电子邮箱。' : '请输入邮箱或管理员账号。');
      return;
    }
    if (tab === 'register' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanId)) {
      setError('请输入有效的电子邮箱地址（支持 QQ / 163 / Gmail 等）。');
      return;
    }
    if (password.length < 6) {
      setError('密码长度至少需要 6 位。');
      return;
    }
    if (tab === 'register' && password !== confirmPassword) {
      setError('两次输入的密码不一致，请核对。');
      return;
    }

    setBusy(true);
    try {
      const res =
        tab === 'register'
          ? await api.register({ email: cleanId, password, displayName })
          : await api.login({ email: cleanId, password });
      onSuccess?.(res.user);
    } catch (err) {
      setError(err.message || '操作失败，请重试。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 70 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="modal-card" style={{ maxWidth: 440 }}>
        <div className="modal-header">
          <div>
            <h2 id="auth-modal-title" className="modal-title">
              {adminMode ? '店主管理后台登录' : tab === 'register' ? '邮箱快捷注册' : '账号登录'}
            </h2>
            {subtitle && (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                {subtitle}
              </div>
            )}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭窗口">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {!adminMode && (
            <div className="auth-tab-bar">
              <button
                type="button"
                id="auth-tab-login"
                className={`auth-tab-btn ${tab === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setTab('login');
                  setError('');
                }}
              >
                邮箱登录
              </button>
              <button
                type="button"
                id="auth-tab-register"
                className={`auth-tab-btn ${tab === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setTab('register');
                  setError('');
                }}
              >
                邮箱注册（QQ / 163）
              </button>
            </div>
          )}

          {error && (
            <div className="inline-alert error" style={{ marginBottom: 0 }}>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            {tab === 'register' && (
              <div className="field">
                <label htmlFor="auth-name">昵称（选填）</label>
                <div className="input-icon-wrap">
                  <User size={15} className="input-icon" />
                  <input
                    id="auth-name"
                    className="input input-with-icon"
                    type="text"
                    maxLength={80}
                    placeholder="例如：张同学（不填默认使用邮箱前缀）"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">
                {adminMode ? '管理员账号 *' : tab === 'register' ? '电子邮箱 *' : '电子邮箱 / 管理员账号 *'}
              </label>
              <div className="input-icon-wrap">
                <Mail size={15} className="input-icon" />
                <input
                  id="auth-email"
                  className="input input-with-icon"
                  type={tab === 'register' ? 'email' : 'text'}
                  maxLength={120}
                  required
                  placeholder={
                    adminMode
                      ? '请输入后台管理员用户名（默认 admin）'
                      : '支持 QQ / 163 / Gmail 等任意邮箱'
                  }
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="auth-password">密码 *</label>
              <div className="input-icon-wrap">
                <Lock size={15} className="input-icon" />
                <input
                  id="auth-password"
                  className="input input-with-icon"
                  type="password"
                  minLength={6}
                  maxLength={72}
                  required
                  placeholder={tab === 'register' ? '请设置至少 6 位密码' : '请输入密码'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            {tab === 'register' && (
              <div className="field">
                <label htmlFor="auth-password-confirm">确认密码 *</label>
                <div className="input-icon-wrap">
                  <Lock size={15} className="input-icon" />
                  <input
                    id="auth-password-confirm"
                    className="input input-with-icon"
                    type="password"
                    minLength={6}
                    maxLength={72}
                    required
                    placeholder="请再次输入密码"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              id="auth-submit-btn"
              className="btn btn-primary btn-block"
              disabled={busy}
            >
              {busy
                ? '正在提交...'
                : adminMode
                  ? '登录店主管理后台'
                  : tab === 'register'
                    ? '立即注册并继续'
                    : '登录并继续'}
            </button>
          </form>

          <div style={{ fontSize: 12, color: 'var(--ink-muted)', textAlign: 'center' }}>
            {adminMode
              ? '管理员账号与密码在 Render 环境变量 ADMIN_USERNAME / ADMIN_PASSWORD 中配置。'
              : '国内网络直连秒登，无需外部账号。登录后订单与卡密将永久安全绑定到您的账号。'}
          </div>
        </div>
      </div>
    </div>
  );
}
