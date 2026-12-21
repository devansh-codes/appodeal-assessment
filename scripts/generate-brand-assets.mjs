/**
 * Renders every app icon and the email logo from the SVG sources in assets/brand.
 *   node scripts/generate-brand-assets.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const outputs = [
  ["icon-square.svg", "assets/images/icon.png", 1024],
  ["background.svg", "assets/images/android-icon-background.png", 1024],
  ["mark.svg", "assets/images/android-icon-foreground.png", 1024],
  ["mark-monochrome.svg", "assets/images/android-icon-monochrome.png", 1024],
  ["mark-monochrome.svg", "assets/images/splash-icon.png", 512],
  ["logo.svg", "assets/images/favicon.png", 48],
  ["logo.svg", "assets/brand/logo-email.png", 192],
];

for (const [source, target, size] of outputs) {
  const svg = readFileSync(`assets/brand/${source}`);
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
  writeFileSync(target, png);
  console.log(`${target}  ${size}px  ${(png.length / 1024).toFixed(1)} KB`);
}
