# EmadNet Lite

نسخه سبک فروشگاه VPN برای Railway.

## امکانات
- فروش پلن VPN
- پنل مدیریت
- ساخت کد تخفیف درصدی
- ثبت سفارش
- تحویل دستی لینک VPN
- Backup / Restore
- SQLite
- مناسب 1 CPU و 2GB RAM
- Dockerfile آماده Railway

## اجرا
npm install
npm start

## ورود پیش‌فرض
admin / change-me

حتماً در Railway مقدار ADMIN_PASSWORD و SESSION_SECRET را تغییر بده.

## ساختار
server.js
index.html
admin.html
style.css
data/
Dockerfile
.env.example

دیتابیس داخل data ساخته می‌شود و در GitHub قرار نمی‌گیرد.

برای تحویل خودکار VPN و پرداخت واقعی، باید API پنل VPN و درگاه پرداخت بعداً اضافه شوند.
