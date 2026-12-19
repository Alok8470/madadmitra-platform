import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { UserProfile, UserRole } from '../types';
import type { Session, User } from '@supabase/supabase-js';

const STORAGE_KEY = 'madadmitra_user_session';

/**
 * Session as returned by Supabase auth calls. Supabase may return `null`
 * when a flow completes without an active session.
 */
export type AuthSession = Session | null;

/**
 * Authenticated user. Either a real Supabase `User`, or a plain offline
 * demo object used when Supabase is not configured. The demo shape exposes
 * the same fields consumers actually read so both branches stay compatible.
 */
export type AuthUser =
  | User
  | {
      id: string;
      email?: string;
      phone?: string;
      created_at?: string;
      user_metadata?: Record<string, unknown>;
      app_metadata?: Record<string, unknown>;
    };

export interface AuthState {
  user: UserProfile | null;
  isAuthenticated: boolean;
}

export function getStoredSession(): UserProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(profile: UserProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch (err) {
    console.error('Failed to save session', err);
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('madadmitra_session');
  } catch (err) {
    console.error('Failed to clear session', err);
  }
}

export interface AuthResponse {
  success: boolean;
  session?: AuthSession;
  user?: AuthUser;
  message: string;
  isDemo?: boolean;
  errorCode?: string;
}

/**
 * Sign in using Email and Password via Supabase Auth.
 */
export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<AuthResponse> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();

  if (!cleanEmail || !cleanPassword) {
    return {
      success: false,
      message: 'Please provide both email and password.',
    };
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });

      if (error) {
        const msg = error.message.toLowerCase();
        let friendlyMsg = error.message;
        if (
          msg.includes('invalid login credentials') ||
          msg.includes('invalid credentials') ||
          msg.includes('invalid email or password')
        ) {
          friendlyMsg = 'Invalid email or password. Please check your credentials or click "Forgot Password?".';
        } else if (msg.includes('email not confirmed')) {
          friendlyMsg = 'Please verify your email address before signing in.';
        }
        return {
          success: false,
          errorCode: error.code || 'AUTH_ERROR',
          message: friendlyMsg,
        };
      }

      if (data?.user) {
        return {
          success: true,
          session: data.session,
          user: data.user,
          message: 'Signed in successfully!',
        };
      }
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Sign in failed. Please try again.',
      };
    }
  }

  if (import.meta.env.DEV) {
    return {
      success: true,
      user: {
        id: `usr_${Date.now()}`,
        email: cleanEmail,
      },
      message: 'Signed in successfully (Dev Demo Mode)',
      isDemo: true,
    };
  }

  return {
    success: false,
    message: 'Authentication service is not configured.',
  };
}

/**
 * Register a new user using Email and Password via Supabase Auth.
 * Saves full_name, phone, and role in auth.users metadata (options.data)
 * so it permanently reflects user's actual name rather than generic fallbacks.
 */
export async function signUpWithEmailPassword(
  email: string,
  password: string,
  fullName?: string,
  phone?: string,
  role?: string
): Promise<AuthResponse> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();
  const cleanFullName = fullName?.trim() || 'MadadMitra User';
  const cleanPhone = phone?.trim() || '';
  const cleanRole = role || 'customer';

  if (!cleanEmail || !cleanPassword) {
    return {
      success: false,
      message: 'Please provide both email and password.',
    };
  }

  if (cleanPassword.length < 6) {
    return {
      success: false,
      message: 'Password must be at least 6 characters long.',
    };
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: cleanPassword,
        options: {
          data: {
            full_name: cleanFullName,
            phone: cleanPhone,
            role: cleanRole,
          },
        },
      });

      if (error) {
        const msg = error.message.toLowerCase();
        let friendlyMsg = error.message;
        if (
          msg.includes('already registered') ||
          msg.includes('already exists') ||
          msg.includes('user_already_exists')
        ) {
          friendlyMsg = 'An account with this email already exists — please Sign In.';
        }
        return {
          success: false,
          errorCode: error.code || 'SIGNUP_ERROR',
          message: friendlyMsg,
        };
      }

      if (data?.user) {
        return {
          success: true,
          session: data.session,
          user: data.user,
          message: 'Account created successfully!',
        };
      }
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Registration failed. Please try again.',
      };
    }
  }

  if (import.meta.env.DEV) {
    return {
      success: true,
      user: {
        id: `usr_${Date.now()}`,
        email: cleanEmail,
        user_metadata: {
          full_name: cleanFullName,
          phone: cleanPhone,
          role: cleanRole,
        },
      },
      message: 'Account created successfully (Dev Demo Mode)',
      isDemo: true,
    };
  }

  return {
    success: false,
    message: 'Authentication service is not configured.',
  };
}

/**
 * Send password reset email link via Supabase Auth.
 */
export async function sendPasswordResetEmail(email: string): Promise<AuthResponse> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return {
      success: false,
      message: 'Please enter your email address.',
    };
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}/reset-password`
          : undefined;

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });

      if (error) {
        return {
          success: false,
          message: error.message || 'Failed to send password reset email.',
        };
      }

      return {
        success: true,
        message:
          'Password reset link sent to your email! Please check your inbox and click the link to reset your password.',
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Error sending password reset email.',
      };
    }
  }

  // Demo fallback
  return {
    success: true,
    message: `Password reset link simulated for ${cleanEmail} (Demo Mode).`,
    isDemo: true,
  };
}

/**
 * Update authenticated user's password (used in Reset Password page).
 */
export async function updateUserPassword(newPassword: string): Promise<AuthResponse> {
  const cleanPassword = newPassword.trim();
  if (cleanPassword.length < 6) {
    return {
      success: false,
      message: 'Password must be at least 6 characters long.',
    };
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.auth.updateUser({
        password: cleanPassword,
      });

      if (error) {
        return {
          success: false,
          message: error.message || 'Failed to update password. Please try again.',
        };
      }

      return {
        success: true,
        user: data.user,
        message: 'Password updated successfully! You can now sign in with your new password.',
      };
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Error updating password.',
      };
    }
  }

  return {
    success: true,
    message: 'Password updated successfully (Demo Mode).',
    isDemo: true,
  };
}

export interface SendOtpResponse {
  success: boolean;
  message: string;
  mockOtp?: string;
  isRealSms?: boolean;
}

export interface SendEmailOtpResponse {
  success: boolean;
  message: string;
  mockOtp?: string;
  isRealEmail?: boolean;
  userNotFound?: boolean;
}

export interface VerifyEmailOtpResponse {
  success: boolean;
  session?: AuthSession;
  user?: AuthUser;
  message: string;
}

/**
 * Send real 6-digit OTP to user's email address via Supabase Auth.
 * shouldCreateUser: false for "Sign In" (returning users only)
 * shouldCreateUser: true for "Register" (new users)
 */
export async function sendEmailOtp(
  email: string,
  shouldCreateUser: boolean = true
): Promise<SendEmailOtpResponse> {
  const cleanEmail = email.trim().toLowerCase();

  if (isSupabaseConfigured && supabase) {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser,
        },
      });

      if (!error) {
        return {
          success: true,
          message: `6-digit verification code sent to ${cleanEmail}`,
          isRealEmail: true,
        };
      }

      // Check if user was trying to Sign In without an existing account
      const errMsg = error.message.toLowerCase();
      if (
        !shouldCreateUser &&
        (errMsg.includes('signups not allowed') ||
          errMsg.includes('user not found') ||
          errMsg.includes('not registered') ||
          errMsg.includes('invalid credentials'))
      ) {
        return {
          success: false,
          userNotFound: true,
          message: 'No account found with this email. Please register as a new user.',
        };
      }

      console.warn('Supabase signInWithOtp (email) error:', error.message);
      return {
        success: false,
        message: error.message || 'Failed to send verification email. Please try again.',
      };
    } catch (err: unknown) {
      console.warn('Supabase signInWithOtp (email) exception:', err);
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Failed to send verification email.',
      };
    }
  }

  // Demo fallback mode if Supabase is unconfigured (dev only)
  if (import.meta.env.DEV) {
    return {
      success: true,
      message: 'Demo Verification: Test code generated',
      mockOtp: '123456',
      isRealEmail: false,
    };
  }

  return {
    success: false,
    message: 'Email OTP service is unavailable.',
  };
}

/**
 * Verify 6-digit email OTP using supabase.auth.verifyOtp
 */
export async function verifyEmailOtp(
  email: string,
  token: string
): Promise<VerifyEmailOtpResponse> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanToken = token.trim();

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });

      if (!error && data?.user) {
        return {
          success: true,
          session: data.session,
          user: data.user,
          message: 'Email verified successfully!',
        };
      }

      if (error) {
        return {
          success: false,
          message: error.message || 'Invalid or expired OTP code. Please check your email.',
        };
      }
    } catch (err: unknown) {
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Verification failed. Please check your code.',
      };
    }
    return {
      success: false,
      message: 'Verification failed. Please check your code.',
    };
  }

  // Dev-only offline demo fallback when Supabase is NOT configured
  if (import.meta.env.DEV && (cleanToken === '123456' || cleanToken === '000000')) {
    return {
      success: true,
      user: {
        id: `usr_${Date.now()}`,
        email: cleanEmail,
      },
      message: 'Verified successfully (Dev Demo Mode)',
    };
  }

  return {
    success: false,
    message: 'Invalid OTP code.',
  };
}

/**
 * Query public.profiles by user ID
 */
export async function fetchUserProfileFromSupabase(userId: string): Promise<UserProfile | null> {
  if (!isSupabaseConfigured || !supabase || !userId) return null;

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (!isUuid) return null;

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name || 'MadadMitra User',
        phone: data.phone || '',
        role: data.role || 'customer',
        city: data.city || 'Deoria',
        area: data.area || '',
        avatarUrl: data.avatar_url,
        upi_id: data.upi_id || '',
        createdAt: data.created_at || new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('Error fetching profile from Supabase:', err);
  }
  return null;
}

/**
 * Query public.profiles by email address
 */
export async function fetchUserProfileByEmail(email: string): Promise<UserProfile | null> {
  if (!isSupabaseConfigured || !supabase || !email) return null;

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();

    if (!error && data) {
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name || 'MadadMitra User',
        phone: data.phone || '',
        role: data.role || 'customer',
        city: data.city || 'Deoria',
        area: data.area || '',
        avatarUrl: data.avatar_url,
        upi_id: data.upi_id || '',
        createdAt: data.created_at || new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('Error fetching profile by email from Supabase:', err);
  }
  return null;
}

/**
 * Upsert user profile into public.profiles
 */
export async function saveUserProfileToSupabase(profile: UserProfile): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profile.id);
    if (!isUuid) return false;

    const payload = {
      id: profile.id,
      email: profile.email || null,
      full_name: profile.fullName,
      phone: profile.phone?.trim() || null,
      role: profile.role === 'admin' ? 'customer' : profile.role,
      city: profile.city || 'Deoria',
      area: profile.area || '',
      avatar_url: profile.avatarUrl || null,
      upi_id: profile.upi_id || null,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('profiles').upsert(payload);
    if (error) {
      console.warn('Error upserting profile in Supabase:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Exception upserting profile in Supabase:', err);
    return false;
  }
}

/**
 * Update full user profile details (Name, Phone, City, Area, Avatar) and sync to helpers table
 */
export async function updateUserProfileDetails(
  userId: string,
  updates: {
    fullName?: string;
    phone?: string;
    city?: string;
    area?: string;
    avatarUrl?: string;
    service?: string;
    upi_id?: string;
  },
  role?: UserRole
): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (!isUuid) return false;

    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.fullName !== undefined) payload.full_name = updates.fullName.trim();
    if (updates.phone !== undefined) payload.phone = updates.phone.trim() || null;
    if (updates.city !== undefined) payload.city = updates.city.trim();
    if (updates.area !== undefined) payload.area = updates.area.trim();
    if (updates.avatarUrl !== undefined) payload.avatar_url = updates.avatarUrl;
    if (updates.upi_id !== undefined) payload.upi_id = updates.upi_id.trim() || null;

    const { error } = await supabase.from('profiles').update(payload).eq('id', userId);
    if (error) {
      console.warn('Error updating profile details in Supabase:', error.message);
      return false;
    }

    // Also update auth user metadata if full_name or phone updated
    try {
      await supabase.auth.updateUser({
        data: {
          full_name: updates.fullName?.trim(),
          phone: updates.phone?.trim(),
        },
      });
    } catch (metaErr) {
      console.warn('Auth metadata update note:', metaErr);
    }

    // If user is a helper, sync with public.helpers table
    if (role === 'worker' || (role as string) === 'helper') {
      try {
        const helperUpdates: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        };
        if (updates.fullName !== undefined) helperUpdates.full_name = updates.fullName.trim();
        if (updates.phone !== undefined) helperUpdates.phone = updates.phone.trim();
        if (updates.service !== undefined) helperUpdates.service_category = updates.service.trim();
        if (updates.upi_id !== undefined) helperUpdates.upi_id = updates.upi_id.trim() || null;
        if (updates.area !== undefined) {
          const cleanArea = updates.area.trim();
          helperUpdates.primary_area = cleanArea;
          helperUpdates.serviceable_areas =
            cleanArea.toLowerCase() === 'deoria (all areas)'
              ? ['Deoria (All Areas)']
              : Array.from(new Set([cleanArea, 'Deoria (All Areas)']));
        }
        const { error: helperSyncErr } = await supabase
          .from('helpers')
          .update(helperUpdates)
          .eq('user_id', userId);
        if (helperSyncErr) {
          console.warn('Helper sync note:', helperSyncErr.message);
        }
      } catch (hErr) {
        console.warn('Helper sync note:', hErr);
      }
    }

    return true;
  } catch (err) {
    console.warn('Exception updating profile details:', err);
    return false;
  }
}

/**
 * Update user's UPI ID in public.profiles table
 */
export async function saveUserUpiIdToSupabase(userId: string, upiId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase || !userId) return false;

  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
    if (!isUuid) return false;

    const { error } = await supabase
      .from('profiles')
      .update({
        upi_id: upiId.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      console.warn('Error saving UPI ID to Supabase:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Exception saving UPI ID to Supabase:', err);
    return false;
  }
}

/**
 * Send OTP to phone number.
 * If real SMS gateway is not active or fails, seamlessly falls back to Demo OTP '123456'
 */
export async function sendOtp(phone: string): Promise<SendOtpResponse> {
  const formattedPhone = phone.startsWith('+91') ? phone : `+91${phone}`;

  // If Supabase credentials are provided, attempt sending real SMS
  if (isSupabaseConfigured && supabase) {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: formattedPhone,
      });

      if (!error) {
        return {
          success: true,
          message: `OTP sent successfully via SMS to ${formattedPhone}`,
          isRealSms: true,
        };
      }

      console.warn('Supabase SMS provider error (falling back to Demo OTP):', error.message);
      return {
        success: true,
        message: 'SMS Provider inactive. Test OTP: 123456',
        mockOtp: '123456',
        isRealSms: false,
      };
    } catch (err) {
      console.warn('Supabase signInWithOtp exception (falling back to Demo OTP):', err);
      return {
        success: true,
        message: 'SMS Provider inactive. Test OTP: 123456',
        mockOtp: '123456',
        isRealSms: false,
      };
    }
  }

  // Demo verification mode
  return {
    success: true,
    message: 'Demo Verification: Test OTP 123456 generated',
    mockOtp: '123456',
    isRealSms: false,
  };
}

/**
 * Verify 6-digit OTP code
 */
export async function verifyOtp(
  phone: string,
  otp: string,
  role: UserRole,
  fullName: string,
  city: string,
  area?: string
): Promise<{ success: boolean; profile?: UserProfile; message: string }> {
  const formattedPhone = phone.startsWith('+91') ? phone : `+91${phone}`;
  const cleanOtp = otp.trim();
  const cleanCity = city || 'Deoria';
  const cleanArea = area || 'Deoria (All Areas)';

  // Real Supabase verification if configured (never bypass with hardcoded OTP when live)
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: formattedPhone,
        token: cleanOtp,
        type: 'sms',
      });

      if (!error && data?.user) {
        const safeRole: UserRole = role === 'admin' ? 'customer' : role;
        const profile: UserProfile = {
          id: data.user.id,
          phone: formattedPhone,
          fullName: fullName || 'MadadMitra User',
          role: safeRole,
          city: cleanCity,
          area: cleanArea,
          createdAt: new Date().toISOString(),
        };

        try {
          const { error: upsertErr } = await supabase.from('profiles').upsert({
            id: data.user.id,
            phone: formattedPhone,
            full_name: profile.fullName,
            role: safeRole,
            city: cleanCity,
            area: cleanArea,
            updated_at: new Date().toISOString(),
          });
          if (upsertErr) {
            console.warn('Could not sync user profile to DB:', upsertErr.message);
          }
        } catch (dbErr) {
          console.warn('Could not sync user profile to DB:', dbErr);
        }

        saveSession(profile);
        return { success: true, profile, message: 'Login successful' };
      }
      return { success: false, message: error?.message || 'Invalid OTP code.' };
    } catch (err) {
      console.warn('Supabase verifyOtp error:', err);
      return { success: false, message: 'OTP verification failed. Please try again.' };
    }
  }

  // Dev-only offline demo fallback when Supabase is NOT configured
  if (import.meta.env.DEV && cleanOtp.length === 6) {
    const safeRole: UserRole = role === 'admin' ? 'customer' : role;
    const profile: UserProfile = {
      id: `usr_${Date.now()}`,
      phone: formattedPhone,
      fullName: fullName.trim() || (safeRole === 'worker' ? 'Service Partner' : 'Customer'),
      role: safeRole,
      city: cleanCity,
      area: cleanArea,
      createdAt: new Date().toISOString(),
    };

    saveSession(profile);
    return { success: true, profile, message: 'Verified successfully (Dev Demo Mode)!' };
  }

  return { success: false, message: 'Invalid OTP code.' };
}

/**
 * Updates a customer or helper's selected area and city in their local session and Supabase profiles table.
 */
export async function updateUserProfileLocation(
  user: UserProfile,
  city: string,
  area: string
): Promise<UserProfile> {
  const updated: UserProfile = {
    ...user,
    city: city || user.city || 'Deoria',
    area: area || user.area || 'Deoria (All Areas)',
  };

  saveSession(updated);

  if (isSupabaseConfigured && supabase && user.id && !user.id.startsWith('usr_')) {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          city: updated.city,
          area: updated.area,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);
      if (error) {
        console.warn('Could not update profile location in Supabase:', error.message);
      }
    } catch (err) {
      console.warn('Could not update profile location in Supabase:', err);
    }
  }

  return updated;
}
