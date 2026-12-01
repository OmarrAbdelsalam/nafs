// بيانات الإيفنت الحالي -- أي تعديل في السعر أو التاريخ أو المكان بيتعمل هنا بس
// الداتا متاخدة من https://fci-fayoum.vercel.app
export const EVENT = {
  title: "رحلة الفيوم",
  titleEn: "Journey to Fayoum",
  tagline: "حاسبات طنطا · طلاب من أجل مصر",
  subtitle: "كلية الحاسبات والمعلومات - جامعة طنطا",
  description:
    "احجز مكانك في رحلة طلاب كلية الحاسبات والمعلومات بجامعة طنطا إلى الفيوم — شلالات وادي الريان، ركوب الفلوكة، التزحلق على الرمال، جبل المدورة، وقرية تونس.",
  // سعر الفرد (الطالب وكل مرافق بنفس السعر) -- شامل البرنامج كله والفطار
  price: 665,
  // الغدا إضافة اختيارية فوق سعر الفرد (665 + 85 = 750)
  lunchAddon: { label: "الغدا", price: 85 },
  // TODO: التاريخ النهائي لسه ماتحددش
  dateLabel: "سيتم الإعلان عن الموعد قريباً",
  // برنامج اليوم بالترتيب
  program: [
    "الوصول للكامب للاستراحة وتناول وجبة الفطار",
    "ركوب الفلوكة والاستمتاع بالبحيرة",
    "زيارة محمية وادي الريان والشلالات",
    "جبل الرملة: التزحلق على الرمال (Sand Boarding) وألعاب تنافسية بين أفراد الرحلة",
    "زيارة جبل المدورة وصعوده للتصوير من فوق الجبل",
    "الرجوع للكامب وتناول وجبة الغدا (لباقة الفطار والغدا)",
    "كامب فاير: شاي على الفحم ومارشميلو",
  ],
  includes: [
    "وادي الريان والشلالات",
    "جبل المدورة",
    "قرية تونس",
    "الفطار",
  ],
  // حسابات التحويل الخاصة بالرحلة
  paymentAccounts: {
    instapay: { number: "01062387840", holderName: "Nour Mohamed Ali Zaki Jaballah" },
    vodafone: { number: "01062387840", holderName: "نرمين" },
  },
  maxCompanions: 2,
  years: [
    { value: 1, label: "الفرقة الأولى" },
    { value: 2, label: "الفرقة الثانية" },
    { value: 3, label: "الفرقة الثالثة" },
    { value: 4, label: "الفرقة الرابعة" },
  ],
  allDepartments: ["General", "CS", "AI", "IT", "IS"],
  gallery: [
    {
      src: "/fayoum/magic-lake.jpg",
      caption: "البحيرة المسحورة والتخييم",
      location: "وادي الريان، الفيوم",
      credit: "Nomear",
      license: "CC BY-SA 4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Magic_lake_,_Fayoum_,_Egypt.jpg",
    },
    {
      src: "/fayoum/wadi-el-rayan-waterfalls.jpg",
      caption: "شلالات وادي الريان",
      location: "محمية وادي الريان",
      credit: "Ibrahim El-Mezayen",
      license: "CC BY-SA 4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Waterfalls_of_Wadi_El_Rayan,_Fayoum,_Egypt.jpg",
    },
    {
      src: "/fayoum/sandboarding.jpg",
      caption: "التزحلق على الرمال",
      location: "كثبان وادي الريان",
      credit: "Islam El-Bahnasawy",
      license: "CC BY-SA 4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Sandboarding_in_wadi-elrayan.jpg",
    },
    {
      src: "/fayoum/tunis-village.jpg",
      caption: "قرية تونس وبحيرة قارون",
      location: "قرية تونس، الفيوم",
      credit: "Hatem Moushir",
      license: "CC BY-SA 3.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Tunis_village_-Fayoum_by_Hatem_Moushir_10.JPG",
    },
  ],
  // عمود batch في الداتابيز هو اللي بيفصل حجوزات كل إيفنت عن التاني في اللوحة.
  // الرحلة مفتوحة لكل الفرق، فالرقم هنا معرّف للإيفنت مش سنة دفعة.
  batch: 3001,
  selectedPackage: "fayoum_trip",
  orderPrefix: "FYM",
} as const;

// الأقسام حسب الفرقة: أولى وتانية عام أو AI، تالتة ورابعة CS / AI / IT / IS
export const departmentsForYear = (year: number | null): string[] => {
  if (year === 1 || year === 2) return ["General", "AI"];
  if (year === 3 || year === 4) return ["CS", "AI", "IT", "IS"];
  return [];
};

export const yearLabel = (year: number | string | null | undefined) =>
  EVENT.years.find((y) => String(y.value) === String(year))?.label ?? (year ? String(year) : "-");

// إيفنت Last First Day (اللي قبل الرحلة) -- محفوظ عشان حجوزاته تفضل ظاهرة في اللوحة وصفحة الاستعلام
export const LFD_EVENT = {
  title: "Last First Day",
  tagline: "Seniors 2027",
  subtitle: "كلية الحاسبات والمعلومات - جامعة طنطا",
  price: 30,
  dateLabel: "السبت 10 أكتوبر 2026",
  includes: [
    "ستيك بصورتك وانت صغير",
    "بانرات التصوير",
    "ميديا كافريدج لليوم كله",
    "بوست ليك على انستجرام بصورتك وانت صغير",
    "صورة جماعية للدفعة",
    "ألبوم صور اليوم كامل على Drive",
  ],
  // إضافات اختيارية بيختارها الطالب وبتتحسب فوق السعر الأساسي
  addons: [
    { id: "photobooth", label: "Photobooth", description: "صور فوتوبوث مطبوعة", price: 20 },
  ],
  batch: 2027,
  selectedPackage: "last_first_day_2027",
  orderPrefix: "LFD",
} as const;

// الحجوزات القديمة (حفلة التخرج) محفوظة على batch 2026
export const GRADUATION_BATCH = 2026;
