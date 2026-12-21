/**
 * Builds the small static site that email links land on (deployed with EAS Hosting):
 *   /                  a plain landing page
 *   /auth/confirmed/   "Email confirmed" page that Supabase redirects to after sign-up
 *
 * Copies web/ to dist-web/, adds the logo, and fills in the public Supabase URL
 * and publishable key from .env (both are already public in the app bundle).
 *
 *   npm run web:build   then   npm run web:deploy
 */
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const src = join(root, "web");
const out = join(root, "dist-web");

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set (see .env.example).");
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(src, out, { recursive: true });
cpSync(join(root, "assets/brand/logo-email.png"), join(out, "logo.png"));

function fill(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) fill(path);
    else if (name.endsWith(".html")) {
      const html = readFileSync(path, "utf8")
        .replaceAll("%SUPABASE_URL%", url)
        .replaceAll("%SUPABASE_PUBLISHABLE_KEY%", key);
      writeFileSync(path, html);
    }
  }
}
fill(out);
console.log(`Built ${out}`);
