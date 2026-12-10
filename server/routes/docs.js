'use strict';
const { sendJSON } = require('../lib/http');

const ENDPOINTS = [
  ['GET', '/api/health', 'حالة المنصة والمصادر والكاش'],
  ['GET', '/api/docs', 'قائمة نقاط النهاية (هذه)'],
  ['GET', '/api/collections', 'المجموعات المتاحة للتصفح'],
  ['GET', '/api/browse?c=&page=&sort=', 'تصفّح مجموعة بصفحات (popular|recent|title|oldest)'],
  ['GET', '/api/home', 'صفوف الصفحة الرئيسية'],
  ['GET', '/api/search?q=&type=', 'بحث موحّد في المصادر'],
  ['GET', '/api/items/:id', 'تفاصيل عنصر (ia:<id> أو tv:<id>)'],
  ['GET', '/api/items/:id/episodes', 'حلقات المسلسل'],
  ['GET', '/api/stream/:ident/:file', 'بث الفيديو (يدعم Range)'],
  ['GET', '/api/img?u=', 'بروكسي بوسترات'],
  ['POST', '/api/auth/register', 'إنشاء حساب {email,password}'],
  ['POST', '/api/auth/login', 'تسجيل الدخول'],
  ['GET', '/api/me', 'بيانات المستخدم والمفضلة والتقدّم'],
  ['POST', '/api/me/favorites', 'إضافة/إزالة مفضلة'],
  ['POST', '/api/me/progress', 'حفظ موضع المشاهدة'],
  ['GET', '/api/admin/stats', 'إحصاءات (x-admin-token)'],
  ['GET', '/api/admin/users', 'قائمة المستخدمين (x-admin-token)'],
  ['POST', '/api/admin/users/:id/delete', 'حذف مستخدم (x-admin-token)'],
  ['POST', '/api/admin/cache/clear', 'تفريغ الكاش (x-admin-token)'],
  ['GET', '/api/admin/ingest?q=', 'فحص مجموعة قبل إضافتها (x-admin-token)'],
  ['GET', '/api/ar/sources', 'المصادر العربية الستة وأنواعها'],
  ['GET', '/api/ar/search?q=&kinds=', 'بحث موحّد في كل المصادر العربية'],
  ['GET', '/api/ar/cats?src=&kind=', 'تصنيفات مصدر عربي'],
  ['GET', '/api/ar/list?src=&kind=&cat=&page=&q=', 'قائمة أعمال مصدر عربي'],
  ['GET', '/api/ar/resolve?id=ar:<src>:<id>&kind=', 'روابط تشغيل عنصر'],
  ['GET', '/api/ar/health', 'فحص اتصال المصادر العربية'],
  ['GET', '/api/ar/proxy?url=&ref=', 'بروكسي فيديو/HLS (يدعم Range وإعادة كتابة m3u8)'],
  ['GET', '/api/ar/img?u=', 'بروكسي بوسترات المصادر العربية'],
];

module.exports = (ctx) => {
  ctx.router.get('/api/docs', (req, res) => {
    sendJSON(res, 200, {
      ok: true, name: 'Sawad Movies API', version: ctx.version,
      endpoints: ENDPOINTS.map(([method, path, desc]) => ({ method, path, desc })),
    });
  });
};
