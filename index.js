#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import http from "http";
import { spawn } from "child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class DerekMemoryServer {
  constructor() {
    this.server = new Server(
      {
        name: "derek-memory",
        version: "1.0.0",
      },
      {
        capabilities: {
          resources: {},
          tools: {},
        },
      }
    );

    this.projectRoot = null;
    this.setupHandlers();
  }

  async findProjectRoot() {
    // Auto-detect project root by finding .kiro directory
    let current = process.cwd();
    
    // Check current directory
    try {
      await fs.access(path.join(current, ".kiro"));
      return current;
    } catch {}

    // Search parent directories (up to 5 levels)
    for (let i = 0; i < 5; i++) {
      const parent = path.dirname(current);
      if (parent === current) break; // Reached root
      
      try {
        await fs.access(path.join(parent, ".kiro"));
        return parent;
      } catch {}
      
      current = parent;
    }

    return process.cwd(); // Fallback to current directory
  }

  sanitizeContent(content) {
    // Remove sensitive information
    const patterns = [
      /api[_-]?key[s]?\s*[:=]\s*["']?[\w-]+["']?/gi,
      /password[s]?\s*[:=]\s*["']?[\w-]+["']?/gi,
      /secret[s]?\s*[:=]\s*["']?[\w-]+["']?/gi,
      /token[s]?\s*[:=]\s*["']?[\w-]+["']?/gi,
      /https?:\/\/[^/]*:[^@]*@[^/]+/g,
      /Bearer\s+[\w-]+/g,
      /Basic\s+[\w+/=]+/g,
    ];

    let sanitized = content;
    for (const pattern of patterns) {
      sanitized = sanitized.replace(pattern, "[REDACTED]");
    }
    return sanitized;
  }

  async loadMemoryFiles() {
    if (!this.projectRoot) {
      this.projectRoot = await this.findProjectRoot();
    }

    const files = {};
    const resourcesPath = path.join(this.projectRoot, ".kiro", "resources");
    const featuresPath = path.join(this.projectRoot, ".kiro", "features");

    // Load global memory files
    try {
      const resourceFiles = await fs.readdir(resourcesPath);
      for (const file of resourceFiles) {
        if (!file.endsWith(".md") || file === "SCRATCHPAD.md") continue;

        const filePath = path.join(resourcesPath, file);
        const content = await fs.readFile(filePath, "utf-8");
        const stats = await fs.stat(filePath);

        files[file] = {
          content: this.sanitizeContent(content),
          lastModified: stats.mtime,
          size: content.length,
          type: "global",
          uri: `derek://memory/${file}`,
        };
      }
    } catch (err) {
      // Resources directory doesn't exist
    }

    // Load feature memory files
    try {
      const featureDirs = await fs.readdir(featuresPath);
      for (const featureDir of featureDirs) {
        const featurePath = path.join(featuresPath, featureDir);
        const stat = await fs.stat(featurePath);
        if (!stat.isDirectory()) continue;

        const featureFiles = await fs.readdir(featurePath);
        for (const file of featureFiles) {
          if (!file.endsWith(".md")) continue;

          const filePath = path.join(featurePath, file);
          const content = await fs.readFile(filePath, "utf-8");
          const stats = await fs.stat(filePath);

          const key = `features/${featureDir}/${file}`;
          files[key] = {
            content: this.sanitizeContent(content),
            lastModified: stats.mtime,
            size: content.length,
            type: "feature",
            featureName: featureDir,
            uri: `derek://memory/features/${featureDir}/${file}`,
          };
        }
      }
    } catch (err) {
      // Features directory doesn't exist
    }

    return files;
  }

  setupHandlers() {
    // List resources
    this.server.setRequestHandler(ListResourcesRequestSchema, async () => {
      const files = await this.loadMemoryFiles();
      const resources = [];

      for (const [key, fileData] of Object.entries(files)) {
        const name = fileData.type === "global" 
          ? key 
          : `${fileData.featureName}/${path.basename(key)}`;
        
        const description = fileData.type === "global"
          ? `Global memory: ${key}`
          : `Feature '${fileData.featureName}': ${path.basename(key)}`;

        resources.push({
          uri: fileData.uri,
          name,
          description,
          mimeType: "text/markdown",
        });
      }

      return { resources };
    });

    // Read resource
    this.server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
      const files = await this.loadMemoryFiles();
      
      for (const fileData of Object.values(files)) {
        if (fileData.uri === request.params.uri) {
          return {
            contents: [{
              uri: request.params.uri,
              mimeType: "text/markdown",
              text: fileData.content,
            }],
          };
        }
      }

      throw new Error(`Resource not found: ${request.params.uri}`);
    });

    // List tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: [
          {
            name: "share_feature_memory",
            description: "Generate a shareable HTML file for a specific feature's memory",
            inputSchema: {
              type: "object",
              properties: {
                feature_name: {
                  type: "string",
                  description: "Name of the feature to share",
                },
              },
              required: ["feature_name"],
            },
          },
          {
            name: "serve_html",
            description: "Start HTTP server to serve generated HTML files",
            inputSchema: {
              type: "object",
              properties: {
                port: {
                  type: "number",
                  description: "Port number (default: 8080)",
                  default: 8080,
                },
              },
            },
          },
        ],
      };
    });

    // Call tool
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      if (name === "serve_html") {
        return await this.handleServeHtml(args?.port || 8080);
      } else if (name === "share_feature_memory") {
        return await this.handleShareFeatureMemory(args?.feature_name);
      }

      throw new Error(`Unknown tool: ${name}`);
    });
  }

  async handleServeHtml(port) {
    if (!this.projectRoot) {
      this.projectRoot = await this.findProjectRoot();
    }

    const viewsPath = path.join(this.projectRoot, ".kiro", "views");

    // Check if views directory exists
    try {
      await fs.access(viewsPath);
    } catch {
      return {
        content: [{
          type: "text",
          text: "❌ No HTML files found. Generate a shareable page first using share_feature_memory tool.",
        }],
      };
    }

    // Find latest HTML file
    const files = await fs.readdir(viewsPath);
    const htmlFiles = files.filter(f => f.endsWith(".html"));

    if (htmlFiles.length === 0) {
      return {
        content: [{
          type: "text",
          text: "❌ No HTML files found in .kiro/views/. Generate a shareable page first.",
        }],
      };
    }

    // Get file stats and sort by modification time
    const fileStats = await Promise.all(
      htmlFiles.map(async (file) => ({
        name: file,
        mtime: (await fs.stat(path.join(viewsPath, file))).mtime,
      }))
    );
    fileStats.sort((a, b) => b.mtime - a.mtime);
    const latestFile = fileStats[0].name;

    // Start HTTP server
    const server = http.createServer(async (req, res) => {
      const filePath = path.join(viewsPath, req.url === "/" ? latestFile : req.url.slice(1));
      
      try {
        const content = await fs.readFile(filePath, "utf-8");
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(content);
      } catch {
        res.writeHead(404);
        res.end("Not found");
      }
    });

    server.listen(port);

    const url = `http://localhost:${port}/${latestFile}`;

    return {
      content: [{
        type: "text",
        text: `✅ HTTP server started successfully!\n\n🌐 URL: ${url}\n📡 Port: ${port}\n\n🎯 The server is now running in the background.\n💡 Open the URL in your browser to view the latest generated HTML.\n\n⚠️ Note: The server will stop when the MCP server restarts.`,
      }],
    };
  }

  async handleShareFeatureMemory(featureName) {
    if (!featureName) {
      return {
        content: [{
          type: "text",
          text: "❌ Error: feature_name is required",
        }],
      };
    }

    if (!this.projectRoot) {
      this.projectRoot = await this.findProjectRoot();
    }

    const featurePath = path.join(this.projectRoot, ".kiro", "features", featureName);

    // Check if feature exists
    try {
      await fs.access(featurePath);
    } catch {
      const featuresPath = path.join(this.projectRoot, ".kiro", "features");
      try {
        const dirs = await fs.readdir(featuresPath);
        const features = (await Promise.all(
          dirs.map(async (d) => {
            const stat = await fs.stat(path.join(featuresPath, d));
            return stat.isDirectory() ? d : null;
          })
        )).filter(Boolean);

        return {
          content: [{
            type: "text",
            text: `❌ Feature '${featureName}' not found.\n\nAvailable features: ${features.join(", ")}`,
          }],
        };
      } catch {
        return {
          content: [{
            type: "text",
            text: `❌ Feature '${featureName}' not found. No features directory exists.`,
          }],
        };
      }
    }

    // Load feature files
    const files = await fs.readdir(featurePath);
    const mdFiles = files.filter(f => f.endsWith(".md"));

    if (mdFiles.length === 0) {
      return {
        content: [{
          type: "text",
          text: `❌ No markdown files found in feature '${featureName}'`,
        }],
      };
    }

    // Load file contents with metadata
    const fileContents = {};
    for (const file of mdFiles) {
      const filePath = path.join(featurePath, file);
      const content = await fs.readFile(filePath, "utf-8");
      const stats = await fs.stat(filePath);
      const filename = file.replace(".md", "");
      
      fileContents[filename] = {
        content: this.sanitizeContent(content),
        lastModified: stats.mtime,
      };
    }

    // Create tabs in order
    const tabOrder = ['requirements', 'design', 'tasks', 'notes'];
    const availableTabs = tabOrder.filter(t => t in fileContents);
    // Add any other files not in the standard order
    for (const filename of Object.keys(fileContents)) {
      if (!availableTabs.includes(filename)) {
        availableTabs.push(filename);
      }
    }

    // Generate tab buttons HTML
    const tabButtonsHtml = availableTabs.map((tabName, i) => {
      const activeClass = i === 0 ? 'active' : '';
      const displayName = tabName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
      return `<button class="tab-button ${activeClass}" data-tab="${tabName}">${displayName}</button>`;
    }).join('');

    // Generate tab content HTML
    const tabContentHtml = availableTabs.map((tabName, i) => {
      const activeClass = i === 0 ? 'active' : '';
      const fileData = fileContents[tabName];
      const lastModified = fileData.lastModified.toISOString().slice(0, 16).replace('T', ' ');
      // Escape content for HTML attribute
      const contentEscaped = fileData.content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
      
      return `<div class="tab-content ${activeClass}" id="${tabName}">
        <div class="file-meta">Last modified: ${lastModified}</div>
        <div class="markdown-content" data-markdown="${contentEscaped}"></div>
      </div>`;
    }).join('');

    const shareDate = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

    // Generate full HTML with Python's structure
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${featureName} - D.E.R.E.K Memory</title>
<script src="https://cdn.jsdelivr.net/npm/markdown-it@14.0.0/dist/markdown-it.min.js"></script>
<style>
* {margin:0;padding:0;box-sizing:border-box}
body {font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Oxygen,Ubuntu,Cantarell,sans-serif;line-height:1.6;color:#1a1a1a;background:#fafafa;font-size:15px}
.container {max-width:1200px;margin:0 auto;padding:40px 20px}
.header {margin-bottom:40px;text-align:center}
.header h1 {font-size:32px;font-weight:600;color:#1a1a1a;margin-bottom:8px}
.header-meta {font-size:13px;color:#666}
.feature-section {margin-top:30px;padding:24px;background:#fff;border:1px solid #e5e5e5;border-radius:8px}
.feature-header {margin-bottom:20px;padding-bottom:12px;border-bottom:1px solid #e5e5e5}
.feature-header h3 {font-size:20px;font-weight:600;color:#1a1a1a;display:inline-block}
.feature-badge {display:inline-block;background:#f0f0f0;color:#666;padding:4px 10px;border-radius:4px;font-size:12px;font-weight:500;margin-right:8px}
.tabs {margin-top:20px}
.tab-buttons {display:flex;gap:8px;border-bottom:2px solid #e5e5e5;margin-bottom:20px}
.tab-button {background:none;border:none;padding:12px 20px;font-size:14px;font-weight:500;color:#666;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-2px;transition:all 0.2s}
.tab-button:hover {color:#1a1a1a;background:#fafafa}
.tab-button.active {color:#1a1a1a;border-bottom-color:#1a1a1a}
.tab-content-wrapper {position:relative}
.tab-content {display:none;padding:20px;background:#fafafa;border-radius:6px}
.tab-content.active {display:block}
.file-meta {font-size:13px;color:#666;margin-bottom:16px;padding:8px;background:#fff;border-radius:4px}
.markdown-content h1 {font-size:28px;font-weight:600;color:#1a1a1a;margin:32px 0 16px;line-height:1.3}
.markdown-content h2 {font-size:22px;font-weight:600;color:#1a1a1a;margin:28px 0 12px;line-height:1.3}
.markdown-content h3 {font-size:18px;font-weight:600;color:#1a1a1a;margin:24px 0 10px;line-height:1.3}
.markdown-content h4 {font-size:16px;font-weight:600;color:#1a1a1a;margin:20px 0 8px}
.markdown-content p {margin:12px 0}
.markdown-content pre {background:#f5f5f5;border:1px solid #e5e5e5;padding:16px;border-radius:6px;overflow-x:auto;margin:16px 0;font-size:13px;line-height:1.5}
.markdown-content code {background:#f5f5f5;padding:2px 6px;border-radius:3px;font-family:'SF Mono',Monaco,Menlo,monospace;font-size:13px;color:#1a1a1a}
.markdown-content pre code {background:none;padding:0;display:block}
.markdown-content a {color:#0066cc;text-decoration:none}
.markdown-content a:hover {text-decoration:underline}
.markdown-content strong {font-weight:600;color:#1a1a1a}
.markdown-content ul,.markdown-content ol {margin:12px 0;padding-left:24px}
.markdown-content li {margin:6px 0}
.markdown-content table {width:100%;border-collapse:collapse;margin:16px 0}
.markdown-content th,.markdown-content td {padding:10px;text-align:left;border-bottom:1px solid #e5e5e5}
.markdown-content th {font-weight:600;background:#fafafa}
.markdown-content blockquote {border-left:3px solid #e5e5e5;padding-left:16px;margin:16px 0;color:#666}
.markdown-content hr {border:none;border-top:1px solid #e5e5e5;margin:24px 0}
.markdown-content img {max-width:100%;height:auto;margin:16px 0}
.markdown-content input[type="checkbox"] {margin-right:6px}
@media (max-width:768px) {.container{padding:20px}}
</style>
</head>
<body>
<div class="container">
<div class="header">
<h1>${featureName}</h1>
<div class="header-meta">Generated ${shareDate}</div>
</div>
<div class="feature-section">
<div class="feature-header">
<span class="feature-badge">Feature</span>
<h3>${featureName}</h3>
</div>
<div class="tabs">
<div class="tab-buttons">
${tabButtonsHtml}
</div>
<div class="tab-content-wrapper">
${tabContentHtml}
</div>
</div>
</div>
</div>
<script>
var md = window.markdownit({
  html: true,
  linkify: true,
  typographer: true,
  breaks: true
});

document.addEventListener('DOMContentLoaded', function() {
  // Render markdown content from data-markdown attribute
  document.querySelectorAll('.markdown-content[data-markdown]').forEach(function(el) {
    var markdown = el.getAttribute('data-markdown');
    // Decode HTML entities
    var textarea = document.createElement('textarea');
    textarea.innerHTML = markdown;
    markdown = textarea.value;
    el.innerHTML = md.render(markdown);
  });
  
  // Tab switching
  document.querySelectorAll('.tab-button').forEach(function(button) {
    button.addEventListener('click', function() {
      var tabId = this.getAttribute('data-tab');
      var tabGroup = this.closest('.tabs');
      
      // Remove active class from all buttons and content in this group
      tabGroup.querySelectorAll('.tab-button').forEach(function(btn) {
        btn.classList.remove('active');
      });
      tabGroup.querySelectorAll('.tab-content').forEach(function(content) {
        content.classList.remove('active');
      });
      
      // Add active class to clicked button and corresponding content
      this.classList.add('active');
      document.getElementById(tabId).classList.add('active');
    });
  });
});
</script>
</body>
</html>`;

    // Save HTML
    const viewsPath = path.join(this.projectRoot, ".kiro", "views");
    await fs.mkdir(viewsPath, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, -5);
    const filename = `derek-feature-${featureName}-${timestamp}.html`;
    const outputPath = path.join(viewsPath, filename);

    await fs.writeFile(outputPath, html, "utf-8");

    return {
      content: [{
        type: "text",
        text: `✅ Successfully generated shareable HTML for feature '${featureName}'\n\n📁 File: ${outputPath}\n🌐 Open in browser: file://${outputPath}\n\nYou can now share this HTML file with others!`,
      }],
    };
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("D.E.R.E.K Memory MCP Server running on stdio");
  }
}

const server = new DerekMemoryServer();
server.run().catch(console.error);
