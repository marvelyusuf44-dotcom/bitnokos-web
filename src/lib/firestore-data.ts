import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  ActivityLog,
  DepositRecord,
  DepositStatus,
  NokosOrder,
  NotificationItem,
  OrderStatus,
  PlatformSettings,
  ReferralBonus,
  ServiceRule,
  SupportTicket,
  TicketReply,
  TicketStatus,
  User,
  WalletLedgerEntry,
} from '../types';

const ADMIN_BOOTSTRAP_EMAIL = 'marvelyusuf44@gmail.com';
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || 'unknown';
}

function generateReferralCode(name: string, uid: string): string {
  const prefix = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(3, 'X');
  const suffix = uid.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '0');
  return `BN-${prefix}${suffix}`;
}

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function mapUserDoc(id: string, d: Record<string, unknown>, fallbackEmail = '', fallbackName = 'Pengguna BitNokos'): User {
  return {
    id,
    name: String(d.name ?? fallbackName),
    email: String(d.email ?? fallbackEmail),
    role: d.role === 'admin' ? 'admin' : 'customer',
    status: d.status === 'suspended' ? 'suspended' : 'active',
    balance: Number(d.balance ?? 0),
    bonusBalance: Number(d.bonusBalance ?? 0),
    referralCode: String(d.referralCode ?? generateReferralCode('USER', id)),
    referredBy: typeof d.referredBy === 'string' ? d.referredBy : null,
    language: d.language === 'en' ? 'en' : 'id',
    createdAt: toIso(d.createdAt),
    lastLoginAt: toIso(d.updatedAt),
  };
}

function mapOrderDoc(id: string, d: Record<string, unknown>): NokosOrder {
  const status = String(d.status ?? 'active');
  const validStatus: OrderStatus =
    status === 'completed' || status === 'cancelled' || status === 'expired' ? status : 'active';
  return {
    id,
    userId: String(d.userId ?? ''),
    supplierOrderId: String(d.supplierOrderId ?? ''),
    provider: String(d.provider ?? 'buynokos'),
    serviceCode: String(d.serviceCode ?? ''),
    serviceName: String(d.serviceName ?? ''),
    countryCode: String(d.countryCode ?? ''),
    countryName: String(d.countryName ?? ''),
    operatorCode: String(d.operatorCode ?? ''),
    operatorName: String(d.operatorName ?? ''),
    phoneNumber: String(d.phoneNumber ?? ''),
    otpCode: typeof d.otpCode === 'string' ? d.otpCode : null,
    basePrice: Number(d.basePrice ?? 0),
    markupAmount: Number(d.markupAmount ?? 0),
    totalPrice: Number(d.totalPrice ?? 0),
    status: validStatus,
    canResend: Boolean(d.canResend),
    canCancel: Boolean(d.canCancel),
    expiresAt: toIso(d.expiresAt),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
    userEmail: typeof d.userEmail === 'string' ? d.userEmail : undefined,
    userName: typeof d.userName === 'string' ? d.userName : undefined,
  };
}

function mapDepositDoc(id: string, d: Record<string, unknown>): DepositRecord {
  const rawStatus = String(d.status ?? 'pending');
  const validStatus: DepositStatus =
    rawStatus === 'completed' || rawStatus === 'expired' || rawStatus === 'cancelled' || rawStatus === 'failed'
      ? rawStatus
      : 'pending';
  const rawSource = String(d.creditedSource ?? 'none');
  const creditedSource: 'webhook' | 'status_poll' | null =
    rawSource === 'webhook' ? 'webhook' : rawSource === 'status_poll' ? 'status_poll' : null;
  return {
    id,
    userId: String(d.userId ?? ''),
    orderId: String(d.orderId ?? id),
    referenceId: String(d.orderId ?? id),
    amount: Number(d.amount ?? 0),
    feeAmount: Number(d.feeAmount ?? 0),
    payAmount: Number(d.payAmount ?? 0),
    qrImage: typeof d.qrImage === 'string' ? d.qrImage : null,
    method: 'QRIS',
    provider: 'buynokos',
    status: validStatus,
    expiredAt: typeof d.expiredAt === 'string' ? d.expiredAt : null,
    credited: Boolean(d.credited),
    creditedAt: d.creditedAt ? toIso(d.creditedAt) : null,
    creditedSource,
    verifiedByWebhook: Boolean(d.verifiedByWebhook),
    webhookDeliveryId: typeof d.webhookDeliveryId === 'string' ? d.webhookDeliveryId : null,
    lastCheckedAt: d.updatedAt ? toIso(d.updatedAt) : null,
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
    userEmail: typeof d.userEmail === 'string' ? d.userEmail : undefined,
    userName: typeof d.userName === 'string' ? d.userName : undefined,
  };
}

export async function syncFirebaseUserProfile(fbUser: FirebaseUser): Promise<User> {
  const uid = sanitizeId(fbUser.uid);
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const isAdminEmail =
      fbUser.emailVerified && fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL;

    if (snap.exists()) {
      const user = mapUserDoc(uid, snap.data(), fbUser.email ?? '', fbUser.displayName ?? 'Pengguna BitNokos');
      if (isAdminEmail) {
        user.role = 'admin';
        const adminRef = doc(db, 'admins', uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email: (fbUser.email ?? '').trim().toLowerCase().slice(0, 160),
            createdAt: serverTimestamp(),
          });
        }
      }
      return user;
    }

    const displayName = (fbUser.displayName || fbUser.email?.split('@')[0] || 'Pengguna')
      .trim()
      .slice(0, 80);
    const email = (fbUser.email || '').trim().toLowerCase().slice(0, 160);
    const referralCode = generateReferralCode(displayName, uid);

    await setDoc(userRef, {
      uid,
      name: displayName.length >= 2 ? displayName : 'Pengguna',
      email,
      role: 'customer',
      status: 'active',
      balance: 0,
      bonusBalance: 0,
      referralCode,
      language: 'id',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (isAdminEmail && SAFE_ID_REGEX.test(uid)) {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email,
        createdAt: serverTimestamp(),
      });
    }

    await addDoc(collection(db, 'activities'), {
      userId: uid,
      action: 'Akun Firebase Terhubung',
      detail: `Profil ${email} tersimpan di Cloud Firestore`.slice(0, 240),
      createdAt: serverTimestamp(),
    });

    return {
      id: uid,
      name: displayName.length >= 2 ? displayName : 'Pengguna',
      email,
      role: isAdminEmail ? 'admin' : 'customer',
      status: 'active',
      balance: 0,
      bonusBalance: 0,
      referralCode,
      referredBy: null,
      language: 'id',
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function fetchFirestoreUserProfile(uid: string): Promise<User | null> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return null;
    return mapUserDoc(safeUid, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateFirestoreUserProfile(
  uid: string,
  name: string,
  language: 'id' | 'en',
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      name: name.trim().slice(0, 80),
      language,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllFirestoreUsers(): Promise<User[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => mapUserDoc(docSnap.id, docSnap.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateFirestoreUserStatus(uid: string, status: 'active' | 'suspended'): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchFirestoreSettings(): Promise<PlatformSettings | null> {
  const path = 'settings/platform';
  try {
    const snap = await getDoc(doc(db, 'settings', 'platform'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const rawRules = Array.isArray(d.serviceRules) ? d.serviceRules : [];
    const serviceRules: ServiceRule[] = rawRules.map((r: Record<string, unknown>) => ({
      serviceCode: String(r.serviceCode ?? ''),
      label: String(r.label ?? ''),
      enabled: Boolean(r.enabled),
      customMarkupValue: typeof r.customMarkupValue === 'number' ? r.customMarkupValue : null,
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
    }));
    return {
      brandName: String(d.brandName ?? 'BitNokos'),
      announcement: String(d.announcement ?? ''),
      telegramSupport: String(d.telegramSupport ?? '@bitnokos_support'),
      maintenanceMode: Boolean(d.maintenanceMode),
      markupType: d.markupType === 'fixed' ? 'fixed' : 'percentage',
      markupValue: Number(d.markupValue ?? 15),
      referralEnabled: Boolean(d.referralEnabled),
      referralBonusType: d.referralBonusType === 'fixed' ? 'fixed' : 'percentage',
      referralBonusValue: Number(d.referralBonusValue ?? 5),
      referralMinDeposit: Number(d.referralMinDeposit ?? 20000),
      serviceRules,
      updatedAt: toIso(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveFirestoreSettings(settings: PlatformSettings): Promise<void> {
  const path = 'settings/platform';
  try {
    await setDoc(doc(db, 'settings', 'platform'), {
      brandName: settings.brandName.trim().slice(0, 40) || 'BitNokos',
      announcement: settings.announcement.trim().slice(0, 300),
      telegramSupport: settings.telegramSupport.trim().slice(0, 64) || '@bitnokos_support',
      maintenanceMode: Boolean(settings.maintenanceMode),
      markupType: settings.markupType === 'fixed' ? 'fixed' : 'percentage',
      markupValue: Math.max(0, Math.min(1_000_000, Number(settings.markupValue) || 0)),
      referralEnabled: Boolean(settings.referralEnabled),
      referralBonusType: settings.referralBonusType === 'fixed' ? 'fixed' : 'percentage',
      referralBonusValue: Math.max(0, Math.min(1_000_000, Number(settings.referralBonusValue) || 0)),
      referralMinDeposit: Math.max(0, Math.min(50_000_000, Number(settings.referralMinDeposit) || 0)),
      serviceRules: settings.serviceRules.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchFirestoreOrders(uid: string): Promise<NokosOrder[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), where('userId', '==', sanitizeId(uid)), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapOrderDoc(docSnap.id, docSnap.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllFirestoreOrders(): Promise<NokosOrder[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapOrderDoc(docSnap.id, docSnap.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFirestoreDepositInvoice(params: {
  userId: string;
  orderId: string;
  amount: number;
  feeAmount: number;
  payAmount: number;
  qrImage: string | null;
  expiredAt: string | null;
}): Promise<void> {
  const depositId = sanitizeId(params.orderId);
  const path = `deposits/${depositId}`;
  const safeQr = params.qrImage && params.qrImage.length <= 50000 ? params.qrImage : null;
  try {
    await setDoc(doc(db, 'deposits', depositId), {
      userId: sanitizeId(params.userId),
      orderId: depositId,
      amount: params.amount,
      feeAmount: params.feeAmount,
      payAmount: params.payAmount,
      qrImage: safeQr,
      method: 'QRIS',
      provider: 'buynokos',
      status: 'pending',
      expiredAt: params.expiredAt,
      credited: false,
      creditedSource: 'none',
      verifiedByWebhook: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markFirestoreDepositExpired(orderId: string): Promise<void> {
  const depositId = sanitizeId(orderId);
  const path = `deposits/${depositId}`;
  try {
    await updateDoc(doc(db, 'deposits', depositId), {
      status: 'expired',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Best-effort sync; ignore if document is missing or already terminal
  }
}

export async function fetchUserDepositsFromFirestore(uid: string): Promise<DepositRecord[]> {
  const path = 'deposits';
  try {
    const q = query(collection(db, path), where('userId', '==', sanitizeId(uid)), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapDepositDoc(docSnap.id, docSnap.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllFirestoreDeposits(): Promise<DepositRecord[]> {
  const path = 'deposits';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => mapDepositDoc(docSnap.id, docSnap.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFirestoreWalletLedger(uid: string): Promise<WalletLedgerEntry[]> {
  const path = 'walletLedger';
  try {
    const q = query(collection(db, path), where('userId', '==', sanitizeId(uid)), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? ''),
          type: d.type === 'referral_bonus' ? 'referral_bonus' : 'deposit_credit',
          depositId: String(d.depositId ?? ''),
          orderId: String(d.orderId ?? ''),
          amount: Number(d.amount ?? 0),
          balanceBefore: Number(d.balanceBefore ?? 0),
          balanceAfter: Number(d.balanceAfter ?? 0),
          source: d.source === 'webhook' ? 'webhook' : 'status_poll',
          deliveryId: typeof d.deliveryId === 'string' ? d.deliveryId : null,
          createdAt: toIso(d.createdAt),
        } as WalletLedgerEntry;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFirestoreReferralBonuses(uid: string): Promise<ReferralBonus[]> {
  const path = 'referralBonuses';
  try {
    const q = query(collection(db, path), where('referrerUserId', '==', sanitizeId(uid)), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          referrerUserId: String(d.referrerUserId ?? ''),
          referredUserId: String(d.referredUserId ?? ''),
          referredUserName: String(d.referredUserName ?? 'Pengguna'),
          depositId: String(d.depositId ?? ''),
          amount: Number(d.amount ?? 0),
          status: d.status === 'credited' ? 'credited' : 'pending',
          createdAt: toIso(d.createdAt),
        } as ReferralBonus;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function mapTicketWithReplies(id: string, d: Record<string, unknown>): Promise<SupportTicket> {
  let replies: TicketReply[] = [];
  try {
    const rSnap = await getDocs(query(collection(db, 'tickets', id, 'replies'), limit(50)));
    replies = rSnap.docs
      .map((rDoc) => {
        const r = rDoc.data();
        return {
          id: rDoc.id,
          authorId: String(r.authorId ?? ''),
          authorName: String(r.authorName ?? 'Pengguna'),
          authorRole: r.authorRole === 'admin' ? 'admin' : 'customer',
          message: String(r.message ?? ''),
          createdAt: toIso(r.createdAt),
        } as TicketReply;
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    replies = [];
  }

  const rawStatus = String(d.status ?? 'open');
  const status: TicketStatus =
    rawStatus === 'answered' || rawStatus === 'closed' ? rawStatus : 'open';
  const rawCat = String(d.category ?? 'other');
  const category: SupportTicket['category'] =
    rawCat === 'order' || rawCat === 'deposit' || rawCat === 'referral' || rawCat === 'account'
      ? rawCat
      : 'other';

  return {
    id,
    userId: String(d.userId ?? ''),
    userEmail: String(d.userEmail ?? ''),
    userName: String(d.userName ?? ''),
    subject: String(d.subject ?? ''),
    category,
    message: String(d.message ?? ''),
    status,
    replies,
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export async function fetchFirestoreTickets(uid: string): Promise<SupportTicket[]> {
  const path = 'tickets';
  try {
    const q = query(collection(db, path), where('userId', '==', sanitizeId(uid)), limit(50));
    const snap = await getDocs(q);
    const items = await Promise.all(snap.docs.map((docSnap) => mapTicketWithReplies(docSnap.id, docSnap.data())));
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllFirestoreTickets(): Promise<SupportTicket[]> {
  const path = 'tickets';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    const items = await Promise.all(snap.docs.map((docSnap) => mapTicketWithReplies(docSnap.id, docSnap.data())));
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFirestoreTicket(params: {
  userId: string;
  userEmail: string;
  userName: string;
  subject: string;
  category: 'order' | 'deposit' | 'referral' | 'account' | 'other';
  message: string;
}): Promise<string> {
  const path = 'tickets';
  try {
    const ref = await addDoc(collection(db, path), {
      userId: sanitizeId(params.userId),
      userEmail: params.userEmail.slice(0, 160),
      userName: params.userName.slice(0, 80),
      subject: params.subject.trim().slice(0, 120),
      category: params.category,
      message: params.message.trim().slice(0, 1500),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addFirestoreTicketReply(params: {
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: 'customer' | 'admin';
  message: string;
}): Promise<void> {
  const ticketId = sanitizeId(params.ticketId);
  const replyPath = `tickets/${ticketId}/replies`;
  try {
    await addDoc(collection(db, 'tickets', ticketId, 'replies'), {
      authorId: sanitizeId(params.authorId),
      authorName: params.authorName.trim().slice(0, 80),
      authorRole: params.authorRole,
      message: params.message.trim().slice(0, 1500),
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'tickets', ticketId), {
      status: params.authorRole === 'admin' ? 'answered' : 'open',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, replyPath);
  }
}

export async function updateFirestoreTicketStatus(ticketId: string, status: TicketStatus): Promise<void> {
  const safeId = sanitizeId(ticketId);
  const path = `tickets/${safeId}`;
  try {
    await updateDoc(doc(db, 'tickets', safeId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchFirestoreActivities(uid: string): Promise<ActivityLog[]> {
  const path = 'activities';
  try {
    const q = query(collection(db, path), where('userId', '==', sanitizeId(uid)), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? ''),
          action: String(d.action ?? ''),
          detail: String(d.detail ?? ''),
          createdAt: toIso(d.createdAt),
        } as ActivityLog;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function logFirestoreActivity(uid: string, action: string, detail: string): Promise<void> {
  const path = 'activities';
  try {
    await addDoc(collection(db, path), {
      userId: sanitizeId(uid),
      action: action.slice(0, 80),
      detail: detail.slice(0, 240),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchFirestoreNotifications(uid: string): Promise<NotificationItem[]> {
  const path = 'notifications';
  try {
    const q = query(collection(db, path), where('userId', '==', sanitizeId(uid)), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId ?? ''),
          title: String(d.title ?? ''),
          body: String(d.body ?? ''),
          read: Boolean(d.read),
          createdAt: toIso(d.createdAt),
        } as NotificationItem;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function markAllFirestoreNotificationsRead(uid: string): Promise<void> {
  const path = 'notifications';
  try {
    const q = query(collection(db, path), where('userId', '==', sanitizeId(uid)), limit(30));
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs
        .filter((d) => !d.data().read)
        .map((d) => updateDoc(doc(db, path, d.id), { read: true })),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
