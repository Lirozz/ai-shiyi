import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // 本项目嵌套在 my-invest-agent 工作区下，父目录存在 package-lock.json。
  // 显式锁定 turbopack 根目录，避免 Next 把父目录推断为工作区根。
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
