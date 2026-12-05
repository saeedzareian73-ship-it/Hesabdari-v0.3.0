# دفتر حساب

نسخه وب حسابداری با رابط فارسی، ذخیره محلی در مرورگر، همگام‌سازی اختیاری حساب Google و سرویس ابری Cloudflare.

## توسعه و انتشار

راهنمای راه‌اندازی در `CLOUD-SETUP-GUIDE.txt` قرار دارد. پیش از انتشار، مقدار مدیر در `cloudflare.config.ts` و دامنه مجاز OAuth در Google Cloud را بررسی کنید.

- `npm install`
- `npm run build`
- `cf deploy`

پایگاه داده D1 با مهاجرت‌های پوشه `migrations/` ساخته می‌شود. هیچ داده کاربری Firebase به این نسخه منتقل نشده است.

