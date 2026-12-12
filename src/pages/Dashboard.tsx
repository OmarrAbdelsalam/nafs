import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Lock, Search, Download, Eye, X, CreditCard, Package, Users, CheckCircle, XCircle, Clock, AlertTriangle, ChevronDown, ChevronUp, Trash2, ListOrdered, Settings, ToggleLeft, ToggleRight, Calendar, Shield, Edit3, Pencil, ExternalLink, LogOut } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { EVENT, LFD_EVENT, GRADUATION_BATCH, programLabel } from "@/config/event";


// ستايل اللوحة -- قريب من Shopify admin بألوان الموقع
const card = "bg-white rounded-xl shadow-[0_1px_0_rgba(26,26,26,0.07),0_0_0_1px_rgba(26,26,26,0.08)]";
const btn =
  "inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[13px] font-semibold bg-white text-[#303030] shadow-[inset_0_-1px_0_#d4d4d4,0_0_0_1px_#e3e3e3] hover:bg-[#f7f7f7] transition-colors disabled:opacity-50";
const btnPrimary =
  "inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[13px] font-semibold bg-primary text-white shadow-[inset_0_-1px_0_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-primary/90 transition-colors disabled:opacity-50";
const iconBtn =
  "inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#616161] hover:text-[#303030] hover:bg-[#ebebeb] transition-colors";
const inputCls = "h-9 rounded-lg border-[#d4d4d4] bg-white text-[#303030] focus-visible:ring-primary/30 focus-visible:ring-2 focus-visible:ring-offset-0";
const selectCls = "h-8 rounded-lg border-[#d4d4d4] bg-white text-[13px] text-[#303030] hover:bg-[#f7f7f7] hover:border-[#b5b5b5] transition-colors focus:ring-primary/30 focus:ring-offset-0 data-[state=open]:border-primary/50 data-[state=open]:ring-2 data-[state=open]:ring-primary/20";
const th = "px-4 py-2.5 text-right text-[12px] font-semibold whitespace-nowrap";
const td = "px-4 py-3";
const badgeTones = {
  success: "bg-[#cdfee1] text-[#0c5132]",
  attention: "bg-[#ffef9d] text-[#4f4700]",
  warning: "bg-[#ffd6a4] text-[#5e4200]",
  critical: "bg-[#fedad9] text-[#8e1f0b]",
  info: "bg-[#e0f0ff] text-[#00527c]",
  magic: "bg-[#f3e8ff] text-[#5700d1]",
  neutral: "bg-[#ebebeb] text-[#4a4a4a]",
} as const;
const badge = (tone: keyof typeof badgeTones) =>
  `inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[12px] font-medium whitespace-nowrap ${badgeTones[tone]}`;

// فرق سعر الدرع الكريستال عن الأساسي
const CRYSTAL_PRICE = EVENT.shields.find((x) => x.price > 0)?.price ?? 0;

interface WaitingListEntry {
  id: string;
  name: string;
  phone: string;
  selected_package: string;
  created_at: string;
}

interface CompanionDetail {
  type: string;
  value: string;
  [key: string]: any;
}

interface Booking {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  customer_national_id: string;
  customer_year: string;
  selected_package: string;
  student_tickets: number;
  companion_tickets: number;
  companions_details: CompanionDetail[] | null;
  payment_method: string;
  transaction_number: string;
  sender_phone: string | null;
  sender_name: string | null;
  payment_screenshot_url: string | null;
  total_price: number;
  created_at: string;
  status: string;
  booking_type: string;
}

const Dashboard = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  // null = لسه بنتأكد، false = الحساب داخل بس مش أدمن (الـ RLS بترجع صفر حجوزات من غير خطأ)
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [loginError, setLoginError] = useState<string>("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [trophyFilter, setTrophyFilter] = useState<string>("all");
  const [sashColorFilter, setSashColorFilter] = useState<string>("all");
  const [sashSizeFilter, setSashSizeFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("all");
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [showWaitingList, setShowWaitingList] = useState(false);
  const [waitingList, setWaitingList] = useState<WaitingListEntry[]>([]);
  const [waitingListLoading, setWaitingListLoading] = useState(false);
  const [homepageMode, setHomepageMode] = useState<"booking" | "waiting">("booking");
  const [savingMode, setSavingMode] = useState(false);
  const [currentBatch, setCurrentBatch] = useState<number>(EVENT.batch);
  // أدوات الوشاح والدرع خاصة بحجوزات حفلة التخرج بس
  const isGradBatch = currentBatch === GRADUATION_BATCH;
  const isTripBatch = currentBatch === EVENT.batch;
  // التابات اللي فوق في اللوحة -- الرحلة الأول وبعدها الإيفنتات القديمة
  const batchTabs = [{ batch: EVENT.batch, label: EVENT.title }];
  const currentBatchLabel = batchTabs.find((t) => t.batch === currentBatch)?.label ?? "";

  const switchBatch = (batch: number) => {
    setCurrentBatch(batch);
    setTrophyFilter("all");
    setSashColorFilter("all");
    setSashSizeFilter("all");
    setDepartmentFilter("all");
    setYearFilter("all");
    setDateFilter("all");
  };

  // Trophy Edit Modal State
  const [editingTrophyBooking, setEditingTrophyBooking] = useState<Booking | null>(null);
  const [editTrophyType, setEditTrophyType] = useState<string>("");
  const [editTrophyName, setEditTrophyName] = useState<string>("");
  const [editTotalPrice, setEditTotalPrice] = useState<number>(0);
  const [isSavingTrophy, setIsSavingTrophy] = useState<boolean>(false);

  const handleOpenTrophyModal = (booking: Booking) => {
    setEditingTrophyBooking(booking);
    const trophyTypeDetail = booking.companions_details?.find((d: any) => d.type === "trophy_type")?.value || "درع نحاسي (مجاناً)";
    const trophyNameDetail = booking.companions_details?.find((d: any) => d.type === "trophy_name")?.value || booking.customer_name || "";
    setEditTrophyType(trophyTypeDetail);
    setEditTrophyName(trophyNameDetail);
    setEditTotalPrice(Number(booking.total_price) || 0);
  };

  const handleTrophyTypeChange = (newType: string) => {
    const wasCrystal = editTrophyType.includes("كريستال");
    const isNowCrystal = newType.includes("كريستال");
    if (!wasCrystal && isNowCrystal) {
      setEditTotalPrice(prev => prev + CRYSTAL_PRICE);
    } else if (wasCrystal && !isNowCrystal) {
      setEditTotalPrice(prev => Math.max(0, prev - CRYSTAL_PRICE));
    }
    setEditTrophyType(newType);
  };

  const handleSaveTrophy = async () => {
    if (!editingTrophyBooking) return;
    setIsSavingTrophy(true);
    try {
      const existingDetails = Array.isArray(editingTrophyBooking.companions_details)
        ? [...editingTrophyBooking.companions_details]
        : [];

      const typeIdx = existingDetails.findIndex((d: any) => d.type === "trophy_type");
      if (typeIdx >= 0) {
        existingDetails[typeIdx] = { ...existingDetails[typeIdx], value: editTrophyType };
      } else {
        existingDetails.push({ type: "trophy_type", value: editTrophyType });
      }

      const nameIdx = existingDetails.findIndex((d: any) => d.type === "trophy_name");
      if (nameIdx >= 0) {
        existingDetails[nameIdx] = { ...existingDetails[nameIdx], value: editTrophyName };
      } else {
        existingDetails.push({ type: "trophy_name", value: editTrophyName });
      }

      const { error } = await supabase
        .from("bookings")
        .update({ 
          companions_details: existingDetails,
          total_price: editTotalPrice
        })
        .eq("id", editingTrophyBooking.id);

      if (error) throw error;

      setBookings((prev) =>
        prev.map((b) =>
          b.id === editingTrophyBooking.id
            ? { ...b, companions_details: existingDetails, total_price: editTotalPrice }
            : b
        )
      );

      toast.success("تم تحديث بيانات الدرع والمبلغ بنجاح");
      setEditingTrophyBooking(null);
    } catch (error) {
      console.error("Error updating trophy:", error);
      toast.error("فشل في تحديث بيانات الدرع");
    } finally {
      setIsSavingTrophy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setIsLoggingIn(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      setPassword("");
    } catch (err) {
      console.error("Login failed:", err);
      toast.error("البريد الإلكتروني أو كلمة المرور غير صحيحة");
    } finally {
      setIsLoggingIn(false);
    }
  };

  // الصلاحية بقت جاية من جلسة Supabase نفسها، مش من قيمة في localStorage.
  // من غير جلسة صالحة الـ RLS بترفض أي قراءة أو تعديل من الأساس.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setIsAuthenticated(!!data.session);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthenticated(!!session);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsAdmin(null);
      return;
    }
    // الدخول للوحة للأدمنز بس: أي حساب مش في public.admins بيتعمله خروج على طول
    supabase.rpc("is_dashboard_admin" as never).then(({ data, error }: { data: unknown; error: unknown }) => {
      if (error) {
        setIsAdmin(null);
        return;
      }
      if (data) {
        setIsAdmin(true);
        setLoginError("");
      } else {
        setIsAdmin(false);
        setLoginError("الحساب ده مش مسموح له يدخل لوحة التحكم");
        supabase.auth.signOut();
      }
    });
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchBookings();
      fetchHomepageMode();
    }
  }, [isAuthenticated]);

  // Real-time subscription for bookings
  useEffect(() => {
    if (!isAuthenticated) return;

    const bookingsChannel = supabase
      .channel('bookings-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'bookings' },
        (payload) => {
          const newBooking = {
            ...payload.new,
            companions_details: Array.isArray(payload.new.companions_details) 
              ? (payload.new.companions_details as unknown as CompanionDetail[]) 
              : []
          } as Booking;
          setBookings(prev => [newBooking, ...prev]);
          toast.success(`حجز جديد من ${newBooking.customer_name}`, { duration: 5000 });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'bookings' },
        (payload) => {
          const updatedBooking = {
            ...payload.new,
            companions_details: Array.isArray(payload.new.companions_details) 
              ? (payload.new.companions_details as unknown as CompanionDetail[]) 
              : []
          } as Booking;
          setBookings(prev => prev.map(b => b.id === updatedBooking.id ? updatedBooking : b));
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'bookings' },
        (payload) => {
          setBookings(prev => prev.filter(b => b.id !== payload.old.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(bookingsChannel);
    };
  }, [isAuthenticated]);

  // Real-time subscription for waiting_list
  useEffect(() => {
    if (!isAuthenticated) return;

    const waitingListChannel = supabase
      .channel('waiting-list-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'waiting_list' },
        (payload) => {
          const newEntry = payload.new as WaitingListEntry;
          setWaitingList(prev => [newEntry, ...prev]);
          toast.info(`تسجيل جديد في قائمة الانتظار: ${newEntry.name}`, { duration: 5000 });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'waiting_list' },
        (payload) => {
          setWaitingList(prev => prev.filter(w => w.id !== payload.old.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(waitingListChannel);
    };
  }, [isAuthenticated]);

  const fetchBookings = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("bookings")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      const bookingsData = (data || []).map(b => ({
        ...b,
        companions_details: Array.isArray(b.companions_details) 
          ? (b.companions_details as unknown as CompanionDetail[]) 
          : []
      }));
      setBookings(bookingsData);
    } catch (error) {
      console.error("Error fetching bookings:", error);
      toast.error("فشل في تحميل الحجوزات");
    } finally {
      setLoading(false);
    }
  };

  const updateBookingStatus = async (bookingId: string, newStatus: string) => {
    try {
      const { error } = await supabase
        .from("bookings")
        .update({ status: newStatus })
        .eq("id", bookingId);

      if (error) throw error;

      setBookings(prev => prev.map(b => 
        b.id === bookingId ? { ...b, status: newStatus } : b
      ));

      const statusNames = { pending: "قيد الانتظار", approved: "موافق", rejected: "مرفوض" };
      toast.success(`تم تغيير الحالة إلى ${statusNames[newStatus as keyof typeof statusNames]}`);
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error("فشل في تحديث الحالة");
    }
  };

  const deleteBooking = async (bookingId: string) => {
    try {
      const { error } = await supabase
        .from("bookings")
        .delete()
        .eq("id", bookingId);

      if (error) throw error;

      setBookings(prev => prev.filter(b => b.id !== bookingId));
      toast.success("تم حذف الحجز بنجاح");
    } catch (error) {
      console.error("Error deleting booking:", error);
      toast.error("فشل في حذف الحجز");
    }
  };

  const fetchWaitingList = async () => {
    setWaitingListLoading(true);
    try {
      const { data, error } = await supabase
        .from("waiting_list")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setWaitingList(data || []);
    } catch (error) {
      console.error("Error fetching waiting list:", error);
      toast.error("فشل في تحميل قائمة الانتظار");
    } finally {
      setWaitingListLoading(false);
    }
  };

  const deleteWaitingListEntry = async (id: string) => {
    try {
      const { error } = await supabase
        .from("waiting_list")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setWaitingList(prev => prev.filter(w => w.id !== id));
      toast.success("تم الحذف بنجاح");
    } catch (error) {
      console.error("Error deleting:", error);
      toast.error("فشل في الحذف");
    }
  };

  const toggleWaitingList = () => {
    if (!showWaitingList && waitingList.length === 0) {
      fetchWaitingList();
    }
    setShowWaitingList(!showWaitingList);
  };

  const fetchHomepageMode = async () => {
    try {
      const { data, error } = await supabase
        .from("app_settings")
        .select("homepage_mode")
        .eq("id", "main")
        .single();

      if (error) throw error;
      if (data) {
        setHomepageMode(data.homepage_mode as "booking" | "waiting");
      }
    } catch (error) {
      console.error("Error fetching homepage mode:", error);
    }
  };

  const toggleHomepageMode = async () => {
    const newMode = homepageMode === "booking" ? "waiting" : "booking";
    setSavingMode(true);
    try {
      const { error } = await supabase
        .from("app_settings")
        .update({ homepage_mode: newMode, updated_at: new Date().toISOString() })
        .eq("id", "main");

      if (error) throw error;
      
      setHomepageMode(newMode);
      toast.success(newMode === "booking" ? "الصفحة الرئيسية: الحجز" : "الصفحة الرئيسية: قائمة الانتظار");
    } catch (error) {
      console.error("Error updating homepage mode:", error);
      toast.error("فشل في تحديث الإعدادات");
    } finally {
      setSavingMode(false);
    }
  };

  const approveAllPending = async () => {
    const pendingBookings = filteredBookings.filter(b => b.status === "pending");
    if (pendingBookings.length === 0) {
      toast.info("لا توجد حجوزات قيد الانتظار");
      return;
    }
    
    try {
      const { error } = await supabase
        .from("bookings")
        .update({ status: "approved" })
        .in("id", pendingBookings.map(b => b.id));

      if (error) throw error;

      setBookings(prev => prev.map(b => 
        pendingBookings.some(pb => pb.id === b.id) ? { ...b, status: "approved" } : b
      ));

      toast.success(`تم الموافقة على ${pendingBookings.length} حجز`);
    } catch (error) {
      console.error("Error approving all:", error);
      toast.error("فشل في الموافقة على الحجوزات");
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    localStorage.removeItem("dashboard_auth"); // تنظيف بقايا النظام القديم
    setIsAuthenticated(false);
  };

  const availableDates = useMemo(() => {
    const datesMap = new Map<string, string>();
    bookings.forEach((b) => {
      const d = new Date(b.created_at);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const isoKey = `${yyyy}-${mm}-${dd}`;
      if (!datesMap.has(isoKey)) {
        const formatted = d.toLocaleDateString("ar-EG", {
          weekday: "short",
          day: "numeric",
          month: "short"
        });
        datesMap.set(isoKey, formatted);
      }
    });
    return Array.from(datesMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, label]) => ({ value, label }));
  }, [bookings]);

  const filteredBookings = useMemo(() => bookings.filter((booking) => {
    // Filter by batch first
    const bookingBatch = (booking as any).batch || 1;
    if (bookingBatch !== currentBatch) return false;

    const matchesSearch =
      booking.customer_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.customer_phone.includes(searchTerm) ||
      booking.order_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      booking.transaction_number.includes(searchTerm) ||
      (booking.sender_name?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false) ||
      (booking.sender_phone?.includes(searchTerm) ?? false) ||
      (booking.companions_details?.some((d: any) => d.type === "companion" &&
        (String(d.name || "").toLowerCase().includes(searchTerm.toLowerCase()) || String(d.phone || "").includes(searchTerm))) ?? false);

    const matchesPayment =
      paymentFilter === "all" || booking.payment_method === paymentFilter;

    const matchesStatus =
      statusFilter === "all" || booking.status === statusFilter;

    // في الحفل: فلتر "القسم" = البرنامج اللي الخريج اتخرج منه
    const matchesDepartment = departmentFilter === "all" ||
      (booking.companions_details?.some((d: any) => (d.type === "program" || d.type === "department") && d.value === departmentFilter) ?? false);

    const matchesYear = yearFilter === "all" ||
      (booking.companions_details?.some((d: any) => d.type === "year" && String(d.value) === yearFilter) ?? false);

    const matchesTrophy = trophyFilter === "all" || 
      (booking.companions_details?.some((d: any) => d.type === "trophy_type" && d.value?.includes(trophyFilter)) ?? false);

    const matchesSashColor = sashColorFilter === "all" || 
      (booking.companions_details?.some((d: any) => d.type === "sash_color" && d.value?.includes(sashColorFilter)) ?? false);

    const matchesSashSize = sashSizeFilter === "all" || 
      (booking.companions_details?.some((d: any) => {
        if (d.type !== "sash_size") return false;
        const val = d.value || "";
        if (sashSizeFilter === "large") {
          return val.includes("أكبر") || val.includes("الكبير") || val.toLowerCase().includes("large");
        }
        if (sashSizeFilter === "standard") {
          return val.includes("عادي") || val.toLowerCase().includes("standard");
        }
        return false;
      }) ?? false);

    const bDate = new Date(booking.created_at);
    const bYYYYMMDD = `${bDate.getFullYear()}-${String(bDate.getMonth() + 1).padStart(2, "0")}-${String(bDate.getDate()).padStart(2, "0")}`;

    const matchesDate = dateFilter === "all" || bYYYYMMDD === dateFilter;

    return matchesSearch && matchesPayment && matchesStatus && matchesDepartment && matchesYear && matchesTrophy && matchesSashColor && matchesSashSize && matchesDate;
  }), [bookings, currentBatch, searchTerm, paymentFilter, statusFilter, departmentFilter, yearFilter, trophyFilter, sashColorFilter, sashSizeFilter, dateFilter]);

  // Filter waiting list by batch too
  const filteredWaitingList = useMemo(() => waitingList.filter((entry) => {
    const entryBatch = (entry as any).batch || 1;
    return entryBatch === currentBatch;
  }), [waitingList, currentBatch]);

  const totalRevenue = useMemo(() => filteredBookings
    .filter(b => b.status !== "rejected")
    .reduce((sum, b) => sum + Number(b.total_price), 0), [filteredBookings]);

  const totalTickets = useMemo(() => filteredBookings
    .filter(b => b.status !== "rejected")
    .reduce((sum, b) => sum + (b.booking_type === 'tshirt' ? b.student_tickets : b.student_tickets + b.companion_tickets), 0), [filteredBookings]);

  const pendingCount = useMemo(() => filteredBookings.filter(b => b.status === "pending").length, [filteredBookings]);

  const duplicateCounts = useMemo(() => {
    const senderCounts: Record<string, number> = {};
    const transactionCounts: Record<string, number> = {};

    filteredBookings.forEach(b => {
      // transaction
      if (b.transaction_number) {
         const t = b.transaction_number.trim();
         if (t) transactionCounts[t] = (transactionCounts[t] || 0) + 1;
      }
      
      // sender
      const s = (b.sender_name || b.sender_phone || "").trim();
      if (s) {
        senderCounts[s] = (senderCounts[s] || 0) + 1;
      }
    });

    return { senderCounts, transactionCounts };
  }, [filteredBookings]);

  const getDuplicateCount = (booking: Booking, field: 'sender' | 'transaction') => {
    if (field === 'sender') {
      const s = (booking.sender_name || booking.sender_phone || "").trim();
      if (!s) return 0;
      return Math.max(0, (duplicateCounts.senderCounts[s] || 0) - 1);
    } else {
      const t = (booking.transaction_number || "").trim();
      if (!t) return 0;
      return Math.max(0, (duplicateCounts.transactionCounts[t] || 0) - 1);
    }
  };

  const sashColorStats = useMemo(() => {
    const stats: Record<string, { choice1: number; choice2: number; choice3: number; totalPoints: number; colorHex: string }> = {
      "أبيض": { choice1: 0, choice2: 0, choice3: 0, totalPoints: 0, colorHex: "#FFFFFF" },
      "نبيتي": { choice1: 0, choice2: 0, choice3: 0, totalPoints: 0, colorHex: "#7A0C2E" },
      "أسود": { choice1: 0, choice2: 0, choice3: 0, totalPoints: 0, colorHex: "#18181B" },
      "بترولي": { choice1: 0, choice2: 0, choice3: 0, totalPoints: 0, colorHex: "#00729A" },
      "ازرق": { choice1: 0, choice2: 0, choice3: 0, totalPoints: 0, colorHex: "#1D4ED8" },
      "بيج": { choice1: 0, choice2: 0, choice3: 0, totalPoints: 0, colorHex: "#F5E6D3" },
    };

    filteredBookings.forEach((booking) => {
      const sashDetail = booking.companions_details?.find((d: any) => d.type === "sash_color")?.value;
      if (!sashDetail) return;
      
      const colors = sashDetail.split(/\s*-\s*|\s*,\s*/).map((c: string) => c.trim());
      
      if (colors[0] && stats[colors[0]]) {
        stats[colors[0]].choice1 += 1;
        stats[colors[0]].totalPoints += 3;
      }
      if (colors[1] && stats[colors[1]]) {
        stats[colors[1]].choice2 += 1;
        stats[colors[1]].totalPoints += 2;
      }
      if (colors[2] && stats[colors[2]]) {
        stats[colors[2]].choice3 += 1;
        stats[colors[2]].totalPoints += 1;
      }
    });

    const totalVoters = filteredBookings.filter(b => b.companions_details?.some((d: any) => d.type === "sash_color")).length;

    const list = Object.entries(stats).map(([colorName, data]) => ({
      colorName,
      ...data,
      percentage: totalVoters > 0 ? Math.round((data.choice1 / totalVoters) * 100) : 0,
    })).sort((a, b) => {
      if (b.choice1 !== a.choice1) return b.choice1 - a.choice1;
      return b.totalPoints - a.totalPoints;
    });

    return { list, totalVoters, winner: list[0] };
  }, [filteredBookings]);

  const paymentMethodLabels: Record<string, string> = {
    instapay: "InstaPay",
    vodafone: "Vodafone",
    orange: "Orange"
  };

  const exportToCSV = () => {
    if (isTripBatch) {
      exportTripCSV();
      return;
    }
    if (!isGradBatch) {
      exportEventCSV();
      return;
    }
    const headers = [
      "م",
      "اسم الخريج",
      "المرافقين الإضافيين",
      "دفع فلوس المرافقين الإضافيين ولا لا",
      "رقم الموبايل",
      "القسم",
      "مقاس الوشاح",
      "الاسم على الوشاح",
      "نوع الدرع",
      "الاسم على الدرع",
      "إجمالي عدد الحضور",
      "المبلغ الإجمالي (ج.م)",
      "وسيلة الدفع",
      "رقم المعاملة",
      "المحول منه",
      "حالة الطلب",
      "تاريخ ووقت الحجز"
    ];

    // Sort by seniority (oldest first: created_at ASC)
    const sortedBookings = [...filteredBookings].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    const rows = sortedBookings.map((b, index) => {
      const details = Array.isArray(b.companions_details) ? b.companions_details : [];
      const department = details.find((d: any) => d.type === "department")?.value || "-";
      const sashSize = details.find((d: any) => d.type === "sash_size")?.value || "-";
      const sashName = details.find((d: any) => d.type === "sash_name")?.value || "-";
      const trophyType = details.find((d: any) => d.type === "trophy_type")?.value || "-";
      const trophyName = details.find((d: any) => d.type === "trophy_name")?.value || "-";
      const extraCompanions = Number(details.find((d: any) => d.type === "extra_companions_count")?.value) || (b.companion_tickets > 2 ? b.companion_tickets - 2 : 0);
      const totalAttendees = 1 + 2 + extraCompanions;

      let extraCompanionsPayment = "لا يوجد مرافقين إضافيين";
      if (extraCompanions > 0) {
        extraCompanionsPayment = b.status === "approved" ? "تم الدفع" : b.status === "rejected" ? "مرفوض" : "قيد المراجعة";
      }

      const orderStatus = b.status === "approved" ? "موافق" : b.status === "rejected" ? "مرفوض" : "قيد الانتظار";

      const createdAtFormatted = new Date(b.created_at).toLocaleString("ar-EG", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });

      return [
        index + 1,
        `"${(b.customer_name || "").replace(/"/g, '""')}"`,
        extraCompanions > 0 ? `"${extraCompanions} مرافق إضافي"` : '"بدون مرافقين إضافيين (0)"',
        `"${extraCompanionsPayment}"`,
        `"\t${b.customer_phone || ""}"`,
        `"${department.replace(/"/g, '""')}"`,
        `"${sashSize.replace(/"/g, '""')}"`,
        `"${sashName.replace(/"/g, '""')}"`,
        `"${trophyType.replace(/"/g, '""')}"`,
        `"${trophyName.replace(/"/g, '""')}"`,
        totalAttendees,
        b.total_price,
        `"${paymentMethodLabels[b.payment_method] || b.payment_method}"`,
        `"\t${b.transaction_number || ""}"`,
        `"${(b.sender_name || b.sender_phone || "-").replace(/"/g, '""')}"`,
        `"${orderStatus}"`,
        `"${createdAtFormatted}"`
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob(["\ufeff" + csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `graduates_fci_2026_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    toast.success("تم تصدير شيت الطلاب مرتبين بالأقدمية بنجاح");
  };

  // شيت الرحلة: كل مقعد في سطر لوحده (الطالب وبعده مرافقينه) عشان يسهل توزيع الأماكن
  const exportTripCSV = () => {
    const headers = [
      "م",
      "رقم الحجز",
      "نوع الطلب",
      "اسم الخريج",
      "رقم الموبايل",
      "البرنامج",
      "الدرع",
      "مرافقون مجانًا",
      "مرافقون إضافيون",
      "إجمالي الأفراد",
      "تكريم أولياء الأمور",
      "المبلغ (ج.م)",
      "وسيلة الدفع",
      "رقم المعاملة",
      "المحول منه",
      "حالة الطلب",
      "تاريخ ووقت الحجز",
    ];
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const sortedBookings = [...filteredBookings].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    const rows = sortedBookings.map((b, i) => {
      const details = Array.isArray(b.companions_details) ? b.companions_details : [];
      const program = programLabel(details.find((d: any) => d.type === "program")?.value);
      const isAddonRow = b.selected_package === EVENT.addonPackage;
      const addonFor = details.find((d: any) => d.type === "addon_for")?.value || "";
      const shieldType = isAddonRow
        ? details.find((d: any) => d.type === "shield_upgrade")
          ? "ترقية إلى كريستال"
          : "-"
        : details.find((d: any) => d.type === "trophy_type")?.value || "درع قطيفة";
      const extra = Number(details.find((d: any) => d.type === "extra_companions_count")?.value) || 0;
      const honors = details
        .filter((d: any) => d.type === "parent_honor")
        .map((d: any) => `${d.name} (${d.shield})`)
        .join(" - ");
      const orderStatus = b.status === "approved" ? "موافق" : b.status === "rejected" ? "مرفوض" : "قيد الانتظار";
      const createdAtFormatted = new Date(b.created_at).toLocaleString("ar-EG", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
      return [
        i + 1, esc(b.order_number), esc(isAddonRow ? `إضافات على ${addonFor}` : "حجز"), esc(b.customer_name), `"\t${b.customer_phone || ""}"`,
        esc(program), esc(shieldType), isAddonRow ? 0 : EVENT.freeCompanions, extra,
        isAddonRow ? extra : 1 + EVENT.freeCompanions + extra, esc(honors || "-"), b.total_price,
        esc(paymentMethodLabels[b.payment_method] || b.payment_method),
        `"\t${b.transaction_number || ""}"`,
        esc(b.sender_name || b.sender_phone || "-"),
        esc(orderStatus),
        esc(createdAtFormatted),
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob(["\ufeff" + csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `nafs_graduation_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    toast.success("تم تصدير شيت الحفل بنجاح");
  };

  const exportEventCSV = () => {
    const headers = [
      "م",
      "الاسم",
      "رقم الموبايل",
      "القسم",
      "رابط الصورة",
      "الإضافات",
      "المبلغ (ج.م)",
      "وسيلة الدفع",
      "رقم المعاملة",
      "المحول منه",
      "حالة الطلب",
      "تاريخ ووقت الحجز"
    ];
    const esc = (v: string) => `"${(v || "").replace(/"/g, '""')}"`;

    const sortedBookings = [...filteredBookings].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    const rows = sortedBookings.map((b, index) => {
      const details = Array.isArray(b.companions_details) ? b.companions_details : [];
      const department = details.find((d: any) => d.type === "department")?.value || "-";
      const photo = details.find((d: any) => d.type === "student_photo")?.value || "-";
      const addons = details.find((d: any) => d.type === "addons")?.value || "-";
      const orderStatus = b.status === "approved" ? "موافق" : b.status === "rejected" ? "مرفوض" : "قيد الانتظار";
      const createdAtFormatted = new Date(b.created_at).toLocaleString("ar-EG", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });

      return [
        index + 1,
        esc(b.customer_name),
        `"\t${b.customer_phone || ""}"`,
        esc(department),
        esc(photo),
        esc(addons),
        b.total_price,
        esc(paymentMethodLabels[b.payment_method] || b.payment_method),
        `"\t${b.transaction_number || ""}"`,
        esc(b.sender_name || b.sender_phone || "-"),
        esc(orderStatus),
        esc(createdAtFormatted)
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob(["\ufeff" + csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `last_first_day_${LFD_EVENT.batch}_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    toast.success("تم تصدير شيت الطلاب مرتبين بالأقدمية بنجاح");
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "approved":
        return <span className={badge("success")}><span className="w-1.5 h-1.5 rounded-full bg-current" />موافق</span>;
      case "rejected":
        return <span className={badge("critical")}><span className="w-1.5 h-1.5 rounded-full bg-current" />مرفوض</span>;
      default:
        return <span className={badge("attention")}><span className="w-1.5 h-1.5 rounded-full border-[1.5px] border-current" />قيد المراجعة</span>;
    }
  };

  // عدد الحجوزات لكل حالة جوه الإيفنت المختار (للتابات اللي فوق الجدول)
  const statusCounts = useMemo(() => {
    const inBatch = bookings.filter((b) => ((b as any).batch || 1) === currentBatch);
    return {
      all: inBatch.length,
      pending: inBatch.filter((b) => b.status === "pending").length,
      approved: inBatch.filter((b) => b.status === "approved").length,
      rejected: inBatch.filter((b) => b.status === "rejected").length,
    };
  }, [bookings, currentBatch]);

  const hasActiveFilters =
    paymentFilter !== "all" || statusFilter !== "all" || departmentFilter !== "all" || yearFilter !== "all" ||
    trophyFilter !== "all" || sashColorFilter !== "all" || sashSizeFilter !== "all" || dateFilter !== "all";

  const clearFilters = () => {
    setPaymentFilter("all");
    setStatusFilter("all");
    setDepartmentFilter("all");
    setYearFilter("all");
    setTrophyFilter("all");
    setSashColorFilter("all");
    setSashSizeFilter("all");
    setDateFilter("all");
    setSearchTerm("");
  };

  const packageLabel = (pkg: string) =>
    pkg === EVENT.selectedPackage ? EVENT.title : pkg === EVENT.addonPackage ? "إضافات على حجز" : pkg === LFD_EVENT.selectedPackage ? LFD_EVENT.title : pkg === "graduation_2026" ? "حفلة تخرج 2026" : pkg || "حفلة تخرج";

  const renderDetails = (booking: Booking) => {
    const details = Array.isArray(booking.companions_details) ? (booking.companions_details as any[]) : [];
    if (details.length === 0) {
      return booking.companion_tickets > 0 ? (
        <span className={badge("info")}>{booking.companion_tickets} مرافق</span>
      ) : (
        <span className="text-[#8a8a8a]">—</span>
      );
    }
    const get = (t: string) => details.find((d: any) => d.type === t)?.value;
    const sashColor = get("sash_color");
    const sashSize = get("sash_size");
    const sashName = get("sash_name");
    const trophyType = get("trophy_type");
    const trophyName = get("trophy_name");
    const extraCompanions = get("extra_companions_count");
    const driveLink = get("drive_link");
    const studentPhoto = get("student_photo");
    const addons = get("addons");
    const tripCompanions = details.filter((d: any) => d.type === "companion");
    const isAddon = booking.selected_package === EVENT.addonPackage;
    const isTrip = booking.selected_package === EVENT.selectedPackage;

    return (
      <div className="space-y-1.5 text-[12px] text-[#4a4a4a]">
        {studentPhoto && (
          <button type="button" onClick={() => setSelectedImage(studentPhoto)} title="عرض صورة الطالب">
            <img
              src={studentPhoto}
              alt={booking.customer_name}
              loading="lazy"
              className="w-11 h-11 rounded-lg object-cover ring-1 ring-black/10 hover:ring-primary/40"
            />
          </button>
        )}
        {isAddon && (
          <>
            <span className={badge("magic")}>إضافات على حجز {get("addon_for")}</span>
            {get("program") && <div><span className={badge("info")}>{programLabel(get("program"))}</span></div>}
            {get("shield_upgrade") && <div>ترقية الدرع إلى كريستال</div>}
            {Number(extraCompanions) > 0 && <div>مرافقون إضافيون: {extraCompanions}</div>}
            {details
              .filter((d: any) => d.type === "parent_honor")
              .map((d: any, i: number) => (
                <div key={i} className="leading-tight">
                  <span className={badge("magic")}>تكريم</span> {d.name} <span className="text-[#8a8a8a]">({d.shield})</span>
                </div>
              ))}
          </>
        )}
        {isTrip && (
          <>
            {get("program") && <span className={badge("info")}>{programLabel(get("program"))}</span>}
            {details
              .filter((d: any) => d.type === "parent_honor")
              .map((d: any, i: number) => (
                <div key={i} className="leading-tight">
                  <span className={badge("magic")}>تكريم</span> {d.name} <span className="text-[#8a8a8a]">({d.shield})</span>
                </div>
              ))}
            <div>
              <span className={badge("neutral")}>
                {1 + booking.companion_tickets} أفراد{Number(extraCompanions) > 0 ? ` (${extraCompanions} إضافي)` : ""}
              </span>
            </div>
          </>
        )}
        {addons && <span className={badge("magic")}>+ {addons}</span>}
        {sashColor && <div><span className="text-[#8a8a8a]">الوشاح:</span> {sashColor} {sashSize ? `(${sashSize})` : ""}</div>}
        {sashName && <div><span className="text-[#8a8a8a]">اسم الوشاح:</span> <span className="font-semibold">{sashName}</span></div>}
        {trophyType && (
          <div className="flex items-center gap-1">
            <span><span className="text-[#8a8a8a]">الدرع:</span> {trophyType}</span>
            <button
              type="button"
              onClick={() => handleOpenTrophyModal(booking)}
              className="p-0.5 rounded text-[#8a8a8a] hover:text-primary hover:bg-primary/5"
              title="تعديل بيانات الدرع"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {trophyName && <div><span className="text-[#8a8a8a]">اسم الدرع:</span> <span className="font-semibold">{trophyName}</span></div>}
        {extraCompanions && Number(extraCompanions) > 0 && (
          <div><span className="text-[#8a8a8a]">مرافقين إضافيين:</span> {extraCompanions}</div>
        )}
        {driveLink && (
          <a
            href={driveLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-primary hover:underline"
          >
            <ExternalLink className="w-3 h-3" />
            مجلد Google Drive
          </a>
        )}
      </div>
    );
  };

  const renderStatusActions = (booking: Booking, compact = false) =>
    booking.status === "pending" ? (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={`${btnPrimary} ${compact ? "h-7 px-2.5" : ""}`}
          onClick={() => updateBookingStatus(booking.id, "approved")}
        >
          <CheckCircle className="w-3.5 h-3.5" />
          موافقة
        </button>
        <button
          type="button"
          className={`${btn} ${compact ? "h-7 px-2.5" : ""} text-[#8e1f0b]`}
          onClick={() => updateBookingStatus(booking.id, "rejected")}
        >
          رفض
        </button>
      </div>
    ) : (
      <Select value={booking.status} onValueChange={(value) => updateBookingStatus(booking.id, value)}>
        <SelectTrigger className={`${selectCls} ${compact ? "h-7" : ""} w-[118px]`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pending">قيد المراجعة</SelectItem>
          <SelectItem value="approved">موافق</SelectItem>
          <SelectItem value="rejected">مرفوض</SelectItem>
        </SelectContent>
      </Select>
    );

  if (isAuthenticated && isAdmin !== true) {
    return (
      <div className="min-h-screen bg-[#f1f1f1] flex items-center justify-center" dir="rtl">
        <div className="text-[13px] text-[#616161] animate-pulse">جاري التحقق من الصلاحيات...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#f1f1f1] flex items-center justify-center p-4" dir="rtl">
        <div className="w-full max-w-sm">
          <div className="flex justify-center mb-6">
            <img src="/logo.webp" alt="FCI" className="h-14 w-auto" />
          </div>
          <div className={`${card} p-6 sm:p-7`}>
            <h1 className="text-xl font-bold text-[#303030]">تسجيل الدخول</h1>
            <p className="text-[13px] text-[#616161] mt-1 mb-6">ادخل بحساب الأدمن عشان تدير الحجوزات</p>

            {loginError && (
              <div className="mb-4 rounded-lg bg-[#fff4f4] shadow-[0_0_0_1px_#fedad9] px-3 py-2.5 text-[13px] text-[#8e1f0b] flex items-center gap-2">
                <Shield className="w-4 h-4 shrink-0" />
                {loginError}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium text-[#303030]">البريد الإلكتروني</Label>
                <Input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium text-[#303030]">كلمة المرور</Label>
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <button type="submit" className={`${btnPrimary} w-full h-10 justify-center`} disabled={isLoggingIn}>
                <Lock className="w-4 h-4" />
                {isLoggingIn ? "جارٍ الدخول..." : "دخول"}
              </button>
            </form>
          </div>
          <p className="text-center text-[12px] text-[#8a8a8a] mt-5">لوحة تحكم حجوزات حاسبات طنطا</p>
        </div>
      </div>
    );
  }

  const stats = [
    { label: "إجمالي الطلبات", value: filteredBookings.length.toLocaleString(), icon: Package },
    { label: "قيد المراجعة", value: pendingCount.toLocaleString(), icon: Clock, tone: pendingCount > 0 ? "text-[#b28400]" : "" },
    { label: isTripBatch ? "إجمالي الأفراد" : "إجمالي التذاكر", value: totalTickets.toLocaleString(), icon: Users },
    { label: "الإيرادات", value: `${totalRevenue.toLocaleString()} ج.م`, icon: CreditCard },
  ];

  const statusTabs = [
    { value: "all", label: "الكل", count: statusCounts.all },
    { value: "pending", label: "قيد المراجعة", count: statusCounts.pending },
    { value: "approved", label: "موافق", count: statusCounts.approved },
    { value: "rejected", label: "مرفوض", count: statusCounts.rejected },
  ];

  return (
    <div className="min-h-screen bg-[#f1f1f1] text-[#303030]" dir="rtl">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-[#1f0a11] text-white">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/logo.webp" alt="FCI" className="h-8 w-8 rounded-lg bg-white/95 p-0.5 object-contain" />
            <span className="font-bold text-[14px] truncate">لوحة التحكم</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={savingMode}
              onClick={toggleHomepageMode}
              title={homepageMode === "booking" ? "اضغط لتحويل الموقع لقائمة الانتظار" : "اضغط لفتح الحجز"}
              className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-[12px] font-semibold transition-colors disabled:opacity-50"
            >
              <span className={`w-2 h-2 rounded-full ${homepageMode === "booking" ? "bg-[#29c46a]" : "bg-[#ffb800]"}`} />
              {homepageMode === "booking" ? "الحجز مفتوح" : "قائمة انتظار"}
              {homepageMode === "booking" ? <ToggleRight className="w-4 h-4 opacity-70" /> : <ToggleLeft className="w-4 h-4 opacity-70" />}
            </button>
            <a
              href="/my-booking"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-3 rounded-lg hover:bg-white/10 text-[12px] font-semibold text-white/85"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              صفحة الاستعلام
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg hover:bg-white/10 text-[12px] font-semibold text-white/85"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-4">
        {/* Page header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-2.5">
            <h1 className="text-xl sm:text-2xl font-bold">الحجوزات</h1>
            <p className="text-[13px] text-[#616161] -mt-1.5">{EVENT.title}</p>
            {batchTabs.length > 1 && (
            <div className="inline-flex p-0.5 rounded-lg bg-[#e3e3e3] gap-0.5 max-w-full overflow-x-auto">
              {batchTabs.map(({ batch, label }) => (
                <button
                  key={batch}
                  type="button"
                  onClick={() => switchBatch(batch)}
                  className={`px-3 h-7 rounded-md text-[12px] font-semibold whitespace-nowrap transition-all ${
                    currentBatch === batch ? "bg-white text-[#303030] shadow-sm" : "text-[#616161] hover:text-[#303030]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className={btn} onClick={toggleWaitingList}>
              <ListOrdered className="w-4 h-4" />
              قائمة الانتظار
              {waitingList.length > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#e3e3e3] text-[11px] inline-flex items-center justify-center">
                  {filteredWaitingList.length}
                </span>
              )}
            </button>
            <button type="button" className={btnPrimary} onClick={exportToCSV}>
              <Download className="w-4 h-4" />
              تصدير
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className={`${card} grid grid-cols-2 lg:grid-cols-4 divide-x divide-x-reverse divide-[#ebebeb] overflow-hidden`}>
          {stats.map((s, i) => (
            <div key={s.label} className={`p-4 sm:p-5 ${i >= 2 ? "border-t border-[#ebebeb] lg:border-t-0" : ""}`}>
              <div className="flex items-center gap-1.5 text-[12px] text-[#616161] font-medium">
                <s.icon className="w-3.5 h-3.5" />
                {s.label}
              </div>
              <p className={`mt-1.5 text-xl sm:text-2xl font-bold tracking-tight ${s.tone || ""}`}>{s.value}</p>
            </div>
          ))}
        </div>

        {/* Waiting list */}
        {showWaitingList && (
          <section className={`${card} overflow-hidden`}>
            <div className="px-4 py-3 flex items-center justify-between border-b border-[#ebebeb]">
              <h3 className="font-semibold text-[14px]">قائمة الانتظار · {packageLabel(currentBatch === EVENT.batch ? EVENT.selectedPackage : currentBatch === LFD_EVENT.batch ? LFD_EVENT.selectedPackage : "graduation_2026")}</h3>
              <button type="button" className={iconBtn} onClick={() => setShowWaitingList(false)} aria-label="إغلاق">
                <X className="w-4 h-4" />
              </button>
            </div>
            {waitingListLoading ? (
              <div className="p-8 text-center text-[13px] text-[#616161]">جاري التحميل...</div>
            ) : filteredWaitingList.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#616161]">مفيش حد في قائمة الانتظار</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-[#f7f7f7] text-[#616161]">
                    <tr>
                      <th className={th}>#</th>
                      <th className={th}>الاسم</th>
                      <th className={th}>الموبايل</th>
                      <th className={th}>التاريخ</th>
                      <th className={th}></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ebebeb]">
                    {filteredWaitingList.map((entry, index) => (
                      <tr key={entry.id} className="hover:bg-[#f7f7f7]">
                        <td className={`${td} text-[#8a8a8a]`}>{index + 1}</td>
                        <td className={`${td} font-semibold`}>{entry.name}</td>
                        <td className={`${td} font-mono`} dir="ltr" style={{ textAlign: "right" }}>{entry.phone}</td>
                        <td className={`${td} text-[#616161]`}>{new Date(entry.created_at).toLocaleDateString("ar-EG")}</td>
                        <td className={`${td} text-left`}>
                          <button
                            type="button"
                            className={`${iconBtn} hover:text-[#8e1f0b] hover:bg-[#fedad9]`}
                            onClick={() => deleteWaitingListEntry(entry.id)}
                            aria-label="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Duplicates banner */}
        {(() => {
          const warningBookings = filteredBookings
            .filter((b) => getDuplicateCount(b, "sender") > 0 || getDuplicateCount(b, "transaction") > 0)
            .sort((a, b) => {
              const order = { pending: 0, approved: 1, rejected: 2 };
              return (order[a.status as keyof typeof order] || 0) - (order[b.status as keyof typeof order] || 0);
            });
          const pendingWarnings = warningBookings.filter((b) => b.status === "pending").length;
          if (warningBookings.length === 0) return null;

          return (
            <section className="rounded-xl overflow-hidden bg-white shadow-[0_0_0_1px_#fedad9]">
              <button
                type="button"
                onClick={() => setWarningsExpanded(!warningsExpanded)}
                className="w-full px-4 py-3 flex items-center justify-between bg-[#fff4f4] hover:bg-[#ffecec] transition-colors"
              >
                <span className="flex items-center gap-2.5 text-right">
                  <span className="w-7 h-7 rounded-lg bg-[#fedad9] text-[#8e1f0b] flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </span>
                  <span>
                    <span className="block font-semibold text-[14px] text-[#5e1508]">
                      {pendingWarnings} حجز محتاج مراجعة
                    </span>
                    <span className="block text-[12px] text-[#8e1f0b]/80">
                      رقم معاملة أو محوّل متكرر في {warningBookings.length} حجز
                    </span>
                  </span>
                </span>
                {warningsExpanded ? <ChevronUp className="w-4 h-4 text-[#8e1f0b]" /> : <ChevronDown className="w-4 h-4 text-[#8e1f0b]" />}
              </button>

              {warningsExpanded && (
                <div className="overflow-x-auto border-t border-[#fedad9]">
                  <table className="w-full text-[13px]">
                    <thead className="bg-[#f7f7f7] text-[#616161]">
                      <tr>
                        <th className={th}>التحذير</th>
                        <th className={th}>العميل</th>
                        <th className={th}>رقم المعاملة</th>
                        <th className={th}>المحول منه</th>
                        <th className={th}>المبلغ</th>
                        <th className={th}>الحالة</th>
                        <th className={th}></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ebebeb]">
                      {warningBookings.map((booking) => {
                        const senderDupes = getDuplicateCount(booking, "sender");
                        const transactionDupes = getDuplicateCount(booking, "transaction");
                        return (
                          <tr key={booking.id} className="hover:bg-[#f7f7f7]">
                            <td className={td}>
                              <div className="flex flex-col gap-1 items-start">
                                {transactionDupes > 0 && <span className={badge("critical")}>معاملة مكررة ×{transactionDupes + 1}</span>}
                                {senderDupes > 0 && <span className={badge("warning")}>محوّل مكرر ×{senderDupes + 1}</span>}
                              </div>
                            </td>
                            <td className={td}>
                              <div className="font-semibold">{booking.customer_name}</div>
                              <div className="text-[12px] text-[#616161] font-mono" dir="ltr" style={{ textAlign: "right" }}>{booking.customer_phone}</div>
                            </td>
                            <td className={`${td} font-mono`}>{booking.transaction_number}</td>
                            <td className={td}>{booking.sender_name || booking.sender_phone || "—"}</td>
                            <td className={`${td} font-semibold whitespace-nowrap`}>{Number(booking.total_price).toLocaleString()} ج.م</td>
                            <td className={td}>{getStatusBadge(booking.status)}</td>
                            <td className={td}>
                              <div className="flex items-center gap-1.5 justify-end">
                                {booking.payment_screenshot_url && (
                                  <button type="button" className={iconBtn} onClick={() => setSelectedImage(booking.payment_screenshot_url)} title="الإيصال">
                                    <Eye className="w-4 h-4" />
                                  </button>
                                )}
                                {renderStatusActions(booking, true)}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })()}

        {/* إحصائيات تصويت الوشاح */}
        {isGradBatch && (
          <section className={`${card} overflow-hidden`}>
            <div className="px-4 py-3 flex items-center justify-between border-b border-[#ebebeb]">
              <h3 className="font-semibold text-[14px]">تصويت ألوان الوشاح</h3>
              <span className="text-[12px] text-[#616161]">{sashColorStats.totalVoters} مصوّت</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-[#f7f7f7] text-[#616161]">
                  <tr>
                    <th className={th}>اللون</th>
                    <th className={th}>الرغبة الأولى</th>
                    <th className={th}>الرغبة الثانية</th>
                    <th className={th}>الرغبة الثالثة</th>
                    <th className={th}>نسبة الرغبة الأولى</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ebebeb]">
                  {sashColorStats.list.map((item) => (
                    <tr key={item.colorName} className="hover:bg-[#f7f7f7]">
                      <td className={`${td} font-semibold`}>
                        <span className="inline-flex items-center gap-2">
                          <span className="w-3 h-3 rounded-full ring-1 ring-black/15" style={{ backgroundColor: item.colorHex }} />
                          {item.colorName}
                        </span>
                      </td>
                      <td className={`${td} font-semibold`}>{item.choice1}</td>
                      <td className={`${td} text-[#616161]`}>{item.choice2}</td>
                      <td className={`${td} text-[#616161]`}>{item.choice3}</td>
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-1.5 rounded-full bg-[#ebebeb] overflow-hidden">
                            <div className="h-full bg-primary" style={{ width: `${item.percentage}%` }} />
                          </div>
                          <span className="font-semibold">{item.percentage}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Orders card */}
        <section className={`${card} overflow-hidden`}>
          {/* Status tabs */}
          <div className="flex items-center gap-1 px-2 pt-2 border-b border-[#ebebeb] overflow-x-auto">
            {statusTabs.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setStatusFilter(t.value)}
                className={`relative px-3 h-9 text-[13px] font-semibold whitespace-nowrap rounded-t-lg transition-colors ${
                  statusFilter === t.value ? "text-[#303030]" : "text-[#616161] hover:text-[#303030] hover:bg-[#f7f7f7]"
                }`}
              >
                {t.label}
                <span className="mr-1.5 text-[11px] font-medium text-[#8a8a8a]">{t.count}</span>
                {statusFilter === t.value && <span className="absolute bottom-0 inset-x-2 h-0.5 rounded-full bg-primary" />}
              </button>
            ))}
          </div>

          {/* Filters */}
          <div className="p-3 flex flex-wrap items-center gap-2 border-b border-[#ebebeb]">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8a8a8a]" />
              <Input
                placeholder="بحث بالاسم أو الموبايل أو رقم الطلب أو المعاملة..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={`${inputCls} h-8 pr-8 text-[13px]`}
              />
            </div>
            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger className={`${selectCls} w-[130px]`}><SelectValue placeholder="طريقة الدفع" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل طرق الدفع</SelectItem>
                <SelectItem value="instapay">InstaPay</SelectItem>
                <SelectItem value="vodafone">Vodafone Cash</SelectItem>
                <SelectItem value="orange">Orange Cash</SelectItem>
              </SelectContent>
            </Select>
            <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
              <SelectTrigger className={`${selectCls} w-[210px]`}><SelectValue placeholder="البرنامج" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل البرامج</SelectItem>
                {EVENT.programs.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{programLabel(p.id)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isTripBatch && (
              <Select value={trophyFilter} onValueChange={setTrophyFilter}>
                <SelectTrigger className={`${selectCls} w-[130px]`}><SelectValue placeholder="الدرع" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">كل الدروع</SelectItem>
                  <SelectItem value="قطيفة">درع قطيفة</SelectItem>
                  <SelectItem value="كريستال">درع كريستال</SelectItem>
                </SelectContent>
              </Select>
            )}
            {isGradBatch && (
              <>
                <Select value={trophyFilter} onValueChange={setTrophyFilter}>
                  <SelectTrigger className={`${selectCls} w-[110px]`}><SelectValue placeholder="الدرع" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">كل الدروع</SelectItem>
                    <SelectItem value="نحاسي">نحاسي</SelectItem>
                    <SelectItem value="كريستال">كريستال</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sashColorFilter} onValueChange={setSashColorFilter}>
                  <SelectTrigger className={`${selectCls} w-[115px]`}><SelectValue placeholder="لون الوشاح" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">كل الألوان</SelectItem>
                    {["أبيض", "نبيتي", "أسود", "بترولي", "ازرق", "بيج"].map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={sashSizeFilter} onValueChange={setSashSizeFilter}>
                  <SelectTrigger className={`${selectCls} w-[125px]`}><SelectValue placeholder="مقاس الوشاح" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">كل المقاسات</SelectItem>
                    <SelectItem value="large">المقاس الكبير</SelectItem>
                    <SelectItem value="standard">المقاس العادي</SelectItem>
                  </SelectContent>
                </Select>
              </>
            )}
            <Select value={dateFilter} onValueChange={setDateFilter}>
              <SelectTrigger className={`${selectCls} w-[130px]`}><SelectValue placeholder="اليوم" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل الأيام</SelectItem>
                {availableDates.map((d) => (
                  <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasActiveFilters && (
              <button type="button" onClick={clearFilters} className="h-8 px-2 text-[12px] font-semibold text-primary hover:underline">
                مسح الفلاتر
              </button>
            )}
          </div>

          {hasActiveFilters && statusCounts.pending > 0 && filteredBookings.some((b) => b.status === "pending") && (
            <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#f7f7f7] border-b border-[#ebebeb] text-[13px]">
              <span className="text-[#616161]">
                {filteredBookings.filter((b) => b.status === "pending").length} حجز قيد المراجعة في النتايج دي
              </span>
              <button type="button" className={`${btnPrimary} h-7`} onClick={approveAllPending}>
                <CheckCircle className="w-3.5 h-3.5" />
                موافقة على الكل
              </button>
            </div>
          )}

          {/* Table */}
          {loading ? (
            <div className="p-12 text-center text-[13px] text-[#616161]">جاري التحميل...</div>
          ) : filteredBookings.length === 0 ? (
            <div className="p-12 text-center">
              <div className="w-12 h-12 rounded-full bg-[#f1f1f1] flex items-center justify-center mx-auto mb-3">
                <Package className="w-5 h-5 text-[#8a8a8a]" />
              </div>
              <p className="font-semibold text-[14px]">مفيش حجوزات</p>
              <p className="text-[13px] text-[#616161] mt-1">
                {hasActiveFilters || searchTerm ? "جرب تغيّر الفلاتر أو البحث." : "أول ما حد يحجز هيظهر هنا."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-[#f7f7f7] text-[#616161]">
                  <tr>
                    <th className={th}>الطلب</th>
                    <th className={th}>العميل</th>
                    <th className={th}>التفاصيل</th>
                    <th className={th}>الدفع</th>
                    <th className={th}>المبلغ</th>
                    <th className={th}>الحالة</th>
                    <th className={th}></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ebebeb]">
                  {filteredBookings.map((booking) => {
                    const details = Array.isArray(booking.companions_details) ? (booking.companions_details as any[]) : [];
                    const governorate = details.find((d: any) => d.type === "governorate")?.value;
                    const department = details.find((d: any) => d.type === "department")?.value;
                    const txDupes = getDuplicateCount(booking, "transaction");
                    const senderDupes = getDuplicateCount(booking, "sender");
                    return (
                      <tr key={booking.id} className="hover:bg-[#f7f7f7] align-top">
                        <td className={`${td} whitespace-nowrap`}>
                          <div className="font-semibold font-mono text-[12px]">{booking.order_number}</div>
                          <div className="text-[12px] text-[#8a8a8a] mt-0.5">
                            {new Date(booking.created_at).toLocaleDateString("ar-EG", { day: "numeric", month: "short" })} ·{" "}
                            {new Date(booking.created_at).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", hour12: true })}
                          </div>
                        </td>
                        <td className={td}>
                          <div className="font-semibold">{booking.customer_name}</div>
                          <div className="text-[12px] text-[#616161] font-mono" dir="ltr" style={{ textAlign: "right" }}>{booking.customer_phone}</div>
                          {(governorate || department) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {governorate && <span className={badge("neutral")}>{governorate}</span>}
                              {department && <span className={badge("neutral")}>{department}</span>}
                            </div>
                          )}
                        </td>
                        <td className={`${td} min-w-[180px]`}>{renderDetails(booking)}</td>
                        <td className={`${td} whitespace-nowrap`}>
                          <div className="font-medium">{paymentMethodLabels[booking.payment_method] || booking.payment_method}</div>
                          <div className="flex items-center gap-1 mt-0.5 text-[12px] text-[#616161]">
                            <span className="font-mono">{booking.transaction_number}</span>
                            {txDupes > 0 && <span className={badge("critical")} title="رقم معاملة متكرر">×{txDupes + 1}</span>}
                          </div>
                          <div className="flex items-center gap-1 text-[12px] text-[#8a8a8a]">
                            <span className="truncate max-w-[150px]">{booking.sender_name || booking.sender_phone || "—"}</span>
                            {senderDupes > 0 && <span className={badge("warning")} title="محوّل متكرر">×{senderDupes + 1}</span>}
                          </div>
                        </td>
                        <td className={`${td} whitespace-nowrap font-semibold`}>{Number(booking.total_price).toLocaleString()} ج.م</td>
                        <td className={td}>{getStatusBadge(booking.status)}</td>
                        <td className={td}>
                          <div className="flex items-center gap-1 justify-end">
                            {booking.payment_screenshot_url && (
                              <button
                                type="button"
                                className={iconBtn}
                                onClick={() => setSelectedImage(booking.payment_screenshot_url)}
                                title="عرض الإيصال"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            )}
                            {renderStatusActions(booking)}
                            {isGradBatch && (
                              <button type="button" className={iconBtn} onClick={() => handleOpenTrophyModal(booking)} title="تعديل بيانات الدرع">
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <button type="button" className={`${iconBtn} hover:text-[#8e1f0b] hover:bg-[#fedad9]`} title="حذف">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </AlertDialogTrigger>
                              <AlertDialogContent dir="rtl" className="bg-white rounded-xl">
                                <AlertDialogHeader>
                                  <AlertDialogTitle className="text-right">حذف الحجز؟</AlertDialogTitle>
                                  <AlertDialogDescription className="text-right">
                                    هيتمسح حجز {booking.customer_name} ({booking.order_number}) نهائياً، ومش هينفع ترجّعه.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter className="flex gap-2 sm:justify-start">
                                  <AlertDialogCancel className={btn}>إلغاء</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="h-8 px-3 rounded-lg text-[13px] font-semibold bg-[#c70a24] hover:bg-[#a30a1f] text-white"
                                    onClick={() => deleteBooking(booking.id)}
                                  >
                                    حذف
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {filteredBookings.length > 0 && (
            <div className="px-4 py-2.5 border-t border-[#ebebeb] text-[12px] text-[#616161]">
              عرض {filteredBookings.length} من {statusCounts.all} حجز
            </div>
          )}
        </section>
      </main>

      {/* Image Modal */}
      {selectedImage && (
        <div 
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-2xl max-h-[90vh]">
            <Button
              variant="ghost"
              size="icon"
              className="absolute -top-12 left-0 text-white hover:bg-white/20"
              onClick={() => setSelectedImage(null)}
            >
              <X className="w-6 h-6" />
            </Button>
            <img 
              src={selectedImage} 
              alt="معاينة الصورة" 
              className="max-w-full max-h-[80vh] rounded-xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}

      {/* Trophy Edit Modal */}
      <Dialog open={!!editingTrophyBooking} onOpenChange={(open) => !open && setEditingTrophyBooking(null)}>
        <DialogContent className="bg-white max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-right text-lg font-bold flex items-center gap-2">
              <Pencil className="w-5 h-5 text-amber-500" />
              تعديل بيانات الدرع
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-3 text-right">
            <div>
              <p className="text-xs text-gray-500 mb-1">العميل:</p>
              <p className="font-bold text-gray-900">{editingTrophyBooking?.customer_name}</p>
              <p className="text-xs text-gray-500 font-mono">{editingTrophyBooking?.order_number}</p>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold text-gray-700">نوع الدرع</Label>
              <Select value={editTrophyType} onValueChange={handleTrophyTypeChange}>
                <SelectTrigger className="w-full bg-white border-gray-200">
                  <SelectValue placeholder="اختر نوع الدرع" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="درع نحاسي (مجاناً)">درع نحاسي (مجاناً)</SelectItem>
                  <SelectItem value="درع كريستال (+50ج)">درع كريستال (+50ج)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold text-gray-700">الاسم المطلوب على الدرع</Label>
              <Input
                value={editTrophyName}
                onChange={(e) => setEditTrophyName(e.target.value)}
                placeholder="اسم الخريج المكتوب على الدرع"
                className="bg-gray-50 border-gray-200"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-semibold text-gray-700">المبلغ الإجمالي (ج.م)</Label>
                {editTrophyType.includes("كريستال") && (
                  <span className="text-[11px] font-semibold text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded">
                    +50 ج فرق درع كريستال
                  </span>
                )}
              </div>
              <Input
                type="number"
                value={editTotalPrice}
                onChange={(e) => setEditTotalPrice(Number(e.target.value))}
                placeholder="المبلغ الإجمالي"
                className="bg-gray-50 border-gray-200 font-bold text-gray-900"
              />
            </div>
          </div>
          <DialogFooter className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setEditingTrophyBooking(null)}
              disabled={isSavingTrophy}
            >
              إلغاء
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
              onClick={handleSaveTrophy}
              disabled={isSavingTrophy}
            >
              {isSavingTrophy ? "جاري الحفظ..." : "حفظ التغيرات"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Dashboard;

