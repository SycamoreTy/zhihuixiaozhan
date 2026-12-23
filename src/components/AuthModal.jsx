import React, { useState } from 'react';
import { X, Mail, Lock, User } from 'lucide-react';
import { api } from '../api.js';

export default function AuthModal({
  defaultTab = 'login',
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
      setError(tab === 'register' ? '请输入电子邮箱' : '请输入账号');
      return;
    }
    if (tab === 'register' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanId)) {
      setError('邮箱格式不正确');
      return;
    }
    if (password.length < 6) {
      setError('密码至少 6 位');
      return;
    }
    if (tab === 'register' && password !== confirmPassword) {
      setError('两次输入的密码不一致');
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
      setError(err.message || '操作失败，请重试');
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
      <div className="modal-card" style={{ maxWidth: 420 }}>
        <div className="modal-header">
          <h2 id="auth-modal-title" className="modal-title">
            {adminMode ? '店主后台登录' : tab === 'register' ? '邮箱注册' : '账号登录'}
          </h2>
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
                新用户注册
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
                    placeholder="不填则默认取邮箱前缀"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">
                {adminMode ? '管理员账号' : '电子邮箱'}
              </label>
              <div className="input-icon-wrap">
                <Mail size={15} className="input-icon" />
                <input
                  id="auth-email"
                  className="input input-with-icon"
                  type={tab === 'register' ? 'email' : 'text'}
                  maxLength={120}
                  required
                  placeholder={adminMode ? 'admin' : 'QQ / 163 / Gmail 等任意邮箱'}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="auth-password">密码</label>
              <div className="input-icon-wrap">
                <Lock size={15} className="input-icon" />
                <input
                  id="auth-password"
                  className="input input-with-icon"
                  type="password"
                  minLength={6}
                  maxLength={72}
                  required
                  placeholder={tab === 'register' ? '至少 6 位' : '请输入密码'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>

            {tab === 'register' && (
              <div className="field">
                <label htmlFor="auth-password-confirm">确认密码</label>
                <div className="input-icon-wrap">
                  <Lock size={15} className="input-icon" />
                  <input
                    id="auth-password-confirm"
                    className="input input-with-icon"
                    type="password"
                    minLength={6}
                    maxLength={72}
                    required
                    placeholder="再输入一次密码"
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
                ? '提交中...'
                : adminMode
                  ? '登录后台'
                  : tab === 'register'
                    ? '注册并继续'
                    : '登录'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
