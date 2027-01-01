# Panduan Deploy BitNokos ke VPS Node.js & Domain `.biz.id`

Panduan singkat ini menyiapkan BitNokos agar berjalan stabil di VPS sendiri (Ubuntu 22.04/24.04) lengkap dengan **PM2**, **Nginx**, **HTTPS (SSL gratis)**, dan domain `.biz.id` dari **MyDomaiNesia**.

## 1. Kebutuhan Minimum VPS
- OS: **Ubuntu 22.04 / 24.04 LTS**
- RAM: minimal **1 GB** (disarankan **2 GB** agar build Vite lega)
- Node.js: **v22 LTS**
- Akses SSH (root atau user sudo)

## 2. Arahkan Domain `.biz.id` di MyDomaiNesia
Masuk ke **MyDomaiNesia → DNS Management** domain Anda, lalu buat record berikut:
- `A` | Host: `@` | Value: `<IP_PUBLIC_VPS>`
- `A` | Host: `www` | Value: `<IP_PUBLIC_VPS>`

*(Tunggu propagasi DNS beberapa menit sampai beberapa jam.)*

## 3. Pasang Node.js 22, PM2, Nginx, dan Certbot di VPS
```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx certbot python3-certbot-nginx git
sudo npm install -g pm2
```

## 4. Upload / Clone Project BitNokos
Push project ini ke repositori GitHub pribadi Anda (file `.env` dan `.data/` sudah otomatis diabaikan oleh `.gitignore`), lalu clone di VPS:
```bash
git clone <URL_REPO_GITHUB_ANDA> /var/www/bitnokos
cd /var/www/bitnokos
npm install
```

## 5. Siapkan File `.env`
Salin contoh konfigurasi lalu isi nilainya:
```bash
cp .env.example .env
nano .env
```
Variabel penting:
- `NODE_ENV=production`
- `PORT=3000`
- `APP_URL="https://domainanda.biz.id"`
- `BUYNOKOS_API_KEY=<API_KEY_BUYNOKOS_ANDA>`
- `BUYNOKOS_ORDER_LIVE_ENABLED=true`
- `HOOK_SECRET=<ISI_JIKA_PAKAI_DEPOSIT_OTOMATIS>`
- `BUYNOKOS_DEPOSIT_LIVE_ENABLED=false` *(ubah `true` hanya jika pakai mode gateway otomatis)*

## 6. Build Frontend & Jalankan Server dengan PM2
```bash
npm run build
pm2 start "npm run start:vps" --name bitnokos
pm2 save
pm2 startup
```
Cek status server:
```bash
pm2 status
curl http://127.0.0.1:3000/api/health
```
Output yang benar: `{"ok":true}`.

## 7. Pasang Nginx Reverse Proxy & HTTPS (SSL Gratis)
Buat konfigurasi Nginx:
```bash
sudo nano /etc/nginx/sites-available/bitnokos
```
Isi dengan (ganti `domainanda.biz.id`):
```nginx
server {
    listen 80;
    server_name domainanda.biz.id www.domainanda.biz.id;

    client_max_body_size 10M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```
Aktifkan dan pasang SSL HTTPS otomatis:
```bash
sudo ln -s /etc/nginx/sites-available/bitnokos /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d domainanda.biz.id -d www.domainanda.biz.id
```

## 8. Pengaturan Wajib Setelah Online
1. **Firebase Authentication:** Buka Firebase Console → **Authentication → Settings → Authorized domains** → tambahkan `domainanda.biz.id` dan `www.domainanda.biz.id` agar login Google & Email berfungsi normal.
2. **Panel Admin BitNokos:** Masuk menggunakan akun admin (`marvelyusuf44@gmail.com`) lalu isi nomor DANA & gambar QR (jika memakai mode deposit manual) di menu **Pengaturan**.
3. **Backup Berkala:** Folder `/var/www/bitnokos/.data/` menyimpan pengaturan server (`bitnokos-store.json`). Pastikan mem-backup folder tersebut secara berkala.

## 9. Update Aplikasi di Kemudian Hari
```bash
cd /var/www/bitnokos
git pull
npm install
npm run build
pm2 restart bitnokos
```
