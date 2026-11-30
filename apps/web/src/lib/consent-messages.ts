import { translations as stockEn } from "@c15t/translations/en";

import type { CompleteTranslations } from "@c15t/translations";

/**
 * Consent banner and preferences copy, registered in `c15t.config.ts`.
 *
 * c15t ships no Arabic bundle, so `ar` is ours. It is typed against the full
 * English shape so a missing or extra key fails typecheck. Only `necessary`
 * and `measurement` are configured, so the visible banner copy mentions
 * analytics only (the stock English also promised personalised content and
 * ads, which the product does not do).
 */
const en: CompleteTranslations = {
  ...stockEn,
  cookieBanner: {
    ...stockEn.cookieBanner,
    description:
      "We use essential cookies to run this site and, with your consent, analytics cookies to understand how it is used and improve it.",
    noticeDescription:
      "We use cookies and similar technologies to run this site and measure how it is used. You can opt out or manage your preferences at any time.",
  },
};

const ar: CompleteTranslations = {
  common: {
    acceptAll: "قبول الكل",
    acknowledge: "حسنًا",
    close: "إغلاق",
    customize: "تخصيص",
    dismiss: "إخفاء",
    rejectAll: "رفض الكل",
    save: "حفظ الإعدادات",
    securedBy: "محمي بواسطة",
  },
  consentGate: {
    actionButton: "تفعيل فئة «{category}»",
    error: "تعذّر تحميل هذا المحتوى.",
    loading: "جارٍ تحميل المحتوى…",
    policyBlocked:
      "هذا المحتوى غير متاح وفق سياسة الموافقة المعمول بها في منطقتك.",
    title: "وافق على فئة «{category}» لعرض هذا المحتوى.",
  },
  consentManagerDialog: {
    description:
      "اختر أنواع ملفات تعريف الارتباط وتقنيات التتبع التي تسمح بها. يمكنك تغيير اختيارك في أي وقت.",
    title: "إعدادات الخصوصية",
    vendors: {
      disabledByCategory: "فعّل هذه الفئة لاختيار مزوّدي الخدمة.",
      privacyPolicy: "سياسة الخصوصية",
      switchLabel: "السماح لـ {vendor}",
      title: "مزوّدو الخدمة ({count})",
    },
  },
  consentTypes: {
    experience: {
      description:
        "تساعدنا هذه الملفات على تحسين تجربة الاستخدام واختبار الميزات الجديدة.",
      title: "التجربة",
    },
    functionality: {
      description: "تتيح هذه الملفات وظائف إضافية وتخصيص الموقع حسب تفضيلاتك.",
      title: "الوظائف",
    },
    marketing: {
      description: "تُستخدم هذه الملفات لعرض إعلانات ملائمة وقياس فعاليتها.",
      title: "التسويق",
    },
    measurement: {
      description:
        "تساعدنا هذه الملفات على فهم طريقة استخدام الزوار للموقع وتحسين أدائه.",
      title: "التحليلات",
    },
    necessary: {
      description: "هذه الملفات ضرورية لعمل الموقع بشكل سليم ولا يمكن إيقافها.",
      title: "الأساسية",
    },
  },
  cookieBanner: {
    description:
      "نستخدم ملفات تعريف الارتباط الأساسية لتشغيل الموقع، وبموافقتك نستخدم ملفات التحليلات لفهم طريقة استخدامه وتحسينه.",
    noticeDescription:
      "نستخدم ملفات تعريف الارتباط والتقنيات المشابهة لتشغيل الموقع وقياس طريقة استخدامه. يمكنك إيقاف ملفات التحليلات أو تعديل تفضيلاتك في أي وقت.",
    noticeTitle: "إشعار الخصوصية",
    title: "خصوصيتك تهمّنا",
  },
  iab: {
    banner: {
      andMore: "و{count} غيرهم…",
      description:
        "نحن و{partnerCount} من شركائنا نخزّن معلومات على جهازك أو نصل إليها، ونعالج بيانات شخصية مثل المعرّفات الفريدة وبيانات التصفح لهذا الموقع، من أجل:",
      legitimateInterestNotice:
        "يستند بعض الشركاء إلى المصلحة المشروعة لمعالجة بياناتك. يحق لك الاعتراض على هذه المعالجة وتخصيص اختياراتك وسحب موافقتك في أي وقت.",
      partnersLink: "الشركاء ({count})",
      scopeGroup: "ينطبق اختيارك على جميع مواقعنا ضمن هذه المجموعة.",
      scopeServiceSpecific:
        "تنطبق موافقتك على هذا الموقع فقط ولن تؤثر في الخدمات الأخرى.",
      title: "إعدادات الخصوصية",
    },
    common: {
      acceptAll: "قبول الكل",
      clearSelection: "مسح",
      customPartner: "شريك مخصّص غير مسجّل لدى IAB",
      customize: "تخصيص",
      loading: "جارٍ التحميل…",
      rejectAll: "رفض الكل",
      saveSettings: "حفظ الإعدادات",
      showingSelectedVendor: "عرض المزوّد المحدد",
    },
    preferenceCenter: {
      description:
        "اختر أنواع ملفات تعريف الارتباط وتقنيات التتبع التي تسمح بها. يمكنك تغيير اختيارك في أي وقت.",
      features: {
        description:
          "يمكن استخدام وسائل المعالجة هذه فقط لتحقيق غرض أو أكثر من الأغراض التي يُتاح لك الاختيار فيها في هذا الإشعار.",
        title: "الميزات",
      },
      footer: {
        consentStorage:
          'تُحفظ تفضيلات الموافقة في ملف تعريف ارتباط باسم "euconsent-v2" لمدة 13 شهرًا، وقد تتجدد هذه المدة عند تحديث تفضيلاتك.',
      },
      purposeItem: {
        examples: "أمثلة",
        legitimateInterest: "المصلحة المشروعة",
        objectButton: "اعتراض",
        objected: "تم الاعتراض",
        partners: "الشركاء ({count})",
        partnersUsingPurpose: "الشركاء الذين يستخدمون هذا الغرض",
        rightToObject:
          "يحق لك الاعتراض على المعالجة القائمة على المصلحة المشروعة.",
        vendorsUseLegitimateInterest:
          "مزوّدون يستندون إلى المصلحة المشروعة: {count}",
        withYourPermission: "بموافقتك",
      },
      specialPurposes: {
        title: "الوظائف الأساسية (إلزامية)",
        tooltip:
          "هذه الوظائف مطلوبة لعمل الموقع وأمانه، ووفق إطار IAB TCF لا يمكن الاعتراض على هذه الأغراض الخاصة.",
      },
      tabs: {
        purposes: "الأغراض",
        vendors: "المزوّدون",
      },
      title: "إعدادات الخصوصية",
      vendorList: {
        customVendorsHeading: "شركاء مخصّصون",
        customVendorsNotice:
          "هؤلاء شركاء مخصّصون غير مسجّلين في إطار الشفافية والموافقة (TCF) التابع لـ IAB. يعالجون البيانات بناءً على موافقتك، وقد تختلف ممارساتهم في الخصوصية عن المزوّدين المسجّلين لدى IAB.",
        dataCategories: "فئات البيانات",
        features: "الميزات",
        iabVendorsHeading: "مزوّدون مسجّلون لدى IAB",
        iabVendorsNotice:
          "هؤلاء الشركاء مسجّلون في إطار الشفافية والموافقة (TCF) التابع لـ IAB، وهو معيار معتمد في القطاع لإدارة الموافقة",
        legitimateInterest: "مصلحة مشروعة",
        maxAge: "أقصى مدة: {days} يوم",
        maxAgeRefreshes: "(تتجدد)",
        noVendorsFound: 'لا يوجد مزوّدون مطابقون لـ "{searchTerm}"',
        nonCookieAccess: "وصول دون ملفات تعريف الارتباط",
        partnerCount: "الشركاء ({count})",
        partnerPlural: "شركاء",
        partnerSingular: "شريك",
        privacyPolicy: "سياسة الخصوصية",
        purposes: "الأغراض",
        requiredNotice: "مطلوب لعمل الموقع ولا يمكن تعطيله",
        retainedDays: "مدة الاحتفاظ: {days} يوم",
        retention: "الاحتفاظ: {days} يوم",
        search: "ابحث عن مزوّد…",
        showingCount: "{filtered} من أصل {total} مزوّد",
        specialFeatures: "ميزات خاصة",
        specialPurposes: "أغراض خاصة",
        storageDisclosure: "الإفصاح عن التخزين",
        usesCookies: "يستخدم ملفات تعريف الارتباط",
      },
    },
  },
  legalLinks: {
    cookiePolicy: "سياسة ملفات تعريف الارتباط",
    privacyPolicy: "سياسة الخصوصية",
    termsOfService: "الشروط والأحكام",
  },
  rights: {
    optOut: "عدم بيع بياناتي أو مشاركتها",
    preferences: "إدارة التفضيلات",
  },
};

export const consentMessages: Record<string, CompleteTranslations> = { en, ar };

/** The bundle for one site locale, falling back to English. */
export const getConsentMessages = (
  locale: string,
): Record<string, CompleteTranslations> => {
  const messages = Object.hasOwn(consentMessages, locale)
    ? consentMessages[locale]
    : undefined;
  return messages ? { [locale]: messages } : { en };
};
