# 智慧小站（商城 + 自有卡密兑换中心）

零 Google / Firebase 外部依赖、零外部字体 CDN，国内网络不挂梯子直连访问，支持日/夜间双主题与手机端深度适配。

## 核心入口

- **商城首页**：`https://zhihuixiaozhan.onrender.com/`（多专区商品展示、收款码下单、订单查询、右下角在线客服）
- **卡密兑换中心**：`https://zhihuixiaozhan.onrender.com/redeem`（免登录凭卡密直接核销、支持 `?code=ZH-...` 直链预填、实时进度追踪与质保到期日回执）
- **店主管理后台**：`https://zhihuixiaozhan.onrender.com/admin`（订单核对与一键签发专属卡密、兑换工单队列、批量生卡与导出 TXT、上游供货渠道自由切换、实时客服回复、收款码上传）

## 环境变量（Render）

- `NODE_ENV` = `production`
- `ADMIN_USERNAME` = `admin`
- `ADMIN_PASSWORD` = 管理员密码（在 Render Environment 配置）
- `DATABASE_URL` = 免费 Neon / Supabase PostgreSQL 连接串（永久保存全部订单、卡密、兑换记录、收款码与聊天记录）
