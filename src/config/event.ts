// بيانات حفل التخرج الحالي -- أي تعديل في الأسعار أو البرامج أو أرقام التحويل بيتعمل هنا بس
// الحفل لخريجي مركز نفسية اللي خلّصوا البرنامج بالفعل
export const EVENT = {
  title: "حفل تخرج منح التربية الخاصة وعلم النفس الإكلينيكي",
  titleEn: "Graduation Ceremony",
  subtitle: "بالتعاون مع جامعة طنطا وجامعة عين شمس ووزارة التضامن — مركز نفسية للتخاطب والتأهيل النفسي",
  description: "بعد رحلةٍ من الدراسة والتدريب العملي، حان وقت الاحتفال بما أنجزتم. احجز مقعدك في حفل التخرج، وشاركنا فرحة أولى خطواتك أخصائيًّا في التربية الخاصة وعلم النفس الإكلينيكي.",
  // تذكرة الخريج
  price: 900,
  // تذكرة كل مرافق
  // التذكرة شاملة مرافقين اتنين مجانًا، وأي مرافق زيادة بيتحسب بسعره
  freeCompanions: 2,
  companionPrice: 130,
  // الدرع: الأساسي مع التذكرة، والكريستال إضافة بتتحسب فوق السعر
  shields: [
    { id: "standard", label: "درع قطيفة", note: "مع تذكرة الخريج", price: 0 },
    { id: "crystal", label: "درع كريستال", note: "ترقية للدرع", price: 90 },
  ],
  // تكريم أولياء الأمور: إضافة اختيارية، كل اسم بدرع وسعره
  parentHonorShields: [
    { id: "velvet", label: "درع قطيفة", price: 100 },
    { id: "crystal", label: "درع كريستال", price: 200 },
  ],
  // البرنامج اللي الخريج خلّصه -- بيختار واحد
  programs: [
    { id: "sped_tanta", label: "منحة التربية الخاصة", provider: "جامعة طنطا" },
    { id: "sped_tadamon", label: "منحة التربية الخاصة", provider: "وزارة التضامن" },
    { id: "sped_ain_shams", label: "منحة التربية الخاصة", provider: "جامعة عين شمس" },
    { id: "clinical_psych", label: "علم النفس الإكلينيكي", provider: "" },
    // ناس مسجلة في التربية الخاصة والإكلينيكي مع بعض
    { id: "sped_tanta_clinical", label: "التربية الخاصة + علم النفس الإكلينيكي", provider: "جامعة طنطا" },
    { id: "sped_ain_shams_clinical", label: "التربية الخاصة + علم النفس الإكلينيكي", provider: "جامعة عين شمس" },
  ],
  // الشعارات اللي فوق الصفحة (بالترتيب من اليمين للشمال)
  logos: [
    { src: "/logos/tanta.png", alt: "جامعة طنطا" },
    { src: "/logos/pcsr.png", alt: "مركز نفسية للتخاطب والتأهيل النفسي" },
    { src: "/logos/ain-shams.png", alt: "جامعة عين شمس" },
  ],
  contactPhones: ["01002894329", "01013678592"],
  // رقم التحويل -- نفس الرقم لإنستاباي وفودافون كاش
  paymentAccounts: {
    instapay: { number: "01022526538", holderName: "" },
    vodafone: { number: "01022526538", holderName: "" },
  },
  // عمود batch في الداتابيز بيفصل كل إيفنت عن التاني في اللوحة
  batch: 4001,
  selectedPackage: "nafs_graduation",
  orderPrefix: "NFS",
  // طلبات الإضافات بعد الحجز (ترقية الدرع / مرافقين / تكريم) بتتسجل كطلب منفصل مربوط برقم الحجز
  addonPackage: "nafs_graduation_addon",
  addonOrderPrefix: "NFA",
} as const;

export const programLabel = (id: string | null | undefined) => {
  const p = EVENT.programs.find((x) => x.id === id);
  if (!p) return id || "-";
  return p.provider ? `${p.label} - ${p.provider}` : p.label;
};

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
