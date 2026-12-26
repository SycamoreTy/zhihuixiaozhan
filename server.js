import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createStore,
  deriveProductCodeTag,
  generateCardCode,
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

function createRateLimiter({ windowMs, max }) {
  const buckets = new Map();
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const record = buckets.get(ip);
    if (!record || now > record.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      if (buckets.size > 2000) {
        for (const [k, v] of buckets.entries()) {
          if (now > v.resetAt) buckets.delete(k);
        }
      }
      return next();
    }
    if (record.count >= max) {
      return res.status(429).json({ error: '请求过于频繁，请稍后再试。' });
    }
    record.count += 1;
    return next();
  };
}

function toPublicProduct(p) {
  return {
    id: p.id,
    category: p.category,
    name: p.name,
    subtitle: p.subtitle || '',
    badge: p.badge || '',
    price: p.price,
    originalPrice: p.originalPrice || 0,
    duration: p.duration,
    warranty: p.warranty,
    deliveryMethod: p.deliveryMethod,
    redeemHint: p.redeemHint || '',
    features: Array.isArray(p.features) ? p.features : [],
    active: p.active !== false,
    sortOrder: p.sortOrder || 1,
    updatedAt: p.updatedAt,
  };
}

function toPublicCardKey(k, productFallback = null) {
  return {
    code: k.code,
    status: k.status,
    productId: k.productId,
    productName: k.productName,
    category: k.category,
    duration: k.duration,
    warranty: k.warranty,
    deliveryMethod: k.deliveryMethod,
    redeemHint:
      k.redeemHint ||
      productFallback?.redeemHint ||
      '请填写需要充值的目标账号或邮箱（切勿填写密码）',
    targetAccount: k.targetAccount || '',
    buyerContact: k.buyerContact || '',
    buyerNote: k.buyerNote || '',
    receipt: k.receipt || '',
    failReason: k.failReason || '',
    warrantyUntil: k.warrantyUntil || '',
    createdAt: k.createdAt,
    submittedAt: k.submittedAt || '',
    completedAt: k.completedAt || '',
    updatedAt: k.updatedAt || k.createdAt,
  };
}

function defaultWarrantyDate(days = 30) {
  const dt = new Date(Date.now() + days * 86400000);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function resolveActiveUpstream(preferredId) {
  const upstreams = await store.listUpstreams();
  const active = upstreams.filter((u) => u.active !== false);
  if (preferredId) {
    const matched = active.find((u) => u.id === preferredId);
    if (matched) return matched;
  }
  return active.find((u) => u.isDefault) || active[0] || { id: 'up_default', name: '默认人工核销渠道' };
}

const adminCreds = resolveAdminCredentials();
const store = await createStore();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const authRateLimit = createRateLimiter({ windowMs: 60_000, max: 30 });
const redeemRateLimit = createRateLimiter({ windowMs: 60_000, max: 30 });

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

// Health check (zero DB queries so UptimeRobot does not wake Neon)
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
    res.json({
      products: products.map(toPublicProduct),
      settings,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: '加载商品信息失败，请稍后重试。' });
  }
});

// Public Card-Key Redemption Portal APIs (no login required — secret code authenticates ticket)
app.post('/api/redeem/lookup', redeemRateLimit, async (req, res) => {
  try {
    const rawCode = String(req.body?.code || '').trim().toUpperCase();
    if (!rawCode || rawCode.length < 6 || rawCode.length > 64) {
      return res.status(400).json({ error: '请输入有效的卡密编码。' });
    }
    const card = await store.getCardKey(rawCode);
    if (!card) {
      return res.status(404).json({ error: '未找到该卡密，请核对是否有空格或拼写错误。' });
    }
    if (card.status === 'void') {
      return res.status(410).json({ error: '该卡密已作废，请联系客服核实。' });
    }
    const prod = await store.getProduct(card.productId);
    return res.json({ card: toPublicCardKey(card, prod) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '查询卡密失败，请稍后重试。' });
  }
});

app.post('/api/redeem/submit', redeemRateLimit, async (req, res) => {
  try {
    const rawCode = String(req.body?.code || '').trim().toUpperCase();
    const targetAccount = String(req.body?.targetAccount || '').trim().slice(0, 160);
    const buyerContact = String(req.body?.buyerContact || '').trim().slice(0, 100);
    const buyerNote = String(req.body?.buyerNote || '').trim().slice(0, 300);

    if (!rawCode) {
      return res.status(400).json({ error: '请提供卡密编码。' });
    }
    if (!targetAccount) {
      return res.status(400).json({ error: '请填写需要充值的目标账号或邮箱。' });
    }
    if (!buyerContact) {
      return res.status(400).json({ error: '请填写联系微信号或常用邮箱，方便售后通知。' });
    }

    const card = await store.getCardKey(rawCode);
    if (!card) {
      return res.status(404).json({ error: '卡密不存在，请检查拼写。' });
    }
    if (card.status === 'void') {
      return res.status(410).json({ error: '该卡密已作废，无法兑换。' });
    }
    if (!['unused', 'failed'].includes(card.status)) {
      return res.status(409).json({ error: '该卡密已提交过兑换，请直接查看当前处理进度。' });
    }

    const prod = await store.getProduct(card.productId);
    // Dynamically route to the currently active upstream at redemption time!
    // Switching upstream later seamlessly routes all unredeemed keys to the new supplier.
    const upstream = await resolveActiveUpstream(prod?.upstreamId || card.upstreamId);
    const now = new Date().toISOString();

    const updated = await store.updateCardKey(card.code, {
      status: 'submitted',
      targetAccount,
      buyerContact,
      buyerNote,
      failReason: '',
      upstreamId: upstream.id,
      upstreamName: upstream.name,
      submittedAt: now,
      updatedAt: now,
    });

    return res.json({ card: toPublicCardKey(updated, prod) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '提交兑换失败，请稍后重试。' });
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

app.post('/api/auth/register', authRateLimit, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rawName = String(req.body?.displayName || '').trim();

    if (!email || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: '请输入有效的电子邮箱地址。' });
    }
    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({ error: '密码长度需在 6~72 位之间。' });
    }
    const existing = await store.findUserByIdentifier(email);
    if (existing) {
      return res.status(409).json({ error: '该邮箱已注册，请直接登录。' });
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

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  try {
    const identifier = String(req.body?.email || req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!identifier || !password) {
      return res.status(400).json({ error: '请输入账号和密码。' });
    }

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
        displayName: '店主',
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
      return res.status(401).json({ error: '账号或密码不正确。' });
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
      return res.status(400).json({ error: '请填写有效的微信号或邮箱。' });
    }
    const product = await store.getProduct(productId);
    if (!product || product.active === false) {
      return res.status(404).json({ error: '所选商品不存在或已下架。' });
    }

    const now = new Date().toISOString();
    const unitPrice = Number(product.price);
    const totalPrice = Number((unitPrice * quantity).toFixed(2));
    const unitCost = Number(product.costPrice || 0);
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
      unitCost,
      paymentMethod,
      status: 'pending_payment',
      deliveryContent: '',
      issuedCardCodes: [],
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
    const [orders, threads, products, settings, cardKeys, upstreams] = await Promise.all([
      store.listAllOrders(),
      store.listAllChatThreads(),
      store.listProducts(true),
      store.getSettings(),
      store.listCardKeys(),
      store.listUpstreams(),
    ]);
    res.json({
      orders,
      threads,
      products,
      settings,
      cardKeys,
      upstreams,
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
    const deliveryContent = String(req.body?.deliveryContent ?? existing.deliveryContent ?? '').slice(0, 1500);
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

// One-click generate self-hosted card key(s) for an existing store order and mark fulfilled
app.post('/api/admin/orders/:id/issue-keys', requireAdmin, async (req, res) => {
  try {
    const order = await store.getOrderById(req.params.id);
    if (!order) {
      return res.status(404).json({ error: '订单不存在。' });
    }
    const product = await store.getProduct(order.productId);
    const upstream = await resolveActiveUpstream(product?.upstreamId);
    const count = Math.max(1, Math.min(10, Number(order.quantity || 1)));
    const tag = deriveProductCodeTag(product || { id: order.productId });
    const now = new Date().toISOString();
    const origin = `${req.protocol}://${req.get('host')}`;

    const generated = [];
    for (let i = 0; i < count; i += 1) {
      let code = generateCardCode('ZH', tag);
      while (await store.getCardKey(code)) {
        code = generateCardCode('ZH', tag);
      }
      generated.push({
        code,
        status: 'unused',
        productId: order.productId,
        productName: order.productName,
        category: order.category,
        duration: product?.duration || '1个月',
        warranty: product?.warranty || '30天质保',
        deliveryMethod: product?.deliveryMethod || '官方直充',
        redeemHint: product?.redeemHint || '',
        price: Number(order.unitPrice || product?.price || 0),
        costPrice: Number(product?.costPrice || order.unitCost || 0),
        batchLabel: `站内订单 ${order.orderNo}`,
        orderNo: order.orderNo,
        upstreamId: upstream.id,
        upstreamName: upstream.name,
        targetAccount: '',
        buyerContact: order.contact || '',
        buyerNote: '',
        receipt: '',
        failReason: '',
        warrantyUntil: '',
        upstreamOrderRef: '',
        createdAt: now,
        submittedAt: '',
        completedAt: '',
        updatedAt: now,
      });
    }

    await store.createCardKeys(generated);

    const lines = generated.map(
      (k, idx) =>
        `${count > 1 ? `卡密 ${idx + 1}：` : '兑换卡密：'}${k.code}\n兑换链接：${origin}/redeem?code=${encodeURIComponent(k.code)}`
    );
    const deliveryContent = lines.join('\n\n');
    const prevIssued = Array.isArray(order.issuedCardCodes) ? order.issuedCardCodes : [];

    const updatedOrder = await store.updateOrder(order.id, {
      status: 'fulfilled',
      deliveryContent,
      issuedCardCodes: [...prevIssued, ...generated.map((k) => k.code)],
      adminNote:
        order.adminNote ||
        `打开兑换链接输入卡密提交充值账号即可，享 ${product?.warranty || '30天质保'}。`,
      updatedAt: now,
    });

    return res.status(201).json({ order: updatedOrder, keys: generated });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '自动签发卡密失败。' });
  }
});

// Admin Card-Key batch generation & redemption fulfillment
app.post('/api/admin/card-keys/batch', requireAdmin, async (req, res) => {
  try {
    const productId = String(req.body?.productId || '').trim();
    const count = Math.max(1, Math.min(100, Math.round(Number(req.body?.count || 1))));
    const prefix = String(req.body?.prefix || 'ZH').trim();
    const batchLabel = String(req.body?.batchLabel || '').trim().slice(0, 60);

    const product = await store.getProduct(productId);
    if (!product) {
      return res.status(404).json({ error: '请选择有效的商品。' });
    }
    const upstream = await resolveActiveUpstream(req.body?.upstreamId || product.upstreamId);
    const tag = deriveProductCodeTag(product);
    const now = new Date().toISOString();

    const costPrice =
      req.body?.costPrice !== undefined && req.body?.costPrice !== ''
        ? Math.max(0, Number(req.body.costPrice) || 0)
        : Number(product.costPrice || 0);

    const keys = [];
    const seen = new Set();
    for (let i = 0; i < count; i += 1) {
      let code = generateCardCode(prefix, tag);
      while (seen.has(code) || (await store.getCardKey(code))) {
        code = generateCardCode(prefix, tag);
      }
      seen.add(code);
      keys.push({
        code,
        status: 'unused',
        productId: product.id,
        productName: product.name,
        category: product.category,
        duration: product.duration,
        warranty: product.warranty,
        deliveryMethod: product.deliveryMethod,
        redeemHint: product.redeemHint || '',
        price: Number(product.price),
        costPrice,
        batchLabel: batchLabel || `${product.category}-${product.name}`,
        orderNo: '',
        upstreamId: upstream.id,
        upstreamName: upstream.name,
        targetAccount: '',
        buyerContact: '',
        buyerNote: '',
        receipt: '',
        failReason: '',
        warrantyUntil: '',
        upstreamOrderRef: '',
        createdAt: now,
        submittedAt: '',
        completedAt: '',
        updatedAt: now,
      });
    }

    await store.createCardKeys(keys);
    return res.status(201).json({ keys });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '批量生成卡密失败。' });
  }
});

app.patch('/api/admin/card-keys/:code', requireAdmin, async (req, res) => {
  try {
    const existing = await store.getCardKey(req.params.code);
    if (!existing) {
      return res.status(404).json({ error: '卡密不存在。' });
    }
    const status = String(req.body?.status || existing.status);
    if (!['unused', 'submitted', 'processing', 'completed', 'failed', 'void'].includes(status)) {
      return res.status(400).json({ error: '无效的卡密状态。' });
    }

    const now = new Date().toISOString();
    const patch = {
      status,
      updatedAt: now,
    };

    if (req.body?.receipt !== undefined) {
      patch.receipt = String(req.body.receipt).slice(0, 1200);
    }
    if (req.body?.failReason !== undefined) {
      patch.failReason = String(req.body.failReason).slice(0, 400);
    }
    if (req.body?.upstreamOrderRef !== undefined) {
      patch.upstreamOrderRef = String(req.body.upstreamOrderRef).slice(0, 120);
    }
    if (req.body?.upstreamId !== undefined) {
      const up = await resolveActiveUpstream(req.body.upstreamId);
      patch.upstreamId = up.id;
      patch.upstreamName = up.name;
    }
    if (req.body?.warrantyUntil !== undefined) {
      patch.warrantyUntil = String(req.body.warrantyUntil).trim().slice(0, 30);
    } else if (status === 'completed' && !existing.warrantyUntil) {
      patch.warrantyUntil = defaultWarrantyDate(30);
    }
    if (status === 'completed' && !existing.completedAt) {
      patch.completedAt = now;
    }
    if (status === 'completed') {
      patch.failReason = '';
    }

    const updated = await store.updateCardKey(existing.code, patch);
    return res.json({ card: updated });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '更新卡密状态失败。' });
  }
});

app.delete('/api/admin/card-keys/:code', requireAdmin, async (req, res) => {
  try {
    const existing = await store.getCardKey(req.params.code);
    if (!existing) {
      return res.status(404).json({ error: '卡密不存在。' });
    }
    if (!['unused', 'void'].includes(existing.status)) {
      return res.status(400).json({ error: '已进入兑换或已完成的卡密不可删除，请先保留核销记录。' });
    }
    await store.deleteCardKey(existing.code);
    return res.json({ ok: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '删除卡密失败。' });
  }
});

// Admin Upstream Channel management
app.put('/api/admin/upstreams/:id', requireAdmin, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(id)) {
      return res.status(400).json({ error: '渠道 ID 格式不正确。' });
    }
    const name = String(req.body?.name || '').trim().slice(0, 60);
    if (!name) {
      return res.status(400).json({ error: '渠道名称不能为空。' });
    }
    const now = new Date().toISOString();
    const upstream = {
      id,
      name,
      type: req.body?.type === 'api' ? 'api' : 'manual',
      sourceUrl: String(req.body?.sourceUrl || '').trim().slice(0, 300),
      apiEndpoint: String(req.body?.apiEndpoint || '').trim().slice(0, 300),
      note: String(req.body?.note || '').trim().slice(0, 300),
      isDefault: Boolean(req.body?.isDefault),
      active: req.body?.active !== false,
      createdAt: req.body?.createdAt || now,
      updatedAt: now,
    };
    await store.upsertUpstream(upstream);
    const upstreams = await store.listUpstreams();
    return res.json({ upstream, upstreams });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '保存上游渠道失败。' });
  }
});

app.delete('/api/admin/upstreams/:id', requireAdmin, async (req, res) => {
  try {
    if (req.params.id === 'up_default') {
      return res.status(400).json({ error: '默认基础渠道不可删除，可直接编辑名称或新增其他渠道设为默认。' });
    }
    await store.deleteUpstream(req.params.id);
    const upstreams = await store.listUpstreams();
    return res.json({ upstreams });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '删除上游渠道失败。' });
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
    const costPrice = Number.isFinite(Number(body.costPrice))
      ? Math.max(0, Number(body.costPrice))
      : 0;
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
      costPrice,
      originalPrice: Number.isFinite(Number(body.originalPrice))
        ? Math.max(0, Number(body.originalPrice))
        : 0,
      duration: String(body.duration || '1个月').trim().slice(0, 30),
      warranty: String(body.warranty || '30天质保').trim().slice(0, 40),
      deliveryMethod: String(body.deliveryMethod || '官方直充').trim().slice(0, 60),
      redeemHint: String(body.redeemHint || '').trim().slice(0, 160),
      upstreamId: String(body.upstreamId || 'up_default').trim().slice(0, 64),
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
      redeemNotice: String(body.redeemNotice || '').trim().slice(0, 300),
      updatedAt: new Date().toISOString(),
    };
    await store.saveSettings(settings);
    return res.json({ settings });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: '保存店铺设置失败。' });
  }
});

// Serve static Vite build & SPA fallback (handles /, /redeem, /orders, /admin)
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
  console.log(`智慧小站 listening on http://localhost:${PORT} (storage: ${store.mode})`);
  console.log(`Admin login username: ${adminCreds.username}`);
  if (adminCreds.generated) {
    console.log('Generated bootstrap admin password saved to data/admin-bootstrap.txt');
  }
});
