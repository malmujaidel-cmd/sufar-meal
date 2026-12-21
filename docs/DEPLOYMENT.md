# النشر

## المتطلبات
خادم Linux عليه Docker وDocker Compose، وسجل DNS للنطاق `m.sufar.org` يشير إليه، ووكيل عكسي (Caddy أو Nginx) يصدر شهادة HTTPS ويمرّر `X-Forwarded-For`.

## أول مرة
```bash
git clone https://github.com/malmujaidel-cmd/sufar-meal && cd sufar-meal
cp .env.example .env    # املأ DB_PASSWORD وMEAL_SECRET وANTHROPIC_API_KEY (مفتاح مستقل لهذا النظام)
docker compose up -d --build
docker compose exec app npx tsx scripts/create-admin.ts admin@example.org "اسم المشرف"
```
تُطبَّق الترحيلات تلقائيًا عند تشغيل الحاوية. يظهر المشرف كلمة المرور مرة واحدة إن لم تُمرَّر `ADMIN_PASSWORD`، ويُعدّ تطبيق المصادقة عند أول دخول.

مثال Caddy:
```
m.sufar.org {
  encode gzip
  reverse_proxy 127.0.0.1:3100
}
```

## التحديث
```bash
git fetch --tags && git checkout <الإصدار>
docker compose up -d --build
```

## النسخ الاحتياطي
```bash
docker compose exec -T db pg_dump -U meal meal | gzip > meal-$(date +%F).sql.gz
docker run --rm -v sufar-meal_files:/f -v "$PWD":/b alpine tar czf /b/files-$(date +%F).tgz -C /f .
```

## قبل رمضان
1. الإعدادات: تاريخ أول رمضان، عدد الأيام، اللغات.
2. بيانات الوجبات الست منشورة (المواصفة) مع إجابات الحساسية، والصور.
3. الترجمات: «ترجمة الناقص آليًا» لكل لغة، ثم مراجعة نصوص الصحة والحساسية من مختص.
4. أسماء الموردين 1–8 في «الموردون والرموز».
5. تجربة مغلقة بـ«وضع التجربة» ثم إيقافه.
