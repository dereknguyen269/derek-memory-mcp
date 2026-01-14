# 📦 Publishing to npm

Complete guide to publish your D.E.R.E.K Memory MCP Server to npm.

---

## Prerequisites

1. **npm account** - Create at [npmjs.com](https://www.npmjs.com/signup)
2. **npm CLI** - Already installed with Node.js
3. **Unique package name** - Check availability at npmjs.com

---

## Step 1: Update package.json

Edit `/Users/quan/Products/power/mcp/derek-memory-mcp-node/package.json`:

```json
{
  "name": "@YOUR_NPM_USERNAME/derek-memory-mcp",
  "version": "1.0.0",
  "description": "D.E.R.E.K Memory MCP Server - Share AI specs via Model Context Protocol",
  "type": "module",
  "bin": {
    "derek-memory-mcp": "./index.js"
  },
  "scripts": {
    "start": "node index.js"
  },
  "keywords": [
    "mcp",
    "model-context-protocol",
    "ai",
    "documentation",
    "specs",
    "derek",
    "memory"
  ],
  "author": "Your Name <your.email@example.com>",
  "license": "MIT",
  "dependencies": {
    "@modelcontextprotocol/sdk": "^0.5.0"
  },
  "engines": {
    "node": ">=18.0.0"
  },
  "repository": {
    "type": "git",
    "url": "https://github.com/YOUR_USERNAME/YOUR_REPO.git",
    "directory": "mcp/derek-memory-mcp-node"
  },
  "homepage": "https://github.com/YOUR_USERNAME/YOUR_REPO#readme",
  "bugs": {
    "url": "https://github.com/YOUR_USERNAME/YOUR_REPO/issues"
  }
}
```

**Replace:**
- `YOUR_NPM_USERNAME` - Your npm username
- `Your Name` - Your name
- `your.email@example.com` - Your email
- `YOUR_USERNAME/YOUR_REPO` - Your GitHub repo

---

## Step 2: Check Package Name Availability

```bash
npm search @YOUR_NPM_USERNAME/derek-memory-mcp
```

If nothing found, the name is available! ✅

**Alternative names if taken:**
- `@YOUR_USERNAME/kiro-mcp`
- `@YOUR_USERNAME/project-memory-mcp`
- `derek-memory-mcp-server`

---

## Step 3: Test Locally

```bash
cd /Users/quan/Products/power/mcp/derek-memory-mcp-node

# Test the package
npm pack

# This creates a .tgz file - test installing it
npm install -g ./YOUR_PACKAGE_NAME-1.0.0.tgz

# Test running it
derek-memory-mcp --help

# Clean up
npm uninstall -g @YOUR_USERNAME/derek-memory-mcp
rm *.tgz
```

---

## Step 4: Login to npm

```bash
npm login
```

Enter:
- Username
- Password
- Email
- One-time password (if 2FA enabled)

Verify login:
```bash
npm whoami
```

---

## Step 5: Publish!

```bash
cd /Users/quan/Products/power/mcp/derek-memory-mcp-node

# Publish as public package (scoped packages are private by default)
npm publish --access public
```

**Success!** Your package is now live at:
```
https://www.npmjs.com/package/@YOUR_USERNAME/derek-memory-mcp
```

---

## Step 6: Update Your Config

After publishing, you can use the simpler config:

```json
{
  "mcpServers": {
    "derek-memory": {
      "command": "npx",
      "args": ["-y", "@YOUR_USERNAME/derek-memory-mcp"]
    }
  }
}
```

**That's it!** No installation needed, `npx` downloads automatically.

---

## Updating the Package

### Version Bump

```bash
cd /Users/quan/Products/power/mcp/derek-memory-mcp-node

# Patch version (1.0.0 -> 1.0.1)
npm version patch

# Minor version (1.0.0 -> 1.1.0)
npm version minor

# Major version (1.0.0 -> 2.0.0)
npm version major
```

### Publish Update

```bash
npm publish --access public
```

Users will automatically get the latest version with `npx -y`.

---

## Sharing with Others

After publishing, share this config:

```json
{
  "mcpServers": {
    "derek-memory": {
      "command": "npx",
      "args": ["-y", "@YOUR_USERNAME/derek-memory-mcp"]
    }
  }
}
```

**Benefits:**
- ✅ No installation needed
- ✅ Always gets latest version
- ✅ Works on any machine
- ✅ Same config for everyone

---

## Example: Real Package Names

Good examples:
- `@dereknguyen269/derek-memory-mcp`
- `@yourname/kiro-mcp-server`
- `project-memory-mcp` (if unscoped)

---

## Troubleshooting

### "Package name already exists"

Choose a different name:
```json
{
  "name": "@YOUR_USERNAME/derek-memory-mcp-v2"
}
```

### "You must verify your email"

Check your email and verify your npm account.

### "You need a paid account"

Scoped packages (`@username/package`) are free for public packages.
Just use `--access public` when publishing.

### "Permission denied"

Make sure you're logged in:
```bash
npm whoami
npm login
```

---

## Quick Checklist

Before publishing:

- [ ] Update `package.json` with your details
- [ ] Test locally with `npm pack`
- [ ] Login to npm with `npm login`
- [ ] Publish with `npm publish --access public`
- [ ] Test with `npx @YOUR_USERNAME/derek-memory-mcp`
- [ ] Update your MCP config to use `npx`

---

## After Publishing

1. **Add npm badge to README:**
   ```markdown
   [![npm version](https://badge.fury.io/js/%40YOUR_USERNAME%2Fderek-memory-mcp.svg)](https://www.npmjs.com/package/@YOUR_USERNAME/derek-memory-mcp)
   ```

2. **Share on GitHub:**
   - Add installation instructions to main README
   - Tag a release: `git tag v1.0.0 && git push --tags`

3. **Announce:**
   - Share on Twitter/X
   - Post in MCP community
   - Add to MCP server list

---

**Ready to publish? Follow the steps above!** 🚀
