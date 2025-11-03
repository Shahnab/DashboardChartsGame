// FIX: Removed invalid "--- START OF FILE index.tsx ---" marker from the beginning of the file.
import { GoogleGenAI } from "@google/genai";

// --- GLOBAL STATE & CONFIG ---
const root = document.getElementById('root')!;

// Debounce helper
function debounce<F extends (...args: any[]) => any>(func: F, waitFor: number) {
    let timeout: ReturnType<typeof setTimeout> | null = null;
    return (...args: Parameters<F>): void => {
        if (timeout) {
            clearTimeout(timeout);
        }
        timeout = setTimeout(() => func(...args), waitFor);
    };
}

// CSS Variable helper
function getCssVar(varName: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
}

// Stat Card Dynamics
const STAT_UPDATE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const STAT_RELOAD_INTERVALS = 12; // 12 * 5 mins = 1 hour

const INITIAL_STATS = {
  velocity: 46,
  buildSuccess: 93.8,
  leadTime: 6.9,
  aiImpact: 41,
};

let currentStats = { ...INITIAL_STATS };
let statUpdateInterval: number | null = null;
let statUpdateCounter = 0;


// Game Constants
const GAME_SETTINGS = {
  Easy: { GRAVITY: 0.4, JUMP_STRENGTH: -16.8, OBSTACLE_SPAWN_RATE: 0.003, GLITCH_SPAWN_RATE: 0.002, JUMP_HOLD_GRAVITY_MULTIPLIER: 0.5 },
  Medium: { GRAVITY: 0.5, JUMP_STRENGTH: -18, OBSTACLE_SPAWN_RATE: 0.005, GLITCH_SPAWN_RATE: 0.003, JUMP_HOLD_GRAVITY_MULTIPLIER: 0.5 },
  Hard: { GRAVITY: 0.7, JUMP_STRENGTH: -19.2, OBSTACLE_SPAWN_RATE: 0.008, GLITCH_SPAWN_RATE: 0.004, JUMP_HOLD_GRAVITY_MULTIPLIER: 0.5 },
};
const PLAYER_HORIZ_POSITION = 150; // Where the player is on the screen
const COYOTE_TIME_FRAMES = 8;
const JUMP_BUFFER_FRAMES = 8;
const JUMP_VELOCITY_CUTOFF = 0.5; // Multiplier to reduce vy when jump is released
const PLAYER_ACCELERATION = 0.4;
const PLAYER_MAX_SPEED = 5;
const PLAYER_MAX_DASH_SPEED = 10;
const GROUND_FRICTION = 0.88;
const AIR_FRICTION = 0.96;
const WALL_SLIDE_SPEED = 1.2;
const WALL_JUMP_HORIZONTAL_FORCE = 6;
const MAX_FLAPS = 3; // Allows for multiple mid-air jumps (flaps)
const FLAP_STRENGTH = -12;
const DASH_TAP_WINDOW = 300; // ms between taps to trigger a dash
const DASH_DURATION_FRAMES = 20; // how long the dash boost lasts
const WORK_UPDATE_INTERVAL = 300; // in frames (5s @ 60fps)

// Dynamic Work Updates
const WORK_UPDATES: { [key: string]: string[] } = {
  velocity: [
    "Analyzing PR merge conflicts...",
    "Optimizing CI/CD pipeline for faster builds.",
    "Team lead reviewing latest feature branch.",
    "Refactoring legacy code for performance gains.",
    "Updating dependencies for Q3 sprint.",
  ],
  build: [
    "Running regression tests on staging...",
    "A critical build failure has been reported.",
    "Investigating flaky end-to-end tests.",
    "Successfully deployed hotfix to production.",
    "Monitoring server logs post-deployment.",
  ],
  impact: [
    "AI code generation model is being fine-tuned.",
    "Compiling report on AI-assisted developer productivity.",
    "Testing new AI-powered linter suggestions.",
    "Evaluating impact of AI on reducing technical debt.",
    "AI successfully identified a potential memory leak.",
  ],
  deployments: [
    "Staging deployment successful. Proceeding to canary.",
    "Production deployment halted due to high error rate.",
    "Rolling back deployment `v2.1.4`...",
    "Automated smoke tests passed on new deployment.",
    "Monitoring performance metrics after deployment.",
  ],
  ownership: [
    "Refactoring monolith service into microservices.",
    "Knowledge transfer session for the new AI module.",
    "Code review comments are piling up for the Front-End team.",
    "Backend team is investigating a database bottleneck.",
    "Onboarding new DevOps engineer to the team.",
  ],
  issues: [
    "A P0 customer issue has been escalated.",
    "Investigating cause of intermittent API timeouts.",
    "Prioritizing backlog for the next sprint.",
    "Fix for critical security vulnerability is ready for review.",
    "Closing out stale issues from Q2.",
  ],
  default: [
    "Syncing with cloud services...",
    "Compiling data modules...",
    "Checking system integrity...",
  ],
};


// Game State
let gameState = 'IDLE'; // IDLE, RUNNING, PAUSED, GAME_OVER
let score = 0; // Collectible score
let time = 0;
let gameLoopId: number | null = null;
let timerInterval: number | null = null;
let currentChartType: string | null = null;
let difficulty: 'Easy' | 'Medium' | 'Hard' = 'Medium';
let keys = { space: false, arrowLeft: false, arrowRight: false, arrowDown: false };
let previousKeys = { ...keys };
let lastKeyPressTime = { arrowLeft: 0, arrowRight: 0 };
let currentWorkUpdate = '';

// Delta time for frame-rate independent physics
let lastFrameTime = 0;
const TARGET_FPS = 60;
const FIXED_DELTA_TIME = 1000 / TARGET_FPS; // 16.67ms for 60 FPS
const MAX_DELTA_TIME = FIXED_DELTA_TIME * 2; // Cap delta to prevent huge jumps
let deltaTimeSmoothing: number[] = []; // For smoothing frame rate variations
const SMOOTHING_SAMPLES = 5;
let accumulator = 0; // For fixed timestep physics
let workUpdateTimer = 0;
let screenShake = { intensity: 0, duration: 0 };


// Player
let player = {
  x: PLAYER_HORIZ_POSITION,
  y: 0,
  vx: 0,
  vy: 0,
  width: 40,
  height: 40,
  onGround: true,
  isWallSliding: false,
  wallSlideDirection: 0,
  flapsLeft: MAX_FLAPS,
  angle: 0,
  coyoteTimeCounter: 0,
  jumpBufferCounter: 0,
  scaleX: 1,
  scaleY: 1,
  zoom: 1,
  facing: 1, // 1 for right, -1 for left
  isDashing: false,
  dashTimer: 0,
  tail: {
    segments: [] as { x: number; y: number; oldX: number; oldY: number }[],
    segmentLength: 4,
    numSegments: 8,
  },
};

// Game World
let chartData: any = []; // Can be number[] or object[]
let groundData: number[] = []; // A simplified array of numbers for ground height
let obstacles: { x: number; y: number; width: number; height: number }[] = [];
let collectibles: { x: number; y: number; radius: number }[] = [];
let glitches: { x: number; y: number; width: number; height: number }[] = [];
let particles: any[] = [];
let backgroundStars: any[] = [];
let worldOffset = 0;

// Customization
const AVATARS: { [key: string]: string } = {
  cat: '🐱',
  dino: '🦖',
  rocket: '🚀',
  unicorn: '🦄',
};
let selectedAvatar = 'cat';
let selectedStage = 'Days';
let customAvatarSrc: string | null = null;
let customAvatarImage: HTMLImageElement | null = null;


// --- DATA GENERATION ---
function generateChartData(chartType: string, stage: string) {
  let points = 100;
  switch (stage) {
    case 'Seconds': points = 500; break;
    case 'Minutes': points = 400; break;
    case 'Hours': points = 300; break;
    case 'Days': points = 100; break;
    case 'Week': points = 70; break;
    case 'Month': points = 30; break;
    case 'Year': points = 12; break;
  }

  const data = [];
  let lastY = 150;

  if (chartType === 'build') { // Generate success/failure data, not platforms
    lastY = 200; // Start with high success
    for (let i = 0; i < points * 10; i++) {
        // Ensure bars are visible and group failures
        if (i > 0 && i % 10 === 0) {
             if (Math.random() < 0.15) { // 15% chance of a failure/dip
                lastY = 30 + Math.random() * 50; // Low value for failure
            } else {
                const change = (Math.random() - 0.5) * 20;
                lastY = Math.max(100, Math.min(250, lastY + change)); // Fluctuate high success
            }
        }
        data.push(lastY);
    }
    return data;
  }
  
    if (chartType === 'deployments') {
        const comboData = [];
        let lastDeploy = 180;
        for (let i = 0; i < points; i++) {
            const deployChange = (Math.random() - 0.5) * 40;
            lastDeploy = Math.max(50, Math.min(250, lastDeploy + deployChange));
            const rollbacks = Math.max(0, Math.round((Math.random() * 20) - (lastDeploy / 20)));
            comboData.push({ deploys: lastDeploy, rollbacks });
        }
        return comboData;
    }

    if (chartType === 'ownership') {
        const teams = [
            { name: 'Front-End', color: getCssVar('--accent-blue'), base: 40 },
            { name: 'Backend', color: getCssVar('--accent-green'), base: 30 },
            { name: 'AI/ML', color: '#f8a549', base: 15 },
            { name: 'DevOps', color: '#9d6eff', base: 10 }
        ];
        const ownershipData = {
            datasets: teams.map(team => {
                let lastVal = team.base;
                const values = [];
                for (let i = 0; i < points * 10; i++) {
                    lastVal += (Math.random() - 0.5) * 4;
                    values.push(Math.max(5, lastVal)); // Ensure a baseline
                }
                return {
                    label: team.name,
                    data: values,
                    color: team.color
                };
            })
        };
        return ownershipData;
    }
    
    if (chartType === 'issues') {
        const scatterData = [];
        // Generate many more points for a continuous, long game stage.
        // This still simulates a scatter plot for the preview, but ensures the
        // underlying data is progressive for smooth gameplay.
        const numGamePoints = points * 10; 
        for (let i = 0; i < numGamePoints; i++) {
            // Make 'x' (complexity) progressive to ensure the level moves forward.
            const complexity = (i / (numGamePoints - 1)) * 10; 
            // 'y' is the resolution time, which fluctuates based on complexity.
            const time = complexity * 1.5 + (Math.random() - 0.5) * 8 + 5; 
            scatterData.push({ x: complexity, y: Math.max(1, time) });
        }
        return scatterData;
    }


  for (let i = 0; i < points * 10; i++) {
    if (chartType === 'velocity' || chartType === 'health') { // Bar charts
      if (i % 10 === 0) {
        lastY = 50 + Math.random() * 200;
      }
      data.push(lastY);
    } else { // Area chart
      const change = (Math.random() - 0.5) * 15;
      lastY = Math.max(50, Math.min(250, lastY + change));
      data.push(lastY);
    }
  }
  return data;
}


// --- SVG ICONS ---
const Icons = {
    user: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>`,
    plus: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg>`,
    search: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>`,
    home: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"></path></svg>`,
    work: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"></path></svg>`,
    projects: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path></svg>`,
    notifications: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6 6 0 10-12 0v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"></path></svg>`,
    settings: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066 2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>`,
    more: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M5 12h.01M12 12h.01M19 12h.01M6 12a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0z"></path></svg>`,
    calendar: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>`,
    moreVertical: `<svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 5v.01M12 12v.01M12 19v.01"></path></svg>`,
};

// --- STATS UPDATE LOGIC ---
function fluctuateStats() {
  // Velocity: +/- 1 to 3
  currentStats.velocity += (Math.random() > 0.5 ? 1 : -1) * (Math.floor(Math.random() * 3) + 1);
  currentStats.velocity = Math.max(10, currentStats.velocity); // Clamp to prevent wild values

  // Build Success: +/- 0.1 to 0.5
  currentStats.buildSuccess += (Math.random() > 0.5 ? 1 : -1) * (Math.random() * 0.4 + 0.1);
  currentStats.buildSuccess = Math.max(85, Math.min(99.9, currentStats.buildSuccess)); // Clamp

  // Lead Time: +/- 0.1 to 0.4
  currentStats.leadTime += (Math.random() > 0.5 ? 1 : -1) * (Math.random() * 0.3 + 0.1);
  currentStats.leadTime = Math.max(1, currentStats.leadTime); // Clamp

  // AI Impact: +/- 1 to 4
  currentStats.aiImpact += (Math.random() > 0.5 ? 1 : -1) * (Math.floor(Math.random() * 4) + 1);
  currentStats.aiImpact = Math.max(10, currentStats.aiImpact); // Clamp
}

function updateStatCardsUI() {
    // Velocity
    const velValueEl = document.getElementById('stat-velocity-value');
    const velChangeEl = document.getElementById('stat-velocity-change');
    if (velValueEl) velValueEl.textContent = `${currentStats.velocity} PRs/week`;
    if (velChangeEl) {
        const change = ((currentStats.velocity - INITIAL_STATS.velocity) / INITIAL_STATS.velocity) * 100;
        velChangeEl.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
        velChangeEl.className = `stat-card-change ${change >= 0 ? 'positive' : 'negative'}`;
    }

    // Build Success
    const buildValueEl = document.getElementById('stat-buildSuccess-value');
    const buildChangeEl = document.getElementById('stat-buildSuccess-change');
    if (buildValueEl) buildValueEl.textContent = `${currentStats.buildSuccess.toFixed(1)}%`;
    if (buildChangeEl) {
        const change = currentStats.buildSuccess - INITIAL_STATS.buildSuccess;
        buildChangeEl.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
        buildChangeEl.className = `stat-card-change ${change >= 0 ? 'positive' : 'negative'}`;
    }
    
    // Lead Time
    const leadValueEl = document.getElementById('stat-leadTime-value');
    const leadChangeEl = document.getElementById('stat-leadTime-change');
    if (leadValueEl) leadValueEl.textContent = `${currentStats.leadTime.toFixed(1)} Hours`;
    if (leadChangeEl) {
         const change = ((currentStats.leadTime - INITIAL_STATS.leadTime) / INITIAL_STATS.leadTime) * 100;
         leadChangeEl.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
         // For lead time, an increase is negative (bad), a decrease is positive (good)
         leadChangeEl.className = `stat-card-change ${change >= 0 ? 'negative' : 'positive'}`;
    }

    // AI Impact
    const impactValueEl = document.getElementById('stat-aiImpact-value');
    const impactChangeEl = document.getElementById('stat-aiImpact-change');
    if (impactValueEl) impactValueEl.textContent = `${currentStats.aiImpact} Hours`;
    if (impactChangeEl) {
        const change = ((currentStats.aiImpact - INITIAL_STATS.aiImpact) / INITIAL_STATS.aiImpact) * 100;
        impactChangeEl.textContent = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
        impactChangeEl.className = `stat-card-change ${change >= 0 ? 'positive' : 'negative'}`;
    }
}

function startStatUpdates() {
    if (statUpdateInterval) clearInterval(statUpdateInterval);

    statUpdateInterval = window.setInterval(() => {
        statUpdateCounter++;
        
        if (statUpdateCounter >= STAT_RELOAD_INTERVALS) {
            statUpdateCounter = 0;
            currentStats = { ...INITIAL_STATS };
        } else {
            fluctuateStats();
        }
        
        updateStatCardsUI();
    }, STAT_UPDATE_INTERVAL_MS);
}


// --- RENDER FUNCTIONS ---

function renderDashboard() {
  root.innerHTML = `
    <aside class="sidebar">
      <div class="sidebar-header">
        <h1>Agent Space</h1>
        <button class="sidebar-add-btn" aria-label="Add new item">${Icons.plus}</button>
      </div>
      <div class="search-bar">
        ${Icons.search}
        <input type="text" placeholder="Search" />
      </div>
      <nav>
        <div class="nav-section">
          <h3 class="nav-section-title">Menu</h3>
          <a href="#" class="nav-item active">${Icons.home} Home</a>
          <a href="#" class="nav-item">${Icons.work} My Work</a>
          <a href="#" class="nav-item">${Icons.projects} Projects</a>
          <div class="nav-item-sub-group">
            <a href="#" class="nav-item nav-item-sub">Ideas</a>
            <a href="#" class="nav-item nav-item-sub">Development</a>
            <a href="#" class="nav-item nav-item-sub">Front-End</a>
            <a href="#" class="nav-item nav-item-sub">Backend</a>
            <a href="#" class="nav-item nav-item-sub">Automations</a>
          </div>
        </div>
        <div class="nav-section">
          <h3 class="nav-section-title">Other</h3>
          <a href="#" class="nav-item">${Icons.notifications} Notifications</a>
          <a href="#" class="nav-item">${Icons.settings} Settings</a>
        </div>
      </nav>
      <div class="sidebar-footer">
        <div class="user-profile">
          <div class="user-avatar-icon">${Icons.user}</div>
          <div class="user-info">
            <div class="name">Shahnab</div>
            <div class="email">ahmedshahnab@gmail.com</div>
          </div>
          ${Icons.more}
        </div>
      </div>
    </aside>
    <main class="main-content">
      <header class="content-header">
        <h2>Welcome Back, Shahnab</h2>
        <div class="header-controls">
          <button class="header-button">New Task ${Icons.plus}</button>
          <button class="header-button">New Project ${Icons.plus}</button>
          <button class="header-button">Ask AI ${Icons.plus}</button>
          <div class="date-range-picker">${Icons.calendar} Last 30 days</div>
        </div>
      </header>
      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-card-header">Velocity ${Icons.moreVertical}</div>
          <div class="stat-card-value" id="stat-velocity-value">${INITIAL_STATS.velocity} PRs/week</div>
          <div class="stat-card-change" id="stat-velocity-change"></div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">Build Success ${Icons.moreVertical}</div>
          <div class="stat-card-value" id="stat-buildSuccess-value">${INITIAL_STATS.buildSuccess.toFixed(1)}%</div>
          <div class="stat-card-change" id="stat-buildSuccess-change"></div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">Lead Time to Merge ${Icons.moreVertical}</div>
          <div class="stat-card-value" id="stat-leadTime-value">${INITIAL_STATS.leadTime.toFixed(1)} Hours</div>
          <div class="stat-card-change" id="stat-leadTime-change"></div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">AI Impact (Time Saved) ${Icons.moreVertical}</div>
          <div class="stat-card-value" id="stat-aiImpact-value">${INITIAL_STATS.aiImpact} Hours</div>
          <div class="stat-card-change" id="stat-aiImpact-change"></div>
        </div>
      </section>
      <section class="charts-grid">
        <div class="chart-card playable" data-chart="velocity">
          <div class="chart-header"><h3>Delivery Velocity & Lead Time</h3></div>
          <canvas class="chart-preview-canvas" data-chart="velocity"></canvas>
        </div>
        <div class="chart-card playable" data-chart="build">
          <div class="chart-header"><h3>Build Success & Failures</h3></div>
           <canvas class="chart-preview-canvas" data-chart="build"></canvas>
        </div>
        <div class="chart-card playable" data-chart="impact">
          <div class="chart-header"><h3>AI Impact on Changes</h3></div>
           <canvas class="chart-preview-canvas" data-chart="impact"></canvas>
        </div>
        <div class="chart-card playable" data-chart="deployments">
            <div class="chart-header"><h3>Deployments vs. Rollbacks</h3></div>
            <canvas class="chart-preview-canvas" data-chart="deployments"></canvas>
        </div>
        <div class="chart-card playable" data-chart="ownership">
            <div class="chart-header"><h3>Code Ownership Over Time</h3></div>
            <div class="chart-container-with-legend">
                <canvas class="chart-preview-canvas" data-chart="ownership"></canvas>
                <div class="chart-legend" id="ownership-legend"></div>
            </div>
        </div>
        <div class="chart-card playable" data-chart="issues">
            <div class="chart-header"><h3>Issue Resolution Time</h3></div>
            <canvas class="chart-preview-canvas" data-chart="issues"></canvas>
        </div>
      </section>
    </main>
  `;
  addDashboardListeners();
  drawPreviewCharts();
}

function renderModal(chartType: string, chartTitle: string) {
    currentChartType = chartType;
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-content">
        <div class="modal-header">
          <h2>${chartTitle}</h2>
          <div class="modal-controls">
            <button class="modal-button" id="pause-button">Pause</button>
            <button class="modal-button" id="settings-button">Game Settings</button>
            <button class="modal-button" id="stage-button">Stage: ${selectedStage}</button>
            <button class="modal-close-button" id="close-modal-button">&times;</button>
          </div>
        </div>
        <div class="game-container">
          <canvas id="game-canvas"></canvas>
          <div id="work-update-display" class="work-update-display"></div>
          <div class="game-ui">
             <div id="score-display">Score: 0</div>
             <div id="time-display">Time: 0s</div>
          </div>
          <div id="start-game-overlay" class="game-overlay">
            <button class="start-game-button" id="start-game-button">START</button>
          </div>
           <div id="pause-overlay" class="game-overlay" style="display: none;">
            <div class="game-over-box">
                <h2>Paused</h2>
            </div>
          </div>
          <div id="game-over-overlay" class="game-overlay" style="display: none;">
            <div class="game-over-box">
                <h2 id="game-over-title">Game Over</h2>
                <div id="final-score">Score: 0</div>
                <button class="start-game-button" id="retry-button">RETRY</button>
            </div>
          </div>
          <div class="controls-guide">
              <div class="control-item"><strong>&larr;&rarr;</strong> Move (Double Tap to Dash)</div>
              <div class="control-item"><strong>[SPACE]</strong> Jump / Multi-Jump / Wall Jump</div>
              <div class="control-item"><strong>&darr;</strong> Fast Fall</div>
              <div class="control-item"><strong>[CLICK]</strong> Jump</div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    addModalListeners(modal);
    resetAndDrawGameChart();
}

function renderSubModal(title: string, content: string, onRender?: () => void) {
    const subModal = document.createElement('div');
    subModal.className = 'modal-overlay sub-modal';
    subModal.innerHTML = `
        <div class="modal-content settings-modal-content">
            <h2>${title}</h2>
            ${content}
            <button class="modal-button" id="close-sub-modal">Close</button>
        </div>
    `;
    document.body.appendChild(subModal);
    subModal.querySelector('#close-sub-modal')?.addEventListener('click', () => {
        subModal.remove();
    });
    if (onRender) onRender();
}

function renderGameSettings() {
    let avatarOptions = Object.keys(AVATARS).map(key => `
        <div class="avatar-item ${selectedAvatar === key ? 'selected' : ''}" data-avatar="${key}">${AVATARS[key]}</div>
    `).join('');

    const customAvatarOption = `
      <div class="avatar-item-wrapper">
        <label for="avatar-upload-input" class="avatar-item custom-avatar-item ${selectedAvatar === 'custom' ? 'selected' : ''}" data-avatar="custom">
          ${customAvatarSrc ? `<img src="${customAvatarSrc}" alt="Custom Avatar">` : Icons.plus}
        </label>
        <input type="file" id="avatar-upload-input" accept="image/*" style="display:none;" />
      </div>
    `;

    const difficulties: ('Easy' | 'Medium' | 'Hard')[] = ['Easy', 'Medium', 'Hard'];
    let difficultyOptions = '';
    difficulties.forEach(d => {
         difficultyOptions += `<button class="modal-button difficulty-button ${difficulty === d ? 'selected' : ''}" data-difficulty="${d}">${d}</button>`;
    });

    const content = `
        <h3 class="settings-title">Choose Your Avatar</h3>
        <div class="settings-grid">${avatarOptions}${customAvatarOption}</div>
        <h3 class="settings-title">Select Difficulty</h3>
        <div class="difficulty-buttons">${difficultyOptions}</div>
    `;

    renderSubModal('Game Settings', content, () => {
        document.querySelectorAll('.avatar-item').forEach(item => {
            item.addEventListener('click', (e) => {
                const avatarKey = (e.currentTarget as HTMLElement).dataset.avatar!;
                selectedAvatar = avatarKey;
                localStorage.setItem('selectedAvatar', selectedAvatar);
                document.querySelector('.avatar-item.selected')?.classList.remove('selected');
                (e.currentTarget as HTMLElement).classList.add('selected');
            });
        });

        const uploadInput = document.getElementById('avatar-upload-input') as HTMLInputElement;
        uploadInput.addEventListener('change', (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (event) => {
                    const result = event.target?.result as string;
                    loadCustomAvatar(result);
                    localStorage.setItem('customAvatarSrc', result);
                    selectedAvatar = 'custom';
                    localStorage.setItem('selectedAvatar', 'custom');
                    
                    // Update UI
                    document.querySelector('.avatar-item.selected')?.classList.remove('selected');
                    const customAvatarItem = document.querySelector('.custom-avatar-item')!;
                    customAvatarItem.classList.add('selected');
                    customAvatarItem.innerHTML = `<img src="${result}" alt="Custom Avatar">`;
                };
                reader.readAsDataURL(file);
            }
        });

        document.querySelectorAll('.difficulty-button').forEach(button => {
            button.addEventListener('click', (e) => {
                difficulty = (e.currentTarget as HTMLElement).dataset.difficulty as 'Easy' | 'Medium' | 'Hard';
                document.querySelector('.difficulty-button.selected')?.classList.remove('selected');
                (e.currentTarget as HTMLElement).classList.add('selected');
            });
        });
    });
}

function renderStageSelect() {
    const stages = ['Seconds', 'Minutes', 'Hours', 'Days', 'Week', 'Month', 'Year'];
    const stageButtons = stages.map(stage => `<button class="modal-button stage-select-button ${selectedStage === stage ? 'selected' : ''}" data-stage="${stage}">${stage}</button>`).join('');
    renderSubModal('Select Stage', `<div class="stage-buttons">${stageButtons}</div>`, () => {
        document.querySelectorAll('.stage-select-button').forEach(button => {
            button.addEventListener('click', (e) => {
                selectedStage = (e.currentTarget as HTMLElement).dataset.stage!;
                document.querySelector('#stage-button')!.textContent = `Stage: ${selectedStage}`;
                resetAndDrawGameChart();
                (document.querySelector('.sub-modal') as HTMLElement)?.remove();
            });
        });
    });
}


// --- EVENT LISTENERS ---
function addDashboardListeners() {
  document.querySelectorAll('.chart-card.playable').forEach(card => {
    card.addEventListener('click', (e) => {
      const chartType = (e.currentTarget as HTMLElement).dataset.chart!;
      const chartTitle = (e.currentTarget as HTMLElement).querySelector('h3')!.textContent!;
      renderModal(chartType, chartTitle);
    });
  });
}

function addModalListeners(modal: HTMLElement) {
  modal.querySelector('#close-modal-button')?.addEventListener('click', () => {
    stopGame();
    modal.remove();
  });
  modal.querySelector('#start-game-button')?.addEventListener('click', startGame);
  modal.querySelector('#retry-button')?.addEventListener('click', startGame);
  modal.querySelector('#pause-button')?.addEventListener('click', togglePause);
  modal.querySelector('#settings-button')?.addEventListener('click', renderGameSettings);
  modal.querySelector('#stage-button')?.addEventListener('click', renderStageSelect);
  modal.querySelector('#game-canvas')?.addEventListener('mousedown', () => {
      if (gameState !== 'RUNNING') return;
      handleJumpInput();
  });
}

function handleJumpInput() {
    player.jumpBufferCounter = JUMP_BUFFER_FRAMES;
}

function handleKeyDown(e: KeyboardEvent) {
    if (e.code === 'Space') keys.space = true;
    if (e.code === 'ArrowLeft') keys.arrowLeft = true;
    if (e.code === 'ArrowRight') keys.arrowRight = true;
    if (e.code === 'ArrowDown') keys.arrowDown = true;
}

function handleKeyUp(e: KeyboardEvent) {
    if (e.code === 'Space') keys.space = false;
    if (e.code === 'ArrowLeft') keys.arrowLeft = false;
    if (e.code === 'ArrowRight') keys.arrowRight = false;
    if (e.code === 'ArrowDown') keys.arrowDown = false;
}


// --- CHART DRAWING ---
function drawChartOnCanvas(canvas: HTMLCanvasElement, type: string, data: any, isPreview: boolean) {
    const ctx = canvas.getContext('2d')!;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    const accentBlue = getCssVar('--accent-blue');
    const accentGreen = getCssVar('--accent-green');
    const accentRed = getCssVar('--accent-red');

    if (isPreview) {
        const padding = 25;
        const chartWidth = width - padding * 1.5;
        const chartHeight = height - padding * 1.5;
        const gridColor = 'rgba(48, 54, 61, 0.7)';
        const textColor = '#8b949e';

        ctx.save();
        ctx.translate(padding, padding / 2);

        // Draw Y-axis grid lines and labels (for most charts)
        if (type !== 'ownership' && type !== 'issues') {
            const numGridLines = 4;
            ctx.lineWidth = 1;
            ctx.strokeStyle = gridColor;
            ctx.font = '10px ' + getComputedStyle(document.body).fontFamily;
            ctx.fillStyle = textColor;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';

            for (let i = 0; i <= numGridLines; i++) {
                const y = chartHeight - (i / numGridLines) * chartHeight;
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(chartWidth, y);
                ctx.stroke();

                const maxVal = 300;
                const label = Math.round((i / numGridLines) * maxVal);
                ctx.fillText(label.toString(), -8, y);
            }
        }
        
        // Draw X-axis
        if(type !== 'ownership') {
            ctx.beginPath();
            ctx.moveTo(0, chartHeight);
            ctx.lineTo(chartWidth, chartHeight);
            ctx.stroke();
        }

        ctx.strokeStyle = accentBlue;
        ctx.lineWidth = 2;

        if (type === 'impact') { // Area chart
            ctx.beginPath();
            const scaleY = (val: number) => chartHeight - (val * (chartHeight / 300));
            ctx.moveTo(0, scaleY(data[0]));
            for (let i = 1; i < data.length; i++) {
                const x = (i / (data.length - 1)) * chartWidth; // FIX: Scale to full width
                ctx.lineTo(x, scaleY(data[i]));
            }
            ctx.stroke();
            ctx.lineTo(chartWidth, chartHeight); // FIX: Extend to the end
            ctx.lineTo(0, chartHeight);
            ctx.closePath();
            const blueFill = accentBlue.startsWith('#') ? `rgba(${parseInt(accentBlue.slice(1, 3), 16)}, ${parseInt(accentBlue.slice(3, 5), 16)}, ${parseInt(accentBlue.slice(5, 7), 16)}, 0.2)` : 'rgba(88, 166, 255, 0.2)';
            ctx.fillStyle = blueFill;
            ctx.fill();
        } else if (type === 'deployments') { // Combo Chart
            const barWidth = chartWidth / (data.length * 1.5);
            const barSpacing = barWidth / 2;
            const scaleY = (val: number) => chartHeight - (val * (chartHeight / 300));
            const rollbackScaleY = (val: number) => chartHeight - (val * (chartHeight / 30));

            // Draw bars
            ctx.fillStyle = accentGreen;
            data.forEach((d: any, i: number) => {
                const x = i * (barWidth + barSpacing);
                ctx.fillRect(x, scaleY(d.deploys), barWidth, chartHeight - scaleY(d.deploys));
            });
            
            // Draw line
            ctx.strokeStyle = accentRed;
            ctx.lineWidth = 2;
            ctx.beginPath();
            data.forEach((d: any, i: number) => {
                const x = i * (barWidth + barSpacing) + barWidth / 2;
                if (i === 0) ctx.moveTo(x, rollbackScaleY(d.rollbacks));
                else ctx.lineTo(x, rollbackScaleY(d.rollbacks));
            });
            ctx.stroke();

        } else if (type === 'ownership') { // Multi-line Chart
            if (!data || !data.datasets) return;
            const datasets = data.datasets;
            const allValues = datasets.flatMap((ds: any) => ds.data);
            if (allValues.length === 0) return;

            const maxValue = Math.max(...allValues);
            const scaleY = (val: number) => chartHeight - (val / (maxValue * 1.1)) * chartHeight;

            ctx.lineWidth = 2;

            datasets.forEach((ds: any) => {
                ctx.strokeStyle = ds.color;
                ctx.beginPath();
                ds.data.forEach((point: number, i: number) => {
                    const x = (i / (ds.data.length - 1)) * chartWidth;
                    const y = scaleY(point);
                    if (i === 0) {
                        ctx.moveTo(x, y);
                    } else {
                        ctx.lineTo(x, y);
                    }
                });
                ctx.stroke();
            });

            const legendEl = document.getElementById('ownership-legend')!;
            if (legendEl) {
                legendEl.innerHTML = datasets.map((ds: any) => `
                    <div class="legend-item">
                        <span class="legend-color-box" style="background-color: ${ds.color};"></span>
                        <span class="legend-label">${ds.label}</span>
                    </div>
                `).join('');
            }
        } else if (type === 'issues') { // Scatter Plot
            const scaleX = (val: number) => (val / 10) * chartWidth;
            const scaleY = (val: number) => chartHeight - (val / 30) * chartHeight; // Max 30 hours
            
            ctx.fillStyle = accentBlue + '80'; // semi-transparent
            data.forEach((point: any) => {
                ctx.beginPath();
                ctx.arc(scaleX(point.x), scaleY(point.y), 5, 0, Math.PI * 2);
                ctx.fill();
            });

        } else { // Bar charts (velocity, health, build)
            const barWidth = 8;
            const barSpacing = 4;
            for (let i = 0; i * (barWidth + barSpacing) < chartWidth; i++) {
                if (i >= data.length) break;
                const x = i * (barWidth + barSpacing);
                
                if (type === 'build') {
                    ctx.fillStyle = data[i] > 100 ? accentGreen : accentRed;
                } else {
                    ctx.fillStyle = accentBlue;
                }

                const barHeight = data[i] * (chartHeight / 300);
                ctx.fillRect(x, chartHeight - barHeight, barWidth, barHeight);
            }
        }
        ctx.restore();
    } else {
        // Game drawing logic
        const barWidth = 10;
        const barSpacing = 5;
        ctx.strokeStyle = accentBlue;
        ctx.lineWidth = 3;

        if (type === 'impact') { // Area chart
            ctx.beginPath();
            ctx.moveTo(0 - worldOffset, height - data[0] * (height / 300));
            for (let i = 1; i < data.length; i++) {
                ctx.lineTo(i * ((barWidth + barSpacing)/2) - worldOffset, height - data[i] * (height / 300));
            }
            ctx.stroke();
            ctx.lineTo(data.length * ((barWidth + barSpacing)/2) - worldOffset, height);
            ctx.lineTo(0 - worldOffset, height);
            ctx.closePath();
            const blueFill = accentBlue.startsWith('#') ? `rgba(${parseInt(accentBlue.slice(1, 3), 16)}, ${parseInt(accentBlue.slice(3, 5), 16)}, ${parseInt(accentBlue.slice(5, 7), 16)}, 0.2)` : 'rgba(88, 166, 255, 0.2)';
            ctx.fillStyle = blueFill;
            ctx.fill();
        } else if (type === 'ownership') {
            if (!data || !data.datasets) return;
            const datasets = data.datasets;
            const numPoints = datasets[0]?.data.length || 0;
            if (numPoints === 0) return;

            const step = ((barWidth + barSpacing) / 2);
            
            let overallMaxY = 0;
            for (let i = 0; i < numPoints; i++) {
                let pointTotal = 0;
                for (const ds of datasets) { pointTotal += ds.data[i]; }
                if (pointTotal > overallMaxY) overallMaxY = pointTotal;
            }

            const scaleY = (val: number) => (val / overallMaxY) * (height * 0.85);

            // This will store the y-coordinate of the top of the previously drawn layer
            let previousLayerY = new Array(numPoints).fill(height);

            // Iterate datasets from bottom to top
            for (const ds of datasets) { 
                ctx.fillStyle = ds.color + '90';
                ctx.beginPath();
                
                // Move to the starting point on the top edge of the new layer
                const firstY = previousLayerY[0] - scaleY(ds.data[0]);
                ctx.moveTo(0 - worldOffset, firstY);

                const currentLayerY = [];

                // Draw the top edge forwards
                currentLayerY.push(firstY);
                for (let i = 1; i < numPoints; i++) {
                    const newY = previousLayerY[i] - scaleY(ds.data[i]);
                    ctx.lineTo(i * step - worldOffset, newY);
                    currentLayerY.push(newY);
                }
                
                // Draw the bottom edge (top of previous layer) backwards
                ctx.lineTo((numPoints - 1) * step - worldOffset, previousLayerY[numPoints - 1]);
                for (let i = numPoints - 2; i >= 0; i--) {
                    ctx.lineTo(i * step - worldOffset, previousLayerY[i]);
                }

                ctx.closePath();
                ctx.fill();

                // Update previousLayerY for the next iteration
                previousLayerY = currentLayerY;
            }
        } else if (type === 'issues') {
            if (groundData.length > 0) {
                 ctx.strokeStyle = accentRed + '99';
                 ctx.lineWidth = 3;
                 ctx.beginPath();
                 const step = ((barWidth + barSpacing) / 2);
                 for (let i = 0; i < groundData.length; i++) {
                     const x = i * step - worldOffset;
                     const y = height - groundData[i] * (height / 300);
                     if (i === 0) ctx.moveTo(x, y);
                     else ctx.lineTo(x, y);
                 }
                 ctx.stroke();

                 const gameWorldWidth = groundData.length * step;
                 const maxX = 10;
                 const maxY = 30;
                 ctx.fillStyle = accentBlue + '80';
                 data.forEach((point: any) => {
                     const x = (point.x / maxX) * gameWorldWidth - worldOffset;
                     const y = height - (point.y / maxY) * (height * 0.9);
                     ctx.beginPath();
                     ctx.arc(x, y, 8, 0, Math.PI * 2);
                     ctx.fill();
                 });
            }
        } else if (type === 'deployments') {
            const rollbackScaleY = (val: number) => height - (val * (height / 30));
            for (let i = 0; i < data.length; i++) {
                const x = i * (barWidth + barSpacing) - worldOffset;
                const barHeight = data[i].deploys * (height / 300);
                ctx.fillStyle = accentGreen;
                ctx.fillRect(x, height - barHeight, barWidth, barHeight);
            }
            ctx.strokeStyle = accentRed;
            ctx.lineWidth = 2;
            ctx.beginPath();
            data.forEach((d: any, i: number) => {
                const x = i * (barWidth + barSpacing) + barWidth / 2 - worldOffset;
                if (i === 0) ctx.moveTo(x, rollbackScaleY(d.rollbacks));
                else ctx.lineTo(x, rollbackScaleY(d.rollbacks));
            });
            ctx.stroke();
        } else { // Bar charts (velocity, build)
            for (let i = 0; i < data.length; i++) {
                const x = i * (barWidth + barSpacing) - worldOffset;
                const barHeight = data[i] * (height / 300);
                if (type === 'build') {
                    ctx.fillStyle = data[i] > 100 ? accentGreen : accentRed;
                } else {
                    ctx.fillStyle = accentBlue;
                }
                ctx.fillRect(x, height - barHeight, barWidth, barHeight);
            }
        }
    }
}

function drawPreviewCharts() {
    document.querySelectorAll('.chart-preview-canvas').forEach(canvasEl => {
        try {
            const canvas = canvasEl as HTMLCanvasElement;
            const type = canvas.dataset.chart!;
            const data = generateChartData(type, 'Days'); // Slice is removed to handle object data

            const parent = canvas.closest('.chart-card')!;
            if (!parent) return;

            // Ensure canvas has dimensions before drawing
            if (parent.clientWidth <= 0 || parent.clientHeight <= 0) return;
            
            canvas.width = canvas.clientWidth;
            canvas.height = canvas.clientHeight;
            
            drawChartOnCanvas(canvas, type, data, true);
        } catch (error) {
            console.error('Failed to draw chart:', (canvasEl as HTMLElement).dataset.chart, error);
        }
    });
}

function resetAndDrawGameChart() {
    stopGame();
    chartData = generateChartData(currentChartType!, selectedStage);

    // Create a simplified groundData array for consistent collision detection
    if (currentChartType === 'ownership') {
        const numPoints = chartData.datasets[0]?.data?.length || 0;
        const tempGroundData = [];
        for (let i = 0; i < numPoints; i++) {
            let totalHeight = 0;
            for (const ds of chartData.datasets) {
                totalHeight += ds.data[i];
            }
            tempGroundData.push(totalHeight);
        }
        const stackedMax = Math.max(...tempGroundData, 1);
        groundData = tempGroundData.map(y => (y / stackedMax) * 250);
    } else if (currentChartType === 'deployments') {
        groundData = chartData.map((d: any) => d.deploys);
    } else if (currentChartType === 'issues') {
        if (chartData.length > 0) {
            chartData.sort((a: any, b: any) => a.x - b.x);
            const resampledData = [];
            const numPoints = Math.max(100, chartData.length);
            const maxX = chartData[chartData.length - 1].x;
            
            for (let i = 0; i < numPoints; i++) {
                const targetX = (i / (numPoints - 1)) * maxX;
                let p1_idx = chartData.findIndex((p:any) => p.x >= targetX);
                if (p1_idx <= 0) p1_idx = 1;

                const p1 = chartData[p1_idx];
                const p0 = chartData[p1_idx - 1];

                const t = (p1.x - p0.x) === 0 ? 1 : (targetX - p0.x) / (p1.x - p0.x);
                const interpolatedY = p0.y + (p1.y - p0.y) * t;
                resampledData.push(interpolatedY);
            }
            const maxY = Math.max(...resampledData, 1);
            groundData = resampledData.map(y => (y / maxY) * 200 + 20);
        } else {
            groundData = [];
        }
    } else {
        groundData = chartData;
    }

    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if (canvas) {
        canvas.width = canvas.clientWidth;
        canvas.height = canvas.clientHeight;
        drawChartOnCanvas(canvas, currentChartType!, chartData, false);
    }
}

// --- PARTICLE SYSTEM ---
function createParticles(count: number, x: number, y: number, options: any) {
    for (let i = 0; i < count; i++) {
        const angle = options.angle ?? (Math.random() * (options.angleMax ?? Math.PI * 2) + (options.angleMin ?? 0));
        const speed = options.speed ?? (Math.random() * (options.speedMax ?? 3) + (options.speedMin ?? 1));
        const life = options.life ?? (Math.random() * 30 + 30);
        particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed * (options.spreadX ?? 1),
            vy: Math.sin(angle) * speed * (options.spreadY ?? 1) + (options.vyOffset ?? 0),
            life: life,
            maxLife: life,
            size: options.size ?? (Math.random() * 3 + 2),
            color: options.color ?? getCssVar('--text-secondary'),
            gravity: options.gravity ?? 0.1,
        });
    }
}

function updateAndDrawParticles(ctx: CanvasRenderingContext2D) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];

        // Update
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.life--;
        p.size = Math.max(0, p.size * 0.98);

        if (p.life <= 0 || p.size < 0.5) {
            particles.splice(i, 1);
            continue;
        }

        // Draw
        const opacity = Math.sin((p.life / p.maxLife) * Math.PI); // Fade in and out
        ctx.globalAlpha = opacity;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x - worldOffset, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1.0;
    ctx.globalCompositeOperation = 'source-over';
}

function emitLandingDust(x: number, y: number) {
    createParticles(8, x, y, {
        angleMin: Math.PI * 1.2, angleMax: Math.PI * 1.8,
        speedMin: 0.5, speedMax: 2,
        size: 4,
        gravity: -0.05, // Dust goes up
        color: 'rgba(139, 148, 158, 0.5)'
    });
}

function emitJumpParticles(x: number, y: number, direction: number) {
     createParticles(5, x, y, {
        angleMin: direction === 0 ? Math.PI * 1.2 : (direction === 1 ? Math.PI*0.6 : Math.PI*0.1), 
        angleMax: direction === 0 ? Math.PI * 1.8 : (direction === 1 ? Math.PI*0.9 : Math.PI*0.4),
        speedMin: 1, speedMax: 3,
        size: 3,
        color: '#fff'
    });
}

function emitDashTrail(x: number, y: number, direction: number) {
    createParticles(1, x, y, {
        angle: direction > 0 ? Math.PI : 0, // Opposite to direction
        speed: 0,
        life: 20,
        size: player.height / 3,
        gravity: 0,
        color: 'rgba(88, 166, 255, 0.4)'
    });
}

function emitWallSlideParticles(x: number, y: number) {
    if (Math.random() > 0.5) return; // Don't emit every frame
    createParticles(1, x, y, {
        angleMin: 0, angleMax: Math.PI * 2,
        speedMin: 0.5, speedMax: 1,
        life: 15,
        size: 2,
        gravity: 0.2,
        color: '#f8a549' // sparks
    });
}

function emitCollectibleParticles(x: number, y: number) {
    createParticles(15, x, y, {
        speedMin: 1, speedMax: 4,
        life: 40,
        size: 3,
        gravity: 0.1,
        color: 'rgba(255, 223, 0, 1)'
    });
}


// --- GAME LOGIC ---
function pauseGame() {
    if (gameState !== 'RUNNING') return;
    gameState = 'PAUSED';
    if (timerInterval) clearInterval(timerInterval);
    document.getElementById('pause-overlay')!.style.display = 'flex';
    const pauseButton = document.getElementById('pause-button');
    if (pauseButton) pauseButton.textContent = 'Resume';
}

function resumeGame() {
    if (gameState !== 'PAUSED') return;
    gameState = 'RUNNING';
    document.getElementById('pause-overlay')!.style.display = 'none';
    const pauseButton = document.getElementById('pause-button');
    if (pauseButton) pauseButton.textContent = 'Pause';

    timerInterval = window.setInterval(() => {
        time++;
    }, 1000);

    gameLoop(); // Restart the loop
}

function togglePause() {
    if (gameState === 'RUNNING') {
        pauseGame();
    } else if (gameState === 'PAUSED') {
        resumeGame();
    }
}

function startGame() {
    gameState = 'RUNNING';
    score = 0;
    time = 0;
    worldOffset = 0;
    obstacles = [];
    collectibles = [];
    glitches = [];
    particles = [];

    // Initialize background stars
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if (canvas) {
        backgroundStars = [];
        const numStars = 100;
        for (let i = 0; i < numStars; i++) {
            backgroundStars.push({
                x: Math.random() * canvas.width * 2, // Distribute over a wider area
                y: Math.random() * canvas.height,
                size: Math.random() * 1.5 + 0.5,
                parallax: Math.random() * 0.4 + 0.1 // Slower layers
            });
        }
    }


    // Initialize work update text
    currentWorkUpdate = 'Initializing system checks...';
    workUpdateTimer = WORK_UPDATE_INTERVAL;
    const updateEl = document.getElementById('work-update-display');
    if (updateEl) {
        updateEl.textContent = currentWorkUpdate;
        updateEl.classList.add('fade-in');
    }

    player.x = PLAYER_HORIZ_POSITION;
    player.y = 100;
    player.vx = 0;
    player.vy = 0;
    player.onGround = true;
    player.isWallSliding = false;
    player.flapsLeft = MAX_FLAPS;
    player.angle = 0;
    player.coyoteTimeCounter = 0;
    player.jumpBufferCounter = 0;
    player.facing = 1;
    player.isDashing = false;
    player.dashTimer = 0;
    player.tail.segments = [];
    for (let i = 0; i < player.tail.numSegments; i++) {
        const segment = {
            x: player.x - i * player.tail.segmentLength,
            y: player.y + player.height / 2,
            oldX: player.x - i * player.tail.segmentLength,
            oldY: player.y + player.height / 2,
        };
        player.tail.segments.push(segment);
    }
    keys = { space: false, arrowLeft: false, arrowRight: false, arrowDown: false };
    previousKeys = { ...keys };
    lastKeyPressTime = { arrowLeft: 0, arrowRight: 0 };

    document.getElementById('start-game-overlay')!.style.display = 'none';
    document.getElementById('game-over-overlay')!.style.display = 'none';
    document.getElementById('pause-overlay')!.style.display = 'none';
    const pauseBtn = document.getElementById('pause-button');
    if (pauseBtn) pauseBtn.textContent = 'Pause';


    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    timerInterval = window.setInterval(() => {
        time++;
    }, 1000);

    gameLoop();
}

function stopGame() {
    gameState = 'IDLE';
    if (gameLoopId) cancelAnimationFrame(gameLoopId);
    if (timerInterval) clearInterval(timerInterval);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    const startOverlay = document.getElementById('start-game-overlay');
    if (startOverlay) {
      startOverlay.style.display = 'flex';
    }
}

function endGame(reason: 'fell' | 'finished' = 'fell') {
    gameState = 'GAME_OVER';
    if (timerInterval) clearInterval(timerInterval);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    keys = { space: false, arrowLeft: false, arrowRight: false, arrowDown: false };
    
    document.getElementById('pause-overlay')!.style.display = 'none';
    const gameOverOverlay = document.getElementById('game-over-overlay')!;
    const gameOverTitleEl = document.getElementById('game-over-title')!;
    const finalScoreEl = document.getElementById('final-score')!;

    if (reason === 'finished') {
        gameOverTitleEl.textContent = 'Chart Conquered!';
    } else {
        screenShake = { intensity: 10, duration: 25 };
        gameOverTitleEl.textContent = 'Game Over';
    }
    
    const distanceScore = Math.max(0, Math.floor(worldOffset / 10));
    const finalScore = distanceScore + score;
    finalScoreEl.textContent = `Score: ${finalScore}`;
    gameOverOverlay.style.display = 'flex';
}

function getGroundHeightAt(xPos: number): number {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if (!canvas) return 9999;
    const { height } = canvas;

    const barWidth = 10;
    const barSpacing = 5;

    if (groundData.length === 0) return height;

    const isInterpolated = ['impact', 'ownership', 'issues'].includes(currentChartType!);
    
    // For interpolated charts, we use a smaller step for a smoother ground surface.
    // For bar charts, the step is the full width of a bar plus its spacing.
    const step = isInterpolated ? ((barWidth + barSpacing) / 2) : (barWidth + barSpacing);

    const index = xPos / step;
    const index1 = Math.floor(index);

    // Handle being off the edges of the map data
    if (index1 >= groundData.length - 1) {
        return height - groundData[groundData.length - 1] * (height / 300);
    }
    if (index1 < 0) {
        return height - groundData[0] * (height / 300);
    }

    if (isInterpolated) {
        const index2 = index1 + 1;
        const y1 = groundData[index1];
        const y2 = groundData[index2];
        const t = index - index1; // Get the fractional part for interpolation
        const interpolatedY = y1 + (y2 - y1) * t;
        return height - interpolatedY * (height / 300);
    } else { // For non-interpolated bar charts
        // Just return the height of the current bar platform
        return height - groundData[index1] * (height / 300);
    }
}


function updateTail() {
    if (selectedAvatar !== 'cat' && selectedAvatar !== 'custom') return;

    // update segments with verlet integration
    for(const segment of player.tail.segments) {
        const vx = segment.x - segment.oldX;
        const vy = segment.y - segment.oldY;

        segment.oldX = segment.x;
        segment.oldY = segment.y;

        // apply forces (gravity)
        segment.x += vx;
        segment.y += vy;
        segment.y += GAME_SETTINGS[difficulty].GRAVITY * 0.5; // tail has less gravity
    }

    // apply constraints (stick segments together)
    const iterations = 5; // more iterations = stiffer rope
    for (let j = 0; j < iterations; j++) {
        // constrain first segment to player
        const firstSegment = player.tail.segments[0];
        firstSegment.x = player.x; // attach to back (left side)
        firstSegment.y = player.y + player.height / 2;

        // constrain rest of segments
        for (let i = 0; i < player.tail.numSegments - 1; i++) {
            const segA = player.tail.segments[i];
            const segB = player.tail.segments[i + 1];

            const dx = segB.x - segA.x;
            const dy = segB.y - segA.y;
            const dist = Math.hypot(dx, dy);
            if (dist === 0) continue; // Avoid division by zero
            const error = dist - player.tail.segmentLength;
            const percent = error / dist / 2; // divide by 2 because each point will move

            const offsetX = dx * percent;
            const offsetY = dy * percent;

            segA.x += offsetX;
            segA.y += offsetY;
            segB.x -= offsetX;
            segB.y -= offsetY;
        }
    }
}

function drawTail(ctx: CanvasRenderingContext2D) {
    if ((selectedAvatar !== 'cat' && selectedAvatar !== 'custom') || player.tail.segments.length < 2) return;

    ctx.save();
    
    if (selectedAvatar === 'custom') {
        const firstSeg = player.tail.segments[0];
        const lastSeg = player.tail.segments[player.tail.segments.length - 1];
        const gradient = ctx.createLinearGradient(
            firstSeg.x - worldOffset, firstSeg.y,
            lastSeg.x - worldOffset, lastSeg.y
        );
        gradient.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 8; // A slightly thicker, softer tail
    } else { // Cat's tail
        ctx.strokeStyle = '#FBC02D'; 
        ctx.lineWidth = 6;
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    const firstSegment = player.tail.segments[0];
    ctx.moveTo(firstSegment.x - worldOffset, firstSegment.y);

    for (let i = 1; i < player.tail.numSegments; i++) {
        const segment = player.tail.segments[i];
        ctx.lineTo(segment.x - worldOffset, segment.y);
    }
    
    ctx.stroke();
    ctx.restore();
}

function gameLoop() {
  if (gameState !== 'RUNNING') return;

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  if (!canvas) return;
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  
  // Calculate delta time for frame-rate independent physics with smoothing
  const currentTime = performance.now();
  if (lastFrameTime === 0) lastFrameTime = currentTime;
  
  let rawDeltaTime = currentTime - lastFrameTime;
  rawDeltaTime = Math.min(rawDeltaTime, MAX_DELTA_TIME); // Cap to prevent huge jumps
  rawDeltaTime = Math.max(rawDeltaTime, FIXED_DELTA_TIME * 0.5); // Prevent too small values
  
  // Add to accumulator for fixed timestep
  accumulator += rawDeltaTime;
  
  // Calculate smooth delta multiplier 
  let deltaMultiplier = 1.0; // Default to 1.0 for 60fps
  if (rawDeltaTime > 0) {
    deltaMultiplier = Math.min(rawDeltaTime / FIXED_DELTA_TIME, 2.0); // Cap at 2x speed max
  }
  
  lastFrameTime = currentTime;
  
  // --- HANDLE WORK UPDATE TEXT ---
  workUpdateTimer -= deltaMultiplier;
  if (workUpdateTimer <= 0) {
      workUpdateTimer = WORK_UPDATE_INTERVAL;
      const updates = WORK_UPDATES[currentChartType!] || WORK_UPDATES.default;
      const newUpdate = updates[Math.floor(Math.random() * updates.length)];
      currentWorkUpdate = newUpdate;
      
      const updateEl = document.getElementById('work-update-display');
      if (updateEl) {
          updateEl.classList.remove('fade-in');
          // Use a small timeout to allow the fade-out transition to start
          setTimeout(() => {
              updateEl.textContent = currentWorkUpdate;
              updateEl.classList.add('fade-in');
          }, 250);
      }
  }


  // --- 1. HANDLE INPUT & BASIC STATE ---
  if (keys.space && !previousKeys.space) {
    handleJumpInput();
  }
  
  const wasOnGround = player.onGround;
  if (player.coyoteTimeCounter > 0) player.coyoteTimeCounter -= deltaMultiplier;
  if (player.jumpBufferCounter > 0) player.jumpBufferCounter -= deltaMultiplier;

  // --- 1.5. DETECT DASH INPUT ---
  const now = performance.now();
  if (keys.arrowRight && !previousKeys.arrowRight) { // Just pressed right
      if (now - lastKeyPressTime.arrowRight < DASH_TAP_WINDOW) {
          player.isDashing = true;
          player.dashTimer = DASH_DURATION_FRAMES;
      }
      lastKeyPressTime.arrowRight = now;
  }
  if (keys.arrowLeft && !previousKeys.arrowLeft) { // Just pressed left
      if (now - lastKeyPressTime.arrowLeft < DASH_TAP_WINDOW) {
          player.isDashing = true;
          player.dashTimer = DASH_DURATION_FRAMES;
      }
      lastKeyPressTime.arrowLeft = now;
  }

  // --- 2. UPDATE VELOCITY from inputs ---
  const maxSpeed = player.isDashing ? PLAYER_MAX_DASH_SPEED : PLAYER_MAX_SPEED;

  if (keys.arrowRight) {
    player.vx = Math.min(maxSpeed, player.vx + PLAYER_ACCELERATION * deltaMultiplier);
  } else if (keys.arrowLeft) {
    player.vx = Math.max(-maxSpeed, player.vx - PLAYER_ACCELERATION * deltaMultiplier);
  } else {
    const friction = player.onGround ? GROUND_FRICTION : AIR_FRICTION;
    const frictionRate = Math.pow(friction, deltaMultiplier);
    if (Math.abs(player.vx) > 0.1) {
         player.vx *= frictionRate;
    } else {
        player.vx = 0;
    }
  }

  if (player.isDashing) {
      player.dashTimer -= deltaMultiplier;
      if (player.dashTimer <= 0) {
          player.isDashing = false;
      }
      emitDashTrail(player.x + player.width / 2, player.y + player.height / 2, player.vx);
  }
  
  // Store intended move direction for wall slide logic
  const horizontalMoveDirection = player.vx > 0 ? 1 : (player.vx < 0 ? -1 : 0);

  // Variable Jump Height: If the jump key is released while moving upwards, cut the jump short.
  if (!keys.space && previousKeys.space && player.vy < 0) {
      player.vy *= JUMP_VELOCITY_CUTOFF;
  }
  
  // Apply gravity with sustained jump modification
  let currentGravity = GAME_SETTINGS[difficulty].GRAVITY;
  // Sustained jump: reduce gravity's effect while jump key is held during ascent
  if (keys.space && !player.onGround && player.vy < 0) {
      currentGravity *= GAME_SETTINGS[difficulty].JUMP_HOLD_GRAVITY_MULTIPLIER;
  }
  player.vy += currentGravity * deltaMultiplier;
  
  // Terminal velocity (max fall speed) for smooth gameplay
  const maxFallSpeed = 8;
  if (player.vy > maxFallSpeed) {
      player.vy = maxFallSpeed;
  }


  // --- 3. COLLISION DETECTION & RESPONSE ---
  
  // -- HORIZONTAL --
  const nextX = player.x + player.vx * deltaMultiplier;
  const leadingEdgeX = nextX + (player.vx > 0 ? player.width : 0);
  const nextGroundY = getGroundHeightAt(leadingEdgeX);
  const playerFeetY = player.y + player.height;
  const maxStepHeight = 5;
  const isHittingWall = (playerFeetY > nextGroundY && (playerFeetY - nextGroundY) > maxStepHeight) && horizontalMoveDirection !== 0;

  if (isHittingWall) {
      player.vx = 0;
      // Don't update player.x
  } else {
      player.x = nextX;
  }

  // -- VERTICAL --
  const groundY = getGroundHeightAt(player.x + player.width / 2);
  const nextY = player.y + player.vy * deltaMultiplier;
  if (nextY + player.height >= groundY && player.vy >= 0) {
    player.y = groundY - player.height;
    player.vy = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
    player.y = nextY;
  }


  // --- 4. UPDATE PLAYER STATE from collision results ---
  if (player.onGround) {
      player.flapsLeft = MAX_FLAPS;
  }

  if (wasOnGround && !player.onGround) {
      player.coyoteTimeCounter = COYOTE_TIME_FRAMES;
  }
  
  // -- Wall Sliding State --
  player.isWallSliding = false; // Assume not sliding
  if (isHittingWall && !player.onGround) {
      player.isWallSliding = true;
      player.wallSlideDirection = horizontalMoveDirection;
      player.flapsLeft = MAX_FLAPS; // Reset flaps on wall touch
      emitWallSlideParticles(player.x + (player.wallSlideDirection > 0 ? player.width : 0), player.y + player.height / 2);

      const isPressingIntoWall = (player.wallSlideDirection === 1 && keys.arrowRight) || (player.wallSlideDirection === -1 && keys.arrowLeft);

      if (isPressingIntoWall) {
          // "Stick" to the wall with very slow slide
          player.vy = Math.min(player.vy, WALL_SLIDE_SPEED / 2);
      } else {
          // Normal slide speed
          player.vy = Math.min(player.vy, WALL_SLIDE_SPEED);
      }
  }


  // --- 5. PROCESS BUFFERED ACTIONS (JUMP) ---
  if (player.jumpBufferCounter > 0) {
      if (player.isWallSliding) { // Wall Jump
          player.vy = GAME_SETTINGS[difficulty].JUMP_STRENGTH;
          player.vx = -player.wallSlideDirection * WALL_JUMP_HORIZONTAL_FORCE;
          player.isWallSliding = false;
          player.flapsLeft = MAX_FLAPS;
          player.jumpBufferCounter = 0;
          player.scaleY = 1.4;
          player.scaleX = 0.7;
          player.zoom = 1.15;
          emitJumpParticles(player.x + player.width/2, player.y + player.height/2, player.wallSlideDirection);
      } else if (player.onGround || player.coyoteTimeCounter > 0) { // Initial Jump from ground
          player.vy = GAME_SETTINGS[difficulty].JUMP_STRENGTH;
          player.onGround = false;
          player.flapsLeft = MAX_FLAPS; 
          player.jumpBufferCounter = 0;
          player.coyoteTimeCounter = 0;
          player.scaleY = 1.4;
          player.scaleX = 0.7;
          player.zoom = 1.1;
          emitJumpParticles(player.x + player.width/2, player.y + player.height, 0);
      } else if (player.flapsLeft > 0) { // Mid-air Flap
          player.vy = FLAP_STRENGTH;
          player.flapsLeft--;
          player.jumpBufferCounter = 0;
          player.scaleY = 1.3;
          player.scaleX = 0.8;
          player.zoom = 1.05;
          emitJumpParticles(player.x + player.width/2, player.y + player.height/2, 0);
      }
  }
  
  // Fast fall
  if (keys.arrowDown && !player.onGround) {
      player.vy = Math.max(player.vy, 12);
  }

  updateTail();


  // --- 6. VISUALS, CAMERA, ENTITIES ---

  // Visuals (rotation, squash & stretch)
  player.angle = Math.max(-Math.PI / 6, Math.min(Math.PI / 6, player.vx * 0.05 + player.vy * 0.02));
  
  if (player.onGround) {
    if (!wasOnGround) { // Just landed
      player.scaleX = 1.3;
      player.scaleY = 0.7;
      player.zoom = 1.1;
      emitLandingDust(player.x + player.width / 2, player.y + player.height);
    }
    player.angle = 0;
  }
  player.scaleX += (1 - player.scaleX) * 0.15;
  player.scaleY += (1 - player.scaleY) * 0.15;
  player.zoom += (1 - player.zoom) * 0.15;


  // Add dash visual effect by blending towards a stretched/squashed state
  if (player.isDashing) {
      const dashStretchFactor = 1.6;
      const dashSquashFactor = 0.6;
      player.scaleX += (dashStretchFactor - player.scaleX) * 0.4;
      player.scaleY += (dashSquashFactor - player.scaleY) * 0.4;
  }

  // Update camera
  worldOffset = player.x - PLAYER_HORIZ_POSITION;

  // Check game over condition
  if (player.y > height) {
      endGame('fell');
      return;
  }

  // Check for reaching end of data
  const barWidth = 10;
  const barSpacing = 5;
  const isInterpolated = ['impact', 'ownership', 'issues'].includes(currentChartType!);
  const step = isInterpolated ? ((barWidth + barSpacing) / 2) : (barWidth + barSpacing);
  const gameWorldWidth = (groundData.length - 1) * step;

  if (groundData.length > 0 && player.x >= gameWorldWidth) {
    endGame('finished');
    return;
  }

  // Spawn and manage entities (Obstacles, Collectibles, Glitches)
  const spawnX = width + worldOffset;
  const spawnY = getGroundHeightAt(spawnX);
  if (spawnY < height) {
      if (Math.random() < GAME_SETTINGS[difficulty].OBSTACLE_SPAWN_RATE) {
          obstacles.push({ x: spawnX, y: spawnY - 25, width: 20, height: 20 });
      }
      if (Math.random() < GAME_SETTINGS[difficulty].GLITCH_SPAWN_RATE) {
          glitches.push({ x: spawnX, y: spawnY - 60, width: 80, height: 60 });
      }
      if (Math.random() < 0.01) { // Collectible spawn rate
          collectibles.push({ x: spawnX + Math.random() * 50, y: spawnY - 60 - Math.random() * 40, radius: 8 });
      }
  }

  obstacles = obstacles.filter(obs => (obs.x) + obs.width > worldOffset);
  collectibles = collectibles.filter(c => (c.x) + c.radius > worldOffset);
  glitches = glitches.filter(g => (g.x) + g.width > worldOffset);

  const playerScreenX = player.x - worldOffset;
  // Collision checks with entities
  for (const obs of obstacles) {
      if (playerScreenX < obs.x - worldOffset + obs.width && playerScreenX + player.width > obs.x - worldOffset && player.y < obs.y + obs.height && player.y + player.height > obs.y) {
          endGame('fell');
          return;
      }
  }
  for (const g of glitches) {
    if (playerScreenX < g.x - worldOffset + g.width && playerScreenX + player.width > g.x - worldOffset && player.y < g.y + g.height && player.y + player.height > g.y) {
        endGame('fell');
        return;
    }
  }
  collectibles = collectibles.filter(c => {
    const dist = Math.hypot(playerScreenX + player.width / 2 - (c.x - worldOffset), player.y + player.height / 2 - c.y);
    if (dist < player.width / 2 + c.radius) {
        score += 10;
        emitCollectibleParticles(c.x, c.y);
        return false;
    }
    return true;
  });

  // --- 7. DRAW ---
  ctx.save(); // For screen shake

  if (screenShake.duration > 0) {
    const dx = (Math.random() - 0.5) * screenShake.intensity;
    const dy = (Math.random() - 0.5) * screenShake.intensity;
    ctx.translate(dx, dy);
    screenShake.duration--;
    screenShake.intensity *= 0.95; // Dampen the shake
    if (screenShake.intensity < 0.5) screenShake.duration = 0;
  }
  
  ctx.clearRect(0, 0, width, height);

  // Draw parallax background
  ctx.fillStyle = 'rgba(201, 209, 217, 0.3)';
  backgroundStars.forEach(star => {
      const parallaxX = star.x - worldOffset * star.parallax;
      const screenX = ((parallaxX % width) + width) % width;
      ctx.beginPath();
      ctx.arc(screenX, star.y, star.size, 0, Math.PI * 2);
      ctx.fill();
  });

  drawChartOnCanvas(canvas, currentChartType!, chartData, false);

  updateAndDrawParticles(ctx);

  // Draw entities
  ctx.font = '20px sans-serif';
  obstacles.forEach(obs => ctx.fillText('🐞', obs.x - worldOffset, obs.y + obs.height));
  glitches.forEach(g => {
    ctx.fillStyle = `rgba(255, 0, 0, ${Math.random() * 0.3 + 0.1})`;
    ctx.fillRect(g.x - worldOffset, g.y, g.width, g.height);
  });
  collectibles.forEach(c => {
      ctx.beginPath();
      ctx.arc(c.x - worldOffset, c.y, c.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 223, 0, 0.9)`;
      ctx.fill();
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 2;
      ctx.stroke();
  });

  // Draw tail before player
  drawTail(ctx);
  
  // Draw player
  ctx.save();
  ctx.translate(playerScreenX + player.width / 2, player.y + player.height / 2);
  ctx.rotate(player.angle);

  // Update facing direction based on velocity
  if (player.vx > 0.1) {
    player.facing = 1; // Right
  } else if (player.vx < -0.1) {
    player.facing = -1; // Left
  }
  
  if (selectedAvatar === 'custom' && customAvatarImage && customAvatarImage.complete) {
    const sizeMultiplier = 2.5; // Make character larger visually
    const uniformScale = Math.max(player.scaleX, player.scaleY) * player.zoom;
    ctx.scale(uniformScale, uniformScale);
    
    const radius = (player.width / 2) * sizeMultiplier;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.clip();
    
    // Draw the image centered and scaled up
    ctx.drawImage(customAvatarImage, -radius, -radius, radius * 2, radius * 2);
  } else {
    let flip = 1;
    // Characters that face left by default need to be flipped when moving right
    if (selectedAvatar === 'dino' || selectedAvatar === 'unicorn') {
      if (player.facing === 1) { // if moving right, flip
        flip = -1;
      }
    } 
    // Characters that face right by default need to be flipped when moving left
    else if (selectedAvatar === 'rocket') {
      if (player.facing === -1) { // if moving left, flip
        flip = -1;
      }
    }
    ctx.scale(player.scaleX * flip * player.zoom, player.scaleY * player.zoom);
    const sizeMultiplier = 2.5; // Make emoji larger visually
    const fontSize = player.width * sizeMultiplier;
    ctx.font = `${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(AVATARS[selectedAvatar] || AVATARS['cat'], 0, 0);
  }
  ctx.restore();
  
  // Update UI
  const distanceScore = Math.max(0, Math.floor(worldOffset / 10));
  const currentDisplayScore = distanceScore + score;
  document.getElementById('score-display')!.textContent = `Score: ${currentDisplayScore}`;
  document.getElementById('time-display')!.textContent = `Time: ${time}s`;

  ctx.restore(); // For screen shake

  // --- 8. END OF FRAME ---
  previousKeys = { ...keys };
  
  // Improved frame scheduling for consistent performance
  const targetFrameTime = FIXED_DELTA_TIME;
  const actualFrameTime = performance.now() - currentTime;
  const remainingTime = Math.max(0, targetFrameTime - actualFrameTime);
  
  if (remainingTime > 0 && remainingTime < targetFrameTime) {
    // Use setTimeout for precise timing when we need to wait
    setTimeout(() => {
      gameLoopId = requestAnimationFrame(gameLoop);
    }, remainingTime);
  } else {
    // Use requestAnimationFrame immediately when no wait needed
    gameLoopId = requestAnimationFrame(gameLoop);
  }
}

// --- INITIALIZATION ---

function loadCustomAvatar(src: string) {
    customAvatarSrc = src;
    customAvatarImage = new Image();
    customAvatarImage.src = src;
    customAvatarImage.onload = () => console.log("Custom avatar image loaded.");
}

function init() {
  currentStats = { ...INITIAL_STATS };
  
  const savedAvatar = localStorage.getItem('selectedAvatar');
  const savedCustomSrc = localStorage.getItem('customAvatarSrc');

  if (savedCustomSrc) {
      loadCustomAvatar(savedCustomSrc);
  }
  if (savedAvatar) {
      selectedAvatar = savedAvatar;
  }
  
  renderDashboard();
  updateStatCardsUI(); // Set initial change percentages
  startStatUpdates();

  const debouncedDraw = debounce(() => {
    drawPreviewCharts();
    const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if(gameCanvas && gameState === 'IDLE'){
        resetAndDrawGameChart();
    }
  }, 150);
  window.addEventListener('resize', debouncedDraw);
}

init();