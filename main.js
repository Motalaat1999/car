/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const { spawn, exec } = require('child_process');
const http = require('http');
const fs = require('fs');

let splashWindow = null;
let mainWindow = null;
let nextProcess = null;
const PORT = 3030;

// Detect mode
const isDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';

// Helper to kill any process running on port 3030 on Windows or Unix
const killPort = (port) => {
  return new Promise((resolve) => {
    console.log(`[Electron] Checking port :${port}...`);
    
    if (process.platform === 'win32') {
      exec(`netstat -ano | findstr :${port}`, (err, stdout) => {
        if (!stdout) {
          console.log(`[Electron] Port :${port} is free.`);
          return resolve();
        }
        
        const pids = new Set();
        stdout.split('\n').forEach(line => {
          // Extract PID from the end of the netstat output line
          const match = line.trim().match(/\s+(\d+)\s*$/);
          if (match && match[1] !== '0') {
            pids.add(match[1]);
          }
        });
        
        if (pids.size === 0) {
          return resolve();
        }
        
        console.log(`[Electron] Found processes [${Array.from(pids).join(', ')}] using port :${port}. Terminating...`);
        const promises = Array.from(pids).map(pid => {
          return new Promise((r) => {
            exec(`taskkill /F /PID ${pid} /T`, () => {
              console.log(`[Electron] Process ${pid} killed.`);
              r();
            });
          });
        });
        
        Promise.all(promises).then(() => {
          setTimeout(resolve, 1000); // Give the OS 1 second to release the port
        });
      });
    } else {
      // Unix systems (macOS, Linux)
      exec(`lsof -t -i:${port}`, (err, stdout) => {
        if (!stdout) return resolve();
        const pids = stdout.trim().split('\n').join(' ');
        console.log(`[Electron] Found processes [${pids}] using port :${port}. Terminating...`);
        exec(`kill -9 ${pids}`, () => {
          setTimeout(resolve, 1000);
        });
      });
    }
  });
};

// Auto Setup for Prisma Client & SQLite DB
const setupDatabase = () => {
  return new Promise((resolve) => {
    console.log('[Electron] Setting up and checking SQLite database...');
    const envPath = path.join(__dirname, '.env');
    const envExamplePath = path.join(__dirname, '.env.example');
    if (!fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
      fs.copyFileSync(envExamplePath, envPath);
    }
    const dbPath = path.join(__dirname, 'prisma', 'dev.db');
    const isFreshDb = !fs.existsSync(dbPath);
    const dbCmd = isFreshDb
      ? 'npx prisma generate && npx prisma db push && npx prisma db seed'
      : 'npx prisma generate && npx prisma db push';

    exec(dbCmd, {
      shell: true,
      cwd: __dirname
    }, (err) => {
      if (err) {
        console.error('[Electron] Error during DB migration / Prisma generation:', err);
      } else {
        console.log('[Electron] SQLite database synced & Prisma Client generated.');
      }
      resolve();
    });
  });
};

// Start Next.js as a Background process
const startNextServer = (port) => {
  return new Promise((resolve) => {
    let isProd = !isDev;
    
    // Fallback to dev if production build (.next folder) does not exist
    if (isProd && !fs.existsSync(path.join(__dirname, '.next'))) {
      console.log('[Electron] Production build folder (.next) not found. Falling back to DEVELOPMENT mode to ensure startup.');
      isProd = false;
    }
    
    const commandArgs = isProd ? ['next', 'start', '-p', port.toString()] : ['next', 'dev', '-p', port.toString()];
    console.log(`[Electron] Spawning Next.js server in ${isProd ? 'PRODUCTION' : 'DEVELOPMENT'} mode on port ${port}...`);
    
    // Spawn next on the selected port
    nextProcess = spawn('npx', commandArgs, {
      shell: true,
      cwd: __dirname,
      env: { ...process.env, PORT: port.toString(), NODE_ENV: isProd ? 'production' : 'development' }
    });

    nextProcess.stdout.on('data', (data) => {
      console.log(`[Next.js Server]: ${data.toString().trim()}`);
    });

    nextProcess.stderr.on('data', (data) => {
      console.error(`[Next.js Server Error]: ${data.toString().trim()}`);
    });

    nextProcess.on('close', (code) => {
      console.log(`[Electron] Next.js process exited with code ${code}`);
    });

    // Poll the server until it responds with 200 or similar
    console.log('[Electron] Waiting for Next.js server to be ready...');
    const pollInterval = setInterval(() => {
      http.get(`http://localhost:${port}`, (res) => {
        if (res.statusCode >= 200 && res.statusCode < 400) {
          console.log('[Electron] Next.js server is ready and responding!');
          clearInterval(pollInterval);
          resolve();
        }
      }).on('error', () => {
        // Next.js is not loaded yet, retry
      });
    }, 1000);
  });
};

const createWindows = async () => {
  // 1. Create and show splash screen immediately
  console.log('[Electron] Displaying splash screen...');
  splashWindow = new BrowserWindow({
    width: 550,
    height: 450,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
  splashWindow.center();

  try {
    // 2. Perform system cleanups, migrations and server launch in sequence
    await killPort(PORT);
    await setupDatabase();
    await startNextServer(PORT);

    // 3. Create Main Window
    console.log('[Electron] Opening main ERP window...');
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 800,
      show: false, // Hide until ready to prevent flash of unstyled page
      title: "نظام إدارة معارض السيارات - ERP",
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });

    mainWindow.loadURL(`http://localhost:${PORT}`);
    mainWindow.maximize();
    mainWindow.setMenuBarVisibility(false); // Clean desktop interface

    mainWindow.once('ready-to-show', () => {
      // Smoothly hide splash and show main app
      if (splashWindow) {
        splashWindow.close();
        splashWindow = null;
      }
      mainWindow.show();
    });

    // In case the main window is closed
    mainWindow.on('closed', () => {
      mainWindow = null;
    });

  } catch (error) {
    console.error('[Electron] Startup failed:', error);
    app.quit();
  }
};

app.on('ready', createWindows);

app.on('window-all-closed', () => {
  // On Windows/Linux we quit, on macOS we let it run in the dock
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Forcible cleanup before exiting to ensure no dangling background Node processes
app.on('will-quit', async () => {
  console.log('[Electron] Application exiting. Cleaning up background server process...');
  if (nextProcess) {
    try {
      nextProcess.kill('SIGINT');
    } catch (e) {
      console.error(e);
    }
  }
  // Ensure the port is forcibly cleared from any residual Node workers
  await killPort(PORT);
});
