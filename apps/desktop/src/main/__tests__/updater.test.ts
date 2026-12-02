import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// ============================================================================
// T023 — Contract test for Updater (updater.ts)
//
// Spec: specs/004-multi-platform-expansion/tasks.md §T023
// Research: specs/004-multi-platform-expansion/research.md §6
// Data: specs/004-multi-platform-expansion/data-model.md
//
// This test defines the contract that `apps/desktop/src/main/updater.ts`
// must satisfy. It is written FIRST (TDD red phase). It MUST fail until T023
// implements the Updater class.
//
// The contract has seven assertions:
//   1. checkOnStartup() calls autoUpdater.checkForUpdates() once.
//   2. autoUpdater 'update-available' triggers onAvailable subscribers.
//   3. autoUpdater 'update-downloaded' does NOT write the pending-update
//      flag (audit R9: the trial must run in the newly-applied version,
//      detected via the last-version.json marker in checkOnStartup).
//   4. skipThisVersion(v) calls autoUpdater.skipUpdateCallback.
//   5. installAndRestart() calls autoUpdater.quitAndInstall()
//      (quitAndInstall itself handles app.quit() internally —
//      we do NOT call app.quit() separately).
//   6. A stale pending-update.json at startup triggers the rollback path.
//   7. checkOnStartup() pins autoDownload/autoInstallOnAppQuit to false
//      (T-005: unsigned releases must never download/install silently;
//      the renderer links to manual GitHub Releases instead).
//
// The Updater class accepts an injected `autoUpdater` for tests so
// the contract is verifiable without a real release feed.
// ============================================================================

// --- autoUpdater mock state --------------------------------------------------
// We model the electron-updater autoUpdater surface we use. Tests drive
// behavior by calling `__emitter.emit('update-available', { ... })` and
// asserting on the spy functions below.

type UpdaterEvents = {
  'update-available': [{ version: string; releaseDate?: string }];
  'update-downloaded': [{ version: string; releaseDate?: string }];
  error: [Error];
  'download-progress': [{ percent: number }];
};

interface MockAutoUpdater {
  checkForUpdates: ReturnType<typeof vi.fn>;
  downloadUpdate: ReturnType<typeof vi.fn>;
  quitAndInstall: ReturnType<typeof vi.fn>;
  skipUpdateCallback: ReturnType<typeof vi.fn>;
  install: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  // Internal: emitter so tests can simulate events
  __emitter: {
    emit<K extends keyof UpdaterEvents>(event: K, ...args: UpdaterEvents[K]): void;
  };
}

let autoUpdaterMock: MockAutoUpdater;

vi.mock('electron-updater', () => {
  // Build the mock inside the factory so vi.resetModules() between tests
  // doesn't lose state. The factory runs once per module load.
  const handlers: { [K in keyof UpdaterEvents]?: Array<(...args: any[]) => void> } = {};

  const on = vi.fn((event: keyof UpdaterEvents, cb: (...args: any[]) => void) => {
    handlers[event] = handlers[event] || [];
    handlers[event]!.push(cb);
    return () => {
      handlers[event] = (handlers[event] || []).filter((h) => h !== cb);
    };
  });

  const reset = () => {
    for (const key of Object.keys(handlers) as Array<keyof UpdaterEvents>) {
      delete handlers[key];
    }
  };

  // electron-updater is a CommonJS module; under Node ESM the production
  // code accesses `autoUpdater` via the default export
  // (`import pkg from 'electron-updater'; const { autoUpdater } = pkg;`).
  // The named import (`import { autoUpdater } from 'electron-updater'`) is
  // also used by this test file. Provide both so the mock matches the
  // shape that vitest's loader expects, otherwise the test suite fails to
  // collect with "No default export is defined on the mock".
  const autoUpdaterMock = {
    checkForUpdates: vi.fn(async () => null),
    downloadUpdate: vi.fn(async () => ['/path/to/update.exe']),
    quitAndInstall: vi.fn(),
    skipUpdateCallback: vi.fn(),
    install: vi.fn(),
    on,
    autoDownload: false,
    autoInstallOnAppQuit: false,
    __emitter: {
      emit<K extends keyof UpdaterEvents>(event: K, ...args: UpdaterEvents[K]) {
        for (const h of handlers[event] || []) {
          h(...args);
        }
      },
    },
    __reset: reset,
  };
  const moduleExports = { autoUpdater: autoUpdaterMock };
  return {
    ...moduleExports,
    default: moduleExports,
  };
});

// electron mock: app is referenced by Updater for app.quit() and app.getPath().
// We use a minimal mock — T017 already has the full shape; here we just need
// app.quit, app.getPath, and app.whenReady.
//
// `isPackaged` is read lazily by the production code at call time (see
// `isAutoUpdateEnabled` in updater.ts), so individual tests can mutate it
// via `mockedApp.isPackaged = false` and restore it in `finally`. Default
// is `true` because the rest of the suite models the packaged production
// runtime (electron-builder produces a packaged app; the check should
// actually run).
vi.mock('electron', () => ({
  app: {
    quit: vi.fn(),
    whenReady: vi.fn(async () => undefined),
    getPath: vi.fn((name: string) => {
      if (name === 'userData') return process.env.TMP_USER_DATA || '';
      return '';
    }),
    on: vi.fn(),
    // R9: checkOnStartup compares the recorded marker version against the
    // running binary. Tests mutate this like isPackaged when needed.
    getVersion: vi.fn(() => '0.5.9-test'),
    // `apps/desktop/src/main/updater.ts:68` calls `app.setName('masarx')`
    // at module load. The T023 contract test exercises the Updater class,
    // not the Electron main process, so the side effect is stubbed here.
    setName: vi.fn(),
    isPackaged: true,
  },
  // Spec 028 — updater.ts imports logging.ts, which imports crashReporter.
  // Diagnostics boot never runs in this suite; only the named-import
  // surface must exist for the module graph to resolve.
  crashReporter: {
    start: vi.fn(),
  },
}));

// Spec 028 — logging.ts imports electron-log/main. Self-contained stub
// (factory must not reference outer bindings: this file's import of
// updater.js is static, so factories run during import resolution).
vi.mock('electron-log/main', () => {
  const logStub: any = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    scope: vi.fn(() => logStub),
    transports: {
      file: { level: 'silly' as const, maxSize: 0, resolvePathFn: vi.fn() },
      console: { level: 'silly' as const },
    },
    errorHandler: { startCatching: vi.fn() },
  };
  return { default: logStub };
});

// Import AFTER mocks. Vitest hoists vi.mock() so this is safe.
import { Updater } from '../updater.js';
import { autoUpdater as importedAutoUpdater } from 'electron-updater';
import { app as mockedApp } from 'electron';

// --- per-test temp dir --------------------------------------------------------

let tmpDir: string;

beforeEach(async () => {
  tmpDir = mkdtempSync(path.join(os.tmpdir(), 'masarx-updater-test-'));
  process.env.TMP_USER_DATA = tmpDir;
  // Get a fresh reference to the mock. The import is shared across tests
  // (vi.resetModules is NOT used), so we reset call history here.
  autoUpdaterMock = importedAutoUpdater as unknown as MockAutoUpdater;
  // Clear all subscribed handlers so handlers from previous tests don't
  // leak into this one (this caused the "writes flag in wrong dir" bug).
  (autoUpdaterMock as unknown as { __reset: () => void }).__reset();
  autoUpdaterMock.checkForUpdates.mockClear();
  autoUpdaterMock.downloadUpdate.mockClear();
  autoUpdaterMock.quitAndInstall.mockClear();
  autoUpdaterMock.skipUpdateCallback.mockClear();
  autoUpdaterMock.install.mockClear();
  autoUpdaterMock.on.mockClear();
});

afterEach(() => {
  if (existsSync(tmpDir)) {
    rmSync(tmpDir, { recursive: true, force: true });
  }
  delete process.env.TMP_USER_DATA;
});

// --- tests --------------------------------------------------------------------

describe('T023 — Updater contract', () => {
  it('checkOnStartup calls autoUpdater.checkForUpdates', async () => {
    const updater = new Updater({ userDataPath: tmpDir });
    await updater.checkOnStartup();
    expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it('checkOnStartup pins autoDownload/autoInstallOnAppQuit to false (T-005 unsigned releases)', async () => {
    // Seed electron-updater's documented defaults first to prove
    // checkOnStartup() actively pins the flags — unsigned builds must
    // never download or install-on-quit silently.
    autoUpdaterMock.autoDownload = true;
    autoUpdaterMock.autoInstallOnAppQuit = true;

    const updater = new Updater({ userDataPath: tmpDir });
    await updater.checkOnStartup();

    expect(autoUpdaterMock.autoDownload).toBe(false);
    expect(autoUpdaterMock.autoInstallOnAppQuit).toBe(false);
  });

  it('emits onAvailable when autoUpdater fires update-available', async () => {
    const updater = new Updater({ userDataPath: tmpDir });
    const seen: Array<{ version: string }> = [];
    updater.onAvailable((info) => seen.push(info));

    autoUpdaterMock.__emitter.emit('update-available', { version: '0.6.0' });

    expect(seen).toEqual([{ version: '0.6.0' }]);
  });

  it('does NOT write the pending-update flag on update-downloaded (trial runs in the new version)', async () => {
    const updater = new Updater({ userDataPath: tmpDir });
    // Wire the event handlers via checkOnStartup (which calls on()).
    await updater.checkOnStartup();

    autoUpdaterMock.__emitter.emit('update-downloaded', { version: '0.6.0' });

    // Give any (incorrect) async write a chance to land before asserting.
    await new Promise((r) => setTimeout(r, 50));
    expect(existsSync(path.join(tmpDir, 'pending-update.json'))).toBe(false);
  });

  it('writes the trial flag on the first boot of a different version', async () => {
    // Pre-seed the marker as if version 0.6.0 was running before; the mock
    // reports the current binary as 0.5.9-test → an update was applied.
    writeFileSync(
      path.join(tmpDir, 'last-version.json'),
      JSON.stringify({ version: '0.6.0' }),
      'utf8',
    );

    const updater = new Updater({ userDataPath: tmpDir });
    await updater.checkOnStartup();

    const flagPath = path.join(tmpDir, 'pending-update.json');
    await vi.waitFor(
      () => {
        expect(existsSync(flagPath)).toBe(true);
      },
      { timeout: 1000 },
    );

    const flag = JSON.parse(readFileSync(flagPath, 'utf8'));
    expect(flag.version).toBe('0.5.9-test');
    expect(typeof flag.appliedAt).toBe('number');

    // The marker must now describe the running version so the next boot
    // does not re-trigger a trial.
    const marker = JSON.parse(
      readFileSync(path.join(tmpDir, 'last-version.json'), 'utf8'),
    );
    expect(marker.version).toBe('0.5.9-test');
  });

  it('does not write a trial flag when the version is unchanged across boots', async () => {
    const updater = new Updater({ userDataPath: tmpDir });
    await updater.checkOnStartup(); // records the current version
    await updater.checkOnStartup(); // same version → no trial

    expect(existsSync(path.join(tmpDir, 'pending-update.json'))).toBe(false);
  });

  it('skipThisVersion calls autoUpdater.skipUpdateCallback', () => {
    const updater = new Updater({ userDataPath: tmpDir });
    updater.skipThisVersion('0.6.0');
    expect(autoUpdaterMock.skipUpdateCallback).toHaveBeenCalledWith(
      expect.objectContaining({ releaseName: '0.6.0' }),
    );
  });

  it('installAndRestart calls autoUpdater.quitAndInstall (which itself calls app.quit)', () => {
    const updater = new Updater({ userDataPath: tmpDir });
    updater.installAndRestart();
    // We do NOT call app.quit() ourselves — quitAndInstall handles that
    // (per electron-updater's documented behavior). Asserting ONLY on
    // quitAndInstall is correct.
    expect(autoUpdaterMock.quitAndInstall).toHaveBeenCalled();
  });

  it('a stale pending-update flag at startup triggers the rollback path', async () => {
    // Pre-seed a stale flag (as if a previous update was applied but the
    // new version didn't run the 30s trial successfully).
    const flagPath = path.join(tmpDir, 'pending-update.json');
    writeFileSync(
      flagPath,
      JSON.stringify({ version: '0.6.0', appliedAt: Date.now() - 60_000 }),
      'utf8',
    );

    const updater = new Updater({ userDataPath: tmpDir });
    await updater.checkOnStartup();

    // The rollback path calls autoUpdater.install(force=true, silent=true)
    // and then clears the flag so we don't loop.
    expect(autoUpdaterMock.install).toHaveBeenCalledWith(true, true);
    expect(existsSync(flagPath)).toBe(false);
  });

  // ========================================================================
  // Spec 058 (desktop-pro checklist T4) — manual checkFor() statuses.
  // electron-updater's checkForUpdates() resolves `UpdateCheckResult | null`
  // where null means "updater inactive" (verified against the installed
  // 6.8.11 typings) — NOT "no update". The Updater maps it to truthful
  // statuses instead of the old always-null fire-and-forget.
  // ========================================================================

  it('checkFor maps an available update from checkForUpdates', async () => {
    autoUpdaterMock.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: true,
      updateInfo: { version: '0.7.0', releaseDate: '2026-11-23' },
    });
    const updater = new Updater({ userDataPath: tmpDir });
    await expect(updater.checkFor()).resolves.toEqual({
      status: 'available',
      version: '0.7.0',
    });
  });

  it('checkFor maps an up-to-date result (isUpdateAvailable false)', async () => {
    autoUpdaterMock.checkForUpdates.mockResolvedValueOnce({
      isUpdateAvailable: false,
      updateInfo: { version: '0.6.1' },
    });
    const updater = new Updater({ userDataPath: tmpDir });
    await expect(updater.checkFor()).resolves.toEqual({ status: 'up-to-date' });
  });

  it('checkFor reports disabled when the updater resolves null (inactive)', async () => {
    autoUpdaterMock.checkForUpdates.mockResolvedValueOnce(null);
    const updater = new Updater({ userDataPath: tmpDir });
    await expect(updater.checkFor()).resolves.toEqual({ status: 'disabled' });
  });

  it('checkFor maps a rejected checkForUpdates to the error status', async () => {
    autoUpdaterMock.checkForUpdates.mockRejectedValueOnce(new Error('feed down'));
    const updater = new Updater({ userDataPath: tmpDir });
    await expect(updater.checkFor()).resolves.toEqual({ status: 'error' });
  });

  it('checkFor is rate-limited within the injected window', async () => {
    // First call goes through (lastCheckAt starts at 0), second call within
    // the window is rate-limited WITHOUT hitting checkForUpdates again.
    autoUpdaterMock.checkForUpdates.mockResolvedValue({
      isUpdateAvailable: false,
      updateInfo: { version: '0.6.1' },
    });
    const updater = new Updater({ userDataPath: tmpDir, checkForRateLimitMs: 60_000 });

    await expect(updater.checkFor()).resolves.toEqual({ status: 'up-to-date' });
    await expect(updater.checkFor()).resolves.toEqual({ status: 'rate-limited' });
    expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it('failed checkFor does not consume the rate-limit window', async () => {
    autoUpdaterMock.checkForUpdates
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({
        isUpdateAvailable: false,
        updateInfo: { version: '0.6.1' },
      });
    const updater = new Updater({ userDataPath: tmpDir, checkForRateLimitMs: 60_000 });

    await expect(updater.checkFor()).resolves.toEqual({ status: 'error' });
    await expect(updater.checkFor()).resolves.toEqual({ status: 'up-to-date' });
    await expect(updater.checkFor()).resolves.toEqual({ status: 'rate-limited' });
    expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it('failed startup check does not rate-limit a subsequent manual checkFor', async () => {
    autoUpdaterMock.checkForUpdates
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({
        isUpdateAvailable: false,
        updateInfo: { version: '0.6.1' },
      });
    const updater = new Updater({ userDataPath: tmpDir, checkForRateLimitMs: 60_000 });

    await updater.checkOnStartup();
    await expect(updater.checkFor()).resolves.toEqual({ status: 'up-to-date' });
    expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it('bypasses auto-updater checks when running in portable mode', async () => {
    process.env.PORTABLE_EXECUTABLE_DIR = 'C:\\test\\portable';
    try {
      const updater = new Updater({ userDataPath: tmpDir });
      const startupRes = await updater.checkOnStartup();
      const manualRes = await updater.checkFor();

      expect(startupRes).toBeNull();
      expect(manualRes).toEqual({ status: 'disabled' });
      expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled();
    } finally {
      delete process.env.PORTABLE_EXECUTABLE_DIR;
    }
  });

  it('bypasses auto-updater checks when running in dev mode (app.isPackaged === false)', async () => {
    // Dev = `electron .` (unpackaged). In that mode there's no GitHub
    // release feed to check against, and the smoke menu item would
    // produce noisy warnings. Mutate the lazy property and restore.
    (mockedApp as unknown as { isPackaged: boolean }).isPackaged = false;
    try {
      const updater = new Updater({ userDataPath: tmpDir });
      const startupRes = await updater.checkOnStartup();
      const manualRes = await updater.checkFor();

      expect(startupRes).toBeNull();
      expect(manualRes).toEqual({ status: 'disabled' });
      expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled();
    } finally {
      (mockedApp as unknown as { isPackaged: boolean }).isPackaged = true;
    }
  });
});
