# Masar X — Brand Identity (Single Source of Truth)

> **القاعدة:** أي وصف للمنصة في الكود أو الوثائق أو الـ AI يجب أن يطابق هذا الملف حرفياً. ممنوع اختراع صياغات بديلة.
> Last updated: 2026-12-13

## 1. الاسم الرسمي

- AR: **مسار إكس**
- EN: **Masar X**

## 2. التعريف الرسمي الموحد

- AR: **"مسار إكس — منصتك الجامعية المتكاملة: مواد، شروحات، ملخصات، بنوك أسئلة، ومساعد ذكي"**
- EN: **"Masar X — Integrated University Learning Platform: study materials, lectures, summaries, quizzes & AI tutor"**

## 3. الوصف الموسع (للصفحات والميتاداتا)

- AR: "مسار إكس منصتك الجامعية المتكاملة: مقررات ومواد دراسية منظمة، شروحات ومحاضرات، ملخصات، بنوك أسئلة واختبارات، كورسات، ومساعد ذكاء اصطناعي — كل ما تحتاجه للمذاكرة في مكان واحد."
- EN: "Masar X is your integrated university learning platform: organized courses and study materials, lectures and explanations, summaries, question banks and quizzes, courses, and an AI study assistant — everything you need to study in one place."

## 4. ترتيب العرض الإلزامي

عند ذكر الميزات، الترتيب دائماً:

1. المقررات والمواد الدراسية (subjects/materials)
2. الشروحات والمحاضرات (lectures/explanations)
3. بنوك الأسئلة والاختبارات (quizzes/question banks)
4. الكورسات (courses)
5. الملخصات — كجزء من المنظومة وليست الهوية (summaries as part of the system)
6. مساعد ذكاء اصطناعي (AI tutor)

## 5. العبارات الممنوعة (Anti-Regression)

ممنوع استخدام أي من الصياغات التالية في titles أو descriptions أو footers أو FAQ أو llms.txt أو manifest:

- "منصة ملخصات" / "منصة ملخصات دراسية" / "منصة ملخصات الدراسة"
- "منصة لمشاركة الملخصات الدراسية"
- "Study Summaries Platform" / "Study summaries platform"
- أي تعريف يبدأ بالملخصات وكأنها كل المنصة (مثال: "providing study summaries, quizzes, courses" كبداية)

## 6. أين يُطبق التعريف

- `packages/shared/src/messages/{ar,en}/metadata.json`
- `packages/shared/src/messages/{ar,en}/footer.json`
- `packages/shared/src/messages/{ar,en}/faq.json`
- `apps/web/src/app/manifest.ts` (الـ manifest الآن مسار مُولَّد — النصوص من `pwa.json` والاسم من `faculty.json`/core — spec 052)
- `apps/web/public/llms.txt`
- الهيرو والفوتر والـ FAQ في الواجهة

## 7. الهوية البصرية (Visual Identity) — مقفلة 2026-12-13 (issue #464)

> التعريف النصي الرسمي في §2 والسلوجان في §8 لم يتغيّرا. هذا التحديث خاص بالأصول البصرية فقط، ولا يغيّر أي نصوص أو إعدادات tenants أو ملفات قاعدة البيانات.

### 7.1 العلامة (The Mark)

العلامة الجديدة هي **مسار دائري مفتوح + سهم صاعد + قطع lightning أمامي** بتدرجات الكحلي والأزرق والسماوي. حرف **X** في الـ wordmark برتقالي. مصدر الحقيقة الرسمي هو الماسترات الـ vector الملتزمة في `promo_assets/brand-new/` (`masarx-mark.svg` للعلامة و`masarx-lockup.svg` للـ lockup)؛ لا يعتمد أي generator على صورة نقطية.

**الألوان الرسمية للماستر الجديد (لا تُستبدل ولا تُخمن عند التوليد):**

| اللون / الدور | HEX | الموضع |
|---|---|---|
| كحلي عميق | `#071B52` | بدايات القوسين والتباين الداكن |
| كحلي الـ wordmark | `#071E50` → `#041537` | حروف `MASAR` |
| أزرق مسار | `#0754CF` / `#0665DF` | منتصف تدرج القوسين |
| أزرق سهم | `#0750DC` → `#079EF4` | جسم السهم |
| سماوي | `#079FF0` / `#08C9ED` / `#08D8ED` | أطراف القوس ورأس السهم |
| lightning | `#061735` → `#0649B7` → `#078CF1` | القطع الأمامي |
| برتقالي X والشرطة | `#FF8A00` → `#FF5B00` / `#FF7900` | `X` و`-` |
| برتقالي-أحمر X | `#FF3B0B` → `#FF6500` | الذراع السفلية اليسرى لحرف X |

القيم الدقيقة وإحداثيات التدرجات محفوظة داخل الـ SVG masters؛ الجدول وثائقي وليس مصدر توليد بديلًا عنها.

### 7.2 الأصول المرجعية والإنتاج — `promo_assets/brand-new/`

| الملف | الحالة | viewBox / النسبة | الاستخدام |
|---|---|---|---|
| `masarx-mark.svg` | **ماستر مُتحقق منه يدويًا** | `0 0 512 512` — مربع 1:1 | العلامة فقط؛ أساس كل favicon/PWA/desktop/mobile |
| `masarx-lockup.svg` | **ماستر مُتحقق منه يدويًا** | `0 0 1400 320` — أفقي 4.375:1 | العلامة + `MASAR-X` أفقيًا للـ nav والـ OG |
| `masarx-mark-mono.svg` | مشتق deterministic | مربع 1:1 | `currentColor` للإشعارات والسياقات الأحادية |
| `masarx-wordmark.svg` | مشتق deterministic | `0 0 1040 140` | الحروف outlined فقط؛ لا font خارجي |
| `logo.png` / `logo.svg` | أرشيف قديم | — | ممنوع استخدامهما في الإنتاج |
| `promo_assets/brand-new/masarx-mark.svg` / `masarx-lockup.svg` | **مصدر الحقيقة الرسمي (ملتزم)** | vector 1:1 / 4.375:1 | كل الـ derivatives وأصول production تُبنى منهما عبر `build-masters.mjs` |

**قواعد ثبات الماسترات:**

1. لا `<image>` أو `<text>` أو `<foreignObject>` أو script أو مورد خارجي داخل الماسترات؛ كل الحروف paths.
2. مجموعة `#mark-art` في الـ lockup يجب أن تطابق هندسة `#mark-art` في الـ mark. يفشل `build-masters.mjs` عند أي اختلاف بدل توليد أصول غير متطابقة.
3. الـ mark مربع فعلًا؛ لا يجوز إعادة cropping إلى viewBox طويل ثم فرض `resize(size, size)` لأن ذلك يشوّه العلامة.
4. الـ lockup أفقي ولا يحتوي tagline. عبارة `OPENSOURCE ED PLATFORM` موجودة في تركيبة الـ JPEG فقط، ولا تدخل nav أو favicon أو OG. إضافتها في سطح كبير أو اعتماد بديل عربي يحتاج قرار owner منفصلًا؛ لا توجد ترجمة أو نسخة عربية مفترضة في هذا التحديث.
5. `build-masters.mjs` لا يستخدم ImageTracer ولا يقرأ JPEG. هو يثبّت العقود، يشتق mono/wordmark، ينسخ production SVGs، ويُخرج preview PNGs في `sandbox/brand-work/` فقط.

**أصول الويب — `apps/web/public/`:**

| الملف | المقاس / الخلفية | المصدر |
|---|---|---|
| `favicon.svg` | الماستر verbatim، شفاف | `masarx-mark.svg` |
| `favicon.ico` | PNG frames 16/32/48 | `generate-icons.mjs` |
| `apple-touch-icon.png` | 180×180، أبيض، mark scale `0.76` | `generate-icons.mjs` |
| `icons/icon-{192,512}.png` | مربع، transparent `any`، scale `0.92` | `generate-icons.mjs` |
| `icons/maskable-{192,512}.png` | مربع، أبيض، scale `0.56` داخل safe zone | `generate-icons.mjs` |
| `og-image.png` | 1200×630، lockup على أبيض، scale `0.82` | `generate-icons.mjs` |
| `logo_EN.webp` | 1200×880، lockup شفاف، scale `0.94` | `generate-icons.mjs` |
| `logo_AR.webp` | 520×438، mark فقط شفاف، scale `0.94` | `generate-icons.mjs`؛ اسم legacy لا سياسة لغة جديدة |
| `masarx-mark.svg` / `logo_lockup.svg` | نسخ production verbatim من الماسترين | `build-masters.mjs` |

**Desktop وMobile:**

| السطح | الملفات | العقد المحفوظ |
|---|---|---|
| Windows | `apps/desktop/build/icon.ico` + `icon-master.png` | ICO 16/24/32/48/64/128/256؛ BMP/DIB 32bpp لكل frame ≤128 وPNG فقط عند 256 (spec 053)، الافتراضي transparent والعلامة `0.92` |
| Expo | `apps/mobile/assets/icon.png` | 1024 opaque أبيض، scale `0.76` |
| Android adaptive | `apps/mobile/assets/adaptive-icon.png` | 1024 transparent foreground، scale `0.56` والخلفية من `app.json` |
| Expo splash | `apps/mobile/assets/splash.png` | 1024 أبيض، scale `0.5` مع `resizeMode: contain` |

### 7.3 التوليد والتحقق (Regeneration)

نفّذ من **root المستودع** بعد تثبيت dependencies، وبهذا الترتيب لأن كل مرحلة تقرأ مخرجات السابقة:

```bash
node apps/web/scripts/brand/build-masters.mjs
node apps/web/scripts/generate-icons.mjs
node apps/web/scripts/generate-icons.mjs --verify-only
pnpm --filter desktop icons:generate
pnpm --filter desktop exec node scripts/generate-icon.mjs --verify-only
node apps/mobile/scripts/generate-assets.mjs
```

للتحقق من الماسترات دون كتابة أي ملف:

```bash
node apps/web/scripts/brand/build-masters.mjs --verify-only
git diff --check
```

لا تتغير هندسة أو صيغ مخرجات `generate-icons.mjs` / `generate-icon.mjs` / `generate-assets.mjs`. تم فقط تحديث 16px palette probes من عائلات knot القديمة `blue/green/orange` إلى `navy/blue/cyan`؛ بقاء assertions القديمة كان سيفشل regeneration الصحيح للهوية الجديدة.

### 7.4 قواعد الاستخدام الإلزامية

1. **الـ lockup الأفقي الرسمي** (`logo_lockup.svg`: العلامة + `MASAR-X` اللاتيني) يُستخدم في شريط التنقل باللغتين، ويُقرأ LTR داخل RTL دون عكس. استخدم `masarx-lockup.svg` نفسه في الـ OG؛ لا تُعاد تركيبته يدويًا.
2. **العلامة المستقلة** للسياقات المربعة: favicon/PWA، بلاطات الدخول، الفوتر ودرج الموبايل عندما يوجد اسم مجاور، أيقونة الإشعارات، Desktop وMobile.
3. **النسخة الأحادية** `masarx-mark-mono.svg` مع `currentColor` للرموز الأحادية؛ لا تُستخرج mono من PNG.
4. **مساحة التنفس:** اترك 12% على الأقل حول العلامة في التركيبات اليدوية. أصول maskable/adaptive تستخدم القواعد الرقمية في §7.2 ولا تُكبّر لمجرد ملء الإطار.
5. **ممنوع:** تمديد غير متساوٍ، تدوير السهم، إضافة tagline إلى الأيقونات، ظلال/3D جديدة، إعادة توليد الشكل بالـ AI، فلاتر JPEG، أو تغيير التدرجات خارج الماستر.
6. على الخلفيات الداكنة استخدم مساحة بيضاء/فاتحة هادئة للـ lockup لأن الحروف كحلية؛ لا تُبيّض الحروف من طرف المستهلك. يجب اجتياز QA الفاتح/الداكن قبل الدمج.
7. `logo_AR.webp` و`logo_EN.webp` أسماء slots قديمة محفوظة للتوافق. أي تغيير لسياسة العربية أو tagline أو lockup عربي جديد يحتاج قرار owner وتحديثًا صريحًا لهذه الوثيقة.

### 7.5 QA وشروط القبول

- Web: فحص 16/32/48، PWA any/maskable، apple-touch، OG بالأبعاد الدقيقة، ثم login tiles وnav وfooter وnotification icon على light/dark × ar/en. شغّل `pnpm --filter web test:e2e` للـ flows الملموسة.
- Desktop: بعد rebuild/reinstall افحص titlebar وAlt-Tab وExplorer، وتحقق من `window.masarxDesktop` stub في بيئة الويب. على Windows نفّذ `ie4uinit.exe -show` بعد install عند بقاء أيقونة قديمة (icon-cache trap، spec 053).
- Mobile: افحص iOS launcher وAndroid adaptive masks وsplash على الجهازين؛ لا يكفي فحص ملفات PNG منفردة.
- لا screenshots أو binary QA previews في PR (I17). اربط Vercel preview وCI artifact، واحتفظ بـ `sandbox/brand-work/` و`.icon-preview/` خارج الـ commit.
- brand-only change: لا تعديل على `database.generated.ts` أو migrations أو tenant copy.

## 8. السلوجان الرسمي (Slogan) — مقفل 2026-09-22

- AR: **«كل جامعتك في مسار واحد»**
- EN: **"Your university, one path."**

### 8.1 قواعد الاستخدام

- السلوجان **مكمل** للتعريف الرسمي الموحد (§2) ولا يحل محله أبدًا؛ التعريف يظل حرفيًا حيث ورد.
- في metadata للـ og/twitter: يُسبَق السلوجان للوصف الرسمي بالصيغة `«السلوجان — الوصف الرسمي»`.
- مواضع حالية: `metadata.json` {ar,en} مفتاح `slogan`، `llms.txt`، وصف og/twitter في `layout.tsx`.
- الترتيب الإلزامي للميزات (§4) والتعريف الرسمي (§2) يسريان على أي جملة تسويقية جديدة تُكتب حول السلوجان.

## 9. العلامات الفرعية للكليات (Faculty Sub-brands) — مقفلة 2026-11-19 (spec 052)

منصة **مسار إكس** هي العلامة الأم (master brand)؛ كل نسخة كلية/جامعة تُشغَّل من **نفس المستودع** عبر متغير البيئة `NEXT_PUBLIC_FACULTY` وتحمل اسمًا فرعيًا بنمط **«الكلية» X** — لا توجد forks لكل كلية (قرار المالك 2026-11-18).

- **العلامة الأم لا تُستبدل أبدًا:** الـ sidemenu يبقى بالـ lockup الأفقي الرسمي (§7.3) في كل النسخ، والفوتر يضيف سطر «مشغَّل بواسطة مسار إكس / Powered by Masar X»، واللوجو والألوان والأصول (§7) كما هي.
- **صيغة التسمية الرسمية:** `«اختصار الكلية» «اختصار الجامعة» X` كاسم كامل للـ SEO، وصيغة قصيرة `«اختصار الجامعة» X` للـ manifest short_name.
- **النسخة الأولى (تسمية معتمدة 2026-11-21 — doc-02):** `MASNU-X` / `ماسنو اكس` (منصة جامعة أسيوط الأهلية — كانت `FCAI ASNU X` / `ASNU X` قبل التعديل، ولا يوجد alias للقيمة القديمة).
- **Second approved sub-brand (naming landed with the masnu-x preset, PR #406):** `BIS X` (bilingual — ar/en both render `BIS X`; the Arabic `seoTitle` composes «مسار إكس (BIS X)»). Registered as a tenant via #412 (`tenants/bis/tenant.config.json`, schema in `tenants/README.md`; its supabase/vercel refs remain null pending owner ratification).
- **مصدر الحقيقة الوحيد للنصوص:** `packages/shared/src/messages/{ar,en}/faculty.json` — تُعدَّل صياغة بقرار المالك فقط. **إضافة نسخة كلية جديدة (preset):** أضف مفاتيحها في ملفي `faculty.json` (ar + en) **وأضِف معرّفها إلى `FACULTY_PRESET_IDS` في `packages/shared/src/branding/faculties.ts`** — أما تسجيل `MESSAGE_NAMESPACES` وسجل `i18n` (عقد الأسماء الثلاثي) فلا يُطلب إلا عند إضافة namespace جديد، لا عند إضافة preset داخل نفس الـ namespace.
- العنوان الافتراضي للنسخة (bilingual): EN `MASNU-X · Masar X — Assiut National University` — AR `ماسنو اكس (MASNU-X) — جامعة أسيوط الأهلية`.
- **قواعد تسري على كل نسخة:** التعريف الرسمي (§2)، ترتيب الميزات (§4)، العبارات الممنوعة (§5)، والسلوجان (§8) — النسخة الفرعية لا تُعرِّف المنصة أبدًا بأي صياغة مخالفة.
- بلا نسخة كلية (`NEXT_PUBLIC_FACULTY` غير مضبوط أو قيمة غير معروفة): كل الأسطح تعرض هوية مسار إكس الأساسية كما هي.
