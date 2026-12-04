# Monitor Ruang Belajar — Fullstack Next.js (Vercel + Upstash Redis)

Dashboard IoT realtime untuk memantau sensor **BH1750 (Lux)**, **BMP280 (Suhu & Tekanan)**, status **MicroSD**, sekaligus mengontrol **LED Strip 12V (Mode AUTO/MANUAL, PWM, dan Threshold)** menggunakan **HTTP GET/POST**.

---

## 1. Cara Menjalankan di Lokal (VS Code)

```bash
npm install
npm run dev
```

Lalu buka `http://localhost:3000`.
> Tanpa file `.env.local`, server otomatis berjalan memakai **Memory Fallback** sehingga langsung bisa dites tanpa error.

---

## 2. Cara Deploy ke Vercel + Pasang Upstash Redis (Gratis)

1. Push folder project ini ke repository **GitHub** kamu.
2. Buka [vercel.com](https://vercel.com) → **Add New Project** → pilih repo GitHub tadi → klik **Deploy**.
3. Setelah selesai deploy, masuk ke menu **Storage** di dashboard project Vercel kamu.
4. Klik **Create Database** → pilih **Upstash** → **Upstash Redis** (pilih tier **Free**).
5. Klik **Connect Project** agar Vercel otomatis menambahkan environment variables (`UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`).
6. Masuk ke tab **Deployments** → klik titik tiga pada deployment terakhir → pilih **Redeploy** agar env baru terbaca.
7. Buka kembali web dashboard kamu; badge di pojok kanan atas akan berubah menjadi **`Upstash Redis Aktif`**.

---

## 3. Cara Mengubah Tema Warna Sendiri

Buka file `app/globals.css`. Seluruh warna (latar, kartu, teks, aksen, warna alarm, hingga cahaya LED) sudah dikumpulkan rapi di blok `:root` paling atas. Cukup ganti kode hex-nya saja.

---

## 4. Kontrak API untuk Program ESP32-S3 (HTTP GET & POST)

Endpoint terbuka (tanpa API Key):
```text
https://<domain-vercel-kamu>.vercel.app/api/monitor
```

### A. Kirim Data Sensor dari ESP32-S3 (`POST /api/monitor`)
Header: `Content-Type: application/json`

Body JSON:
```json
{
  "source": "esp32",
  "lux": 85.4,
  "suhu": 30.2,
  "tekanan": 1008.5,
  "sdOk": true
}
```

Response dari server sudah **langsung membawa perintah terbaru** (`computed.ledPwm`, `control.mode`, `control.luxThreshold`, `control.suhuThreshold`), jadi ESP32-S3 tidak wajib request dua kali:
```json
{
  "ok": true,
  "storageMode": "upstash-redis",
  "sensor": { "lux": 85.4, "suhu": 30.2, "tekanan": 1008.5, "sdOk": true, "deviceOnline": true },
  "control": { "mode": "AUTO", "manualPwm": 180, "luxThreshold": 100, "suhuThreshold": 32 },
  "computed": { "status": "GELAP!", "ledPwm": 37, "ledPercent": 15 }
}
```

### B. Ambil Perintah Kontrol Terbaru (`GET /api/monitor`)
Jika ESP32 ingin menarik pengaturan kontrol secara terpisah, cukup lakukan `HTTP GET` ke URL yang sama (`/api/monitor`), lalu baca field:
- `control.mode` (`"AUTO"` atau `"MANUAL"`)
- `computed.ledPwm` (`0` – `255`)
- `control.luxThreshold` (angka lux)
- `control.suhuThreshold` (angka °C)

### C. Tes Cepat dari Terminal (`curl`)
```bash
curl -X POST https://<domain-vercel-kamu>.vercel.app/api/monitor \
  -H "Content-Type: application/json" \
  -d '{"source":"esp32","lux":60,"suhu":33.5,"tekanan":1008.1,"sdOk":true}'
```
