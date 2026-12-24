export type AdminRole = "superadmin" | "admin" | "editor";

export interface AdminUserRecord {
  id: string;
  email: string;
  username: string;
  password_hash: string;
  password_salt: string;
  password_algo: string;
  role: AdminRole;
  is_active: number;
  must_reset_password: number;
  token_version: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicAdminUser {
  id: string;
  email: string;
  username: string;
  role: AdminRole;
  is_active: boolean;
  must_reset_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminSessionRecord {
  id: string;
  user_id: string;
  token_hash: string;
  token_version_snapshot: number;
  expires_at: string;
  created_at: string;
  last_seen_at: string;
  ip_hash: string | null;
  user_agent: string | null;
}

export type SettingKey = "general" | "donation" | "release";

export interface SiteSettingRecord {
  key: SettingKey;
  value: Record<string, unknown>;
  description: string | null;
  is_public: boolean;
  updated_at: string;
  updated_by: string | null;
}

export type ContentStatus = "draft" | "published";

export interface SiteContentRecord {
  key: string;
  page: string;
  section: string;
  title: string | null;
  content: Record<string, unknown>;
  status: ContentStatus;
  updated_at: string;
  updated_by: string | null;
}

export interface ContentHistoryRecord {
  id: string;
  content_key: string;
  page: string;
  section: string;
  content: Record<string, unknown>;
  status: ContentStatus;
  changed_by: string | null;
  created_at: string;
}

export type FeedbackCategory = "saran" | "kritik" | "bug" | "fitur" | "lainnya";
export type FeedbackStatus = "baru" | "dibaca" | "diproses" | "selesai";

export interface FeedbackRecord {
  id: string;
  name: string | null;
  email: string | null;
  category: FeedbackCategory;
  message: string;
  status: FeedbackStatus;
  ip_hash: string | null;
  user_agent: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaItem {
  name: string;
  id?: string;
  updated_at?: string;
  created_at?: string;
  last_accessed_at?: string;
  metadata?: {
    size?: number;
    mimetype?: string;
  };
  publicUrl: string;
  size?: number;
  inUse?: boolean;
  usedIn?: string[];
}
