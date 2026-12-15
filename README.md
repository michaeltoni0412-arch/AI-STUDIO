# OpenKey Studio

**OpenKey Studio** is an Android app (Capacitor), Progressive Web App (PWA), and bring-your-own-key (BYOK) multi-provider AI workbench supporting OpenRouter, OpenAI, Anthropic, xAI Grok, Groq, DeepSeek, Google Gemini, Together AI, Mistral, Ollama, and custom OpenAI-compatible endpoints.

---

## Build a Real Android `.apk` Automatically via GitHub Actions

This repository includes `.github/workflows/build-apk.yml`, which compiles a real installable Android `.apk` (`com.openkey.studio`) using Capacitor and Gradle on every push to `main` (or whenever you trigger it manually).

### How to download your APK from GitHub
1. Push/sync this project to your GitHub repository.
2. Open your repository on GitHub and click the **Actions** tab.
3. Select **Build Android APK** (if it hasn't run automatically yet, click **Run workflow**).
4. Once the run finishes, scroll down to **Artifacts** and download **`openkey-studio-apk`**.
5. Unzip the download to get **`openkey-studio-android.apk`**, transfer or download it on your Android phone, and tap it to install (allow *Install unknown apps* if prompted).

The Android APK runs standalone using high-speed bundled assets—it opens immediately offline without network delay, while Google Sign-In allows seamless cloud backup of API keys and chats across your phone and web. It also includes native phone app inspection to transfer device files one by one to GitHub.

---

## Web Deployment (Optional)

If you also want to host the web version on **Render**, **Railway**, or **Fly.io**:
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start` (or use the included `Dockerfile`)

Once hosted over HTTPS, users can also install it directly in Chrome/Edge/Safari using the built-in **Install App** button.

---

## Local Development

```bash
npm install
npm run dev
```

Runs the Express API proxy and Vite dev server at `http://localhost:3000`.
