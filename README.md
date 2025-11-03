# Dashboard Charts Game

A dynamic dashboard game built with TypeScript and HTML5 Canvas featuring platformer mechanics with data visualization themes.

## 🎮 Play Online

[**Play the Game Here!**](https://shahnab.github.io/DashboardChartsGame/)

## 🚀 Features

- Dynamic platformer gameplay with dashboard/chart themes
- Frame-rate independent physics for consistent performance
- Multiple difficulty levels (Easy, Medium, Hard)
- Double jump mechanics with flap controls
- Wall sliding and jumping
- Particle effects and visual feedback
- Real-time statistics display
- GPU acceleration optimized

## 🛠️ Development

### Local Setup
```bash
npm install
npm run dev
```

### Building for Production
```bash
npm run build
```

### Deploy to GitHub Pages
```bash
npm run deploy
```

## 🎯 Controls

- **Space**: Jump / Double Jump (Flap)
- **Arrow Keys**: Move Left/Right, Fast Fall (Down)
- **Double Tap Arrow**: Dash movement

## 📊 Game Mechanics

The game features dynamic physics with:
- Adjustable gravity based on difficulty
- Variable jump heights
- Wall sliding mechanics  
- Coyote time for forgiving jumps
- Jump buffering for responsive controls

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`
