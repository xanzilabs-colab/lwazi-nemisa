# Wrapping the web app into an Android APK (Capacitor)
Do this ONLY after the web app works. The web app is a **static export** (`output: 'export'`), so Capacitor can bundle it.
All AI runs in the Python service, so the phone needs to reach that service.

## One-time setup (Windows)
1. Install Android Studio (it brings the SDK) and JDK 17.
2. In `apps/web`:
```
npm i @capacitor/core @capacitor/cli @capacitor/android @capacitor/camera @capacitor/share @capacitor/local-notifications @capacitor/preferences @capacitor/network
npx cap init VULA za.co.xtalent.vula --web-dir=out
```
## Every time
```
cd apps/web
npm run build          # produces the out/ folder (static export)
npx cap add android    # first time only
npx cap sync android
npx cap open android   # opens Android Studio -> Build > Build APK(s)
```
The APK appears under `android/app/build/outputs/apk/debug/`. Send it to a phone and install (allow unknown sources).

## Reaching the AI service from the phone
- Easiest for the demo: run the service on your laptop, join the phone to the same Wi-Fi, and set the API address inside the app (Settings > API address) to `http://<laptop-ip>:8000`. Start uvicorn with `--host 0.0.0.0`.
- Plain `http` needs `android:usesCleartextTraffic="true"` on the `<application>` tag in `android/app/src/main/AndroidManifest.xml` (debug only).
- Better for judges: deploy the service (Render, Railway or Fly.io) and set `NEXT_PUBLIC_API_BASE` to its https address before `npm run build`.
- Venue Wi-Fi can fail: keep the offline English check (it runs on the phone) as the fallback.

## Camera, share, reminders
Use `@capacitor/camera` for "photograph a poster", `@capacitor/share` for the Warning Card image, `@capacitor/local-notifications` for deadline reminders, `@capacitor/network` to switch to the offline check. Fall back to the browser APIs when not running inside Capacitor (`Capacitor.isNativePlatform()`).
