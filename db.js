import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_PRODUCTS = [
  {
    id: 'openai-go',
    category: 'OpenAI',
    name: 'Go 会员',
    subtitle: '',
    badge: '',
    price: 38.8,
    originalPrice: 0,
    duration: '1个月',
    warranty: '30天质保',
    deliveryMethod: '官方直充',
    features: [
      '官方直充，30天质保',
      '有效期 1 个月（30天）',
      '拍下付款后人工核对发货',
    ],
    active: true,
    sortOrder: 1,
  },
  {
    id: 'openai-plus',
    category: 'OpenAI',
    name: 'Plus 会员',
    subtitle: '',
    badge: '热卖',
    price: 128.8,
    originalPrice: 0,
    duration: '1个月',
    warranty: '30天质保',
    deliveryMethod: '官方直充',
    features: [
      '官方直充，30天质保',
      '有效期 1 个月（30天）',
      '拍下付款后人工核对发货',
    ],
    active: true,
    sortOrder: 2,
  },
  {
    id: 'openai-pro100',
    category: 'OpenAI',
    name: 'Pro 100 会员',
    subtitle: '',
    badge: '',
    price: 688.8,
    originalPrice: 0,
    duration: '1个月',
    warranty: '30天质保',
    deliveryMethod: '官方直充',
    features: [
      '官方直充，30天质保',
      '有效期 1 个月（30天）',
      '拍下付款后人工核对发货',
    ],
    active: true,
    sortOrder: 3,
  },
];

export const DEFAULT_SETTINGS = {
  storeName: '智慧小站',
  announcement: '',
  serviceHours: '营业时间 09:00 - 23:30',
  wechatId: '请在后台填写微信号',
  wechatQrUrl: '',
  alipayQrUrl: '',
  supportQrUrl: '',
  paymentNote: '扫码付款时请备注订单号，付完点下方「我已完成付款」通知店主发货。',
};

const LEGACY_ANNOUNCEMENTS = new Set([
  'OpenAI 官方直充 · 全线商品 30 天质保 · 下单后人工极速核对发货',
  '人工核对发货 · 下单付款请备注订单号 · 售后问题直接点右下角联系客服',
]);

const LEGACY_SUBTITLES = new Set([
  '官方直充 · 30天质保，轻度对话与日常高效办公入门之选',
  '官方直充 · 30天质保，高频主力推荐，解锁完整推理与高级模型',
  '官方直充 · 30天质保，深度科研、工程开发与重度用户专享高额算力',
]);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function randomId(prefix = '') {
  return `${prefix}${crypto.randomBytes(12).toString('hex')}`;
}

export function generateOrderNo() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 6; i += 1) {
    rand += chars[crypto.randomInt(0, chars.length)];
  }
  return `ORD-${y}${m}${d}-${rand}`;
}

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'store-data.json');

function createEmptyFileState() {
  const now = new Date().toISOString();
  return {
    users: [],
    sessions: [],
    products: DEFAULT_PRODUCTS.map((p) => ({ ...p, updatedAt: now })),
    settings: { ...DEFAULT_SETTINGS, updatedAt: now },
    orders: [],
    chatThreads: [],
    chatMessages: [],
  };
}

class FileStore {
  constructor() {
    this.mode = 'file';
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(DATA_FILE)) {
      this.state = createEmptyFileState();
      this.flush();
    } else {
      try {
        this.state = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      } catch {
        this.state = createEmptyFileState();
        this.flush();
      }
    }
  }

  flush() {
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  }

  async init() {
    const now = new Date().toISOString();
    if (!Array.isArray(this.state.products) || this.state.products.length === 0) {
      this.state.products = DEFAULT_PRODUCTS.map((p) => ({ ...p, updatedAt: now }));
    }
    if (!this.state.settings) {
      this.state.settings = { ...DEFAULT_SETTINGS, updatedAt: now };
    }
    this.flush();
  }

  async findUserByIdentifier(identifier) {
    const norm = identifier.trim().toLowerCase();
    return (
      this.state.users.find(
        (u) => u.email.toLowerCase() === norm || u.username.toLowerCase() === norm
      ) || null
    );
  }

  async findUserById(id) {
    return this.state.users.find((u) => u.id === id) || null;
  }

  async createUser({ username, email, displayName, passwordHash, role = 'customer' }) {
    const now = new Date().toISOString();
    const user = {
      id: randomId('usr_'),
      username,
      email,
      displayName,
      passwordHash,
      role,
      createdAt: now,
    };
    this.state.users.push(user);
    this.flush();
    return user;
  }

  async createSession({ userId, role, username, email, displayName, ttlDays = 30 }) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const session = {
      token,
      userId,
      role,
      username,
      email,
      displayName,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlDays * 86400000).toISOString(),
    };
    this.state.sessions = this.state.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
    this.state.sessions.push(session);
    this.flush();
    return session;
  }

  async getSession(token) {
    if (!token) return null;
    const s = this.state.sessions.find((item) => item.token === token);
    if (!s) return null;
    if (new Date(s.expiresAt).getTime() <= Date.now()) {
      this.state.sessions = this.state.sessions.filter((item) => item.token !== token);
      this.flush();
      return null;
    }
    return s;
  }

  async deleteSession(token) {
    this.state.sessions = this.state.sessions.filter((item) => item.token !== token);
    this.flush();
  }

  async listProducts(includeInactive = false) {
    return this.state.products
      .filter((p) => includeInactive || p.active !== false)
      .sort((a, b) => Number(a.sortOrder || 99) - Number(b.sortOrder || 99));
  }

  async getProduct(id) {
    return this.state.products.find((p) => p.id === id) || null;
  }

  async upsertProduct(product) {
    const idx = this.state.products.findIndex((p) => p.id === product.id);
    if (idx >= 0) {
      this.state.products[idx] = product;
    } else {
      this.state.products.push(product);
    }
    this.flush();
    return product;
  }

  async deleteProduct(id) {
    this.state.products = this.state.products.filter((p) => p.id !== id);
    this.flush();
  }

  async resetDefaultProducts() {
    const now = new Date().toISOString();
    for (const p of DEFAULT_PRODUCTS) {
      await this.upsertProduct({ ...p, updatedAt: now });
    }
  }

  async getSettings() {
    return { ...DEFAULT_SETTINGS, ...(this.state.settings || {}) };
  }

  async saveSettings(settings) {
    this.state.settings = settings;
    this.flush();
    return settings;
  }

  async createOrder(order) {
    this.state.orders.unshift(order);
    this.flush();
    return order;
  }

  async listOrdersByOwner(ownerId) {
    return this.state.orders
      .filter((o) => o.ownerId === ownerId)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }

  async listAllOrders() {
    return [...this.state.orders].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }

  async getOrderById(id) {
    return this.state.orders.find((o) => o.id === id) || null;
  }

  async updateOrder(id, patch) {
    const idx = this.state.orders.findIndex((o) => o.id === id);
    if (idx < 0) return null;
    this.state.orders[idx] = { ...this.state.orders[idx], ...patch };
    this.flush();
    return this.state.orders[idx];
  }

  async getChatThread(ownerId) {
    return this.state.chatThreads.find((t) => t.ownerId === ownerId) || null;
  }

  async listAllChatThreads() {
    return [...this.state.chatThreads].sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
  }

  async upsertChatThread(thread) {
    const idx = this.state.chatThreads.findIndex((t) => t.ownerId === thread.ownerId);
    if (idx >= 0) {
      this.state.chatThreads[idx] = { ...this.state.chatThreads[idx], ...thread };
    } else {
      this.state.chatThreads.push(thread);
    }
    this.flush();
    return this.state.chatThreads.find((t) => t.ownerId === thread.ownerId);
  }

  async listChatMessages(ownerId) {
    return this.state.chatMessages
      .filter((m) => m.ownerId === ownerId)
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  }

  async addChatMessage(msg) {
    this.state.chatMessages.push(msg);
    this.flush();
    return msg;
  }
}

class PostgresStore {
  constructor(connectionString) {
    this.mode = 'postgres';
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    this.pool = new pg.Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS store_users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'customer',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS store_sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL,
        username TEXT NOT NULL,
        email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS store_products (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 1,
        active BOOLEAN NOT NULL DEFAULT true
      );
      CREATE TABLE IF NOT EXISTS store_settings (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS store_orders (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        order_no TEXT UNIQUE NOT NULL,
        data JSONB NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_store_orders_owner ON store_orders(owner_id);
      CREATE TABLE IF NOT EXISTS store_chat_threads (
        owner_id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS store_chat_messages (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        data JSONB NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_store_chat_messages_owner ON store_chat_messages(owner_id);
    `);

    const now = new Date().toISOString();
    const { rows: prodRows } = await this.pool.query('SELECT id, data FROM store_products');
    if (prodRows.length === 0) {
      for (const p of DEFAULT_PRODUCTS) {
        await this.upsertProduct({ ...p, updatedAt: now });
      }
    } else {
      for (const row of prodRows) {
        const d = row.data || {};
        if (LEGACY_SUBTITLES.has(d.subtitle)) {
          const fresh = DEFAULT_PRODUCTS.find((p) => p.id === row.id);
          if (fresh) {
            await this.upsertProduct({
              ...d,
              subtitle: fresh.subtitle,
              badge: fresh.badge,
              originalPrice: 0,
              duration: fresh.duration,
              warranty: fresh.warranty,
              deliveryMethod: fresh.deliveryMethod,
              features: fresh.features,
              updatedAt: now,
            });
          }
        }
      }
    }

    const { rows: setRows } = await this.pool.query(
      'SELECT id, data FROM store_settings WHERE id = $1',
      ['public']
    );
    if (setRows.length === 0) {
      await this.saveSettings({ ...DEFAULT_SETTINGS, updatedAt: now });
    } else {
      const cur = setRows[0].data || {};
      if (LEGACY_ANNOUNCEMENTS.has(cur.announcement)) {
        await this.saveSettings({
          ...cur,
          announcement: DEFAULT_SETTINGS.announcement,
          serviceHours:
            cur.serviceHours === '每日 09:00 - 23:30 实时在线'
              ? DEFAULT_SETTINGS.serviceHours
              : cur.serviceHours,
          paymentNote:
            cur.paymentNote?.startsWith('请使用微信或支付宝扫码支付对应金额')
              ? DEFAULT_SETTINGS.paymentNote
              : cur.paymentNote,
          updatedAt: now,
        });
      }
    }
  }

  async findUserByIdentifier(identifier) {
    const norm = identifier.trim().toLowerCase();
    const { rows } = await this.pool.query(
      'SELECT * FROM store_users WHERE LOWER(email) = $1 OR LOWER(username) = $1 LIMIT 1',
      [norm]
    );
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      username: r.username,
      email: r.email,
      displayName: r.display_name,
      passwordHash: r.password_hash,
      role: r.role,
      createdAt: r.created_at,
    };
  }

  async findUserById(id) {
    const { rows } = await this.pool.query('SELECT * FROM store_users WHERE id = $1 LIMIT 1', [id]);
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      username: r.username,
      email: r.email,
      displayName: r.display_name,
      passwordHash: r.password_hash,
      role: r.role,
      createdAt: r.created_at,
    };
  }

  async createUser({ username, email, displayName, passwordHash, role = 'customer' }) {
    const id = randomId('usr_');
    const createdAt = new Date().toISOString();
    await this.pool.query(
      `INSERT INTO store_users (id, username, email, display_name, password_hash, role, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, username, email, displayName, passwordHash, role, createdAt]
    );
    return { id, username, email, displayName, passwordHash, role, createdAt };
  }

  async createSession({ userId, role, username, email, displayName, ttlDays = 30 }) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + ttlDays * 86400000).toISOString();
    await this.pool.query(
      `INSERT INTO store_sessions (token, user_id, role, username, email, display_name, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [token, userId, role, username, email, displayName, createdAt, expiresAt]
    );
    return { token, userId, role, username, email, displayName, createdAt, expiresAt };
  }

  async getSession(token) {
    if (!token) return null;
    const { rows } = await this.pool.query(
      'SELECT * FROM store_sessions WHERE token = $1 LIMIT 1',
      [token]
    );
    if (!rows[0]) return null;
    const r = rows[0];
    if (new Date(r.expires_at).getTime() <= Date.now()) {
      await this.deleteSession(token);
      return null;
    }
    return {
      token: r.token,
      userId: r.user_id,
      role: r.role,
      username: r.username,
      email: r.email,
      displayName: r.display_name,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
    };
  }

  async deleteSession(token) {
    await this.pool.query('DELETE FROM store_sessions WHERE token = $1', [token]);
  }

  async listProducts(includeInactive = false) {
    const sql = includeInactive
      ? 'SELECT data FROM store_products ORDER BY sort_order ASC, id ASC'
      : 'SELECT data FROM store_products WHERE active = true ORDER BY sort_order ASC, id ASC';
    const { rows } = await this.pool.query(sql);
    return rows.map((r) => r.data);
  }

  async getProduct(id) {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_products WHERE id = $1 LIMIT 1',
      [id]
    );
    return rows[0]?.data || null;
  }

  async upsertProduct(product) {
    await this.pool.query(
      `INSERT INTO store_products (id, data, sort_order, active)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active`,
      [product.id, product, Math.round(Number(product.sortOrder || 1)), Boolean(product.active)]
    );
    return product;
  }

  async deleteProduct(id) {
    await this.pool.query('DELETE FROM store_products WHERE id = $1', [id]);
  }

  async resetDefaultProducts() {
    const now = new Date().toISOString();
    for (const p of DEFAULT_PRODUCTS) {
      await this.upsertProduct({ ...p, updatedAt: now });
    }
  }

  async getSettings() {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_settings WHERE id = $1 LIMIT 1',
      ['public']
    );
    return { ...DEFAULT_SETTINGS, ...(rows[0]?.data || {}) };
  }

  async saveSettings(settings) {
    await this.pool.query(
      `INSERT INTO store_settings (id, data) VALUES ('public', $1)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [settings]
    );
    return settings;
  }

  async createOrder(order) {
    await this.pool.query(
      `INSERT INTO store_orders (id, owner_id, order_no, data, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [order.id, order.ownerId, order.orderNo, order, order.createdAt]
    );
    return order;
  }

  async listOrdersByOwner(ownerId) {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_orders WHERE owner_id = $1 ORDER BY created_at DESC',
      [ownerId]
    );
    return rows.map((r) => r.data);
  }

  async listAllOrders() {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_orders ORDER BY created_at DESC'
    );
    return rows.map((r) => r.data);
  }

  async getOrderById(id) {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_orders WHERE id = $1 LIMIT 1',
      [id]
    );
    return rows[0]?.data || null;
  }

  async updateOrder(id, patch) {
    const existing = await this.getOrderById(id);
    if (!existing) return null;
    const next = { ...existing, ...patch };
    await this.pool.query('UPDATE store_orders SET data = $1 WHERE id = $2', [next, id]);
    return next;
  }

  async getChatThread(ownerId) {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_chat_threads WHERE owner_id = $1 LIMIT 1',
      [ownerId]
    );
    return rows[0]?.data || null;
  }

  async listAllChatThreads() {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_chat_threads ORDER BY updated_at DESC'
    );
    return rows.map((r) => r.data);
  }

  async upsertChatThread(thread) {
    const existing = await this.getChatThread(thread.ownerId);
    const merged = existing ? { ...existing, ...thread } : thread;
    await this.pool.query(
      `INSERT INTO store_chat_threads (owner_id, data, updated_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (owner_id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
      [merged.ownerId, merged, merged.updatedAt]
    );
    return merged;
  }

  async listChatMessages(ownerId) {
    const { rows } = await this.pool.query(
      'SELECT data FROM store_chat_messages WHERE owner_id = $1 ORDER BY created_at ASC',
      [ownerId]
    );
    return rows.map((r) => r.data);
  }

  async addChatMessage(msg) {
    await this.pool.query(
      `INSERT INTO store_chat_messages (id, owner_id, data, created_at)
       VALUES ($1, $2, $3, $4)`,
      [msg.id, msg.ownerId, msg, msg.createdAt]
    );
    return msg;
  }
}

export async function createStore() {
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (dbUrl) {
    const pgStore = new PostgresStore(dbUrl);
    await pgStore.init();
    return pgStore;
  }
  const fileStore = new FileStore();
  await fileStore.init();
  return fileStore;
}
