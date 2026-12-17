/**
 * Development-only seed script for ShareVault Hackathon Demo.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node supabase/seed.mjs
 *
 * Creates 3 demo accounts (owner, viewer, editor), uploads sample documents,
 * configures private files, direct viewer/editor permissions, and one active public link.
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

async function ensureUser(user) {
  const { data: list } = await supabase.auth.admin.listUsers();
  const existing = list?.users?.find((u) => u.email?.toLowerCase() === user.email);
  if (existing) {
    return existing;
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: user.email,
    password: user.password,
    email_confirm: true,
    user_metadata: { display_name: user.display_name },
  });
  if (error) throw error;
  return data.user;
}

async function uploadDemoFile({ ownerId, folderId = null, name, mimeType, content }) {
  const fileId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const storagePath = `${ownerId}/${fileId}/${versionId}`;
  const buffer = Buffer.from(content);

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

  // Create personal folder for owner
  const { data: folder } = await supabase
    .from("folders")
    .insert({ owner_id: owner.id, name: "Q4 Strategy" })
    .select("id")
    .single();

  // 1. Private file
  await uploadDemoFile({
    ownerId: owner.id,
    folderId: folder?.id ?? null,
    name: "Board-Notes-Private.md",
    mimeType: "text/markdown",
    content: "# Board Notes (Private)\n\nConfidential roadmap notes for Q4.\n- Milestone 1: Access Control\n- Milestone 2: Audit Trail\n",
  });

  // 2. Shared file (Viewer + Editor)
  const sharedDocId = await uploadDemoFile({
    ownerId: owner.id,
    name: "Product-Launch-Brief.md",
    mimeType: "text/markdown",
    content: "# ShareVault Launch Brief\n\n**Tagline:** Your files. Your access. Your control.\n\n## Key Objectives\n1. Revocable sharing\n2. Role-based permissions\n3. Private storage by default\n",
  });

  await supabase.from("file_permissions").insert([
    { file_id: sharedDocId, recipient_id: viewer.id, granted_by: owner.id, role: "viewer" },
    { file_id: sharedDocId, recipient_id: editor.id, granted_by: owner.id, role: "editor" },
  ]);

  // 3. Publicly shared file
  const publicDocId = await uploadDemoFile({
    ownerId: owner.id,
    name: "Security-Architecture-Overview.txt",
    mimeType: "text/plain",
    content: "ShareVault Security Overview\n============================\n- Private storage bucket (sharevault-files)\n- Row Level Security enabled on all tables\n- SHA-256 hashed public sharing tokens\n",
  });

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
  console.log("Seed complete!");
  console.log("Demo Accounts:");
  for (const u of DEMO_USERS) {
    console.log(`  - ${u.roleLabel}: ${u.email} / ${u.password}`);
  }
  console.log(`Demo Public Link: ${appUrl}/share#token=${rawToken}`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
