import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

// The modules Para provides to course code. A course imports them by name, and an import
// map in index.html says where each name is: a module that re-exports from the page's own
// copy, so a course shares one React, and one player API, with the page.
const APP_MODULES: Record<string, string> = {
  react: "react",
  "react/jsx-runtime": "jsx-runtime",
  parameter: "parameter",
};
const PREFIX = "virtual:para-app/";
const require = createRequire(import.meta.url);
const runtime = fileURLToPath(new URL("./src/runtime.ts", import.meta.url));

/** A module that hands on `specifier`'s exports, read from the installed package. */
function reexport(specifier: string, withDefault: boolean): string {
  const names = Object.keys(require(specifier)).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default");
  return [
    `import * as provided from ${JSON.stringify(specifier)};`,
    "const module = provided.default ?? provided;",
    withDefault ? "export default module;" : "",
    `export const { ${names.join(", ")} } = module;`,
  ].join("\n");
}

function appModules(): Plugin {
  let serving = true;
  return {
    name: "para-app-modules",
    configResolved(config) {
      serving = config.command === "serve";
    },
    resolveId(id) {
      return id.startsWith(PREFIX) ? `\0${id}` : undefined;
    },
    load(id) {
      if (!id.startsWith(`\0${PREFIX}`)) return undefined;
      const file = id.slice(PREFIX.length + 1);
      if (file === "react") return reexport("react", true);
      if (file === "jsx-runtime") return reexport("react/jsx-runtime", false);
      // The player API, as `runtime.ts` implements it and checks it against @parameter-org/types.
      if (file === "parameter")
        return `import { courseModule } from ${JSON.stringify(runtime)};\nexport const { useAttempt, useKeys } = courseModule;`;
      return undefined;
    },
    // The import map goes ahead of every module script.
    transformIndexHtml() {
      const imports = Object.fromEntries(
        Object.entries(APP_MODULES).map(([name, file]) => [
          name,
          serving ? `/@id/__x00__${PREFIX}${file}` : `/app-modules/${file}.js`,
        ]),
      );
      return [
        {
          tag: "script",
          attrs: { type: "importmap" },
          children: JSON.stringify({ imports }),
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [appModules()],
  resolve: {
    alias: {
      // MDX is compiled in a worker, which has no `document`. This package's browser build
      // decodes HTML entities with one; its other build does not, and works in both places.
      "decode-named-character-reference": fileURLToPath(
        new URL("./node_modules/decode-named-character-reference/index.js", import.meta.url),
      ),
    },
  },
  // Keep Rust errors visible, and fail if the port Tauri expects is taken.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    watch: { ignored: ["**/src-tauri/**", "**/target/**"] },
  },
  build: {
    rollupOptions: {
      // Each module a course may import is an entry with a fixed name and its exports
      // kept, sharing the page's chunks, so there is one React.
      input: {
        main: "index.html",
        ...Object.fromEntries(Object.values(APP_MODULES).map((file) => [file, `${PREFIX}${file}`])),
      },
      preserveEntrySignatures: "strict",
      output: {
        entryFileNames: (chunk) =>
          Object.values(APP_MODULES).includes(chunk.name) ? "app-modules/[name].js" : "assets/[name]-[hash].js",
      },
    },
  },
});
