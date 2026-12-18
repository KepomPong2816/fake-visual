import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const WORKSPACE_ROOT = path.resolve(
  process.env.FAKE_VISUAL_WORKSPACE || process.cwd(),
);
const MAX_VRM_BYTES = 100 * 1024 * 1024;
const GLB_MAGIC = 0x46546c67; // "glTF" little-endian
const JSON_CHUNK_TYPE = 0x4e4f534a; // "JSON" little-endian

const TOOLS = [
  {
    name: 'check_workspace_readiness',
    description:
      'Checks whether key Fake Visual workspace files, offline MediaPipe/VRM assets, Python sidecar venv, and build/release artifacts exist (read-only).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'validate_vrm_file',
    description:
      'Validates a .vrm binary file (extension, <=100 MB size, GLB v2 header magic, and VRM 0.x/1.0 JSON metadata/bones/expressions summary).',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Path to the .vrm file (workspace-relative or absolute).',
        },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_project_structure',
    description:
      'Lists top-level files in Fake Visual and summarizes file counts in key subdirectories (src, electron, engine, public, scripts, .agents).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

function checkWorkspaceReadiness() {
  const targets = [
    'package.json',
    'node_modules',
    'public/mediapipe/face_landmarker.task',
    'public/mediapipe/wasm',
    'public/models/default.vrm',
    'electron/main.ts',
    'engine/main.py',
    'engine/.venv',
    'dist',
    'dist-electron',
    'dist-engine',
    'release',
  ];

  const checks = {};
  for (const rel of targets) {
    const abs = path.join(WORKSPACE_ROOT, rel);
    const exists = fs.existsSync(abs);
    let kind = null;
    let sizeBytes = null;
    if (exists) {
      const stat = fs.statSync(abs);
      kind = stat.isDirectory() ? 'directory' : 'file';
      sizeBytes = stat.isFile() ? stat.size : null;
    }
    checks[rel] = { exists, kind, sizeBytes };
  }

  return {
    workspaceRoot: WORKSPACE_ROOT,
    checks,
  };
}

function validateVrmFile(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    return { valid: false, error: 'Missing required "path" argument.' };
  }

  const resolved = path.isAbsolute(rawPath)
    ? path.resolve(rawPath)
    : path.resolve(WORKSPACE_ROOT, rawPath);

  if (!resolved.toLowerCase().endsWith('.vrm')) {
    return { valid: false, path: resolved, error: 'File must have a .vrm extension.' };
  }
  if (!fs.existsSync(resolved)) {
    return { valid: false, path: resolved, error: 'File does not exist.' };
  }

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    return { valid: false, path: resolved, error: 'Target path is not a file.' };
  }
  if (stat.size <= 12 || stat.size > MAX_VRM_BYTES) {
    return {
      valid: false,
      path: resolved,
      sizeBytes: stat.size,
      error: `File size must be > 12 bytes and <= ${MAX_VRM_BYTES} bytes.`,
    };
  }

  const fd = fs.openSync(resolved, 'r');
  try {
    const header = Buffer.alloc(20);
    const bytesRead = fs.readSync(fd, header, 0, 20, 0);
    if (bytesRead < 20) {
      return { valid: false, path: resolved, error: 'Truncated GLB header.' };
    }

    const magic = header.readUInt32LE(0);
    const version = header.readUInt32LE(4);
    const totalLength = header.readUInt32LE(8);
    const chunk0Length = header.readUInt32LE(12);
    const chunk0Type = header.readUInt32LE(16);

    if (magic !== GLB_MAGIC) {
      return {
        valid: false,
        path: resolved,
        error: `Invalid GLB magic 0x${magic.toString(16)} (expected 0x${GLB_MAGIC.toString(16)}).`,
      };
    }
    if (version !== 2) {
      return {
        valid: false,
        path: resolved,
        error: `Unsupported GLB version ${version} (expected 2).`,
      };
    }
    if (chunk0Type !== JSON_CHUNK_TYPE || chunk0Length <= 0 || chunk0Length > 16 * 1024 * 1024) {
      return {
        valid: false,
        path: resolved,
        error: 'First GLB chunk is not a valid JSON chunk.',
      };
    }

    const jsonBuf = Buffer.alloc(chunk0Length);
    fs.readSync(fd, jsonBuf, 0, chunk0Length, 20);
    const gltf = JSON.parse(jsonBuf.toString('utf8').replace(/\0+$/g, ''));

    const vrm1 = gltf?.extensions?.VRMC_vrm;
    const vrm0 = gltf?.extensions?.VRM;

    if (vrm1) {
      const bones = Object.keys(vrm1?.humanoid?.humanBones ?? {});
      const presetExprs = Object.keys(vrm1?.expressions?.preset ?? {});
      const customExprs = Object.keys(vrm1?.expressions?.custom ?? {});
      return {
        valid: true,
        path: resolved,
        sizeBytes: stat.size,
        glbTotalLength: totalLength,
        vrmVersion: vrm1.specVersion || '1.0',
        modelName: vrm1?.meta?.name ?? null,
        humanoidBoneCount: bones.length,
        expressionCount: presetExprs.length + customExprs.length,
      };
    }

    if (vrm0) {
      const bones = Array.isArray(vrm0?.humanoid?.humanBones)
        ? vrm0.humanoid.humanBones.length
        : 0;
      const groups = Array.isArray(vrm0?.blendShapeMaster?.blendShapeGroups)
        ? vrm0.blendShapeMaster.blendShapeGroups.length
        : 0;
      return {
        valid: true,
        path: resolved,
        sizeBytes: stat.size,
        glbTotalLength: totalLength,
        vrmVersion: vrm0.exporterVersion ? `0.x (${vrm0.exporterVersion})` : '0.x',
        modelName: vrm0?.meta?.title ?? null,
        humanoidBoneCount: bones,
        expressionCount: groups,
      };
    }

    return {
      valid: false,
      path: resolved,
      sizeBytes: stat.size,
      vrmVersion: 'gltf-only',
      error: 'Valid GLB v2 file, but missing VRMC_vrm (1.0) or VRM (0.x) extension.',
    };
  } finally {
    fs.closeSync(fd);
  }
}

function countFilesRecursive(dirPath, depth = 0) {
  if (!fs.existsSync(dirPath) || depth > 4) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.venv' || entry.name === '.git') {
      continue;
    }
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      count += countFilesRecursive(full, depth + 1);
    } else if (entry.isFile()) {
      count += 1;
    }
  }
  return count;
}

function listProjectStructure() {
  const entries = fs.existsSync(WORKSPACE_ROOT)
    ? fs.readdirSync(WORKSPACE_ROOT, { withFileTypes: true })
    : [];

  const topLevelFiles = entries
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort();

  const keyDirs = ['src', 'electron', 'engine', 'public', 'scripts', '.agents'];
  const directories = {};
  for (const dir of keyDirs) {
    const abs = path.join(WORKSPACE_ROOT, dir);
    directories[dir] = {
      exists: fs.existsSync(abs) && fs.statSync(abs).isDirectory(),
      fileCount: countFilesRecursive(abs),
    };
  }

  return {
    workspaceRoot: WORKSPACE_ROOT,
    topLevelFiles,
    directories,
  };
}

function sendResponse(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}

function sendError(id, code, message) {
  process.stdout.write(
    JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n',
  );
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    sendError(null, -32700, 'Parse error');
    return;
  }

  const { id, method, params } = msg;

  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      sendResponse(id, {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: {
          name: 'fake-visual-diagnostics',
          version: '1.0.0',
        },
      });
    } else if (method === 'ping') {
      sendResponse(id, {});
    } else if (method === 'tools/list') {
      sendResponse(id, { tools: TOOLS });
    } else if (method === 'tools/call') {
      const toolName = params?.name;
      const args = params?.arguments ?? {};
      let data;
      if (toolName === 'check_workspace_readiness') {
        data = checkWorkspaceReadiness();
      } else if (toolName === 'validate_vrm_file') {
        data = validateVrmFile(args.path);
      } else if (toolName === 'list_project_structure') {
        data = listProjectStructure();
      } else {
        sendError(id, -32601, `Unknown tool: ${toolName}`);
        return;
      }
      sendResponse(id, {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
      });
    } else {
      sendError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    sendError(id, -32603, err instanceof Error ? err.message : String(err));
  }
});
