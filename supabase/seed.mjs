/**
 * Idempotent development-only seed script for ShareVault Hackathon Demo.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node supabase/seed.mjs
 */
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const DEMO_USERS = [
  {
    email: "alex.owner@sharevault.demo",
    password: "DemoPassword123!",
    display_name: "Alex Rivera",
    roleLabel: "Owner",
  },
  {
    email: "maya.viewer@sharevault.demo",
    password: "DemoPassword123!",
    display_name: "Maya Chen",
    roleLabel: "Viewer",
  },
  {
    email: "liam.editor@sharevault.demo",
    password: "DemoPassword123!",
    display_name: "Liam Patel",
    roleLabel: "Editor",
  },
];

// Minimal valid 1x1 PNG (68 bytes)
const SAMPLE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

// Minimal valid PDF
const SAMPLE_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n4 0 obj<< /Length 55 >>stream\nBT /F1 18 Tf 20 80 Td (ShareVault Demo PDF) Tj ET\nendstream\nendobj\n5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000346 00000 n \ntrailer<< /Size 6 /Root 1 0 R >>\nstartxref\n414\n%%EOF\n"
);

async function ensureUser(user) {
  const { data: list } = await supabase.auth.admin.listUsers();
  const existing = list?.users?.find((u) => u.email?.toLowerCase() === user.email);
  if (existing) return existing;

  const { data, error } = await supabase.auth.admin.createUser({
    email: user.email,
    password: user.password,
    email_confirm: true,
    user_metadata: { display_name: user.display_name },
  });
  if (error) throw error;
  return data.user;
}

async function ensureFolder(ownerId, name) {
  const { data: existing } = await supabase
    .from("folders")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("name", name)
    .is("deleted_at", null)
    .maybeSingle();
  if (existing) return existing.id;

  const { data, error } = await supabase
    .from("folders")
    .insert({ owner_id: ownerId, name })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function ensureDemoFile({ ownerId, folderId = null, name, mimeType, content, deletedAt = null }) {
  const { data: existing } = await supabase
    .from("files")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("name", name)
    .maybeSingle();

  if (existing) return existing.id;

  const fileId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const storagePath = `${ownerId}/${fileId}/${versionId}`;
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content);

  const { error: upErr } = await supabase.storage
    .from("sharevault-files")
    .upload(storagePath, buffer, { contentType: mimeType, upsert: false });
  if (upErr) throw upErr;

  const { error: fileErr } = await supabase.from("files").insert({
    id: fileId,
    owner_id: ownerId,
    folder_id: folderId,
    name,
    mime_type: mimeType,
    size_bytes: buffer.byteLength,
    deleted_at: deletedAt,
  });
  if (fileErr) throw fileErr;

  const { error: verErr } = await supabase.from("file_versions").insert({
    id: versionId,
    file_id: fileId,
    storage_path: storagePath,
    version_number: 1,
    size_bytes: buffer.byteLength,
    mime_type: mimeType,
    uploaded_by: ownerId,
  });
  if (verErr) throw verErr;

  await supabase.from("files").update({ current_version_id: versionId }).eq("id", fileId);
  await supabase.from("activity_logs").insert({
    file_id: fileId,
    actor_id: ownerId,
    action: "file_uploaded",
    metadata: { file_name: name, size_bytes: buffer.byteLength, seed: true },
  });

  return fileId;
}

async function main() {
  console.log("Seeding ShareVault demo data...");
  const [owner, viewer, editor] = await Promise.all(DEMO_USERS.map(ensureUser));
  const folderId = await ensureFolder(owner.id, "Q4 Strategy");

  // 1. Owned private Markdown file (starred)
  const privateMdId = await ensureDemoFile({
    ownerId: owner.id,
    folderId,
    name: "Board-Notes-Private.md",
    mimeType: "text/markdown",
    content: "# Board Notes (Private)\n\nConfidential roadmap notes for Q4.\n- Milestone 1: Access Control\n- Milestone 2: Audit Trail\n",
  });
  await supabase.from("starred_files").upsert({ user_id: owner.id, file_id: privateMdId });

  // 2. Shared Markdown file (Viewer + Editor)
  const sharedDocId = await ensureDemoFile({
    ownerId: owner.id,
    name: "Product-Launch-Brief.md",
    mimeType: "text/markdown",
    content: "# ShareVault Launch Brief\n\n**Tagline:** Your files. Your access. Your control.\n\n## Key Objectives\n1. Revocable sharing\n2. Role-based permissions\n3. Private storage by default\n",
  });
  await supabase.from("file_permissions").upsert(
    [
      { file_id: sharedDocId, recipient_id: viewer.id, granted_by: owner.id, role: "viewer" },
      { file_id: sharedDocId, recipient_id: editor.id, granted_by: owner.id, role: "editor" },
    ],
    { onConflict: "file_id,recipient_id" }
  );

  // 3. Publicly shared plain-text file
  const publicDocId = await ensureDemoFile({
    ownerId: owner.id,
    name: "Security-Architecture-Overview.txt",
    mimeType: "text/plain",
    content: "ShareVault Security Overview\n============================\n- Private storage bucket (sharevault-files)\n- Row Level Security enabled on all tables\n- SHA-256 hashed public sharing tokens\n",
  });

  // 4. Sample PDF and Image
  await ensureDemoFile({
    ownerId: owner.id,
    name: "ShareVault-Whitepaper.pdf",
    mimeType: "application/pdf",
    content: SAMPLE_PDF,
  });

  await ensureDemoFile({
    ownerId: owner.id,
    name: "Architecture-Badge.png",
    mimeType: "image/png",
    content: SAMPLE_PNG,
  });

  // 5. Unsupported Office format (download-only fallback)
  await ensureDemoFile({
    ownerId: owner.id,
    name: "Budget-Forecast.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    content: "Placeholder binary for unsupported DOCX preview test.",
  });

  // 6. Trashed item
  await ensureDemoFile({
    ownerId: owner.id,
    name: "Old-Draft-Notes.txt",
    mimeType: "text/plain",
    content: "Deprecated draft notes.",
    deletedAt: new Date().toISOString(),
  });

  // Create active public link if none exists for publicDocId
  const { data: existingLink } = await supabase
    .from("share_links")
    .select("id")
    .eq("file_id", publicDocId)
    .eq("is_active", true)
    .maybeSingle();

  let demoLinkMsg = "(active public link already exists)";
  if (!existingLink) {
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    await supabase.from("share_links").insert({
      file_id: publicDocId,
      token_hash: tokenHash,
      created_by: owner.id,
      is_active: true,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const appUrl = process.env.VITE_APP_URL || "http://localhost:5173";
    demoLinkMsg = `${appUrl}/share#token=${rawToken}`;
  }

  console.log("Seed complete!");
  for (const u of DEMO_USERS) {
    console.log(`  - ${u.roleLabel}: ${u.email} / ${u.password}`);
  }
  console.log(`Demo Public Link: ${demoLinkMsg}`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
