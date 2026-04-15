import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { execSync } from 'child_process';

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="108" fill="#000000"/>
  <g transform="translate(108, 148) scale(1.52)">
    <path fill-rule="evenodd" clip-rule="evenodd" d="M92.5373 92.5374C94.0557 91.0681 94.9996 89.0088 94.9996 86.729L94.9996 1.96166e-06L71.7278 0L71.7278 52.3103L23.5537 4.13617L4.66018 23.0297L53.3583 71.7278L1.01724e-06 71.7278L0 94.9996L86.729 94.9996C89.0087 94.9996 91.068 94.0557 92.5373 92.5374ZM171.06 41.6331L171.06 95H194.332L194.332 8.27101C194.332 5.99129 193.388 3.93204 191.869 2.46271C190.4 0.944334 188.341 0.000389576 186.061 0.000389483L99.332 0.000385964V23.2722L151.634 23.2722L103.46 71.4463L122.353 90.3398L171.06 41.6331Z" fill="#ffffff"/>
  </g>
</svg>`;

const dir = 'public/icons';
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

// Write the SVG
writeFileSync(`${dir}/icon.svg`, SVG);

// Use sips (macOS built-in) to convert SVG to PNG at different sizes
for (const size of [16, 48, 128]) {
  // Write a size-specific SVG with explicit dimensions
  const sizedSvg = SVG.replace('viewBox="0 0 512 512"', `width="${size}" height="${size}" viewBox="0 0 512 512"`);
  writeFileSync(`${dir}/icon${size}.svg`, sizedSvg);

  // Use rsvg-convert if available, otherwise try sips
  try {
    execSync(`which rsvg-convert`, { stdio: 'ignore' });
    execSync(`rsvg-convert -w ${size} -h ${size} ${dir}/icon${size}.svg -o ${dir}/icon${size}.png`);
  } catch {
    // Fallback: use sips with the SVG rendered via qlmanage, or just use the canvas approach
    try {
      // Try using sips on macOS  
      execSync(`sips -s format png -z ${size} ${size} ${dir}/icon${size}.svg --out ${dir}/icon${size}.png 2>/dev/null`);
    } catch {
      // Last resort: use a tiny node canvas-free PNG generator
      console.log(`Could not convert icon${size}.svg to PNG automatically.`);
      console.log(`Please convert manually or install rsvg-convert: brew install librsvg`);
    }
  }
  console.log(`Generated icon${size}`);
}
