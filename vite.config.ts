import { defineConfig } from "vite";
export default defineConfig({
  clearScreen: false,
  server: {
    strictPort: true,
    port: 5173,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: ["chrome110", "safari16.4"],
    rolldownOptions: {
      onwarn(warning, print) {
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          warning.id?.includes("lucide-react")
        )
          return;
        print(warning);
      },
    },
  },
});
