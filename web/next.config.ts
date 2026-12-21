import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone", // a self-contained server for the Docker image
  agentRules: false, // stop Next from generating an AGENTS.md file
};
export default config;
