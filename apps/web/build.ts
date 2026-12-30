import { mkdir, rm, watch } from "node:fs/promises";
import path from "node:path";

const root = import.meta.dir;
const clientSrc = path.join(root, "client/src");
const outdir = path.join(root, "dist/client");
const watchMode = process.argv.includes("--watch");

const html = (jsHref: string, cssHref: string | null) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0c2328" />
    <meta name="description" content="Portsim — ETF and stock portfolio simulation, exposure and rebalancing." />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%230e7c66'/%3E%3Cpath d='M14 44 L26 30 L35 37 L50 19' stroke='white' stroke-width='6' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3Ccircle cx='50' cy='19' r='4.5' fill='%23f4c76b'/%3E%3C/svg%3E" />
    <title>Portsim — Portfolio Simulator</title>
    <script>
      (function () {
        try {
          var saved = localStorage.getItem("portsim.theme-mode");
          var mode = saved === "light" || saved === "dark" ? saved : window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
          document.documentElement.dataset.theme = mode;
          document.documentElement.style.colorScheme = mode;
        } catch (e) {}
      })();
    </script>
    ${cssHref ? `<link rel="stylesheet" href="${cssHref}" />` : ""}
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${jsHref}"></script>
  </body>
</html>
`;

async function build() {
  const started = Date.now();
  await rm(outdir, { recursive: true, force: true });
  await mkdir(path.join(outdir, "assets"), { recursive: true });

  const result = await Bun.build({
    entrypoints: [path.join(clientSrc, "main.tsx")],
    outdir: path.join(outdir, "assets"),
    target: "browser",
    minify: process.env.NODE_ENV !== "development",
    sourcemap: process.env.NODE_ENV === "development" ? "linked" : "none",
    naming: "[name].[hash].[ext]",
    define: {
      "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV === "development" ? "development" : "production"),
    },
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    if (!watchMode) process.exit(1);
    return;
  }

  const find = (ext: string) => result.outputs.find((o) => o.path.endsWith(ext));
  const js = find(".js");
  if (!js) throw new Error("Bun.build produced no JavaScript output");
  const css = find(".css");
  const rel = (p: string) => "/" + path.relative(outdir, p).split(path.sep).join("/");
  await Bun.write(path.join(outdir, "index.html"), html(rel(js.path), css ? rel(css.path) : null));
  console.log(`[build] client bundled in ${Date.now() - started}ms`);
}

await build();

if (watchMode) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  console.log(`[build] watching ${clientSrc}`);
  (async () => {
    try {
      const watcher = watch(clientSrc, { recursive: true });
      for await (const _event of watcher) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          build().catch((err) => console.error("[build] failed", err));
        }, 120);
      }
    } catch (err) {
      console.error("[build] watch unavailable, falling back to polling", err);
      let stamp = "";
      setInterval(async () => {
        const { Glob } = Bun;
        const glob = new Glob("**/*");
        const files: string[] = [];
        for await (const f of glob.scan(clientSrc)) files.push(f);
        files.sort();
        const next = files.join("|");
        if (next !== stamp) {
          if (stamp) build().catch((e) => console.error("[build] failed", e));
          stamp = next;
        }
      }, 1000);
      await new Promise(() => {});
    }
  })();
  await new Promise(() => {});
}
