// Ad-hoc test for the HTML image extractor using a realistic listing fixture
// (JSON-LD image array + OpenGraph + embedded CDN URLs + noise to reject).
import { extractImagesFromHtml } from "../src/extract.ts";

const html = `
<!doctype html><html><head>
  <meta property="og:image" content="https://ssl.cdn-redfin.com/photo/1/bigphoto/153/hero_0.jpg" />
  <meta name="twitter:image" content="https://ssl.cdn-redfin.com/photo/1/bigphoto/153/hero_0.jpg" />
  <script type="application/ld+json">
  {
    "@context":"https://schema.org",
    "@type":"SingleFamilyResidence",
    "name":"696 E Vereda Sur",
    "image":[
      "https://ssl.cdn-redfin.com/photo/1/mbphotov3/153/genMid.219144773_0.jpg",
      "https://ssl.cdn-redfin.com/photo/1/mbphotov3/153/genMid.219144773_1.jpg",
      "https://ssl.cdn-redfin.com/photo/1/mbphotov3/153/genMid.219144773_2.jpg"
    ],
    "logo":"https://www.redfin.com/logo.svg"
  }
  </script>
  <script>window.__DATA__={"photos":["https:\\u002F\\u002Fssl.cdn-redfin.com\\u002Fphoto\\u002F1\\u002Fbigphoto\\u002F153\\u002F219144773_3.jpg"]}</script>
</head><body>
  <img src="https://ssl.cdn-redfin.com/photo/1/bigphoto/153/219144773_4.jpg" />
  <img src="https://www.redfin.com/icons/sprite-icon.png" />
  <img src="https://tracking.example.com/pixel.gif" />
  <div style="background-image:url('https://ssl.cdn-redfin.com/photo/1/bigphoto/153/219144773_5.jpg')"></div>
</body></html>`;

const imgs = extractImagesFromHtml(html);
const urls = imgs.map((i) => i.url);

console.log(`extracted ${urls.length} photos:`);
for (const u of urls) console.log("  " + u);

const assert = (cond, msg) => {
  if (!cond) {
    console.error("FAIL: " + msg);
    process.exit(1);
  }
};

// The three JSON-LD photos + hero + escaped _3 + DOM _4 + bg _5 = 6 unique
// (hero and genMid variants collapse by path only if same basename; they are
// distinct files here, so expect all distinct listing photos present).
assert(urls.some((u) => u.includes("219144773_0.jpg")), "JSON-LD photo 0 missing");
assert(urls.some((u) => u.includes("219144773_1.jpg")), "JSON-LD photo 1 missing");
assert(urls.some((u) => u.includes("219144773_3.jpg")), "escaped/unicode URL missing");
assert(urls.some((u) => u.includes("219144773_4.jpg")), "DOM <img> photo missing");
assert(urls.some((u) => u.includes("219144773_5.jpg")), "background-image photo missing");
assert(!urls.some((u) => u.includes("sprite-icon")), "sprite icon should be rejected");
assert(!urls.some((u) => u.endsWith(".gif")), "tracking gif should be rejected");
assert(!urls.some((u) => u.endsWith(".svg")), "logo svg should be rejected");

console.log("\nALL ASSERTIONS PASSED");
