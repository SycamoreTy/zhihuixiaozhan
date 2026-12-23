# 智慧小站（Render 免费国内直连版）

零 Google / Firebase 外部依赖、零 Google Fonts，全站采用同源 `/api/...` 接口 + 系统原生中文字体，**国内不挂梯子可直接打开、邮箱注册、扫码下单、查卡密、实时客服沟通**。

## 3 分钟免费部署到 Render

1. **导入 GitHub 仓库**：本仓库 `zhihuixiaozhan` 已包含 `render.yaml` 一键部署配置。
2. **在 Render 创建免费服务**：
   - 登录 https://dashboard.render.com → 点击 **New +** → 选择 **Blueprint**（或 **Web Service**）；
   - 选择 `zhihuixiaozhan` 仓库，会自动读取 `render.yaml`：
     - **Service Name**: `zhihuixiaozhan`（默认分配 `https://zhihuixiaozhan.onrender.com`）
     - **Build Command**: `npm install --include=dev && npm run build`
     - **Start Command**: `npm start`
     - **Instance Type**: **Free**（免费）
3. **配置环境变量（Environment）**：
   - `NODE_ENV` = `production`
   - `ADMIN_USERNAME` = `admin`（可改成你自己的管理员用户名）
   - `ADMIN_PASSWORD` = 你自己设一个强密码（用于登录 `/admin` 店主后台）
   - `DATABASE_URL` = **强烈建议配置（完全免费）**：去 https://neon.tech 或 https://supabase.com 免费建一个 PostgreSQL 数据库，把连接串粘到这里，即可让订单、卡密、收款码和客服聊天永久保存（Render 免费实例重启不丢数据！）。
4. **免费防休眠（可选）**：
   - Render 免费实例 15 分钟无访问会休眠（下次唤醒需 20~40 秒）。可在 https://uptimerobot.com 免费添加一个每 10 分钟请求 `https://zhihuixiaozhan.onrender.com/api/health` 的监控，即可保持全天秒开。

## 店主后台入口

- 部署完成后访问 `https://zhihuixiaozhan.onrender.com/admin`（或点击页面底部「店主后台」），输入 `ADMIN_USERNAME` 和 `ADMIN_PASSWORD` 即可进入后台上传微信/支付宝收款码、处理订单发货和回复在线客服。
