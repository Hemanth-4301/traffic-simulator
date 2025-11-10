# Traffic Signal Simulation - React + Vite

A comprehensive traffic signal simulation built with React and Vite, featuring intelligent traffic management, emergency vehicle priority, and real-time carbon emission tracking.

## Features

### Core Functionality

- **Four-way intersection** with realistic traffic flow
- **Multiple vehicle types**: Cars, Buses, Trucks, Rickshaws, Bikes, and Ambulances
- **Dynamic traffic signals** with adaptive timing
- **Emergency vehicle system** with dedicated priority lane
- **Real-time statistics**: Time elapsed, carbon emissions, vehicle counts

### Advanced Features

- **Emergency Mode**: Automatically activates when ambulance is detected
- **Guaranteed 2 ambulances per traffic cycle** (all 4 signals complete one green phase)
- **Carbon emission tracking** with unit conversion (µg → mg → g → kg)
- **Intelligent vehicle spawning** with randomized directions and types
- **Lane-specific behavior**: Bikes in lane 0, regular vehicles in lanes 1-2, ambulances in dedicated lane 3
- **Collision avoidance**: Vehicles maintain safe following distance
- **Smooth animations** at 60 FPS using requestAnimationFrame

## Installation

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Start the development server:**

   ```bash
   npm run dev
   ```

3. **Open your browser** and navigate to the URL shown in the terminal (usually `http://localhost:5173`)

## Usage

Once the simulation starts:

- **Watch the traffic flow** automatically through the intersection
- **Observe signals** changing based on traffic conditions
- **Emergency mode** activates when ambulances spawn (red vehicles with 🚑 indicator)
- **Monitor statistics** in the top-left info panel
- **Check vehicle legend** in the bottom-right corner

## Vehicle Types & Properties

| Vehicle      | Speed | Carbon Emission | Lane | Color  |
| ------------ | ----- | --------------- | ---- | ------ |
| Car          | 2.25  | 0.8 µg/s        | 1-2  | Blue   |
| Bus          | 1.8   | 1.2 µg/s        | 1-2  | Orange |
| Truck        | 1.8   | 1.3 µg/s        | 1-2  | Green  |
| Rickshaw     | 2.0   | 0.9 µg/s        | 1-2  | Purple |
| Bike         | 2.5   | 0.3 µg/s        | 0    | Cyan   |
| Ambulance 🚑 | 3.5   | 1.0 µg/s        | 3    | Red    |

## Build for Production

```bash
npm run build
npm run preview
```

## Technologies

- React 19.2.0
- Vite 7.2.2
- Canvas API
- JavaScript ES6+
