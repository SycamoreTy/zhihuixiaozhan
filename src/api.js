async function request(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || `请求失败（${res.status}）`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getStorefront: () => request('/api/storefront'),
  getMe: () => request('/api/auth/me'),
  register: (payload) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  // Buyer orders
  getMyOrders: () => request('/api/orders'),
  createOrder: (payload) =>
    request('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
  updateMyOrderStatus: (id, status) =>
    request(`/api/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Public card-key redemption portal (no login needed)
  lookupCardKey: (code) =>
    request('/api/redeem/lookup', { method: 'POST', body: JSON.stringify({ code }) }),
  submitCardRedemption: (payload) =>
    request('/api/redeem/submit', { method: 'POST', body: JSON.stringify(payload) }),

  // Buyer live chat
  getMyChat: () => request('/api/chat'),
  sendCustomerMessage: (text) =>
    request('/api/chat/messages', { method: 'POST', body: JSON.stringify({ text }) }),
  markCustomerChatRead: () => request('/api/chat/read', { method: 'POST' }),

  // Admin
  getAdminOverview: () => request('/api/admin/overview'),
  adminUpdateOrder: (id, payload) =>
    request(`/api/admin/orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminIssueKeysForOrder: (id) =>
    request(`/api/admin/orders/${encodeURIComponent(id)}/issue-keys`, { method: 'POST' }),
  adminGenerateCardKeys: (payload) =>
    request('/api/admin/card-keys/batch', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateCardKey: (code, payload) =>
    request(`/api/admin/card-keys/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteCardKey: (code) =>
    request(`/api/admin/card-keys/${encodeURIComponent(code)}`, { method: 'DELETE' }),
  adminSaveUpstream: (id, payload) =>
    request(`/api/admin/upstreams/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminDeleteUpstream: (id) =>
    request(`/api/admin/upstreams/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminGetChatMessages: (ownerId) =>
    request(`/api/admin/chat/${encodeURIComponent(ownerId)}/messages`),
  adminReplyChat: (ownerId, text) =>
    request(`/api/admin/chat/${encodeURIComponent(ownerId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  adminSaveProduct: (id, payload) =>
    request(`/api/admin/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminDeleteProduct: (id) =>
    request(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminResetProducts: () => request('/api/admin/products/reset', { method: 'POST' }),
  adminSaveSettings: (payload) =>
    request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) }),
};

export function formatTime(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function extractFirstCardCode(text) {
  if (!text) return '';
  const match = String(text).match(/\b[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
  return match ? match[0] : '';
}

export function compressImageToDataUrl(file, maxDimension = 560, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取图片文件'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式无效'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 420000) {
          resolve(canvas.toDataURL('image/jpeg', 0.6));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
