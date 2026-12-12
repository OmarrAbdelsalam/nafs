import React, { useState } from "react";
import { CheckCircle, Download, ArrowRight, ArrowLeft, Loader2, GraduationCap, Minus, Plus, Users, Heart, Trash2 } from "lucide-react";
import StepIndicator from "@/components/StepIndicator";
import PaymentUpload from "@/components/PaymentUpload";
import { publicSupabase as supabase } from "@/integrations/supabase/publicClient";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { EVENT, programLabel } from "@/config/event";

interface FormData {
  fullName: string;
  whatsapp: string;
  program: string;
  paymentMethod: "instapay" | "vodafone" | "orange";
  transactionNumber: string;
  senderPhone: string;
  senderName: string;
}

const emptyForm: FormData = {
  fullName: "",
  whatsapp: "",
  program: "",
  paymentMethod: "instapay",
  transactionNumber: "",
  senderPhone: "",
  senderName: "",
};

const isValidPhone = (p: string) => /^01\d{9}$/.test(p);

export const GraduationTicketForm: React.FC = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<FormData>(emptyForm);
  // عدد المرافقين الإضافيين فوق المرافقين المجانيين (من غير أسماء)
  const [extraCompanions, setExtraCompanions] = useState(0);
  const [shieldId, setShieldId] = useState<string>(EVENT.shields[0].id);
  // تكريم أولياء الأمور: كل اسم بنوع الدرع بتاعه
  const [honorees, setHonorees] = useState<{ name: string; shield: string }[]>([]);
  const [paymentScreenshot, setPaymentScreenshot] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);

  const totalSteps = 3;
  const stepLabels = ["بيانات الخريج", "المرافقون والإضافات", "الدفع والإيصال"];
  const companionsTotal = extraCompanions * EVENT.companionPrice;
  const attendees = 1 + EVENT.freeCompanions + extraCompanions;
  const shield = EVENT.shields.find((x) => x.id === shieldId) ?? EVENT.shields[0];
  const honorPrice = (id: string) => EVENT.parentHonorShields.find((x) => x.id === id)?.price ?? 0;
  const honorLabel = (id: string) => EVENT.parentHonorShields.find((x) => x.id === id)?.label ?? "";
  const honorsTotal = honorees.reduce((sum, h) => sum + honorPrice(h.shield), 0);
  const totalPrice = EVENT.price + companionsTotal + shield.price + honorsTotal;
  const updateHonoree = (i: number, patch: Partial<{ name: string; shield: string }>) =>
    setHonorees((prev) => prev.map((h, k) => (k === i ? { ...h, ...patch } : h)));
  const set = (patch: Partial<FormData>) => setFormData((prev) => ({ ...prev, ...patch }));

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return formData.fullName.trim().length >= 4 && isValidPhone(formData.whatsapp) && formData.program !== "";
      case 2:
        return honorees.every((h) => h.name.trim().length >= 3);
      case 3:
        return (
          formData.transactionNumber.trim() !== "" &&
          (formData.paymentMethod === "instapay"
            ? formData.senderName.trim() !== ""
            : formData.senderPhone.length === 11) &&
          paymentScreenshot !== null
        );
      default:
        return true;
    }
  };

  const handleNext = async () => {
    if (!canProceed()) return;
    if (currentStep === totalSteps) {
      await handleSubmit();
    } else {
      setCurrentStep((prev) => prev + 1);
      window.scrollTo({ top: 120, behavior: "smooth" });
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
      window.scrollTo({ top: 120, behavior: "smooth" });
    }
  };

  // بنصغّر صورة الإيصال قبل الرفع (سكرين الموبايل ممكن تبقى 3MB+ وده بيبطّأ الحجز)
  const compressImage = async (file: File): Promise<File> => {
    if (!file.type.startsWith("image/") || file.type === "image/gif" || file.size < 400 * 1024) return file;
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.82));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    } catch {
      return file;
    }
  };

  const uploadFile = async (file: File, path: string) => {
    const { error } = await supabase.storage.from("payment-screenshots").upload(path, file);
    if (error) throw error;
    return supabase.storage.from("payment-screenshots").getPublicUrl(path).data.publicUrl;
  };

  // هل هذا الرقم محجوز من قبل؟ (الدالة مقيدة برقم واحد، ولا يستطيع anon قراءة الجدول)
  const isPhoneAlreadyRegistered = async (phone: string) => {
    const { data, error } = await supabase.rpc("find_bookings_by_phone", { p_phone: phone });
    if (error) return false;
    return (data || []).some(
      (b: { selected_package: string; status: string }) =>
        b.selected_package === EVENT.selectedPackage && b.status !== "rejected"
    );
  };

  const handleSubmit = async () => {
    if (!paymentScreenshot) return;
    setIsSubmitting(true);
    try {
      if (await isPhoneAlreadyRegistered(formData.whatsapp)) {
        toast.error("رقم الهاتف هذا مسجَّل بالفعل في الحفل. يمكنك متابعة حجزك من صفحة الاستعلام.");
        return;
      }

      const generatedOrderNumber = `${EVENT.orderPrefix}-${Date.now().toString(36).toUpperCase()}`;
      const receipt = await compressImage(paymentScreenshot);
      const ext = receipt.name.split(".").pop() || "jpg";
      const screenshotUrl = await uploadFile(receipt, `${generatedOrderNumber}-${Date.now()}.${ext}`);

      // InstaPay بيطلب اسم الحساب، والمحافظ بتطلب الرقم المحول منه
      const sender = (formData.paymentMethod === "instapay" ? formData.senderName : formData.senderPhone).trim();

      const details = [
        { type: "program", value: formData.program, label: programLabel(formData.program) },
        { type: "trophy_type", value: shield.price > 0 ? `${shield.label} (+${shield.price}ج)` : shield.label },
        { type: "extra_companions_count", value: String(extraCompanions) },
        ...honorees.map((h) => ({
          type: "parent_honor",
          name: h.name.trim(),
          shield: honorLabel(h.shield),
          price: honorPrice(h.shield),
          value: `${h.name.trim()} (${honorLabel(h.shield)})`,
        })),
      ];

      const { error: insertError } = await supabase.from("bookings").insert({
        order_number: generatedOrderNumber,
        selected_package: EVENT.selectedPackage,
        student_tickets: 1,
        companion_tickets: EVENT.freeCompanions + extraCompanions,
        companions_details: details,
        customer_name: formData.fullName.trim(),
        customer_phone: formData.whatsapp,
        customer_national_id: programLabel(formData.program),
        customer_year: "خريج",
        payment_method: formData.paymentMethod,
        transaction_number: formData.transactionNumber,
        sender_phone: sender || null,
        sender_name: sender || null,
        payment_screenshot_url: screenshotUrl,
        total_price: totalPrice,
        booking_type: "graduation",
        batch: EVENT.batch,
      });

      if (insertError) throw insertError;

      setOrderNumber(generatedOrderNumber);
      setCurrentStep(totalSteps + 1);
      toast.success("تم تسجيل حجزك في حفل التخرج بنجاح");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error("Submission error:", err);
      toast.error((err as { message?: string })?.message || "حدث خطأ أثناء الإرسال، يرجى المحاولة مرة أخرى");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setCurrentStep(1);
    setFormData(emptyForm);
    setExtraCompanions(0);
    setShieldId(EVENT.shields[0].id);
    setHonorees([]);
    setPaymentScreenshot(null);
    setOrderNumber(null);
  };

  if (currentStep > totalSteps) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 text-right animate-fade-in" dir="rtl">
        <div className="bg-card rounded-2xl p-6 sm:p-8 border border-border shadow-sm relative overflow-hidden">
          <div className="h-3.5 bg-primary absolute top-0 left-0 right-0" />

          <div className="text-center space-y-4 pt-2">
            <div className="w-16 h-16 bg-primary/10 text-primary border border-primary/30 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle className="w-10 h-10" />
            </div>

            <h2 className="text-2xl font-bold text-foreground">{EVENT.title}</h2>
            <p className="text-base text-muted-foreground">تم تسجيل حجزك بنجاح، وتجري الآن مراجعة التحويل</p>

            <div className="bg-muted/40 p-4 rounded-xl text-sm space-y-2.5 border border-border text-right my-4">
              <Row label="رقم الحجز:" value={<span className="font-mono text-primary">{orderNumber}</span>} />
              <Row label="اسم الخريج:" value={formData.fullName} />
              <Row label="رقم الواتساب:" value={<span className="font-mono" dir="ltr">{formData.whatsapp}</span>} />
              <Row label="البرنامج:" value={programLabel(formData.program)} />
              <Row label="الدرع:" value={shield.label} />
              {honorees.map((h, i) => (
                <Row key={i} label={`تكريم ${i + 1}:`} value={`${h.name} (${honorLabel(h.shield)})`} />
              ))}
              <Row
                label="الحضور:"
                value={`الخريج + ${EVENT.freeCompanions} مرافقين مجانًا${extraCompanions > 0 ? ` + ${extraCompanions} إضافي` : ""} (${attendees} أفراد)`}
              />
              <div className="flex justify-between">
                <span className="text-muted-foreground">المبلغ المسدد:</span>
                <span className="font-bold text-primary">{totalPrice} جنيه</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                onClick={() => window.print()}
                className="px-6 py-2.5 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary/90 transition-all flex items-center justify-center gap-2 shadow-sm"
              >
                <Download className="w-4 h-4" />
                طباعة / حفظ الإيصال
              </button>
              <button
                onClick={handleReset}
                className="px-6 py-2.5 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-muted transition-all"
              >
                حجز لخريج آخر
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto text-right space-y-4 sm:space-y-6" dir="rtl">
      {/* شعارات الجهات */}
      <div className="flex items-center justify-between gap-4 px-1">
        {EVENT.logos.map((l) => (
          <img key={l.src} src={l.src} alt={l.alt} className="h-12 sm:h-16 w-auto object-contain" />
        ))}
      </div>

      {/* صورة الحفل */}
      <div className="relative h-52 sm:h-80 w-full overflow-hidden rounded-2xl sm:rounded-3xl border border-border/70 shadow-xs bg-muted">
        <img
          src="/graduation-hero.webp"
          alt="خريجو مركز نفسية في حفل التخرج"
          className="w-full h-full object-cover object-[center_45%]"
        />
      </div>

      {/* العنوان */}
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary bg-primary/10 rounded-full px-3 py-1">
          <GraduationCap className="w-3.5 h-3.5" />
          لخريجي البرامج
        </span>
        <h1 className="text-2xl sm:text-4xl font-black leading-tight text-foreground">{EVENT.title}</h1>
        <p className="text-xs sm:text-sm text-muted-foreground font-medium leading-relaxed">{EVENT.subtitle}</p>
      </div>

      <div className="bg-transparent p-0 space-y-6">
        <div className="space-y-4 pb-4 border-b border-border/50">
          <p className="text-sm text-muted-foreground font-medium leading-relaxed">{EVENT.description}</p>

          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-primary">{EVENT.price}</span>
            <span className="text-xs sm:text-sm font-bold text-muted-foreground">
              جنيهًا — تذكرة الخريج، وتشمل {EVENT.freeCompanions === 2 ? "مرافقَين اثنين" : `${EVENT.freeCompanions} مرافقين`} مجانًا
            </span>
          </div>

          <Link
            to="/extras"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/[0.04] px-4 py-3 hover:bg-primary/[0.07] transition-colors"
          >
            <span>
              <span className="block text-sm font-bold text-foreground">حجزت بالفعل؟</span>
              <span className="block text-xs text-muted-foreground mt-0.5">رقِّ درعك إلى كريستال، أو أضف مرافقين، أو كرِّم أهلك</span>
            </span>
            <ArrowLeft className="w-4 h-4 text-primary shrink-0 transition-transform group-hover:-translate-x-0.5" />
          </Link>
        </div>

        <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-md py-3.5 px-0 border-b border-border/50 transition-all">
          <StepIndicator currentStep={currentStep} totalSteps={totalSteps} labels={stepLabels} />
        </div>

        {/* Step 1: بيانات الخريج */}
        {currentStep === 1 && (
          <div className="space-y-4 animate-fade-in">
            <div className="space-y-1.5">
              <label className="gform-label">
                اسم الخريج كاملًا <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                value={formData.fullName}
                onChange={(e) => set({ fullName: e.target.value })}
                placeholder="الاسم رباعيًا كما سيُكتب في الشهادة"
                className="gform-input"
              />
            </div>

            <hr className="border-border/40 my-1" />

            <PhoneInput label="رقم الهاتف (واتساب)" value={formData.whatsapp} onChange={(v) => set({ whatsapp: v })} />

            <hr className="border-border/40 my-1" />

            <div className="space-y-2.5">
              <label className="gform-label">
                البرنامج الذي تخرّجت فيه <span className="text-destructive">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {EVENT.programs.map((p) => {
                  const active = formData.program === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => set({ program: p.id })}
                      aria-pressed={active}
                      className={`flex items-start gap-3 rounded-2xl border p-4 text-right transition-all ${
                        active
                          ? "border-primary bg-primary/[0.04] ring-2 ring-primary/20"
                          : "border-border/70 bg-card hover:border-primary/40"
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 shrink-0 rounded-full border-2 flex items-center justify-center ${
                          active ? "border-primary" : "border-muted-foreground/40"
                        }`}
                      >
                        {active && <span className="w-2 h-2 rounded-full bg-primary" />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-foreground">{p.label}</span>
                        {p.provider && <span className="block text-xs text-primary font-semibold mt-1">{p.provider}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: المرافقين */}
        {currentStep === 2 && (
          <div className="space-y-5 animate-fade-in">
            <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-4 flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-foreground">تذكرتك تشمل مرافقَين اثنين مجانًا</p>
                <p className="text-xs text-muted-foreground mt-1">
                  إذا كان معك أكثر من مرافقَين، فأضف عدد المرافقين الإضافيين، وسعر الواحد {EVENT.companionPrice} جنيهًا.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/70 bg-card p-4">
              <div>
                <span className="block text-sm font-bold text-foreground">مرافقون إضافيون</span>
                <span className="block text-xs text-muted-foreground mt-0.5">{EVENT.companionPrice} جنيهًا للفرد</span>
              </div>
              <div className="flex items-center gap-3" dir="ltr">
                <button
                  type="button"
                  onClick={() => setExtraCompanions((n) => Math.max(0, n - 1))}
                  disabled={extraCompanions === 0}
                  aria-label="تقليل عدد المرافقين"
                  className="w-10 h-10 rounded-xl border border-border bg-background text-foreground flex items-center justify-center hover:border-primary/50 hover:text-primary transition-colors disabled:opacity-40 disabled:pointer-events-none"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center text-xl font-black text-foreground tabular-nums" aria-live="polite">
                  {extraCompanions}
                </span>
                <button
                  type="button"
                  onClick={() => setExtraCompanions((n) => n + 1)}
                  aria-label="زيادة عدد المرافقين"
                  className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center hover:bg-primary/90 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <hr className="border-border/40" />

            {/* تكريم أولياء الأمور */}
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-bold text-foreground">تكريم أولياء الأمور (اختياري)</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  إذا أردت تكريم أحد والديك أو كليهما في الحفل، فأضف الاسم واختر نوع الدرع.
                </p>
              </div>

              {honorees.map((h, i) => (
                <div key={i} className="rounded-2xl border border-border/70 bg-card p-4 space-y-3.5 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                        {i + 1}
                      </span>
                      <span className="text-sm font-bold">المكرَّم {i === 0 ? "الأول" : i === 1 ? "الثاني" : i + 1}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setHonorees((prev) => prev.filter((_, k) => k !== i))}
                      aria-label="حذف المكرَّم"
                      className="w-8 h-8 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="gform-label">
                      الاسم المكتوب على الدرع <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      value={h.name}
                      onChange={(e) => updateHonoree(i, { name: e.target.value })}
                      placeholder="مثال: والدي الأستاذ محمد علي"
                      className="gform-input"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {EVENT.parentHonorShields.map((opt) => {
                      const active = h.shield === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateHonoree(i, { shield: opt.id })}
                          aria-pressed={active}
                          className={`flex items-start gap-3 rounded-xl border p-3 text-right transition-all ${
                            active
                              ? "border-primary bg-primary/[0.04] ring-2 ring-primary/20"
                              : "border-border/70 bg-background hover:border-primary/40"
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 shrink-0 rounded-full border-2 flex items-center justify-center ${
                              active ? "border-primary" : "border-muted-foreground/40"
                            }`}
                          >
                            {active && <span className="w-2 h-2 rounded-full bg-primary" />}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-bold text-foreground">{opt.label}</span>
                            <span className="block text-xs font-semibold text-primary mt-0.5">{opt.price} جنيهًا</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={() => setHonorees((prev) => [...prev, { name: "", shield: EVENT.parentHonorShields[0].id }])}
                className="w-full py-3 rounded-xl border border-dashed border-primary/40 bg-primary/[0.03] text-primary font-bold text-sm hover:bg-primary/10 hover:border-primary/60 transition-all flex items-center justify-center gap-2"
              >
                <Heart className="w-4 h-4" />
                {honorees.length === 0 ? "إضافة تكريم لولي أمر" : "إضافة مكرَّم آخر"}
              </button>
            </div>

            <hr className="border-border/40" />

            <div className="space-y-2.5">
              <div>
                <h3 className="text-base font-bold text-foreground">درع التخرج</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  درع القطيفة مع تذكرتك، ويمكنك ترقيته إلى درع كريستال.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {EVENT.shields.map((opt) => {
                  const active = shieldId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setShieldId(opt.id)}
                      aria-pressed={active}
                      className={`flex items-start gap-3 rounded-2xl border p-4 text-right transition-all ${
                        active
                          ? "border-primary bg-primary/[0.04] ring-2 ring-primary/20"
                          : "border-border/70 bg-card hover:border-primary/40"
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 shrink-0 rounded-full border-2 flex items-center justify-center ${
                          active ? "border-primary" : "border-muted-foreground/40"
                        }`}
                      >
                        {active && <span className="w-2 h-2 rounded-full bg-primary" />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-foreground">{opt.label}</span>
                        <span className={`block text-xs font-semibold mt-1 ${opt.price > 0 ? "text-primary" : "text-muted-foreground"}`}>
                          {opt.price > 0 ? `+${opt.price} جنيهًا` : opt.note}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl bg-muted/40 border border-border/60 px-4 py-3.5 space-y-1.5 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>تذكرة الخريج + {EVENT.freeCompanions === 2 ? "مرافقَين" : `${EVENT.freeCompanions} مرافقين`} مجانًا</span>
                <span className="font-semibold text-foreground">{EVENT.price} ج</span>
              </div>
              {extraCompanions > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>
                    مرافقون إضافيون ({extraCompanions} × {EVENT.companionPrice})
                  </span>
                  <span className="font-semibold text-foreground">{companionsTotal} ج</span>
                </div>
              )}
              {shield.price > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>{shield.label}</span>
                  <span className="font-semibold text-foreground">{shield.price} ج</span>
                </div>
              )}
              {honorees.length > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>تكريم أولياء الأمور ({honorees.length})</span>
                  <span className="font-semibold text-foreground">{honorsTotal} ج</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1.5 border-t border-border/60">
                <span className="font-bold text-foreground">المطلوب تحويله</span>
                <span className="text-xl font-black text-primary">
                  {totalPrice} <span className="text-xs font-bold">جنيه</span>
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: الدفع */}
        {currentStep === 3 && (
          <div className="animate-fade-in">
            <PaymentUpload
              companions={[]}
              selectedMethod={formData.paymentMethod}
              onMethodSelect={(method) => set({ paymentMethod: method || "instapay" })}
              paymentScreenshot={paymentScreenshot}
              onScreenshotChange={(file) => setPaymentScreenshot(file)}
              paymentDetails={{
                transactionNumber: formData.transactionNumber,
                senderPhone: formData.senderPhone,
                senderName: formData.senderName,
              }}
              onPaymentDetailsChange={(details) =>
                set({
                  transactionNumber: details.transactionNumber,
                  senderPhone: details.senderPhone,
                  senderName: details.senderName,
                })
              }
              companionsCount={extraCompanions}
              totalOverride={totalPrice}
              accounts={EVENT.paymentAccounts}
            />
          </div>
        )}

        <div className="flex items-center justify-between pt-6 border-t border-border/60">
          <button
            type="button"
            onClick={handleBack}
            disabled={currentStep === 1}
            className="text-xs sm:text-sm font-bold text-muted-foreground hover:text-foreground transition-all disabled:opacity-30 flex items-center gap-1.5 px-2 py-1"
          >
            <ArrowRight className="w-4 h-4" />
            الخطوة السابقة
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={!canProceed() || isSubmitting}
            className="px-6 sm:px-8 py-2.5 rounded-xl bg-primary text-white font-bold text-xs sm:text-sm hover:bg-primary/90 transition-all disabled:opacity-50 shadow-xs flex items-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                جارٍ الإرسال...
              </>
            ) : (
              <>
                {currentStep === totalSteps ? "تأكيد الحجز" : "الخطوة التالية"}
                <ArrowLeft className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* المنظّم */}
      <footer className="mt-12 border-t border-primary/15 bg-gradient-to-b from-primary/[0.05] to-transparent rounded-t-3xl px-6 pt-10 pb-14 text-center">
        <p className="text-[11px] font-bold tracking-[0.2em] text-primary/70">تنظيم وإدارة</p>
        <img src="/evora-logo.png" alt="Evora Events" className="mx-auto mt-4 h-16 sm:h-20 w-auto object-contain" />
        <div className="mx-auto mt-7 mb-5 h-px w-16 bg-primary/20" />
        <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Evora Events. جميع الحقوق محفوظة.</p>
      </footer>
    </div>
  );
};

const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex justify-between gap-3 border-b border-border/60 pb-2">
    <span className="text-muted-foreground shrink-0">{label}</span>
    <span className="font-bold text-left">{value}</span>
  </div>
);

const PhoneInput = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => {
  const invalid = value.length > 0 && !isValidPhone(value);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="gform-label">
          {label} <span className="text-destructive">*</span>
        </label>
        <span className="text-[11px] text-muted-foreground font-mono">{value.length}/11</span>
      </div>
      <input
        type="tel"
        inputMode="numeric"
        maxLength={11}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 11))}
        placeholder="01012345678"
        dir="ltr"
        className={`gform-input text-left font-mono ${invalid ? "border-destructive text-destructive" : ""}`}
      />
      {invalid && <p className="text-xs text-destructive">يجب أن يتكون الرقم من 11 خانة ويبدأ بـ 01</p>}
    </div>
  );
};

export default GraduationTicketForm;
