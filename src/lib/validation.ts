import { z } from "zod";

const CONTROL_CHARS_SINGLELINE = /[\u0000-\u001F\u007F]/g;
const CONTROL_CHARS_MULTILINE = /[\u0000-\u0009\u000B-\u001F\u007F]/g;
const BIDI_OVERRIDE_CHARS = /[\u202A-\u202E\u2066-\u2069]/g;

/**
 * Strips HTML tags, null bytes, bidi override characters, and dangerous ASCII control characters.
 */
export function sanitizeText(input: string, multiline = false): string {
  const withoutTags = input.replace(/<[^>]*>/g, "");
  const withoutBidi = withoutTags.replace(BIDI_OVERRIDE_CHARS, "");
  const withoutControl = withoutBidi.replace(
    multiline ? CONTROL_CHARS_MULTILINE : CONTROL_CHARS_SINGLELINE,
    " "
  );
  if (multiline) {
    return withoutControl
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  return withoutControl.replace(/\s+/g, " ").trim();
}

/**
 * Sanitizes stack trace text while preserving newlines and `<anonymous>` frames.
 */
export function sanitizeStackTrace(input: string): string {
  const withoutBidi = input.replace(BIDI_OVERRIDE_CHARS, "");
  const withoutControl = withoutBidi.replace(CONTROL_CHARS_MULTILINE, " ");
  return withoutControl
    .replace(/\r\n?/g, "\n")
    .replace(/\n{4,}/g, "\n\n")
    .trim();
}

/**
 * Sanitizes profile identity strings (display_name / custom_title), returning null if empty.
 */
export function sanitizeIdentityField(
  input: string | null | undefined
): string | null {
  if (typeof input !== "string") return null;
  const cleaned = sanitizeText(input, false);
  return cleaned.length > 0 ? cleaned : null;
}

export const fileHashSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{64}$/, "Empreinte SHA-256 invalide");

export const displayNameSchema = z
  .string()
  .nullable()
  .transform((v) => sanitizeIdentityField(v))
  .refine(
    (v) => v === null || v.length <= 40,
    "Le nom affiché ne peut pas dépasser 40 caractères"
  );

export const customTitleSchema = z
  .string()
  .nullable()
  .transform((v) => sanitizeIdentityField(v))
  .refine(
    (v) => v === null || v.length <= 60,
    "Le badge personnalisé ne peut pas dépasser 60 caractères"
  );

export const deviceIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{16}-[a-f0-9]{16}$/, "Identifiant d'appareil invalide");

export const categorySchema = z.enum(["Cours", "TD", "Exercices", "Examens"], {
  errorMap: () => ({ message: "Catégorie invalide (Cours, TD, Exercices ou Examens)" }),
});

export const uploadFieldsSchema = z.object({
  module_id: z.string().uuid("Module invalide"),
  category: categorySchema,
  title: z
    .string()
    .transform((v) => sanitizeText(v))
    .pipe(
      z
        .string()
        .min(3, "Le titre doit contenir au moins 3 caractères")
        .max(140, "Le titre ne peut pas dépasser 140 caractères")
    ),
  uploader_name: z
    .string()
    .optional()
    .default("")
    .transform((v) => {
      const cleaned = sanitizeText(v);
      return cleaned.length > 0 ? cleaned : "Étudiant(e) anonyme";
    })
    .pipe(z.string().max(60, "Le nom ne peut pas dépasser 60 caractères")),
  device_id: deviceIdSchema,
});

export const uploadInitSchema = uploadFieldsSchema.extend({
  file_size: z
    .number({ invalid_type_error: "Taille du fichier invalide" })
    .int("Taille du fichier invalide")
    .min(64, "Le fichier PDF est vide ou corrompu")
    .max(
      15 * 1024 * 1024,
      "La taille du PDF doit être comprise entre 1 octet et 15 Mo."
    ),
  file_name: z
    .string()
    .optional()
    .default("document.pdf")
    .transform((v) => sanitizeText(v).slice(0, 200) || "document.pdf"),
  sha256: fileHashSchema,
});

export const uploadCompleteSchema = z.object({
  upload_ticket: z
    .string()
    .trim()
    .min(20, "Jeton de transfert invalide")
    .max(4096, "Jeton de transfert invalide"),
  path: z
    .string()
    .trim()
    .min(5, "Chemin de stockage invalide")
    .max(512, "Chemin de stockage invalide")
    .refine(
      (p) =>
        !p.startsWith("/") &&
        !p.includes("..") &&
        !p.includes("\\") &&
        p.endsWith(".pdf"),
      "Chemin de stockage invalide"
    ),
  sha256: fileHashSchema,
});

export const announcementSchema = z.object({
  title: z
    .string()
    .transform((v) => sanitizeText(v))
    .pipe(
      z
        .string()
        .min(3, "Le titre doit contenir au moins 3 caractères")
        .max(160, "Le titre ne peut pas dépasser 160 caractères")
    ),
  content: z
    .string()
    .transform((v) => sanitizeText(v, true))
    .pipe(
      z
        .string()
        .min(5, "Le contenu doit contenir au moins 5 caractères")
        .max(2000, "Le contenu ne peut pas dépasser 2000 caractères")
    ),
  priority: z.enum(["normal", "urgent"]).default("normal"),
});

export const expiresAtSchema = z
  .union([z.string().trim(), z.null()])
  .optional()
  .transform((v, ctx) => {
    if (v === undefined) return undefined; // PATCH: leave unchanged
    if (v === null || v === "") return null; // permanent
    const t = Date.parse(v);
    if (Number.isNaN(t)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Date d'expiration invalide",
      });
      return z.NEVER;
    }
    if (t <= Date.now() + 60_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "La date d'expiration doit être dans le futur",
      });
      return z.NEVER;
    }
    if (t > Date.now() + 365 * 86_400_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Durée maximale : 365 jours",
      });
      return z.NEVER;
    }
    return new Date(t).toISOString();
  });

export const semesterSchema = z.object({
  code: z
    .string()
    .transform((v) => sanitizeText(v).toUpperCase())
    .pipe(
      z
        .string()
        .regex(/^[A-Z0-9_-]{2,12}$/, "Code semestre invalide (ex: S1, S2, S3)")
    ),
  label: z
    .string()
    .transform((v) => sanitizeText(v))
    .pipe(z.string().min(2).max(60)),
  is_active: z.boolean().default(true),
  display_order: z.coerce.number().int().min(0).max(999).default(0),
});

export const moduleSchema = z.object({
  semester_id: z.string().uuid("Semestre invalide"),
  name: z
    .string()
    .transform((v) => sanitizeText(v))
    .pipe(z.string().min(2, "Nom de module requis").max(120)),
  code: z
    .string()
    .transform((v) => sanitizeText(v).toUpperCase())
    .pipe(
      z
        .string()
        .regex(/^[A-Z0-9_-]{2,16}$/, "Code module invalide (ex: ANA1)")
    ),
  display_order: z.coerce.number().int().min(0).max(999).default(0),
});

export const banDeviceSchema = z.object({
  device_id: deviceIdSchema,
  reason: z
    .string()
    .optional()
    .default("Non-respect de la charte étudiante")
    .transform((v) => {
      const cleaned = sanitizeText(v);
      return cleaned.length > 0 ? cleaned : "Non-respect de la charte étudiante";
    })
    .pipe(z.string().max(240)),
  purge_files: z.boolean().optional().default(false),
});

export const reactionToggleSchema = z.object({
  announcement_id: z.string().uuid("Annonce invalide"),
  device_id: deviceIdSchema,
  reaction_type: z.enum(["seen", "helpful", "heart"], {
    errorMap: () => ({ message: "Type de réaction invalide" }),
  }),
});

const ALLOWED_PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
  "push.samsungosp.com",
  "webpush.opera.com",
];

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_PUSH_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("URL de souscription invalide")
    .max(2048)
    .refine((u) => isAllowedPushEndpoint(u), {
      message: "Fournisseur Web Push non autorisé",
    }),
  keys: z.object({
    p256dh: z.string().trim().min(10, "Clé p256dh invalide").max(512),
    auth: z.string().trim().min(10, "Clé auth invalide").max(512),
  }),
  device_id: deviceIdSchema.optional(),
});

export const pushSendSchema = z.object({
  title: z
    .string()
    .transform((v) => sanitizeText(v))
    .pipe(z.string().min(2).max(160)),
  body: z
    .string()
    .transform((v) => sanitizeText(v))
    .pipe(z.string().min(2).max(400)),
  url: z
    .string()
    .trim()
    .refine((v) => v.startsWith("/"), "Chemin de redirection invalide")
    .pipe(z.string().max(200))
    .optional()
    .default("/"),
  priority: z.enum(["normal", "urgent"]).optional().default("normal"),
});

export const delegatePermissionsSchema = z
  .object({
    can_post_announcements: z.boolean(),
    can_delete_own_announcements: z.boolean(),
    can_delete_any_announcement: z.boolean(),
    can_delete_files: z.boolean(),
    can_ban_devices: z.boolean(),
    can_manage_modules: z.boolean(),
  })
  .strict();

export const updateDelegateProfileSchema = z
  .object({
    id: z.string().uuid("Profil invalide"),
    role: z.enum(["developer", "admin", "chef", "delegate"]).optional(),
    display_name: displayNameSchema.optional(),
    custom_title: customTitleSchema.optional(),
    permissions: delegatePermissionsSchema.optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.role !== undefined ||
      d.permissions !== undefined ||
      d.display_name !== undefined ||
      d.custom_title !== undefined,
    {
      message: "Aucune modification fournie",
    }
  );

export const siteCountdownSchema = z
  .object({
    is_enabled: z.boolean(),
    title: z
      .string()
      .transform((v) => sanitizeText(v))
      .pipe(
        z
          .string()
          .min(2, "Le titre du compte à rebours doit contenir au moins 2 caractères")
          .max(80, "Le titre du compte à rebours ne peut pas dépasser 80 caractères")
      ),
    target_at: z
      .string()
      .trim()
      .refine(
        (v) => !Number.isNaN(Date.parse(v)),
        "Date/heure cible invalide"
      ),
  })
  .strict();

export const bugReportSourceSchema = z.enum(["auto", "manual"]);

export const bugReportStatusSchema = z.enum(["open", "resolved", "ignored"]);

export const bugReportCategorySchema = z.enum([
  "runtime_error",
  "render_error",
  "api_error",
  "pdf_broken",
  "wrong_category",
  "ui_bug",
  "upload_issue",
  "other",
]);

export const manualBugCategorySchema = z.enum([
  "pdf_broken",
  "wrong_category",
  "ui_bug",
  "upload_issue",
  "other",
]);

const AUTO_BUG_CATEGORIES = new Set([
  "runtime_error",
  "render_error",
  "api_error",
  "other",
]);

const MANUAL_BUG_CATEGORIES = new Set([
  "pdf_broken",
  "wrong_category",
  "ui_bug",
  "upload_issue",
  "other",
]);

export const bugContextValueSchema = z.union([
  z.string().transform((v) => sanitizeText(v, false).slice(0, 240)),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

export const bugContextSchema = z
  .record(z.string(), bugContextValueSchema)
  .nullable()
  .optional()
  .transform((raw, ctx) => {
    if (raw === undefined || raw === null) return null;

    const entries = Object.entries(raw);
    if (entries.length > 16) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Le contexte technique contient trop d'entrées.",
      });
      return z.NEVER;
    }

    const cleaned: Record<string, string | number | boolean | null> = {};
    for (const [rawKey, value] of entries) {
      const key = sanitizeText(rawKey, false).slice(0, 64);
      if (!key) continue;
      if (value === null || value === "") continue;
      cleaned[key] = value;
    }

    if (Object.keys(cleaned).length === 0) return null;

    if (JSON.stringify(cleaned).length > 2048) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Le contexte technique est trop volumineux.",
      });
      return z.NEVER;
    }

    return cleaned;
  });

export const bugReportCreateSchema = z
  .object({
    source: bugReportSourceSchema,
    category: bugReportCategorySchema,
    message: z
      .string()
      .transform((v) => sanitizeText(v, true))
      .pipe(
        z
          .string()
          .min(1, "Veuillez décrire le problème rencontré.")
          .max(1000, "La description ne peut pas dépasser 1000 caractères.")
      ),
    stack_trace: z
      .string()
      .nullable()
      .optional()
      .transform((v) => {
        if (typeof v !== "string") return null;
        const cleaned = sanitizeStackTrace(v);
        return cleaned.length > 0 ? cleaned : null;
      })
      .refine(
        (v) => v === null || v.length <= 4000,
        "La trace technique ne peut pas dépasser 4000 caractères."
      ),
    page_url: z
      .string()
      .transform((v) => sanitizeText(v, false))
      .pipe(
        z
          .string()
          .min(1, "URL de page requise.")
          .max(500, "L'URL de page ne peut pas dépasser 500 caractères.")
          .refine(
            (v) =>
              v.startsWith("/") ||
              v.startsWith("http://") ||
              v.startsWith("https://"),
            "URL de page invalide."
          )
      ),
    viewport: z
      .string()
      .nullable()
      .optional()
      .transform((v) => {
        if (typeof v !== "string") return null;
        const cleaned = sanitizeText(v, false).slice(0, 40);
        return cleaned.length > 0 ? cleaned : null;
      })
      .refine(
        (v) => v === null || /^\d{1,5}x\d{1,5}$/i.test(v),
        "Format de résolution d'écran invalide."
      ),
    context: bugContextSchema,
  })
  .superRefine((data, ctx) => {
    if (data.source === "manual") {
      if (data.message.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["message"],
          message: "Veuillez décrire le problème en au moins 10 caractères.",
        });
      }
      if (!MANUAL_BUG_CATEGORIES.has(data.category)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["category"],
          message: "Catégorie de signalement invalide.",
        });
      }
    } else if (!AUTO_BUG_CATEGORIES.has(data.category)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["category"],
        message: "Catégorie d'erreur automatique invalide.",
      });
    }
  });

export const bugReportUpdateSchema = z
  .object({
    id: z.string().uuid("Signalement invalide"),
    status: bugReportStatusSchema,
  })
  .strict();
