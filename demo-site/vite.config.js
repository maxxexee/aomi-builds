import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/aomi-demo/",
  server: {
    fs: {
      allow: [".."],
    },
  },
});
