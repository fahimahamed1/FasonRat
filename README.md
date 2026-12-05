<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:7C3AED,50:A855F7,100:6366F1&height=220&section=header&text=FasonRat&fontSize=70&fontColor=ffffff&animation=fadeIn&fontAlignY=32&desc=Modern%20Android%20Remote%20Management%20Suite&descSize=18&descAlignY=52&descColor=e0e7ff" width="100%">
</p>

<p align="center">
  <img src=".github/assets/logo/logo.svg" alt="FasonRat Logo" width="120">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-4.1.0-7C3AED?style=flat-square&logo=semver&logoColor=white" alt="Version 4.1.0">
  <img src="https://img.shields.io/badge/Android-7--16+-34D399?style=flat-square&logo=android&logoColor=white" alt="Android 7-16+">
  <img src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 24+">
  <img src="https://img.shields.io/badge/Fastify-5-20223A?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5">
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Telegram-Bot-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="Telegram Bot">
  <img src="https://img.shields.io/badge/License-MIT-3B82F6?style=flat-square&logo=opensourceinitiative&logoColor=white" alt="MIT License">
  <a href="https://t.me/fasonrat"><img src="https://img.shields.io/badge/Telegram-Join%20Channel-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="Telegram"></a>
</p>

<p align="center">
  <img src="https://readme-typing-svg.demolab.com?font=Inter&weight=600&size=22&duration=3000&pause=1000&color=A855F7&center=true&vCenter=true&multiline=true&repeat=true&width=640&height=80&lines=Self-hosted+Android+device+management+suite;Web+panel+%2B+Telegram+bot+%2B+APK+builder" alt="Typing SVG" />
</p>

---

## 🩷 Support the Project

Enjoying the project? Consider supporting its development. Every contribution helps fund future updates and improvements.

<div align="center">

<img src="https://img.shields.io/badge/BNB%20Smart%20Chain-F3BA2F?style=for-the-badge&logo=binance&logoColor=black" alt="BNB Smart Chain">
<img src="https://img.shields.io/badge/BEP20-0F9D58?style=for-the-badge" alt="BEP20">

**BNB Smart Chain (BEP20)**

Send **BNB** or any **BEP20 token**, including **USDT, USDC, and BTCB**, to the address below:

</div>

```text
0xdde4c67f0bcb0fb0c40f6e9ccd1b8070d545129d
```

> ⚠️ **Please use the BNB Smart Chain (BEP20) network when sending funds.**

---

## ✨ Features

### 📱 Device Management
- **Device Info**
- **Real-time Connection**
- **Multi-device Support**
- **IP Geolocation**
- **Device Authentication**

### 📡 Remote Access
- 📱 **SMS**
- 📞 **Calls**
- 👥 **Contacts**
- 📍 **GPS Location**
- 📂 **File Manager**
- 📷 **Camera**
- 🎤 **Microphone**
- 📋 **Clipboard**
- 🔔 **Notifications**
- 📶 **WiFi Scanner**
- 📦 **Installed Apps**
- 🔐 **Permissions**
- 📥 **Downloads**

### 🖥️ Screen & Control
- 🖥️ **HVNC**
- ⌨️ **Keylogger**
- 🔓 **Unlock**
- ☣️ **Ransome**
- 👻 **Icon Visibility**

### 🤖 Telegram Bot
- 🌐 **Full panel in chat**
- 🔑 **Panel login**
- 🔐 **Permission-aware**
- 🔔 **Push notifications**
- 📎 **Media in chat**
- 🗺️ **Live GPS**

### ⚡ Background Resilience
- 🔄 **Auto Boot**
- 🛡️ **Watchdog**
- 📡 **Auto Reconnect**
- 🔋 **Wake Lock**
- ⏰ **WorkManager**
- 👻 **Stealth Notification**

### 🛠️ APK Builder
- Server URL, app name, icon, and home page URL
- Signed APK with signature schemes v1, v2, v3, v3.1

### 🖥️ Web Dashboard
- **Dashboard**
- **Devices**
- **Builder**
- **Users**
- **Settings**
- **Logs**
- **Plan / Payments**
- **Developer Info**
- **Update Checker**
- **Setup Wizard**
- **Dark/Light Theme**
- **Homepage**

### 🔐 Security
- JWT bearer session auth
- 31 granular permissions
- Role-based access control
- Per-user device secret
- Per-IP rate limiting
- IP-based login lockout
- Device-to-server authentication
- Sensitive data masking in logs

---

<details>
<summary>✅ Getting Started</summary>

### Requirements

| Component | Requirement |
|-----------|-------------|
| **Server** | Node.js 24+, npm, pm2 |
| **Android** | MinSdk 24, targetSdk 35 |
| **Build from source** | Java 17, Android SDK |

### Docker (Recommended)
```bash
docker run -d \
  --name fasonrat \
  -p 32766:32766 \
  -v fasonrat-data:/app/backend/data \
  fahimahamed/fasonrat:latest
```

Or with Docker Compose:
```bash
git clone https://github.com/fahimahamed1/FasonRat.git
cd FasonRat
docker compose -f docker/docker-compose.yml up -d
```

### CLI Start
```bash
git clone https://github.com/fahimahamed1/FasonRat.git
cd FasonRat
npm install
npm run build
npm start
or
pm2 start
pm2 save
```

Access dashboard at `http://localhost:32766`

> 🔐 First boot: Open `/setup` to create your admin account and device secret.

### Development
```bash
npm run dev:backend
npm run dev:frontend
npm run dev
```

### Build APK

**Option A: Web Builder (Recommended)**
1. Open dashboard → **Builder**
2. Enter server URL 
3. Set custom app name, icon, and home page URL
4. Click **Build APK** → download the signed APK

**Option B: Gradle**
```bash
cd fason
./gradlew assembleDebug
./gradlew assembleRelease
```

</details>

---

<details>
<summary>🤖 Enabling the Telegram Bot</summary>

1. Create a bot using [@BotFather](https://t.me/BotFather) and copy its token.
2. Go to **Dashboard → Settings → Telegram**, enter the token, and enable the bot.
3. The panel validates the token and displays the bot username when connected.
4. Open the bot in Telegram, send `/start`, then log in with your panel username/email and password.
5. Manage push notifications from **My Account** in Telegram.

</details>

---

<details>
<summary>⚙️ Configuration</summary>

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `32766` | Server port |
| `NODE_ENV` | `development` | Runtime environment (`development` / `production`) |
| `TRUSTED_ORIGINS` | — | Comma-separated trusted CORS origins |
| `ADMIN_USERNAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | — | Bootstrap the admin account on first boot |
| `DEVICE_SECRET` | auto-generated | device authentication secret |
| `MAX_TRANSFER_BYTES` | `107374182400` (100 GB) | Maximum transfer size |
| `LOG_LEVEL` | `info` | Logging level (`fatal` / `error` / `warn` / `info` / `debug` / `trace`) |
| `TELEGRAM_API_BASE` | `https://api.telegram.org` | Telegram Bot API endpoint |

### Health Check

`GET /api/health` returns `{"status":"ok"}`. Used by Docker `HEALTHCHECK` and reverse proxies.

### Database

SQLite using `node:sqlite` and Drizzle ORM. Automatically created at `backend/data/fasonrat.db` on first run.

```bash
npm run db:push      # Push schema to the database
npm run db:studio    # Open Drizzle Studio
```

</details>

---

<details>
<summary>🏗️ Architecture</summary>

```
FasonRat/
├── fason/              Android client
├── backend/            Node.js server
├── frontend/           React dashboard
├── docker/             Docker manager
└── .github/workflows/  CI/CD automation
```

| Layer | Stack | Port |
|-------|-------|------|
| **Android** | Java 17, SDK 35, Socket.IO, CameraX, WorkManager | — |
| **Backend** | Node.js 24, Fastify 5, SQLite, Drizzle ORM | 32766 |
| **Frontend** | React 19, Vite 8, Tailwind CSS 4 | 5173 (dev) |

</details>

---

<details>
<summary>🤖 CI/CD Workflows</summary>

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| **Build & Push Docker Image** | Manual | Builds multi-arch images and optionally pushes to Docker Hub |
| **Build Base APK** | Manual | Builds debug/release APKs via Gradle and uploads artifacts |
| **Run Server (Cloudflare)** | Manual | Runs the server on a GitHub runner using a Cloudflare tunnel |

</details>

---

<details>
<summary>📦 Docker</summary>

**Pre-built image:**
```bash
docker run -d --name fasonrat -p 32766:32766 -v fasonrat-data:/app/backend/data fahimahamed/fasonrat:latest
```

**Compose (pre-built image):**
```bash
docker compose -f docker/docker-compose.yml up -d
```

**Compose (local build):**
```bash
docker compose -f docker/docker-compose.local.yml up -d --build
```

</details>

---

<details>
<summary>🛡️ Security Notes</summary>

⚠️ **This tool is intended for:**
- Personal device management
- Parental control (with consent)
- Enterprise device management
- Educational and research purposes

**Do NOT use for:**
- Unauthorized device access
- Surveillance without consent
- Any illegal activities

> Always ensure proper authorization before installing on any device.

</details>

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

## 👨‍💻 Author

**Fahim Ahamed**

[![GitHub](https://img.shields.io/badge/GitHub-fahimahamed1-181717?style=flat-square&logo=github)](https://github.com/fahimahamed1)

---

## ⭐ Support

If you find this project useful, please consider giving it a star! 🌟 Contributions, issues, and ideas are welcome.

## 💬 Community

Join the FasonRat community on Telegram for discussions, updates, and support:

[![Telegram](https://img.shields.io/badge/Telegram-Join%20Channel-26A5E4?style=flat-square&logo=telegram&logoColor=white)](https://t.me/fasonrat)

---

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:7C3AED,50:A855F7,100:6366F1&height=120&section=footer" width="100%">
</p>
