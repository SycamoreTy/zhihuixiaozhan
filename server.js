import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createStore,
  generateOrderNo,
  hashPassword,
  randomId,
  verifyPassword,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SESSION_COOKIE = 'zhihui_sid';
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

function resolveAdminCredentials() {
  const username = (process.env.ADMIN_USERNAME || 'admin').trim();
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length >= 6) {
    return { username, password: process.env.ADMIN_PASSWORD.trim(), generated: false };
  }
  const dataDir = path.join(__dirname, 'data');
  const bootstrapPath = path.join(dataDir, 'admin-bootstrap.txt');
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(bootstrapPath)) {
    const content = fs.readFileSync(bootstrapPath, 'utf8').trim();
    const match = content.match(/password=(.+)/);
    if (match) {
      return { username, password: match[1].trim(), generated: true };
    }
  }
  const generatedPw = crypto.randomBytes(9).toString('base64url');
  fs.writeFileSync(bootstrapPath, `username=${username}\npassword=${generatedPw}\n`, 'utf8');
  return { username, password: generatedPw, generated: true };
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const map = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      map[k] = decodeURIComponent(v);
    }
  }
  return map;
}

function setSessionCookie(res, token, maxAgeDays = 30) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeDays * 86400}`,
  ];
  if (IS_PROD) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (IS_PROD) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function sanitizeImageSource(val) {
  if (typeof val !== 'string') return '';
  const s = val.trim();
  if (!s) return '';
  if (s.startsWith('https://') && s.length <= 2048) return s;
  if (
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) &&
    s.length <= 450000
  ) {
    return s;
  }
  return '';
}

const adminCreds = resolveAdminCredentials();
const store = await createStore();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Attach session if present
app.use(async (req, _res, next) => {
  try {
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE];
    req.session = token ? await store.getSession(token) : null;
  } catch {
    req.session = null;
  }
  next();
});

function requireAuth(req, res, next) {
  if (!req.session) {
    return res.status(401).json({ error: '请先登录或注册账号。' });
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.session || req.session.role !== 'admin') {
    return res.status(403).json({ error: '需要店主管理员权限。' });
  }
  return next();
}

// Health check (also suitable for free UptimeRobot keep-alive ping)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    storageMode: store.mode,
    onRender: Boolean(process.env.RENDER),
  });
});

// Public storefront catalog & settings
app.get('/api/storefront', async (_req, res) => {
  try {
    const [products, settings] = await Promise.all([
      store.listProducts(false),
      store.getSettings(),
    ]);
    res.json({ products, settings });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '加载商品信息失败，请稍后重试。' });
  }
});

// Auth endpoints
app.get('/api/auth/me', (req, res) => {
  if (!req.session) {
    return res.json({ user: null });
  }
  return res.json({
    user: {
      id: req.session.userId,
      username: req.session.username,
      email: req.session.email,
      displayName: req.session.displayName,
      role: req.session.role,
    },
  });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rawName = String(req.body?.displayName || '').trim();

    if (!email || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: '请输入有效的电子邮箱地址（支持 QQ / 163 / Gmail 等）。' });
    }
    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({ error: '密码长度需在 6~72 位之间。' });
    }
    const existing = await store.findUserByIdentifier(email);
    if (existing) {
      return res.status(409).json({ error: '该邮箱已注册，请直接切换到「邮箱登录」。' });
    }

    const displayName = (rawName || email.split('@')[0] || '买家').slice(0, 80);
    const user = await store.createUser({
      username: email,
      email,
      displayName,
      passwordHash: hashPassword(password),
      role: 'customer',
    });

    const session = await store.createSession({
      userId: user.id,
      role: 'customer',
      username: user.username,
      email: user.email,
      displayName: user.displayName,
    });
    setSessionCookie(res, session.token);

    return res.status(201).json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
      },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '注册失败，请稍后重试。' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const identifier = String(req.body?.email || req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!identifier || !password) {
      return res.status(400).json({ error: '请输入账号和密码。' });
    }

    // Check admin credentials first
    if (
      identifier.toLowerCase() === adminCreds.username.toLowerCase() &&
      password.length === adminCreds.password.length &&
      crypto.timingSafeEqual(Buffer.from(password), Buffer.from(adminCreds.password))
    ) {
      const session = await store.createSession({
        userId: 'admin_root',
        role: 'admin',
        username: adminCreds.username,
        email: `${adminCreds.username}@store.local`,
        displayName: '店主管理员',
      });
      setSessionCookie(res, session.token);
      return res.json({
        user: {
          id: session.userId,
          username: session.username,
          email: session.email,
          displayName: session.displayName,
          role: 'admin',
        },
      });
    }

    const user = await store.findUserByIdentifier(identifier);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: '邮箱或密码不正确，请核对后重试。' });
    }

    const session = await store.createSession({
      userId: user.id,
      role: user.role,
      username: user.username,
      email: user.email,
      displayName: user.displayName,
    });
    setSessionCookie(res, session.token);

    return res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
      },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '登录失败，请稍后重试。' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  if (req.session?.token) {
    await store.deleteSession(req.session.token);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// Buyer orders
app.get('/api/orders', requireAuth, async (req, res) => {
  try {
    const orders = await store.listOrdersByOwner(req.session.userId);
    res.json({ orders });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '查询订单失败。' });
  }
});

app.post('/api/orders', requireAuth, async (req, res) => {
  try {
    const productId = String(req.body?.productId || '').trim();
    const contact = String(req.body?.contact || '').trim();
    const note = String(req.body?.note || '').trim().slice(0, 300);
    const paymentMethod = req.body?.paymentMethod === 'alipay' ? 'alipay' : 'wechat';
    const quantity = Math.max(1, Math.min(10, Math.round(Number(req.body?.quantity || 1))));

    if (!contact || contact.length > 100) {
      return res.status(400).json({ error: '请填写有效的微信号或邮箱（1~100字）。' });
    }
    const product = await store.getProduct(productId);
    if (!product || product.active === false) {
      return res.status(404).json({ error: '所选商品不存在或已下架。' });
    }

    const now = new Date().toISOString();
    const unitPrice = Number(product.price);
    const totalPrice = Number((unitPrice * quantity).toFixed(2));
    const order = {
      id: randomId('ord_'),
      orderNo: generateOrderNo(),
      ownerId: req.session.userId,
      buyerEmail: req.session.email,
      buyerName: req.session.displayName,
      contact,
      note,
      productId: product.id,
      productName: product.name,
      category: product.category,
      quantity,
      unitPrice,
      totalPrice,
      paymentMethod,
      status: 'pending_payment',
      deliveryContent: '',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    };

    await store.createOrder(order);
    return res.status(201).json({ order });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '提交订单失败，请稍后重试。' });
  }
});

app.patch('/api/orders/:id/status', requireAuth, async (req, res) => {
  try {
    const order = await store.getOrderById(req.params.id);
    if (!order || order.ownerId !== req.session.userId) {
      return res.status(404).json({ error: '未找到该订单。' });
    }
    const nextStatus = String(req.body?.status || '');
    if (order.status !== 'pending_payment' || !['paid_reviewing', 'cancelled'].includes(nextStatus)) {
      return res.status(400).json({ error: '当前订单状态不可执行该操作。' });
    }
    const updated = await store.updateOrder(order.id, {
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
    return res.json({ order: updated });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '更新订单状态失败。' });
  }
});

// Buyer live support chat
app.get('/api/chat', requireAuth, async (req, res) => {
  try {
    const [thread, messages] = await Promise.all([
      store.getChatThread(req.session.userId),
      store.listChatMessages(req.session.userId),
    ]);
    res.json({ thread, messages });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '加载客服消息失败。' });
  }
});

app.post('/api/chat/messages', requireAuth, async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (!text || text.length > 1000) {
      return res.status(400).json({ error: '消息内容需在 1~1000 字之间。' });
    }
    const now = new Date().toISOString();
    const ownerId = req.session.userId;
    const existing = await store.getChatThread(ownerId);

    const thread = await store.upsertChatThread({
      ownerId,
      customerName: req.session.displayName,
      customerEmail: req.session.email,
      lastMessage: text.slice(0, 300),
      lastSenderRole: 'customer',
      unreadByAdmin: true,
      unreadByCustomer: false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });

    const message = await store.addChatMessage({
      id: randomId('msg_'),
      ownerId,
      senderId: ownerId,
      senderName: req.session.displayName,
      senderRole: 'customer',
      text,
      createdAt: now,
    });

    return res.status(201).json({ thread, message });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '发送消息失败。' });
  }
});

app.post('/api/chat/read', requireAuth, async (req, res) => {
  try {
    const existing = await store.getChatThread(req.session.userId);
    if (existing && existing.unreadByCustomer) {
      await store.upsertChatThread({
        ...existing,
        unreadByCustomer: false,
      });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '更新已读状态失败。' });
  }
});

// Admin APIs
app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  try {
    const [orders, threads, products, settings] = await Promise.all([
      store.listAllOrders(),
      store.listAllChatThreads(),
      store.listProducts(true),
      store.getSettings(),
    ]);
    res.json({
      orders,
      threads,
      products,
      settings,
      storageMode: store.mode,
      onRender: Boolean(process.env.RENDER),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '加载后台数据失败。' });
  }
});

app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  try {
    const existing = await store.getOrderById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: '订单不存在。' });
    }
    const status = String(req.body?.status || existing.status);
    if (!['pending_payment', 'paid_reviewing', 'fulfilled', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: '无效的订单状态。' });
    }
    const deliveryContent = String(req.body?.deliveryContent ?? existing.deliveryContent ?? '').slice(0, 1000);
    const adminNote = String(req.body?.adminNote ?? existing.adminNote ?? '').slice(0, 500);
    const updated = await store.updateOrder(existing.id, {
      status,
      deliveryContent,
      adminNote,
      updatedAt: new Date().toISOString(),
    });
    return res.json({ order: updated });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '更新订单失败。' });
  }
});

app.get('/api/admin/chat/:ownerId/messages', requireAdmin, async (req, res) => {
  try {
    const ownerId = req.params.ownerId;
    const [thread, messages] = await Promise.all([
      store.getChatThread(ownerId),
      store.listChatMessages(ownerId),
    ]);
    if (thread && thread.unreadByAdmin) {
      await store.upsertChatThread({ ...thread, unreadByAdmin: false });
    }
    res.json({ messages });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '读取聊天记录失败。' });
  }
});

app.post('/api/admin/chat/:ownerId/reply', requireAdmin, async (req, res) => {
  try {
    const ownerId = req.params.ownerId;
    const text = String(req.body?.text || '').trim();
    if (!text || text.length > 1000) {
      return res.status(400).json({ error: '回复内容需在 1~1000 字之间。' });
    }
    const existing = await store.getChatThread(ownerId);
    if (!existing) {
      return res.status(404).json({ error: '客户会话不存在。' });
    }
    const now = new Date().toISOString();
    const message = await store.addChatMessage({
      id: randomId('msg_'),
      ownerId,
      senderId: 'admin_root',
      senderName: '店主客服',
      senderRole: 'admin',
      text,
      createdAt: now,
    });
    const thread = await store.upsertChatThread({
      ...existing,
      lastMessage: text.slice(0, 300),
      lastSenderRole: 'admin',
      unreadByAdmin: false,
      unreadByCustomer: true,
      updatedAt: now,
    });
    return res.status(201).json({ message, thread });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '发送回复失败。' });
  }
});

app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(id)) {
      return res.status(400).json({ error: '商品 ID 只能包含字母、数字、下划线或短横线。' });
    }
    const body = req.body || {};
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0 || price > 100000) {
      return res.status(400).json({ error: '售价必须为大于 0 的有效数字。' });
    }
    const features = Array.isArray(body.features)
      ? body.features.map((s) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 10)
      : [];
    const product = {
      id,
      category: String(body.category || 'OpenAI').trim().slice(0, 40) || 'OpenAI',
      name: String(body.name || '').trim().slice(0, 80),
      subtitle: String(body.subtitle || '').trim().slice(0, 160),
      badge: String(body.badge || '').trim().slice(0, 40),
      price,
      originalPrice: Number.isFinite(Number(body.originalPrice))
        ? Number(body.originalPrice)
        : price,
      duration: String(body.duration || '1 个月（30天）').trim().slice(0, 30),
      warranty: String(body.warranty || '30天稳定质保').trim().slice(0, 40),
      deliveryMethod: String(body.deliveryMethod || '人工直充 / 自助卡密发货').trim().slice(0, 60),
      features,
      active: body.active !== false,
      sortOrder: Math.max(0, Math.min(1000, Math.round(Number(body.sortOrder || 1)))),
      updatedAt: new Date().toISOString(),
    };
    if (!product.name) {
      return res.status(400).json({ error: '商品名称不能为空。' });
    }
    await store.upsertProduct(product);
    return res.json({ product });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '保存商品失败。' });
  }
});

app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    await store.deleteProduct(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '删除商品失败。' });
  }
});

app.post('/api/admin/products/reset', requireAdmin, async (_req, res) => {
  try {
    await store.resetDefaultProducts();
    const products = await store.listProducts(true);
    res.json({ products });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '重置商品失败。' });
  }
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const settings = {
      storeName: String(body.storeName || '智慧小站').trim().slice(0, 60) || '智慧小站',
      announcement: String(body.announcement || '').trim().slice(0, 240),
      serviceHours: String(body.serviceHours || '').trim().slice(0, 80),
      wechatId: String(body.wechatId || '').trim().slice(0, 64),
      wechatQrUrl: sanitizeImageSource(body.wechatQrUrl || ''),
      alipayQrUrl: sanitizeImageSource(body.alipayQrUrl || ''),
      supportQrUrl: sanitizeImageSource(body.supportQrUrl || ''),
      paymentNote: String(body.paymentNote || '').trim().slice(0, 300),
      updatedAt: new Date().toISOString(),
    };
    await store.saveSettings(settings);
    return res.json({ settings });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '保存店铺设置失败。' });
  }
});

// Serve static Vite build & SPA fallback
const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));

app.get('*', (_req, res) => {
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(503).send('Storefront build not ready.');
  }
});

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.RENDER || process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`AI Membership Store listening on http://localhost:${PORT} (storage: ${store.mode})`);
  console.log(`Admin login username: ${adminCreds.username}`);
  if (adminCreds.generated) {
    console.log('Generated bootstrap admin password saved to data/admin-bootstrap.txt');
  }
});
