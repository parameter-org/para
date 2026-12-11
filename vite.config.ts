import { defineConfig } from "vite";

export default defineConfig({
  // Keep Rust errors visible, and fail if the port Tauri expects is taken.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: "127.0.0.1",
    watch: { ignored: ["**/src-tauri/**", "**/target/**"] },
  },
});
