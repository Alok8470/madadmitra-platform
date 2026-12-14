import type { LucideIcon } from 'lucide-react';

export type UserRole = 'customer' | 'worker' | 'merchant_kendra' | 'admin';

export type ServiceId =
  | 'cook'
  | 'cleaner'
  | 'electrician'
  | 'plumber'
  | 'carpenter'
  | 'painter'
  | 'all-rounder'
  | 'tag-team';

export interface Service {
  id: ServiceId;
  title: string;
  titleHi?: string;
  description: string;
  icon: LucideIcon;
  iconImage?: string;
  combo?: boolean;
  startingPrice: number;
  accent: string;
  popularItems?: string[];
}

export type CatalogMode = 'all' | 'verified_only';

export type KYCStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface WorkerKYC {
  aadhaarLastFour: string;
  panLastFour?: string;
  status: KYCStatus;
  submittedAt?: string;
  verifiedAt?: string;
  policeVerificationNo?: string;
  vaccinationStatus?: 'fully_vaccinated' | 'not_vaccinated';
  emergencyContact?: string;
  kendraGuarantorName?: string;
  kendraGuarantorShop?: string;
}

export interface Worker {
  id: string;
  name: string;
  phone?: string;
  upi_id?: string;
  service: ServiceId;
  service_category?: ServiceId | string; // Database column alias
  rating: number;
  jobs: number;
  area: string;
  primary_area?: string;                 // Helper primary / base operating area
  serviceable_areas?: string[];          // List of localities the helper serves
  city?: string;
  online: boolean;
  is_online?: boolean;                   // Database column alias
  pricePerVisit: number;
  avatarColor: string;
  verified: boolean;
  is_verified?: boolean;                 // Database column alias
  isRealPartner?: boolean;
  kyc?: WorkerKYC;
  dailyRate?: number;
  experienceYears?: number;
  about?: string;
  skills?: string[];
  punctualityRate?: number; // e.g. 98%
  badgeTag?: string; // e.g. "Top Rated Cook", "Customer Favorite", "सत्यापित मिस्त्री"
  sikkaBalance?: number; // MadadMitra Lead Tokens
  kendraGuarantorId?: string;
  audioBioUrl?: string;
  mohallaJobsCount?: number; // "पड़ोसी द्वारा प्रमाणित" (e.g. 18 jobs in area)
  lat?: number;
  lng?: number;
  user_id?: string;
  verification_status?: VerificationStatus;
  aadhaar_last4?: string;
  aadhaar_front_path?: string | null;
  aadhaar_back_path?: string | null;
  selfie_path?: string | null;
  rejection_reason?: string | null;
  verified_at?: string | null;
  kyc_reviewed_at?: string | null;
  kyc_reviewed_by?: string | null;
  is_suspended?: boolean;
  suspended_reason?: string | null;
  suspended_at?: string | null;
  timeouts_count?: number;
  cancellations_count?: number;
  reviews_count?: number;
  lead_tokens_balance?: number;
  is_test?: boolean;
  created_at?: string;
}

export interface ToastNotification {
  message: string;
  type?: 'info' | 'error' | 'success';
}

export type BookingStatus =
  | 'searching_helper'
  | 'assigned'
  | 'manual_needed'
  | 'completed'
  | 'cancelled'
  | 'pending'
  | 'broadcasted'
  | 'accepted'
  | 'en_route'
  | 'in_progress'
  | 'upcoming' // preserved for backward-compatibility with UI tabs
  | 'disputed';

export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'paid_online'
  | 'paid_cash_cod'
  | 'booking_fee_paid'
  | 'promo_waived'
  | 'zero_fee_promo'
  | 'refunded'
  | 'disputed';

export interface ServiceItemSKU {
  id: string;
  serviceId: ServiceId;
  title: string;
  titleHi: string;
  description: string;
  descriptionHi: string;
  price: number;
  timeEstimateMins: number;
  included: string[];
  excluded: string[];
  badge?: string;
  thumbnail?: string;
  subCategory?: string;
}

export interface ServiceSubCategory {
  id: string;
  serviceId: ServiceId;
  title: string;
  titleHi: string;
  subtitle: string;
  subtitleHi: string;
  image: string;
  badge?: string;
}

export interface HardwarePartItem {
  id: string;
  serviceId: ServiceId;
  name: string;
  nameHi: string;
  mrp: number;
  hardwareStoreShop: string;
  brand: string;
  warranty: string;
  inStock: boolean;
}

export interface CartItem {
  sku: ServiceItemSKU;
  quantity: number;
}

export interface CartPartItem {
  part: HardwarePartItem;
  quantity: number;
}

export interface MealPlanConfig {
  rotisCount: number;
  dalType: string;
  sabziType: string;
  riceType: string;
  spiceLevel: 'mild' | 'medium' | 'spicy';
  dietType: 'veg' | 'jain' | 'nonveg';
  specialNotes?: string;
}

export interface Booking {
  id: string;
  bookingCode?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  workerId?: string;
  workerName: string;
  workerPhone?: string;
  workerUpiId?: string;
  service: ServiceId;
  date: string;
  time: string;
  durationHours?: number;
  status: BookingStatus;
  paymentStatus?: PaymentStatus;
  payment_ref?: string | null;
  fee: number; // Tiered Madad Booking Fee (₹29–₹199)
  platform_fee?: number; // Persisted platform_fee column in public.bookings
  amount?: number; // Direct helper service charge (100% goes to helper)
  totalAmount?: number; // Total payable (amount + platform_fee)
  city?: string;
  area: string;
  landmark?: string;
  address?: string;
  notes?: string;
  isUrgentSOS?: boolean;
  startJobOtp?: string;
  endJobOtp?: string;
  beforeWorkPhotoUrl?: string;
  afterWorkPhotoUrl?: string;
  startedAt?: string;
  completedAt?: string;
  problemVoiceNoteUrl?: string;
  mealPlan?: MealPlanConfig;
  addons?: {
    extraGuests?: boolean;
    extraUtensils?: boolean;
    extraNonVeg?: boolean;
  };
  // Nearest Helper Matching & Auto-Dispatch fields
  assigned_helper_id?: string | null;
  preferred_helper_id?: string | null;
  attempt_count?: number;
  rejected_helper_ids?: string[];
  current_offer_helper_id?: string | null;
  offer_expires_at?: string | null;
  customerLat?: number;
  customerLng?: number;
  createdAt?: string;
  acceptedAt?: string;
  updatedAt?: string;
  is_test?: boolean;
}

export interface HardwareMerchant {
  id: string;
  profileId: string;
  shopName: string;
  merchantName: string;
  phone: string;
  shopAddress: string;
  pincode: string;
  area: string;
  totalWorkersOnboarded: number;
  walletCommissionBalance: number;
}

export interface Dispute {
  id: string;
  disputeCode: string;
  bookingId: string;
  raisedById: string;
  category: 'bad_workmanship' | 'accidental_damage' | 'overcharging' | 'no_show';
  claimAmount: number;
  approvedPayout: number;
  status: 'opened' | 'under_review' | 'resolved_refunded' | 'resolved_rejected';
  description: string;
  evidencePhotos?: string[];
  createdAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  bookingId?: string;
  type: 'lead_fee_debit' | 'wallet_recharge' | 'convenience_fee' | 'guarantee_pool_credit' | 'kendra_kickback' | 'dispute_payout';
  amount: number;
  sikkaUnits?: number;
  status: 'success' | 'pending' | 'failed';
  remarks?: string;
  createdAt: string;
}

export interface RefundClaim {
  id: string;
  bookingId?: string;
  customerName: string;
  workerName: string;
  amount: number;
  reason: 'worker_absent' | 'substandard_service' | 'customer_cancelled';
  status: 'pending' | 'approved' | 'rejected';
  claimedAt: string;
  resolvedAt?: string;
}

export interface UserProfile {
  id: string;
  email?: string;
  phone: string;
  fullName: string;
  role: UserRole;
  city: string;
  area?: string;
  avatarUrl?: string;
  createdAt: string;
  service?: ServiceId;
  kyc?: WorkerKYC;
  sikkaBalance?: number;
  upi_id?: string;
  is_test?: boolean;
  is_blocked?: boolean;
  block_reason?: string | null;
  blocked_at?: string | null;
}

export interface Testimonial {
  id: string;
  author: string;
  locality: string;
  city: string;
  rating: number;
  serviceType: string;
  text: string;
  date: string;
  verifiedCustomer: boolean;
}

export type VerificationStatus = 'unsubmitted' | 'pending' | 'verified' | 'rejected';

export interface HelperVerification {
  id?: string;
  helper_id: string;               // Supabase auth user UUID
  aadhaar_last4: string;           // ONLY last 4 digits — NEVER full 12-digit Aadhaar
  aadhaar_front_path: string | null;
  aadhaar_back_path: string | null;
  selfie_path: string | null;
  verification_status: VerificationStatus;
  rejection_reason: string | null;
  kyc_rejection_reason?: string | null;
  kyc_reviewed_by?: string | null;
  kyc_reviewed_at?: string | null;
  submitted_at: string | null;
  verified_at: string | null;
  helper_name?: string;            // denormalized for admin list view
  helper_phone?: string;
}

export interface ServiceDemandLog {
  id?: string;
  phone?: string | null;
  city: string;
  area: string;
  service_category?: string | null;
  customer_id?: string | null;
  notified?: boolean;
  notified_at?: string | null;
  is_test?: boolean;
  created_at?: string;
}

export interface AreaAvailabilityResult {
  isAvailable: boolean;
  helperCount: number;
  availableCategories: string[];
  isComingSoonArea: boolean;
  checkedArea: string;
  checkedCity: string;
}
