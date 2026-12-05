import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: ["index.html", "who-we-are.html", "our-mission.html"],
    },
  },
});
