import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F6F8F7",
        surface: "#FFFFFF",
        pine: {
          DEFAULT: "#0F2922",
          hover: "#173A30",
          muted: "#204A3E",
        },
        ink: {
          DEFAULT: "#12211C",
          muted: "#556861",
          subtle: "#7A8C85",
        },
        jade: {
          DEFAULT: "#0E7C66",
          hover: "#0A6452",
          soft: "#E7F4F0",
        },
        amber: {
          DEFAULT: "#C97A16",
          soft: "#FDF4E6",
        },
        crimson: {
          DEFAULT: "#C43E3E",
          soft: "#FCECEC",
        },
        ledger: {
          border: "#DCE4E0",
          row: "#F9FBFA",
        },
      },
      fontFamily: {
        sans: [
          "Plus Jakarta Sans",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "Cascadia Code",
          "ui-monospace",
          "SFMono-Regular",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
