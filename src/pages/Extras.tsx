import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Clock,
  XCircle,
  Gem,
  Heart,
  Loader2,
  Minus,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import PaymentUpload from "@/components/PaymentUpload";
import { publicSupabase as supabase } from "@/integrations/supabase/publicClient";
import { toast } from "sonner";
import { EVENT, programLabel } from "@/config/event";

// صفحة الإضافات: الخريج اللي حجز بالفعل يدخل رقمه، ويضيف ترقية الدرع أو مرافقين أو تكريم أهل،
// ويدفع الفرق بس. كل عملية شراء بتتسجل كطلب منفصل مربوط برقم الحجز الأصلي، والأدمن بيوافق عليه من اللوحة.

type Detail = { type: string; value?: string; name?: string; shield?: string; price?: number };

interface BookingRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  selected_package: string;
  status: string;
  total_price: number;
  companion_tickets: number;
  companions_details: Detail[] | null;
  created_at: string;
}

type Stage = "lookup" | "choose" | "pay" | "done";

const isValidPhone = (p: string) => /^01\d{9}$/.test(p);
const detailsOf = (b: BookingRow): Detail[] => (Array.isArray(b.companions_details) ? b.companions_details : []);
const getDetail = (b: BookingRow, t: string) => detailsOf(b).find((d) => d.type === t)?.value;

const CRYSTAL = EVENT.shields.find((s) => s.price > 0)!;

// الرقم بيتحفظ على نفس الجهاز عشان لما يرجع للصفحة يلاقي حجزه على طول
const PHONE_KEY = "nafs_extras_phone";
const readSavedPhone = () => {
  try {
    return localStorage.getItem(PHONE_KEY) || "";
  } catch {
    return "";
  }
};
const savePhone = (v: string | null) => {
  try {
    if (v) localStorage.setItem(PHONE_KEY, v);
    else localStorage.removeItem(PHONE_KEY);
  } catch {
    /* التخزين مقفول (وضع خاص) -- مش مشكلة */
  }
};

const statusMeta = (status: string) =>
  status === "approved"
    ? { label: "مؤكَّد", cls: "bg-primary/10 text-primary border-primary/20", Icon: CheckCircle }
    : status === "rejected"
      ? { label: "مرفوض", cls: "bg-destructive/10 text-destructive border-destructive/20", Icon: XCircle }
      : { label: "قيد المراجعة", cls: "bg-accent/15 text-[#8a5f00] border-accent/40", Icon: Clock };

const StatusBadge = ({ status }: { status: string }) => {
  const m = statusMeta(status);
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-bold rounded-full border px-2 py-0.5 ${m.cls}`}>
      <m.Icon className="w-3 h-3" />
      {m.label}
    </span>
  );
};

const addonItems = (b: BookingRow): string[] => {
  const items: string[] = [];
  if (getDetail(b, "shield_upgrade")) items.push("ترقية الدرع إلى كريستال");
  const extra = Number(getDetail(b, "extra_companions_count")) || 0;
  if (extra > 0) items.push(`${extra} مرافق إضافي`);
  detailsOf(b)
    .filter((d) => d.type === "parent_honor")
    .forEach((d) => items.push(`تكريم ${d.name} (${d.shield})`));
  return items;
};

// بنصغّر صورة الإيصال قبل الرفع عشان الرفع مايبقاش بطيء من الموبايل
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

const Extras: React.FC = () => {
  const [stage, setStage] = useState<Stage>("lookup");
  const [phone, setPhone] = useState(readSavedPhone);
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [booking, setBooking] = useState<BookingRow | null>(null);
  // كل طلبات الإضافات على الحجز (حتى المرفوضة، عشان تظهر في السجل)
  const [addonHistory, setAddonHistory] = useState<BookingRow[]>([]);
  const previousAddons = useMemo(() => addonHistory.filter((b) => b.status !== "rejected"), [addonHistory]);

  // اختيارات الإضافات
  const [upgradeShield, setUpgradeShield] = useState(false);
  const [extraCompanions, setExtraCompanions] = useState(0);
  const [honorees, setHonorees] = useState<{ name: string; shield: string }[]>([]);

  // الدفع
  const [paymentMethod, setPaymentMethod] = useState<"instapay" | "vodafone" | "orange">("instapay");
  const [payment, setPayment] = useState({ transactionNumber: "", senderPhone: "", senderName: "" });
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderNumber, setOrderNumber] = useState("");
  // وضع قائمة الانتظار بيقفل أي طلب جديد من الداتابيز (حتى الإضافات)، فبنعرف المستخدم من الأول
  const [closed, setClosed] = useState(false);

  // الحالة الحالية للحجز بعد حساب أي إضافات سابقة (مش مرفوضة)
  const current = useMemo(() => {
    if (!booking) return null;
    const all = [booking, ...previousAddons];
    const honors = all.flatMap((b) => detailsOf(b).filter((d) => d.type === "parent_honor"));
    const extra = all.reduce((sum, b) => sum + (Number(getDetail(b, "extra_companions_count")) || 0), 0);
    const hasCrystal =
      (getDetail(booking, "trophy_type") || "").includes("كريستال") ||
      previousAddons.some((b) => !!getDetail(b, "shield_upgrade"));
    const pendingExtra = previousAddons
      .filter((b) => b.status === "pending")
      .reduce((sum, b) => sum + (Number(getDetail(b, "extra_companions_count")) || 0), 0);
    const crystalPending =
      !(getDetail(booking, "trophy_type") || "").includes("كريستال") &&
      previousAddons.some((b) => !!getDetail(b, "shield_upgrade")) &&
      !previousAddons.some((b) => !!getDetail(b, "shield_upgrade") && b.status === "approved");
    const honorRows = all.flatMap((b) =>
      detailsOf(b)
        .filter((d) => d.type === "parent_honor")
        .map((d) => ({ name: d.name, shield: d.shield, status: b.status }))
    );
    return { honors, honorRows, extra, pendingExtra, hasCrystal, crystalPending, attendees: 1 + EVENT.freeCompanions + extra };
  }, [booking, previousAddons]);

  const honorPrice = (id: string) => EVENT.parentHonorShields.find((x) => x.id === id)?.price ?? 0;
  const honorLabel = (id: string) => EVENT.parentHonorShields.find((x) => x.id === id)?.label ?? "";

  const lines = [
    upgradeShield && { label: "ترقية الدرع إلى كريستال", amount: CRYSTAL.price },
    extraCompanions > 0 && {
      label: `مرافقون إضافيون (${extraCompanions} × ${EVENT.companionPrice})`,
      amount: extraCompanions * EVENT.companionPrice,
    },
    ...honorees.map((h, i) => ({
      label: `تكريم ${h.name.trim() || `المكرَّم ${i + 1}`} — ${honorLabel(h.shield)}`,
      amount: honorPrice(h.shield),
    })),
  ].filter(Boolean) as { label: string; amount: number }[];
  const total = lines.reduce((s, l) => s + l.amount, 0);
  const honoreesValid = honorees.every((h) => h.name.trim().length >= 3);
  const canCheckout = total > 0 && honoreesValid && !closed;
  const canPay =
    payment.transactionNumber.trim() !== "" &&
    (paymentMethod === "instapay" ? payment.senderName.trim() !== "" : payment.senderPhone.length === 11) &&
    screenshot !== null;

  const resetSelections = () => {
    setUpgradeShield(false);
    setExtraCompanions(0);
    setHonorees([]);
    setPayment({ transactionNumber: "", senderPhone: "", senderName: "" });
    setScreenshot(null);
  };

  const lookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isValidPhone(phone)) return;
    setSearching(true);
    setLookupError("");
    try {
      const { data, error } = await supabase.rpc("find_bookings_by_phone", { p_phone: phone });
      if (error) throw error;
      const rows = (data || []) as unknown as BookingRow[];
      const mains = rows.filter((b) => b.selected_package === EVENT.selectedPackage);
      const active = mains.find((b) => b.status !== "rejected");
      if (!active) {
        setLookupError(
          mains.length > 0
            ? "حجزك بهذا الرقم مرفوض، لذلك لا يمكن إضافة إضافات عليه. تواصل مع المنظمين."
            : "لم نجد حجزًا في حفل التخرج بهذا الرقم. تأكد من الرقم الذي سجّلت به."
        );
        return;
      }
      setBooking(active);
      setAddonHistory(
        rows
          .filter((b) => b.selected_package === EVENT.addonPackage && getDetail(b, "addon_for") === active.order_number)
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      );
      savePhone(phone);
      resetSelections();
      setStage("choose");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error("Lookup failed:", err);
      setLookupError("تعذّر البحث الآن، حاول مرة أخرى بعد قليل.");
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    supabase
      .from("app_settings")
      .select("homepage_mode")
      .eq("id", "main")
      .maybeSingle()
      .then(({ data }) => setClosed(data?.homepage_mode === "waiting"));
  }, []);

  // لو الرقم محفوظ من زيارة قبل كده، نجيب الحجز على طول
  useEffect(() => {
    if (isValidPhone(phone)) lookup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (!booking || !screenshot || !canPay || !canCheckout) return;
    setSubmitting(true);
    try {
      const generated = `${EVENT.addonOrderPrefix}-${Date.now().toString(36).toUpperCase()}`;
      const receipt = await compressImage(screenshot);
      const ext = receipt.name.split(".").pop() || "jpg";
      const path = `${generated}-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("payment-screenshots").upload(path, receipt);
      if (uploadError) throw uploadError;
      const screenshotUrl = supabase.storage.from("payment-screenshots").getPublicUrl(path).data.publicUrl;

      const sender = (paymentMethod === "instapay" ? payment.senderName : payment.senderPhone).trim();
      const details: Detail[] = [
        { type: "addon_for", value: booking.order_number },
        { type: "program", value: getDetail(booking, "program") || "" },
        ...(upgradeShield ? [{ type: "shield_upgrade", value: `${CRYSTAL.label} (+${CRYSTAL.price}ج)` }] : []),
        ...(extraCompanions > 0 ? [{ type: "extra_companions_count", value: String(extraCompanions) }] : []),
        ...honorees.map((h) => ({
          type: "parent_honor",
          name: h.name.trim(),
          shield: honorLabel(h.shield),
          price: honorPrice(h.shield),
          value: `${h.name.trim()} (${honorLabel(h.shield)})`,
        })),
      ];

      const { error } = await supabase.from("bookings").insert({
        order_number: generated,
        selected_package: EVENT.addonPackage,
        student_tickets: 0,
        companion_tickets: extraCompanions,
        companions_details: details,
        customer_name: booking.customer_name,
        customer_phone: booking.customer_phone,
        customer_national_id: `إضافات على حجز ${booking.order_number}`,
        customer_year: "خريج",
        payment_method: paymentMethod,
        transaction_number: payment.transactionNumber,
        sender_phone: sender || null,
        sender_name: sender || null,
        payment_screenshot_url: screenshotUrl,
        total_price: total,
        booking_type: "graduation",
        batch: EVENT.batch,
      });
      if (error) throw error;

      setOrderNumber(generated);
      setStage("done");
      toast.success("تم إرسال طلب الإضافات بنجاح");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error("Add-on submission failed:", err);
      toast.error((err as { message?: string })?.message || "حدث خطأ أثناء الإرسال، حاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background py-6 sm:py-10" dir="rtl">
      <div className="container max-w-2xl mx-auto px-4 space-y-6 text-right pb-28">
        {/* الشعارات */}
        <div className="flex items-center justify-between gap-4 px-1">
          {EVENT.logos.map((l) => (
            <img key={l.src} src={l.src} alt={l.alt} className="h-11 sm:h-14 w-auto object-contain" />
          ))}
        </div>

        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary bg-primary/10 rounded-full px-3 py-1">
            <Plus className="w-3.5 h-3.5" />
            إضافات على حجزك
          </span>
          <h1 className="text-2xl sm:text-3xl font-black leading-tight text-foreground">أضف إلى حجزك في الحفل</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            رقِّ درعك إلى كريستال، أو أضف مرافقين، أو كرِّم أهلك — وادفع الفرق فقط.
          </p>
        </div>

        {/* 1) البحث برقم الهاتف */}
        {stage === "lookup" && (
          <form onSubmit={lookup} className="rounded-3xl border border-border/70 bg-card p-5 sm:p-6 space-y-4 shadow-xs animate-fade-in">
            <div>
              <h2 className="text-base font-bold text-foreground">ادخل رقم الهاتف الذي حجزت به</h2>
              <p className="text-xs text-muted-foreground mt-1">نفس رقم الواتساب المسجَّل في حجز حفل التخرج.</p>
            </div>
            <div className="relative">
              <input
                type="tel"
                inputMode="numeric"
                autoFocus
                maxLength={11}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 11));
                  setLookupError("");
                }}
                placeholder="01012345678"
                dir="ltr"
                className="w-full h-14 rounded-2xl border border-border bg-background px-4 text-left font-mono text-lg tracking-wider focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50 transition"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground font-mono">
                {phone.length}/11
              </span>
            </div>
            {lookupError && (
              <p className="text-sm text-destructive bg-destructive/5 border border-destructive/20 rounded-xl px-3 py-2.5">{lookupError}</p>
            )}
            <button
              type="submit"
              disabled={!isValidPhone(phone) || searching}
              className="w-full h-12 rounded-2xl bg-primary text-white font-bold text-sm hover:bg-primary/90 transition disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              {searching ? "جارٍ البحث..." : "عرض حجزي"}
            </button>
            <p className="text-xs text-muted-foreground text-center">
              لم تحجز بعد؟{" "}
              <Link to="/" className="text-primary font-bold hover:underline">
                احجز تذكرتك من هنا
              </Link>
            </p>
          </form>
        )}

        {/* ملخص الحجز (في خطوتي الاختيار والدفع) */}
        {booking && current && (stage === "choose" || stage === "pay") && (
          <div className="rounded-3xl bg-gradient-to-br from-primary to-[#3d0716] text-white p-5 sm:p-6 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-white/70 font-semibold">حجزك</p>
                <p className="text-lg font-black truncate">{booking.customer_name}</p>
                <p className="text-xs text-white/80 mt-0.5">{programLabel(getDetail(booking, "program"))}</p>
              </div>
              <span
                className={`shrink-0 text-[11px] font-bold rounded-full px-2.5 py-1 ${
                  booking.status === "approved" ? "bg-white/20 text-white" : "bg-accent/25 text-white"
                }`}
              >
                {booking.status === "approved" ? "مؤكَّد" : "قيد المراجعة"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4 text-center">
              <div className="rounded-xl bg-white/10 py-2.5">
                <p className="text-lg font-black">{current.attendees}</p>
                <p className="text-[10px] text-white/75">أفراد</p>
              </div>
              <div className="rounded-xl bg-white/10 py-2.5">
                <p className="text-sm font-black mt-0.5">{current.hasCrystal ? "كريستال" : "قطيفة"}</p>
                <p className="text-[10px] text-white/75 mt-0.5">الدرع</p>
              </div>
              <div className="rounded-xl bg-white/10 py-2.5">
                <p className="text-lg font-black">{current.honors.length}</p>
                <p className="text-[10px] text-white/75">تكريم</p>
              </div>
            </div>
            <p className="text-[11px] text-white/60 mt-3 font-mono">{booking.order_number}</p>
          </div>
        )}

        {/* وضعك الحالي + سجل الإضافات */}
        {booking && current && stage === "choose" && (
          <section className="rounded-3xl border border-border/70 bg-card overflow-hidden animate-fade-in">
            <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-foreground">وضعك الحالي</h3>
              <StatusBadge status={booking.status} />
            </div>
            <dl className="divide-y divide-border/60 text-sm">
              <div className="flex items-start justify-between gap-3 px-5 py-3">
                <dt className="text-muted-foreground shrink-0">التذكرة</dt>
                <dd className="font-semibold text-left">
                  تذكرة الخريج + {EVENT.freeCompanions} مرافقين مجانًا
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 px-5 py-3">
                <dt className="text-muted-foreground shrink-0">المرافقون الإضافيون</dt>
                <dd className="font-semibold text-left">
                  {current.extra === 0 ? "لا يوجد" : `${current.extra} مرافق`}
                  {current.pendingExtra > 0 && (
                    <span className="block text-xs text-[#8a5f00] font-medium mt-0.5">
                      منهم {current.pendingExtra} قيد المراجعة
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 px-5 py-3">
                <dt className="text-muted-foreground shrink-0">درع التخرج</dt>
                <dd className="font-semibold text-left">
                  {current.hasCrystal ? "درع كريستال" : "درع قطيفة"}
                  {current.crystalPending && (
                    <span className="block text-xs text-[#8a5f00] font-medium mt-0.5">الترقية قيد المراجعة</span>
                  )}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 px-5 py-3">
                <dt className="text-muted-foreground shrink-0">تكريم أولياء الأمور</dt>
                <dd className="font-semibold text-left space-y-1">
                  {current.honorRows.length === 0
                    ? "لا يوجد"
                    : current.honorRows.map((h, i) => (
                        <span key={i} className="flex items-center justify-end gap-2">
                          <span>
                            {h.name} <span className="text-muted-foreground font-medium">({h.shield})</span>
                          </span>
                          {h.status !== "approved" && <StatusBadge status={h.status} />}
                        </span>
                      ))}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 px-5 py-3 bg-muted/30">
                <dt className="text-muted-foreground">إجمالي الحضور</dt>
                <dd className="font-black text-primary">{current.attendees} أفراد</dd>
              </div>
            </dl>

            {addonHistory.length > 0 && (
              <div className="border-t border-border/60 px-5 py-4 space-y-2.5">
                <h4 className="text-sm font-bold text-foreground">طلبات الإضافات السابقة</h4>
                {addonHistory.map((b) => (
                  <div key={b.id} className="rounded-2xl border border-border/60 bg-background px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-muted-foreground">{b.order_number}</span>
                      <StatusBadge status={b.status} />
                    </div>
                    <p className={`text-sm mt-1.5 ${b.status === "rejected" ? "line-through text-muted-foreground" : "text-foreground"}`}>
                      {addonItems(b).join("، ")}
                    </p>
                    <div className="flex items-center justify-between mt-1.5 text-xs text-muted-foreground">
                      <span>{new Date(b.created_at).toLocaleDateString("ar-EG", { day: "numeric", month: "long" })}</span>
                      <span className="font-bold text-foreground">{Number(b.total_price)} ج</span>
                    </div>
                  </div>
                ))}
                {addonHistory.some((b) => b.status === "rejected") && (
                  <p className="text-xs text-muted-foreground">الطلبات المرفوضة غير محسوبة في وضعك الحالي، ويمكنك طلبها من جديد.</p>
                )}
              </div>
            )}
          </section>
        )}

        {closed && (stage === "choose" || stage === "pay") && (
          <div className="rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-[#6b4a00] flex items-start gap-2.5">
            <Clock className="w-4 h-4 mt-0.5 shrink-0" />
            <span>طلب الإضافات متوقف مؤقتًا، ويمكنك متابعة وضعك الحالي فقط. جرّب لاحقًا.</span>
          </div>
        )}

        {stage === "choose" && current && (
          <div className="flex items-center gap-3 pt-1">
            <span className="h-px flex-1 bg-border" />
            <span className="text-sm font-bold text-foreground">المتاح لك الآن</span>
            <span className="h-px flex-1 bg-border" />
          </div>
        )}

        {/* 2) اختيار الإضافات */}
        {stage === "choose" && current && (
          <div className="space-y-5 animate-fade-in">
            {/* ترقية الدرع */}
            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-foreground">درع التخرج</h3>
              {current.hasCrystal ? (
                <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-4 flex items-center gap-3 text-sm">
                  <CheckCircle className="w-5 h-5 text-primary shrink-0" />
                  <span className="text-foreground font-semibold">
                    {current.crystalPending ? "طلبت ترقية الدرع إلى كريستال، وهي قيد المراجعة." : "درعك كريستال بالفعل."}
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setUpgradeShield((v) => !v)}
                  aria-pressed={upgradeShield}
                  className={`w-full flex items-center gap-3 rounded-2xl border p-4 text-right transition-all ${
                    upgradeShield
                      ? "border-primary bg-primary/[0.04] ring-2 ring-primary/20"
                      : "border-border/70 bg-card hover:border-primary/40"
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      upgradeShield ? "bg-primary text-white" : "bg-primary/10 text-primary"
                    }`}
                  >
                    <Gem className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-foreground">ترقية الدرع إلى كريستال</span>
                    <span className="block text-xs text-muted-foreground mt-0.5">بدلًا من درع القطيفة</span>
                  </span>
                  <span className="text-sm font-black text-primary shrink-0">+{CRYSTAL.price} ج</span>
                  <span
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                      upgradeShield ? "border-primary bg-primary" : "border-muted-foreground/40"
                    }`}
                  >
                    {upgradeShield && <CheckCircle className="w-3.5 h-3.5 text-white" />}
                  </span>
                </button>
              )}
            </section>

            {/* مرافقون إضافيون */}
            <section className="space-y-2.5">
              <h3 className="text-base font-bold text-foreground">مرافقون إضافيون</h3>
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/70 bg-card p-4">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </span>
                  <div>
                    <span className="block text-sm font-bold text-foreground">أضف مرافقين</span>
                    <span className="block text-xs text-muted-foreground mt-0.5">{EVENT.companionPrice} جنيهًا للفرد</span>
                  </div>
                </div>
                <div className="flex items-center gap-3" dir="ltr">
                  <button
                    type="button"
                    onClick={() => setExtraCompanions((n) => Math.max(0, n - 1))}
                    disabled={extraCompanions === 0}
                    aria-label="تقليل عدد المرافقين"
                    className="w-10 h-10 rounded-xl border border-border bg-background flex items-center justify-center hover:border-primary/50 hover:text-primary transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-8 text-center text-xl font-black tabular-nums" aria-live="polite">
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
            </section>

            {/* تكريم أولياء الأمور */}
            <section className="space-y-2.5">
              <div>
                <h3 className="text-base font-bold text-foreground">تكريم أولياء الأمور</h3>
                {current.honors.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1">
                    مسجَّل لديك: {current.honors.map((h) => `${h.name} (${h.shield})`).join("، ")}
                  </p>
                )}
              </div>

              {honorees.map((h, i) => (
                <div key={i} className="rounded-2xl border border-border/70 bg-card p-4 space-y-3 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold">مكرَّم جديد {honorees.length > 1 ? i + 1 : ""}</span>
                    <button
                      type="button"
                      onClick={() => setHonorees((prev) => prev.filter((_, k) => k !== i))}
                      aria-label="حذف المكرَّم"
                      className="w-8 h-8 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={h.name}
                    onChange={(e) =>
                      setHonorees((prev) => prev.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))
                    }
                    placeholder="الاسم المكتوب على الدرع، مثال: والدتي فاطمة حسن"
                    className="gform-input"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    {EVENT.parentHonorShields.map((opt) => {
                      const active = h.shield === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setHonorees((prev) => prev.map((x, k) => (k === i ? { ...x, shield: opt.id } : x)))
                          }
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
                className="w-full py-3 rounded-2xl border border-dashed border-primary/40 bg-primary/[0.03] text-primary font-bold text-sm hover:bg-primary/10 hover:border-primary/60 transition-all flex items-center justify-center gap-2"
              >
                <Heart className="w-4 h-4" />
                {honorees.length === 0 ? "إضافة تكريم لولي أمر" : "إضافة مكرَّم آخر"}
              </button>
            </section>

            <button
              type="button"
              onClick={() => {
                setStage("lookup");
                setBooking(null);
                setAddonHistory([]);
                setPhone("");
                savePhone(null);
              }}
              className="text-xs font-bold text-muted-foreground hover:text-foreground flex items-center gap-1.5"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              البحث برقم آخر
            </button>
          </div>
        )}

        {/* 3) الدفع */}
        {stage === "pay" && (
          <div className="space-y-5 animate-fade-in">
            <div className="rounded-2xl bg-muted/40 border border-border/60 px-4 py-3.5 space-y-1.5 text-sm">
              <p className="font-bold text-foreground mb-1">ملخص الإضافات</p>
              {lines.map((l, i) => (
                <div key={i} className="flex justify-between gap-3 text-muted-foreground">
                  <span>{l.label}</span>
                  <span className="font-semibold text-foreground shrink-0">{l.amount} ج</span>
                </div>
              ))}
            </div>

            <PaymentUpload
              companions={[]}
              selectedMethod={paymentMethod}
              onMethodSelect={(m) => setPaymentMethod(m || "instapay")}
              paymentScreenshot={screenshot}
              onScreenshotChange={setScreenshot}
              paymentDetails={payment}
              onPaymentDetailsChange={setPayment}
              companionsCount={0}
              totalOverride={total}
              accounts={EVENT.paymentAccounts}
            />

            <button
              type="button"
              onClick={() => setStage("choose")}
              className="text-xs font-bold text-muted-foreground hover:text-foreground flex items-center gap-1.5"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              تعديل الإضافات
            </button>
          </div>
        )}

        {/* 4) تم */}
        {stage === "done" && booking && (
          <div className="rounded-3xl border border-border bg-card p-6 sm:p-8 text-center space-y-4 shadow-sm animate-fade-in">
            <div className="w-16 h-16 bg-primary/10 text-primary border border-primary/30 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle className="w-9 h-9" />
            </div>
            <h2 className="text-xl font-bold text-foreground">تم إرسال طلب الإضافات</h2>
            <p className="text-sm text-muted-foreground">
              سنراجع التحويل ونضيفها إلى حجزك <span className="font-mono">{booking.order_number}</span>.
            </p>
            <div className="bg-muted/40 rounded-2xl border border-border text-sm text-right p-4 space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{l.label}</span>
                  <span className="font-bold shrink-0">{l.amount} ج</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-2">
                <span className="text-muted-foreground">رقم الطلب</span>
                <span className="font-bold font-mono text-primary">{orderNumber}</span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
              <Link
                to="/my-booking"
                className="px-6 py-2.5 rounded-xl bg-primary text-white font-bold text-sm hover:bg-primary/90 transition"
              >
                متابعة حالة حجزي
              </Link>
              <button
                type="button"
                onClick={() => {
                  resetSelections();
                  lookup();
                }}
                className="px-6 py-2.5 rounded-xl border border-border text-foreground font-medium text-sm hover:bg-muted transition"
              >
                إضافة شيء آخر
              </button>
            </div>
          </div>
        )}
        <footer className="pt-6">
          <div className="border-t border-primary/15 bg-gradient-to-b from-primary/[0.05] to-transparent rounded-t-3xl px-6 pt-10 pb-10 text-center">
            <p className="text-[11px] font-bold tracking-[0.2em] text-primary/70">تنظيم وإدارة</p>
            <img src="/evora-logo.png" alt="Evora Events" className="mx-auto mt-4 h-16 sm:h-20 w-auto object-contain" />
            <div className="mx-auto mt-7 mb-5 h-px w-16 bg-primary/20" />
            <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Evora Events. جميع الحقوق محفوظة.</p>
          </div>
        </footer>
      </div>

      {/* شريط الإجمالي الثابت أسفل الشاشة */}
      {(stage === "choose" || stage === "pay") && (
        <div className="fixed bottom-0 inset-x-0 z-40 border-t border-border/70 bg-background/95 backdrop-blur-md">
          <div className="container max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-4" dir="rtl">
            <div>
              <p className="text-[11px] text-muted-foreground">المطلوب تحويله</p>
              <p className="text-xl font-black text-primary leading-tight">
                {total} <span className="text-xs font-bold">جنيه</span>
              </p>
            </div>
            {stage === "choose" ? (
              <button
                type="button"
                onClick={() => {
                  setStage("pay");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                disabled={!canCheckout}
                className="h-12 px-6 rounded-2xl bg-primary text-white font-bold text-sm hover:bg-primary/90 transition disabled:opacity-50 flex items-center gap-2"
              >
                {closed ? "متوقف مؤقتًا" : total === 0 ? "اختر إضافة" : honoreesValid ? "متابعة للدفع" : "اكتب اسم المكرَّم"}
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!canPay || submitting || closed}
                className="h-12 px-6 rounded-2xl bg-primary text-white font-bold text-sm hover:bg-primary/90 transition disabled:opacity-50 flex items-center gap-2"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                {submitting ? "جارٍ الإرسال..." : "تأكيد الدفع"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Extras;
