import React, { useState } from "react";
import { CheckCircle, Download, ArrowRight, ArrowLeft, Loader2, ChevronDown, BookOpen, GraduationCap, Phone } from "lucide-react";
import StepIndicator from "@/components/StepIndicator";
import PaymentUpload from "@/components/PaymentUpload";
import { publicSupabase as supabase } from "@/integrations/supabase/publicClient";
import { toast } from "sonner";
import { EVENT, programLabel } from "@/config/event";

interface FormData {
  fullName: string;
  whatsapp: string;
  governorate: string;
  status: string;
  qualification: string;
  program: string;
  studyMode: string;
  paymentMethod: "instapay" | "vodafone" | "orange";
  transactionNumber: string;
  senderPhone: string;
  senderName: string;
}

const emptyForm: FormData = {
  fullName: "",
  whatsapp: "",
  governorate: "",
  status: "",
  qualification: "",
  program: "",
  studyMode: "",
  paymentMethod: "instapay",
  transactionNumber: "",
  senderPhone: "",
  senderName: "",
};

const isValidPhone = (p: string) => /^01\d{9}$/.test(p);

// زرار اختيار واحد من مجموعة (بنستخدمه للحالة والمؤهل ونظام الدراسة)
const ChoiceChips = ({
  options,
  value,
  onChange,
}: {
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
}) => (
  <div className="flex flex-wrap gap-2.5">
    {options.map((o) => (
      <button
        key={o}
        type="button"
        onClick={() => onChange(o)}
        className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition-all border ${
          value === o
            ? "bg-primary text-white border-primary shadow-xs"
            : "bg-background border-border hover:border-primary/50 text-foreground"
        }`}
      >
        {o}
      </button>
    ))}
  </div>
);

export const ScholarshipForm: React.FC = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<FormData>(emptyForm);
  const [paymentScreenshot, setPaymentScreenshot] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);

  const totalSteps = 4;
  const stepLabels = ["بياناتك", "المؤهل", "المنحة", "الدفع والإيصال"];
  const totalPrice = EVENT.price;
  const set = (patch: Partial<FormData>) => setFormData((prev) => ({ ...prev, ...patch }));

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return formData.fullName.trim().length >= 4 && isValidPhone(formData.whatsapp) && formData.governorate !== "";
      case 2:
        return formData.status !== "" && formData.qualification !== "";
      case 3:
        return formData.program !== "" && formData.studyMode !== "";
      case 4:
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

  // بنصغّر صورة الإيصال قبل الرفع (سكرين الموبايل ممكن تبقى 3MB+ وده بيبطّأ التسجيل)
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

  // الرقم ده متسجل قبل كده في المنحة؟ (الدالة محدودة برقم واحد، anon مايقدرش يقرا الجدول)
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
        toast.error("رقم الموبايل ده متسجل بالفعل في المنحة. تقدر تتابع طلبك من صفحة الاستعلام.");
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
        { type: "study_mode", value: formData.studyMode },
        { type: "governorate", value: formData.governorate },
        { type: "academic_status", value: formData.status },
        { type: "qualification", value: formData.qualification },
      ];

      const { error: insertError } = await supabase.from("bookings").insert({
        order_number: generatedOrderNumber,
        selected_package: EVENT.selectedPackage,
        student_tickets: 1,
        companion_tickets: 0,
        companions_details: details,
        customer_name: formData.fullName.trim(),
        customer_phone: formData.whatsapp,
        customer_national_id: `${programLabel(formData.program)} | ${formData.studyMode}`,
        customer_year: formData.status,
        payment_method: formData.paymentMethod,
        transaction_number: formData.transactionNumber,
        sender_phone: sender || null,
        sender_name: sender || null,
        payment_screenshot_url: screenshotUrl,
        total_price: totalPrice,
        booking_type: "student",
        batch: EVENT.batch,
      });

      if (insertError) throw insertError;

      setOrderNumber(generatedOrderNumber);
      setCurrentStep(totalSteps + 1);
      toast.success("تم تسجيلك في المنحة بنجاح");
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
            <p className="text-base text-muted-foreground">تم تسجيلك بنجاح، وجاري مراجعة التحويل</p>

            <div className="bg-muted/40 p-4 rounded-xl text-sm space-y-2.5 border border-border text-right my-4">
              <Row label="رقم الطلب:" value={<span className="font-mono text-primary">{orderNumber}</span>} />
              <Row label="الاسم:" value={formData.fullName} />
              <Row label="رقم الواتساب:" value={<span className="font-mono" dir="ltr">{formData.whatsapp}</span>} />
              <Row label="المنحة:" value={programLabel(formData.program)} />
              <Row label="نظام الدراسة:" value={formData.studyMode} />
              <Row label="المؤهل:" value={`${formData.qualification} (${formData.status})`} />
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
                تسجيل شخص آخر
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto text-right space-y-4 sm:space-y-6" dir="rtl">
      {/* الهيدر */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-primary via-primary to-[#3d0716] text-white p-6 sm:p-8 shadow-sm">
        <div className="absolute -top-20 -left-20 w-56 h-56 rounded-full bg-white/[0.06] blur-3xl" />
        <div className="absolute -bottom-20 -right-10 w-56 h-56 rounded-full bg-accent/20 blur-2xl" />
        <div className="relative space-y-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-white/15 rounded-full px-3 py-1">
            <GraduationCap className="w-3.5 h-3.5" />
            خصم 60٪ — معتمدة من جامعة عين شمس وجامعة طنطا
          </span>
          <h1 className="text-2xl sm:text-4xl font-black leading-tight">{EVENT.title}</h1>
          <p className="text-xs sm:text-sm text-white/80 leading-relaxed">{EVENT.subtitle}</p>
        </div>
      </div>

      <div className="bg-transparent p-0 space-y-6">
        <div className="space-y-4 pb-4 border-b border-border/50">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-primary">{EVENT.price}</span>
            <span className="text-xs sm:text-sm font-bold text-muted-foreground">EGP رسوم التسجيل</span>
          </div>

          <div className="space-y-2.5 text-xs sm:text-sm text-muted-foreground font-medium leading-relaxed">
            {EVENT.highlights.map((h) => (
              <div key={h} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
                <p>{h}</p>
              </div>
            ))}
          </div>

          <CurriculumAccordion />

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Phone className="w-3.5 h-3.5 text-primary" />
            للاستفسار واتس وفون:
            {EVENT.contactPhones.map((p) => (
              <a key={p} href={`https://wa.me/2${p}`} target="_blank" rel="noopener noreferrer" className="font-mono font-bold text-primary hover:underline" dir="ltr">
                {p}
              </a>
            ))}
          </div>
        </div>

        <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-md py-3.5 px-0 border-b border-border/50 transition-all">
          <StepIndicator currentStep={currentStep} totalSteps={totalSteps} labels={stepLabels} />
        </div>

        {/* Step 1: بياناتك */}
        {currentStep === 1 && (
          <div className="space-y-4 animate-fade-in">
            <div className="space-y-1.5">
              <label className="gform-label">
                الاسم بالكامل <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                value={formData.fullName}
                onChange={(e) => set({ fullName: e.target.value })}
                placeholder="اكتب اسمك رباعي زي البطاقة"
                className="gform-input"
              />
            </div>

            <hr className="border-border/40 my-1" />

            <PhoneInput label="رقم الموبايل (واتساب)" value={formData.whatsapp} onChange={(v) => set({ whatsapp: v })} />

            <hr className="border-border/40 my-1" />

            <div className="space-y-1.5">
              <label className="gform-label">
                المحافظة <span className="text-destructive">*</span>
              </label>
              <select
                value={formData.governorate}
                onChange={(e) => set({ governorate: e.target.value })}
                className={`gform-input cursor-pointer ${formData.governorate ? "" : "text-muted-foreground/60"}`}
              >
                <option value="" disabled>
                  اختار محافظتك
                </option>
                {EVENT.governorates.map((g) => (
                  <option key={g} value={g} className="text-foreground">
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Step 2: المؤهل */}
        {currentStep === 2 && (
          <div className="space-y-5 animate-fade-in">
            <div className="space-y-2">
              <label className="gform-label">
                انت طالب ولا خريج؟ <span className="text-destructive">*</span>
              </label>
              <ChoiceChips options={EVENT.statuses} value={formData.status} onChange={(v) => set({ status: v })} />
            </div>

            <div className="space-y-2">
              <label className="gform-label">
                الكلية / المؤهل <span className="text-destructive">*</span>
              </label>
              <ChoiceChips
                options={EVENT.qualifications}
                value={formData.qualification}
                onChange={(v) => set({ qualification: v })}
              />
            </div>
          </div>
        )}

        {/* Step 3: المنحة */}
        {currentStep === 3 && (
          <div className="space-y-5 animate-fade-in">
            <div className="space-y-2.5">
              <h3 className="text-base font-bold text-foreground">اختار المنحة</h3>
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

            <div className="space-y-2">
              <label className="gform-label">
                نظام الدراسة <span className="text-destructive">*</span>
              </label>
              <ChoiceChips options={EVENT.studyModes} value={formData.studyMode} onChange={(v) => set({ studyMode: v })} />
            </div>
          </div>
        )}

        {/* Step 4: الدفع */}
        {currentStep === 4 && (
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
              companionsCount={0}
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
                جاري الإرسال...
              </>
            ) : (
              <>
                {currentStep === totalSteps ? "تأكيد التسجيل" : "الخطوة التالية"}
                <ArrowLeft className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

// محتوى الدراسة -- مقفول افتراضياً وبيتفتح بضغطة
const CurriculumAccordion = () => {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-border/70 bg-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 p-4 text-right hover:bg-muted/30 transition-colors"
      >
        <span className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </span>
          <span className="block text-sm font-bold text-foreground">محتوى الدراسة</span>
        </span>
        <ChevronDown
          className={`w-5 h-5 text-muted-foreground shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden">
          <div className="flex flex-wrap gap-2 px-4 pb-4 pt-1">
            {EVENT.curriculum.map((c) => (
              <span key={c} className="text-xs font-semibold text-foreground/80 bg-primary/[0.06] border border-primary/15 rounded-lg px-2.5 py-1.5">
                {c}
              </span>
            ))}
          </div>
        </div>
      </div>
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
      {invalid && <p className="text-xs text-destructive">لازم يكون 11 رقم ويبدأ بـ 01</p>}
    </div>
  );
};

export default ScholarshipForm;
