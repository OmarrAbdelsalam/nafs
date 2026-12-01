import React, { useEffect, useRef, useState } from "react";
import { CheckCircle, Download, ArrowRight, ArrowLeft, Loader2, UserPlus, Trash2, ChevronDown, CalendarDays } from "lucide-react";
import StepIndicator from "@/components/StepIndicator";
import PaymentUpload from "@/components/PaymentUpload";
import logo from "/logo.webp";
import logo2 from "/logo2.webp";
import { publicSupabase as supabase } from "@/integrations/supabase/publicClient";
import { toast } from "sonner";
import { EVENT, departmentsForYear, yearLabel } from "@/config/event";

interface TripCompanion {
  name: string;
  phone: string;
}

interface FormData {
  fullName: string;
  whatsapp: string;
  year: number | null;
  department: string;
  paymentMethod: "instapay" | "vodafone" | "orange";
  transactionNumber: string;
  senderPhone: string;
  senderName: string;
}

const emptyForm: FormData = {
  fullName: "",
  whatsapp: "",
  year: null,
  department: "",
  paymentMethod: "instapay",
  transactionNumber: "",
  senderPhone: "",
  senderName: "",
};

const isValidPhone = (p: string) => /^01\d{9}$/.test(p);

export const FayoumTripForm: React.FC = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<FormData>(emptyForm);
  const [companions, setCompanions] = useState<TripCompanion[]>([]);
  const [paymentScreenshot, setPaymentScreenshot] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [withLunch, setWithLunch] = useState(false);

  const totalSteps = 4;
  const stepLabels = ["بياناتك", "الدراسة", "الباقة والمرافقين", "الدفع والإيصال"];
  const seats = 1 + companions.length;
  const pricePerSeat = EVENT.price + (withLunch ? EVENT.lunchAddon.price : 0);
  const totalPrice = pricePerSeat * seats;
  const mealPlanLabel = withLunch ? "فطار وغدا" : "فطار بس";
  const departments = departmentsForYear(formData.year);

  // ممنوع تكرار رقم الطالب أو رقم مرافق مع رقم تاني في نفس التسجيل
  const allPhones = [formData.whatsapp, ...companions.map((c) => c.phone)].filter(Boolean);
  const hasDuplicatePhone = new Set(allPhones).size !== allPhones.length;

  const companionsValid =
    companions.every((c) => c.name.trim().length >= 3 && isValidPhone(c.phone)) && !hasDuplicatePhone;

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return formData.fullName.trim().length >= 4 && isValidPhone(formData.whatsapp);
      case 2:
        return formData.year !== null && departments.includes(formData.department);
      case 3:
        return companionsValid;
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

  const selectYear = (year: number) => {
    const allowed = departmentsForYear(year);
    setFormData((prev) => ({
      ...prev,
      year,
      // لو القسم اللي كان مختار مش متاح للفرقة الجديدة نمسحه
      department: allowed.includes(prev.department) ? prev.department : "",
    }));
  };

  const addCompanion = () => {
    if (companions.length >= EVENT.maxCompanions) return;
    setCompanions((prev) => [...prev, { name: "", phone: "" }]);
  };

  const updateCompanion = (index: number, patch: Partial<TripCompanion>) =>
    setCompanions((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  const removeCompanion = (index: number) => setCompanions((prev) => prev.filter((_, i) => i !== index));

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

  // بنصغّر صورة الإيصال قبل الرفع (سكرين الموبايل ممكن تبقى 3MB+ وده كان مبطّأ الحجز)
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

  // الرقم ده متسجل قبل كده في الرحلة؟ (بنستخدم الدالة المحدودة برقم واحد، anon مايقدرش يقرا الجدول)
  const isPhoneAlreadyRegistered = async (phone: string) => {
    const { data, error } = await supabase.rpc("find_bookings_by_phone", { p_phone: phone });
    if (error) return false;
    return (data || []).some(
      (b: { selected_package: string; status: string }) =>
        b.selected_package === EVENT.selectedPackage && b.status !== "rejected"
    );
  };

  const handleSubmit = async () => {
    if (!paymentScreenshot || formData.year === null) return;
    setIsSubmitting(true);
    try {
      if (await isPhoneAlreadyRegistered(formData.whatsapp)) {
        toast.error("رقم الموبايل ده متسجل بالفعل في الرحلة. تقدر تتابع حجزك من صفحة الاستعلام.");
        return;
      }

      const generatedOrderNumber = `${EVENT.orderPrefix}-${Date.now().toString(36).toUpperCase()}`;
      const receipt = await compressImage(paymentScreenshot);
      const ext = receipt.name.split(".").pop() || "jpg";
      const screenshotUrl = await uploadFile(receipt, `${generatedOrderNumber}-${Date.now()}.${ext}`);

      // InstaPay بيطلب اسم الحساب، والمحافظ بتطلب الرقم المحول منه
      const sender = (formData.paymentMethod === "instapay" ? formData.senderName : formData.senderPhone).trim();

      const details = [
        { type: "year", value: String(formData.year) },
        { type: "department", value: formData.department },
        { type: "meal_plan", value: mealPlanLabel },
        ...companions.map((c) => ({
          type: "companion",
          name: c.name.trim(),
          phone: c.phone,
          value: `${c.name.trim()} | ${c.phone}`,
        })),
      ];

      const { error: insertError } = await supabase.from("bookings").insert({
        order_number: generatedOrderNumber,
        selected_package: EVENT.selectedPackage,
        student_tickets: 1,
        companion_tickets: companions.length,
        companions_details: details,
        customer_name: formData.fullName.trim(),
        customer_phone: formData.whatsapp,
        customer_national_id: `${yearLabel(formData.year)} | القسم: ${formData.department}`,
        customer_year: String(formData.year),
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
      toast.success("تم تسجيلك في الرحلة بنجاح");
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
    setCompanions([]);
    setWithLunch(false);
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
              <Row label="رقم الحجز:" value={<span className="font-mono text-primary">{orderNumber}</span>} />
              <Row label="الاسم:" value={formData.fullName} />
              <Row label="الفرقة / القسم:" value={`${yearLabel(formData.year)} - ${formData.department}`} />
              <Row label="رقم الواتساب:" value={<span className="font-mono" dir="ltr">{formData.whatsapp}</span>} />
              {companions.map((c, i) => (
                <Row key={i} label={`المرافق ${i + 1}:`} value={`${c.name} (${c.phone})`} />
              ))}
              <Row label="الباقة:" value={mealPlanLabel} />
              <Row label="عدد المقاعد:" value={seats} />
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
                تسجيل طالب آخر
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto text-right space-y-4 sm:space-y-6" dir="rtl">
      <div className="flex items-center justify-between px-1">
        <img src={logo} alt="Logo" className="h-9 sm:h-12 w-auto object-contain drop-shadow-xs" />
        <img src={logo2} alt="Logo 2" className="h-9 sm:h-12 w-auto object-contain drop-shadow-xs" />
      </div>

      {/* سلايدر صور الفيوم -- صور بس من غير كتابة */}
      <PhotoSlider />

      <div className="bg-transparent p-0 space-y-6">
        <div className="space-y-4 pb-4 border-b border-border/50">
          <div className="space-y-1">
            <p className="text-xs font-bold text-primary">{EVENT.subtitle}</p>
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-2xl sm:text-3xl font-black text-foreground leading-snug tracking-tight">{EVENT.title}</h1>
              <span className="text-primary text-[11px] sm:text-xs font-black tracking-[0.2em] uppercase whitespace-nowrap" dir="ltr">
                {EVENT.titleEn}
              </span>
            </div>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-primary">{EVENT.price}</span>
            <span className="text-xs sm:text-sm font-bold text-muted-foreground">EGP / للفرد بالفطار</span>
          </div>

          <div className="space-y-2.5 text-xs sm:text-sm text-muted-foreground font-medium leading-relaxed pt-1">
            <div className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
              <p><strong className="text-foreground font-bold">الموعد:</strong> {EVENT.dateLabel}</p>
            </div>
            <div className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
              <p>
                <strong className="text-foreground font-bold">السعر شامل:</strong> البرنامج كله - {EVENT.includes.join(" - ")}
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
              <p>
                <strong className="text-foreground font-bold">الغدا اختياري:</strong> +{EVENT.lunchAddon.price} ج للفرد (
                {EVENT.price + EVENT.lunchAddon.price} ج فطار وغدا)
              </p>
            </div>
          </div>

          <ProgramAccordion />
        </div>

        <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-md py-3.5 px-0 border-b border-border/50 transition-all">
          <StepIndicator currentStep={currentStep} totalSteps={totalSteps} labels={stepLabels} />
        </div>

        {/* Step 1: Student info */}
        {currentStep === 1 && (
          <div className="space-y-4 animate-fade-in">
            <div className="space-y-1.5">
              <label className="gform-label">
                الاسم بالكامل <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                placeholder="اكتب اسمك بالكامل (عربي أو إنجليزي)"
                className="gform-input"
              />
            </div>

            <hr className="border-border/40 my-1" />

            <PhoneInput
              label="رقم الموبايل (واتساب)"
              value={formData.whatsapp}
              onChange={(v) => setFormData({ ...formData, whatsapp: v })}
            />

          </div>
        )}

        {/* Step 2: Year + department */}
        {currentStep === 2 && (
          <div className="space-y-5 animate-fade-in">
            <div className="space-y-2">
              <label className="gform-label">
                الفرقة الدراسية <span className="text-destructive">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {EVENT.years.map((y) => (
                  <button
                    key={y.value}
                    type="button"
                    onClick={() => selectYear(y.value)}
                    className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all border ${
                      formData.year === y.value
                        ? "bg-primary text-white border-primary shadow-xs"
                        : "bg-background border-border hover:border-primary/50 text-foreground"
                    }`}
                  >
                    {y.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="gform-label">
                القسم <span className="text-destructive">*</span>
              </label>
              {departments.length === 0 ? (
                <p className="text-xs text-muted-foreground">اختار الفرقة الدراسية الأول.</p>
              ) : (
                <>
                  <p className="text-[11px] text-muted-foreground">
                    {formData.year! <= 2
                      ? "الفرقة الأولى والتانية: عام (General) أو AI"
                      : "الفرقة التالتة والرابعة: CS أو AI أو IT أو IS"}
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {departments.map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => setFormData({ ...formData, department: dept })}
                        className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold font-mono transition-all border ${
                          formData.department === dept
                            ? "bg-primary text-white border-primary shadow-xs"
                            : "bg-background border-border hover:border-primary/50 text-foreground"
                        }`}
                      >
                        {dept}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Step 3: Package + companions */}
        {currentStep === 3 && (
          <div className="space-y-5 animate-fade-in">
            <div className="space-y-2.5">
              <h3 className="text-base font-bold text-foreground">اختار الباقة</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { lunch: false, title: "فطار", price: EVENT.price, note: "البرنامج كله + الفطار" },
                  { lunch: true, title: "فطار وغدا", price: EVENT.price + EVENT.lunchAddon.price, note: "البرنامج كله + الفطار + الغدا" },
                ].map((opt) => {
                  const active = withLunch === opt.lunch;
                  return (
                    <button
                      key={opt.title}
                      type="button"
                      onClick={() => setWithLunch(opt.lunch)}
                      aria-pressed={active}
                      className={`relative rounded-2xl border p-3.5 sm:p-4 text-right transition-all ${
                        active
                          ? "border-primary bg-primary/[0.04] ring-2 ring-primary/20"
                          : "border-border/70 bg-card hover:border-primary/40"
                      }`}
                    >
                      <span
                        className={`absolute top-3.5 left-3.5 w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          active ? "border-primary" : "border-muted-foreground/40"
                        }`}
                      >
                        {active && <span className="w-2 h-2 rounded-full bg-primary" />}
                      </span>
                      <span className="block text-sm font-bold text-foreground">{opt.title}</span>
                      <span className="block mt-1.5">
                        <span className="text-xl font-black text-primary">{opt.price}</span>
                        <span className="text-[11px] font-bold text-muted-foreground mr-1">ج / للفرد</span>
                      </span>
                      <span className="block text-[11px] text-muted-foreground mt-1 leading-relaxed">{opt.note}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <hr className="border-border/40" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-foreground">مين جاي معاك؟</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  اختياري — تقدر تضيف لحد {EVENT.maxCompanions} مرافقين بنفس سعر الفرد.
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-bold text-primary bg-primary/10 rounded-full px-2.5 py-1 font-mono">
                {companions.length}/{EVENT.maxCompanions}
              </span>
            </div>

            {companions.map((c, i) => (
              <div key={i} className="rounded-2xl border border-border/70 bg-card p-4 space-y-3.5 animate-fade-in">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      {i + 1}
                    </span>
                    <span className="text-sm font-bold">المرافق {i === 0 ? "الأول" : "التاني"}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeCompanion(i)}
                    aria-label="حذف المرافق"
                    className="w-8 h-8 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  <label className="gform-label">
                    الاسم بالكامل <span className="text-destructive">*</span>
                  </label>
                  <input
                    type="text"
                    value={c.name}
                    onChange={(e) => updateCompanion(i, { name: e.target.value })}
                    placeholder="اسم المرافق (عربي أو إنجليزي)"
                    className="gform-input"
                  />
                </div>
                <PhoneInput
                  label="رقم الموبايل (واتساب)"
                  value={c.phone}
                  onChange={(v) => updateCompanion(i, { phone: v })}
                />
              </div>
            ))}

            {hasDuplicatePhone && (
              <p className="text-xs text-destructive">مينفعش تكرر رقم موبايلك أو نفس رقم المرافق مرتين.</p>
            )}

            {companions.length < EVENT.maxCompanions && (
              <button
                type="button"
                onClick={addCompanion}
                className="w-full py-3 rounded-xl border border-dashed border-primary/40 bg-primary/[0.03] text-primary font-bold text-sm hover:bg-primary/10 hover:border-primary/60 transition-all flex items-center justify-center gap-2"
              >
                <UserPlus className="w-4 h-4" />
                {companions.length === 0 ? "إضافة مرافق" : "إضافة مرافق تاني"}
              </button>
            )}

            <div className="flex items-center justify-between rounded-2xl bg-muted/40 border border-border/60 px-4 py-3.5">
              <div>
                <span className="block text-[11px] text-muted-foreground">المطلوب تحويله</span>
                <span className="block text-xs text-muted-foreground mt-0.5 font-mono" dir="ltr">
                  {pricePerSeat} × {seats}
                </span>
              </div>
              <span className="text-xl font-black text-primary">
                {totalPrice} <span className="text-xs font-bold">جنيه</span>
              </span>
            </div>
          </div>
        )}

        {/* Step 4: Payment */}
        {currentStep === 4 && (
          <div className="animate-fade-in">
            <PaymentUpload
              companions={[]}
              selectedMethod={formData.paymentMethod}
              onMethodSelect={(method) => setFormData({ ...formData, paymentMethod: method || "instapay" })}
              paymentScreenshot={paymentScreenshot}
              onScreenshotChange={(file) => setPaymentScreenshot(file)}
              paymentDetails={{
                transactionNumber: formData.transactionNumber,
                senderPhone: formData.senderPhone,
                senderName: formData.senderName,
              }}
              onPaymentDetailsChange={(details) =>
                setFormData({
                  ...formData,
                  transactionNumber: details.transactionNumber,
                  senderPhone: details.senderPhone,
                  senderName: details.senderName,
                })
              }
              companionsCount={companions.length}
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

// برنامج الرحلة -- مقفول افتراضياً وبيتفتح بضغطة
const ProgramAccordion = () => {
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
            <CalendarDays className="w-5 h-5" />
          </span>
          <span>
            <span className="block text-sm font-bold text-foreground">برنامج الرحلة</span>
          </span>
        </span>
        <ChevronDown
          className={`w-5 h-5 text-muted-foreground shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <ol className="relative px-4 pb-4 pt-1">
            {EVENT.program.map((item, i) => {
              const last = i === EVENT.program.length - 1;
              return (
                <li key={i} className="relative flex items-start gap-3 pb-3 last:pb-0">
                  {!last && <span className="absolute top-7 bottom-0 right-[13px] w-0.5 bg-primary/25" />}
                  <span className="relative z-10 w-7 h-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-xs">
                    {i + 1}
                  </span>
                  <span className="pt-1 text-xs sm:text-sm text-foreground/80 leading-relaxed">{item}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
};

// سلايدر بيقلب لوحده كل 4 ثواني، وبيتحرك بالسحب على الموبايل أو بالنقط
const PhotoSlider = () => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const count = EVENT.gallery.length;

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % count), 4000);
    return () => clearInterval(id);
  }, [paused, count]);

  const go = (dir: number) => setIndex((i) => (i + dir + count) % count);

  return (
    <div
      className="relative h-56 sm:h-80 w-full overflow-hidden rounded-2xl sm:rounded-3xl border border-border/70 shadow-xs bg-muted"
      dir="ltr"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0].clientX;
        setPaused(true);
      }}
      onTouchEnd={(e) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        setPaused(false);
        if (start === null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
      }}
    >
      <div
        className="flex h-full transition-transform duration-700 ease-out"
        style={{ transform: `translateX(-${index * 100}%)` }}
      >
        {EVENT.gallery.map((g, i) => (
          <img
            key={g.src}
            src={g.src}
            alt={g.caption}
            loading={i === 0 ? "eager" : "lazy"}
            draggable={false}
            className="w-full h-full object-cover shrink-0 select-none"
          />
        ))}
      </div>

      <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
        {EVENT.gallery.map((g, i) => (
          <button
            key={g.src}
            type="button"
            aria-label={`صورة ${i + 1}`}
            onClick={() => setIndex(i)}
            className={`h-1.5 rounded-full transition-all ${i === index ? "w-6 bg-white" : "w-1.5 bg-white/60"}`}
          />
        ))}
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

const PhoneInput = ({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) => {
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
      {invalid ? (
        <p className="text-xs text-destructive">لازم يكون 11 رقم ويبدأ بـ 01</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
};

export default FayoumTripForm;
